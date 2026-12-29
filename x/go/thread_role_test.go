package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

// three live clio threads on three herdr terminals: a is main, b is wing 1, c is wing 2; d is a wing that is gone and e a crow;
// fake hc and herdr-app log what they are told
type seatWorld struct {
	env                         []string
	store, mainFile, tabs, sent string
	log                         string
	pids                        map[string]int
}

func newSeatWorld(t *testing.T) seatWorld {
	t.Helper()
	const rule = "────────────────────────────────────────"
	sessions, bin := t.TempDir(), t.TempDir()
	w := seatWorld{store: filepath.Join(t.TempDir(), "threads.json"), mainFile: filepath.Join(t.TempDir(), "main-session"), tabs: filepath.Join(bin, "tabs.log"), sent: filepath.Join(bin, "hc.log"), pids: map[string]int{}, log: filepath.Join(bin, "seat.log")}
	for _, name := range []string{"a", "b", "c", "e"} {
		sleeper := exec.Command(os.Args[0])
		sleeper.Env = append(os.Environ(), "X_TEST_LIVE_PID=1")
		if err := sleeper.Start(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = sleeper.Process.Kill(); _ = sleeper.Wait() })
		w.pids[name] = sleeper.Process.Pid
		write(t, filepath.Join(sessions, name+".json"), fmt.Sprintf(`{"sessionId":"sid-%s","pid":%d}`, name, sleeper.Process.Pid))
	}
	write(t, w.store, fmt.Sprintf(`{"v":1,"threads":[{"sessionId":"sid-a","pid":%d,"role":"coordinator","display":"🦉 clio"},{"sessionId":"sid-b","pid":%d,"role":"wing","wing":1,"display":"🦉🪽 clio: wing 1"},{"sessionId":"sid-c","pid":%d,"role":"wing","wing":2,"display":"🦉🪽 clio: wing 2"},{"sessionId":"sid-d","role":"wing","wing":3,"display":"🦉🪽 clio: wing 3"},{"sessionId":"sid-e","pid":%d,"role":"adviser","display":"🐦‍⬛ crow"}]}`, w.pids["a"], w.pids["b"], w.pids["c"], w.pids["e"]))
	write(t, w.mainFile, fmt.Sprintf("pid=%d\nsession=sid-a\n", w.pids["a"]))
	write(t, filepath.Join(bin, "screen.txt"), "❯ an old prompt\n\n"+rule+"\n❯ \n"+rule+"\n  the status line\n")
	write(t, filepath.Join(bin, "hc"), fmt.Sprintf(`#!/bin/sh
case "$1" in
ls) echo '{"terminals":[{"address":"tA","agent":"claude-code"},{"address":"tB","agent":"claude-code"},{"address":"tC","agent":"claude-code"}]}' ;;
get) case "$2" in tA) pid=%d ;; tB) pid=%d ;; tC) pid=%d ;; esac; echo '{"pid":'$pid',"status":{"state":"done"}}' ;;
read) cat %s ;;
send) echo "send $2 $3" >> %s ;;
esac
`, w.pids["a"], w.pids["b"], w.pids["c"], filepath.Join(bin, "screen.txt"), w.sent))
	write(t, filepath.Join(bin, "herdr-app"), fmt.Sprintf(`#!/bin/sh
case "$1 $2" in
"ls ") echo '{"spaces":[{"tabs":[{"id":"tbA","terminals":[{"terminal":"tA"}]},{"id":"tbB","terminals":[{"terminal":"tB"}]},{"id":"tbC","terminals":[{"terminal":"tC"}]}]}]}' ;;
"do tab.rename") echo "rename $3" >> %s; echo '{}' ;;
esac
`, w.tabs))
	for _, name := range []string{"hc", "herdr-app"} {
		if err := os.Chmod(filepath.Join(bin, name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	// a frame root that is no repo: without it x waits on the real checkout's index.lock, which a peer's commit holds
	w.env = []string{"X_FRAME_ROOT=" + t.TempDir(), "X_SESSIONS=" + sessions, "X_THREADS=" + w.store, "X_MAIN_SESSION=" + w.mainFile, "X_HC=" + filepath.Join(bin, "hc"), "X_HERDR_APP=" + filepath.Join(bin, "herdr-app"), "X_RENAME_WAIT=0", "X_RENAME_NUDGE=0", "X_SEAT_LOG=" + w.log}
	return w
}

// a switch waits for the store's lock before it reads or writes: while the test holds the lock the child says it waits and the seat
// stays where it was; it moves once the lock is let go
func TestThreadRenameRoleWaitsForTheStoreLock(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	unlock, err := lockThreadStore(w.store)
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan scripted)
	go func() { done <- scriptX(t, w.env, "thread", "rename", "sid-b", "--role", "main") }()

	waitForLine(t, w.log, "waiting on the thread store lock")
	if _, _, main := w.seats(t); main != "sid-a" {
		t.Errorf("main-session names %q while the lock was held, want it unmoved", main)
	}
	unlock()
	if got := <-done; got.code != 0 {
		t.Errorf("exit %d after the lock was let go\n%s", got.code, got.out)
	}
	if roles, _, main := w.seats(t); roles["sid-b"] != "coordinator" || main != "sid-b" {
		t.Errorf("roles %v, main-session %q, want b main once the lock was let go", roles, main)
	}
}

// a line a child logged under X_TEST, waited for by its content; the deadline only guards a hang
func waitForLine(t *testing.T, path, want string) {
	t.Helper()
	for deadline := time.Now().Add(30 * time.Second); !strings.Contains(readFile0(path), want); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("%s never held %q:\n%s", path, want, readFile0(path))
		}
	}
}

// the old main's `x lane commit` holds the main checkout's index lock: the switch waits for it to clear before it writes the seat,
// and never breaks it; a lock that does not clear in time refuses the switch with nothing written
func TestThreadRenameRoleWaitsOutTheMainCheckoutsIndexLock(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name    string
		release bool
		code    int
		main    string
	}{
		{"a lock that clears", true, 0, "sid-b"},
		{"a lock that never clears", false, 1, "sid-a"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newSeatWorld(t)
			root := repo(t)
			lock := filepath.Join(root, ".git", "index.lock")
			write(t, lock, "")
			env := append(w.env, "X_FRAME_ROOT="+root, "X_LOCK_WAIT=0.6s")
			done := make(chan scripted)
			go func() { done <- scriptX(t, env, "thread", "rename", "sid-b", "--role", "main") }()

			waitForLine(t, w.log, "waiting on the main checkout's index lock")
			if _, _, main := w.seats(t); main != "sid-a" {
				t.Errorf("main-session names %q while the index lock was held, want it unmoved", main)
			}
			if c.release {
				if err := os.Remove(lock); err != nil {
					t.Fatal(err)
				}
			}
			var got scripted
			select {
			case got = <-done:
			case <-time.After(20 * time.Second):
				t.Fatal("the switch did not return: a lock that stays must refuse it once the wait is up")
			}

			if _, _, main := w.seats(t); got.code != c.code || main != c.main {
				t.Errorf("exit %d, main-session %q, want exit %d and %s main:\n%s", got.code, main, c.code, c.main, got.out)
			}
			if !c.release && !exists(lock) {
				t.Error("the verb removed the index lock; it must leave it where it is")
			}
		})
	}
}

// a second write that fails leaves no half-moved seat: the store is put back as it was, and the failure says so
func TestThreadRenameRoleRestoresTheStoreWhenTheSeatFileCannotBeWritten(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	// a dir that holds a file where the seat file goes: the write fails beside a parent that takes one
	parent := t.TempDir()
	write(t, filepath.Join(parent, "main-session", "full"), "")
	env := append(w.env, "X_MAIN_SESSION="+filepath.Join(parent, "main-session"))
	before, _ := os.ReadFile(w.store)

	got := scriptX(t, env, "thread", "rename", "sid-b", "--role", "main")

	after, _ := os.ReadFile(w.store)
	if sent := readFile0(w.sent); sent != "" || exists(filepath.Join(parent, "seat-notes")) {
		t.Errorf("hc was told %q, or a note was left, by a switch that did not land", sent)
	}
	if got.code != 1 || string(after) != string(before) || !strings.Contains(got.out, "the store is as it was") {
		t.Errorf("exit %d, store changed %v, want exit 1, the store as it was and said so:\n%s", got.code, string(after) != string(before), got.out)
	}
}

// each thread's role and wing number as the store holds them now, and the session main-session names
func (w seatWorld) seats(t *testing.T) (roles map[string]string, wings map[string]int, main string) {
	t.Helper()
	store, err := readThreadStore(w.store)
	if err != nil {
		t.Fatal(err)
	}
	roles, wings = map[string]string{}, map[string]int{}
	for _, th := range store.Threads {
		roles[th.SessionID], wings[th.SessionID] = th.Role, th.Wing
	}
	raw, _ := os.ReadFile(w.mainFile)
	for line := range strings.SplitSeq(string(raw), "\n") {
		if sid, ok := strings.CutPrefix(line, "session="); ok {
			main = sid
		}
	}
	return roles, wings, main
}

func coordinators(roles map[string]string) int {
	n := 0
	for _, role := range roles {
		if role == "coordinator" {
			n++
		}
	}
	return n
}

// exit 1: from dima's own terminal the main seat moves from a to wing 1 (b): the records swap, main-session names b, both tabs
// and both cc names follow, and neither process restarted
func TestThreadRenameRoleMovesTheMainSeatBetweenTwoLiveThreads(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)

	got := scriptX(t, w.env, "thread", "rename", "wing1", "--role", "main")

	roles, wings, main := w.seats(t)
	if got.code != 0 || roles["sid-b"] != "coordinator" || roles["sid-a"] != "wing" || wings["sid-a"] != 1 || roles["sid-c"] != "wing" || wings["sid-c"] != 2 || main != "sid-b" {
		t.Fatalf("exit %d, roles %v wings %v main-session %q, want b main, a wing 1, c untouched:\n%s", got.code, roles, wings, main, got.out)
	}
	tabs, _ := os.ReadFile(w.tabs)
	sent, _ := os.ReadFile(w.sent)
	for _, want := range []string{`"id":"tbB","name":"🦉 clio"`, `"id":"tbA","name":"🦉🪽 clio: wing 1"`} {
		if !strings.Contains(string(tabs), want) {
			t.Errorf("herdr-app was told %q, want %s", tabs, want)
		}
	}
	for _, want := range []string{"send tB /rename 🦉 clio\n", "send tA /rename 🦉🪽 clio: wing 1\n"} {
		if !strings.Contains(string(sent), want) {
			t.Errorf("hc was told %q, want %q", sent, want)
		}
	}
	for sid, want := range map[string]string{"sid-a": "you are a wing now", "sid-b": "you are main now", "sid-c": ""} {
		terminal := "t" + strings.ToUpper(strings.TrimPrefix(sid, "sid-"))
		note := strings.TrimSpace(readFile0(filepath.Join(filepath.Dir(w.mainFile), "seat-notes", sid)))
		if n := strings.Count(string(sent), "send "+terminal+" you are"); note != want || n != min(len(want), 1) || !strings.Contains(string(sent), strings.TrimSpace("send "+terminal+" "+want)) && want != "" {
			t.Errorf("%s: note %q and %d sends, want %q noted and sent once:\n%s", sid, note, n, want, sent)
		}
	}
	for name, pid := range w.pids {
		if syscall.Kill(pid, 0) != nil {
			t.Errorf("thread %s (pid %d) is gone, want no process restarted", name, pid)
		}
	}
}

// a note its thread's prompt hook took before the send: the line is heard once
func TestThreadRenameRoleSendsNoLineItsThreadReadAlready(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	hc := envOf(w.env, "X_HC")
	note := filepath.Join(filepath.Dir(w.mainFile), "seat-notes", "sid-b")
	write(t, hc, strings.Replace(readFile0(hc), "send) ", "send) rm -f "+note+"; ", 1))

	got := scriptX(t, w.env, "thread", "rename", "wing1", "--role", "main")

	if sent := readFile0(w.sent); got.code != 0 || strings.Contains(sent, "send tB you are") || !strings.Contains(sent, "send tA you are a wing now") {
		t.Errorf("exit %d, hc was told %q, want no line to b, who read it, and one to a:\n%s", got.code, sent, got.out)
	}
}

// FRM-596 exits 5, 5b: the new main's record names whose seat it took and when, the one before it names nobody any more
func TestThreadRenameRoleRecordsWhoseSeatWasTaken(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	took := func() map[string]thread {
		store, err := readThreadStore(w.store)
		if err != nil {
			t.Fatal(err)
		}
		by := map[string]thread{}
		for _, th := range store.Threads {
			by[th.SessionID] = th
		}
		return by
	}
	start := time.Now().UnixMilli()

	scriptX(t, w.env, "thread", "rename", "wing1", "--role", "main")
	first := took()
	if b := first["sid-b"]; b.SeatTakenFrom != "sid-a" || b.SeatTakenAt < start || b.SeatTakenAt > time.Now().UnixMilli() {
		t.Errorf("b's record %+v, want the seat taken from sid-a at the switch, in ms", b)
	}
	scriptX(t, w.env, "thread", "rename", "wing2", "--role", "main")
	second := took()
	if c := second["sid-c"]; c.SeatTakenFrom != "sid-b" || c.SeatTakenAt < first["sid-b"].SeatTakenAt {
		t.Errorf("c's record %+v, want the seat taken from sid-b", c)
	}
	if b := second["sid-b"]; b.SeatTakenFrom != "" || b.SeatTakenAt != 0 {
		t.Errorf("b's record %+v, want no seat on a wing's record", b)
	}
}

// a record written again for the same role keeps whose seat it took; another role drops it
func TestThreadRecordKeepsWhoseSeatWasTakenWithItsRole(t *testing.T) {
	// serial: X_THREADS is what writeThreadRecord reads
	store := filepath.Join(t.TempDir(), "threads.json")
	t.Setenv("X_THREADS", store)
	for _, c := range []struct{ role, want string }{{"coordinator", "sid-a"}, {"wing", ""}} {
		write(t, store, `{"v":1,"threads":[{"sessionId":"sid-b","role":"coordinator","seatTakenFrom":"sid-a","seatTakenAt":5}]}`)
		if err := writeThreadRecord(thread{SessionID: "sid-b", Role: c.role, Wing: 1}, time.UnixMilli(1_000_000), true); err != nil {
			t.Fatal(err)
		}
		written, _ := readThreadStore(store)
		if got := written.Threads[0]; got.SeatTakenFrom != c.want || (got.SeatTakenAt == 5) != (c.want != "") {
			t.Errorf("written as %s: %+v, want the seat taken from %q", c.role, got, c.want)
		}
	}
}

// the same switch read from the main's side, and the refusals that keep one main: the main again, a thread that is no wing, a wing
// that is not there, a word that is no role
func TestThreadRenameRoleKeepsExactlyOneMain(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name string
		args []string
		code int
		main string
	}{
		{"the main hands the seat to wing 2", []string{"main", "--role", "wing:2"}, 0, "sid-c"},
		{"the main again", []string{"sid-a", "--role", "main"}, 1, "sid-a"},
		{"a wing that is not there", []string{"main", "--role", "wing:9"}, 1, "sid-a"},
		{"a wing takes a wing number", []string{"sid-b", "--role", "wing:2"}, 1, "sid-a"},
		{"a wing that is not live", []string{"sid-d", "--role", "main"}, 1, "sid-a"},
		{"a thread that is no wing", []string{"sid-e", "--role", "main"}, 1, "sid-a"},
		{"a word that is no role", []string{"sid-b", "--role", "king"}, 2, "sid-a"},
		{"a name with it", []string{"sid-b", "nova", "--role", "main"}, 2, "sid-a"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newSeatWorld(t)

			got := scriptX(t, w.env, append([]string{"thread", "rename"}, c.args...)...)

			roles, _, main := w.seats(t)
			if got.code != c.code || coordinators(roles) != 1 || main != c.main || roles[c.main] != "coordinator" {
				t.Errorf("exit %d, roles %v, main-session %q, want exit %d and %s the only main:\n%s", got.code, roles, main, c.code, c.main, got.out)
			}
		})
	}
}

// exit 5b: two switches started at once, each naming a different wing, end with exactly one coordinator and main-session agreeing
func TestThreadRenameRoleTwoAtOnceLeaveOneMain(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	var wg sync.WaitGroup
	for _, sid := range []string{"sid-b", "sid-c"} {
		wg.Go(func() { scriptX(t, w.env, "thread", "rename", sid, "--role", "main") })
	}
	wg.Wait()

	roles, wings, main := w.seats(t)
	if coordinators(roles) != 1 || roles[main] != "coordinator" {
		t.Errorf("roles %v, main-session %q, want exactly one coordinator and main-session naming it", roles, main)
	}
	seen := map[int]bool{}
	for sid, n := range wings {
		if roles[sid] == "wing" && seen[n] {
			t.Errorf("two wings are number %d: %v", n, wings)
		}
		seen[n] = true
	}
	var parsed threadStore
	raw, _ := os.ReadFile(w.store)
	if json.Unmarshal(raw, &parsed) != nil || len(parsed.Threads) != 5 {
		t.Errorf("the store holds %s, want 5 records", raw)
	}
}

// FRM-596 exit 1b: from a thread, with no operator override and no tick, the switch runs and both records move: a seat move runs
// on dima's word, with no check in code (W10–W12); a codie still has no seat to move
func TestThreadRenameRoleFromAThreadRunsWithNoCheck(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		caller, main string
		code         int
	}{
		{"coordinator", "sid-b", 0},
		{"wing", "sid-b", 0},
		{"codie", "sid-a", 1},
	} {
		t.Run(c.caller, func(t *testing.T) {
			t.Parallel()
			w := newSeatWorld(t)
			env := append(w.env, "X_OVERRIDE_STORE="+filepath.Join(t.TempDir(), "operator-override.json"))

			got := xIn(t, t.TempDir(), asCaller(t, env, c.caller), "thread", "rename", "wing1", "--role", "main")

			roles, _, main := w.seats(t)
			if got.code != c.code || main != c.main || roles[c.main] != "coordinator" {
				t.Errorf("exit %d, main-session %q, roles %v, want exit %d and %s main in both records:\n%s", got.code, main, roles, c.code, c.main, got.stdout)
			}
		})
	}
}

// a thread that switches its own seat is busy with the call itself: the switch moves the seat and leaves the names to the
// background follow, and never waits for it or types at it
func TestThreadRenameRoleNeverWaitsForABusyThread(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	hc := envOf(w.env, "X_HC")
	write(t, hc, strings.Replace(readFile0(hc), `"state":"done"`, `"state":"working"`, 1))
	if err := os.Chmod(hc, 0o755); err != nil {
		t.Fatal(err)
	}
	follow := filepath.Join(t.TempDir(), "follow.log")
	env := asCaller(t, append(w.env, "X_RENAME_WAIT=20", "X_RENAME_NUDGE=0.1", "X_RENAME_FOLLOW="+follow), "wing")
	start := time.Now()

	got := xIn(t, t.TempDir(), env, "thread", "rename", "wing1", "--role", "main")

	if _, _, main := w.seats(t); got.code != 0 || main != "sid-b" || time.Since(start) > 10*time.Second {
		t.Errorf("exit %d, main-session %q after %s, want the seat moved at once:\n%s", got.code, main, time.Since(start), got.stdout)
	}
	if sent := readFile0(w.sent); sent != "" {
		t.Errorf("hc was told %q, want nothing typed at a busy thread", sent)
	}
	if note := readFile0(filepath.Join(filepath.Dir(w.mainFile), "seat-notes", "sid-b")); note != "you are main now\n" {
		t.Errorf("the busy new main's note holds %q, want its line for its next prompt", note)
	}
	if log := readFile0(follow); !strings.Contains(log, "thread sync sid-a") || !strings.Contains(log, "thread sync sid-b") {
		t.Errorf("the follow log holds %q, want both threads followed", log)
	}
}

func TestThreadRenameRoleWaitsOutAHalfWrittenSessionFile(t *testing.T) {
	t.Parallel()
	w := newSeatWorld(t)
	sessions := ""
	for _, pair := range w.env {
		if dir, isIt := strings.CutPrefix(pair, "X_SESSIONS="); isIt {
			sessions = dir
		}
	}
	// cc names a session's file by its pid
	if err := os.Rename(filepath.Join(sessions, "b.json"), filepath.Join(sessions, fmt.Sprintf("%d.json", w.pids["b"]))); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(sessions, fmt.Sprintf("%d.json", w.pids["b"])), `{"sessionId":"si`)
	before := read(t, w.mainFile)

	got := scriptX(t, append(w.env, "X_REGISTRY_WAIT=50ms"), "thread", "rename", "sid-b", "--role", "main")

	if got.code == 0 || !strings.Contains(got.out, "half written") || read(t, w.mainFile) != before {
		t.Errorf("exit %d, main-session %q: want it refused as not known, the seat unmoved\n%s", got.code, read(t, w.mainFile), got.out)
	}
}
