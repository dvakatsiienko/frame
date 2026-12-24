package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// registryWorld points the registry and the thread store at fixtures, so its tests are serial
func registryWorld(t *testing.T, store string, files map[string]string) {
	t.Helper()
	sessions, threads := t.TempDir(), filepath.Join(t.TempDir(), "threads.json")
	for name, body := range files {
		write(t, filepath.Join(sessions, name), body)
	}
	write(t, threads, `{"v":1,"threads":[`+store+`]}`)
	t.Setenv("X_SESSIONS", sessions)
	t.Setenv("X_THREADS", threads)
	t.Setenv("X_PROJECTS", t.TempDir())
}

// FRM-785 C6: this mac hands a dead session's pid to another process, so its file reads dead in every verb that asks
func TestEveryVerbReadsAReusedPidAsADeadSession(t *testing.T) {
	// serial: t.Setenv points the registry and the store at fixtures
	const reused = "Mon Jan  1 00:00:00 2001"
	pid := os.Getpid()
	registryWorld(t, "", map[string]string{
		"1.json": fmt.Sprintf(`{"sessionId":"gone","pid":%d,"procStart":%q,"name":"⚡ 🔧 cli | FRM-1","status":"busy"}`, pid, reused),
		"2.json": fmt.Sprintf(`{"sessionId":"here","pid":%d,"procStart":%q,"name":"a thread","status":7}`, pid, ownProcStart(t)),
		"3.json": fmt.Sprintf(`{"sessionId":"no-start","pid":%d}`, pid),
	})

	listed := map[string]bool{}
	for _, row := range joinThreads(time.Now(), nil) {
		listed[row.SessionID] = true
	}
	live, _ := statsLive(os.Getenv("X_SESSIONS"))
	names, _ := liveNames()
	older := fmt.Sprint(olderCopies(t.TempDir(), "9.9.9"))
	for sid, want := range map[string]bool{"gone": false, "here": true, "no-start": true} {
		_, isNamed := names[sid]
		entry, _ := registeredSession(sid)
		for verb, got := range map[string]bool{
			"thread list":           listed[sid],
			"thread rename":         entry.Pid == pid,
			"lane dispatch, a role": threadRoleRefusal(nil, sid, "codie") == nil,
			"lane dispatch, names":  isNamed,
			"fleet stats":           live[sid] == pid,
		} {
			if got != want {
				t.Errorf("%s reads %s as alive %v, want %v", verb, sid, got, want)
			}
		}
	}
	if strings.Contains(older, "FRM-1") || !strings.Contains(older, "a thread") {
		t.Errorf("plugin names %s, want the live thread alone", older)
	}
	if !(thread{Pid: pid, ProcStart: "Mon Jan 1 00:00:00 2001"}).isGone() || (thread{Pid: pid, ProcStart: ownProcStart(t)}).isGone() || (thread{Pid: pid}).isGone() {
		t.Error("a record is gone once its pid started at another time, and only then")
	}
}

// a resume leaves the old file behind: one session, its live file, the later one of two
func TestASessionInTwoFilesIsOneAndItsLiveFileAnswers(t *testing.T) {
	// serial: t.Setenv points the registry and the store at fixtures
	pid, start := os.Getpid(), ownProcStart(t)
	registryWorld(t, `{"sessionId":"twice","role":"codie","coordinator":"clio-main","display":"n"}`, map[string]string{
		"1.json": `{"sessionId":"twice","pid":99999999,"startedAt":9,"status":"idle"}`,
		"2.json": fmt.Sprintf(`{"sessionId":"twice","pid":%d,"procStart":%q,"startedAt":1,"status":"idle"}`, pid, start),
		"3.json": fmt.Sprintf(`{"sessionId":"twice","pid":%d,"procStart":%q,"startedAt":2,"status":"busy"}`, pid, start),
		"4.json": `{"sessionId":"twice","pid":99999999,"startedAt":8,"status":"idle"}`,
	})
	if got, _ := registeredSession("twice"); got.Pid != pid || got.Status != "busy" {
		t.Errorf("the rename reads %+v, want the later live file", got)
	}
	seen, err := hangSeeAll(hangStatus{})
	if rows := joinThreads(time.Now(), nil); len(rows) != 1 || err != nil || len(seen) != 1 || !seen[0].Alive {
		t.Errorf("thread list %+v, the hang tick %+v (%v), want one live row each", rows, seen, err)
	}
}

// a file caught halfway through its write says nothing: the row, and what was told of it, stand to the next tick, unless its
// process ended or another took its pid
func TestATornSessionFileTellsNoAlarmTwice(t *testing.T) {
	// serial: t.Setenv points the registry and the store at fixtures
	const reused = "Mon Jan 1 00:00:00 2001"
	pid, start := os.Getpid(), ownProcStart(t)
	for _, c := range []struct {
		name, left  string
		isDropped   bool
		pid, stored int
		// the pid the watcher saw alive before every read turned torn; 0: one read is torn, in the middle
		lastPid     int
		start, want string
	}{
		{"its process runs", "", false, pid, pid, 0, start, "dialog→clio-main"},
		{"a resumed one, its old file left behind", `{"sessionId":"s1","pid":99999999,"status":"busy"}`, false, pid, pid, 0, start, "dialog→clio-main"},
		{"a resumed one, its record still on the old pid", `{"sessionId":"s1","pid":99999999,"status":"busy"}`, false, pid, 99999999, 0, start, "dialog→clio-main"},
		{"a summoned one, its record with no pid yet", "", false, pid, 0, 0, start, "dialog→clio-main"},
		{"its process ended", "", false, 99999999, 99999999, 99999999, start, "crash→clio-main"},
		{"another process took its pid", "", false, pid, pid, pid, reused, "crash→clio-main"},
		{"another process took its pid, its record dropped", "", true, pid, pid, pid, reused, "crash→clio-main"},
		{"resumed since the last tick, its record on the new pid", `{"sessionId":"s1","pid":99999999,"status":"busy"}`, false, pid, pid, 99999999, start, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			record := fmt.Sprintf(`{"sessionId":"s1","pid":%d,"procStart":%q,"role":"codie","coordinator":"clio-main","display":"⚡ 🔧 mods | FRM-9"}`, c.stored, c.start)
			if c.isDropped {
				record = ""
			}
			registryWorld(t, record, map[string]string{"1.json": c.left})
			file := filepath.Join(os.Getenv("X_SESSIONS"), fmt.Sprint(c.pid)+".json")
			whole := fmt.Sprintf(`{"sessionId":"s1","pid":%d,"procStart":%q,"status":"waiting","waitingFor":"permission prompt","statusUpdatedAt":%d}`, c.pid, c.start, t0)
			status, told := hangStatus{Stamp: t0, Awake: t0 - 60*minuteMs, Boot: 1}, ""
			bodies := []string{whole, whole, whole, whole, whole[:40], whole, whole}
			if c.lastPid != 0 {
				status.Rows = []hangRow{{SID: "s1", Pid: c.lastPid, ProcStart: c.start, Role: "codie", Coordinator: "clio-main", Name: "n", State: "idle", Since: t0}}
				bodies = []string{whole[:40], whole[:40]}
			}
			for m, body := range bodies {
				write(t, file, body)
				seen, err := hangSeeAll(status)
				if err != nil {
					t.Fatal(err)
				}
				for i := range seen {
					seen[i].Words = func() herdrDialog { return herdrDialog{} }
				}
				next, events := hangStep(status, hangVanished(status, seen, hangRow.isGone), laneFacts{}, t0+int64(m+1)*minuteMs, 1, testKnobs)
				status, told = next, told+kinds(events)
			}
			if c.want == "dialog→clio-main" && status.Rows[0].ProcStart != c.start {
				t.Errorf("the row keeps the start %q, want %q: a pid another process takes would read alive", status.Rows[0].ProcStart, c.start)
			}
			if told != c.want {
				t.Errorf("told %q over a torn read, want %q", told, c.want)
			}
		})
	}
}

// with no ps answer a live pid is enough: a thread never reads dead because ps failed
func TestAFailedPsLeavesALiveThreadAlive(t *testing.T) {
	// serial: t.Setenv points the registry and the store at fixtures
	const start = "Mon Jan 1 00:00:00 2001"
	pid, bin := os.Getpid(), t.TempDir()
	registryWorld(t, "", map[string]string{"1.json": fmt.Sprintf(`{"sessionId":"here","pid":%d,"procStart":%q}`, pid, start)})
	write(t, filepath.Join(bin, "ps"), "#!/bin/sh\nexit 1\n")
	if err := os.Chmod(filepath.Join(bin, "ps"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin)
	if rows := joinThreads(time.Now(), nil); len(rows) != 1 {
		t.Errorf("thread list %+v, want the live row", rows)
	}
	if entry, _ := registeredSession("here"); entry.Pid != pid {
		t.Error("the rename reads no live session")
	}
	if (thread{Pid: pid, ProcStart: start}).isGone() {
		t.Error("the record reads gone")
	}
}

// FRM-785 round 1: a dispatch beside eight other lanes started twenty
func TestADispatchStartsNoPsAThread(t *testing.T) {
	// serial: t.Setenv points the registry, the store and PATH at fixtures
	pid, start, bin := os.Getpid(), ownProcStart(t), t.TempDir()
	var rows []string
	for i := range 8 {
		for _, role := range []string{"codie", "sixth-sense"} {
			rows = append(rows, fmt.Sprintf(`{"sessionId":"%s-%d","pid":%d,"procStart":%q,"role":%q,"lane":"l%d"}`, role, i, pid, start, role, i))
		}
	}
	registryWorld(t, strings.Join(rows, ","), map[string]string{"1.json": fmt.Sprintf(`{"sessionId":"me","pid":%d,"procStart":%q}`, pid, start)})
	write(t, filepath.Join(bin, "ps"), "#!/bin/sh\necho >> "+bin+"/starts\nexec /bin/ps \"$@\"\n")
	if err := os.Chmod(filepath.Join(bin, "ps"), 0o755); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", bin+":"+os.Getenv("PATH"))

	left := dispatchLeftBehind(Flags{"session": "me"}, []dispatchTicket{{ID: "FRM-1", lane: "new"}})

	if starts := strings.Count(read(t, filepath.Join(bin, "starts")), "\n"); starts > len(rows)/2 || len(left) != 0 {
		t.Errorf("%d ps for %d threads, left behind %v; want one a reader, none left", starts, len(rows), left)
	}
}

// cc writes a session's file in place, so a read may fall in the middle: a running thread then reads as not known, never as ended
func TestAHalfWrittenSessionFileIsNotKnown(t *testing.T) {
	// serial: t.Setenv points the registry and the store at fixtures
	pid, start := os.Getpid(), ownProcStart(t)
	file, whole := fmt.Sprintf("%d.json", pid), fmt.Sprintf(`{"sessionId":"here","pid":%d,"procStart":%q,"name":"n"}`, pid, start)
	registryWorld(t, "", map[string]string{file: whole[:20]})
	t.Setenv("HOME", t.TempDir())
	write(t, filepath.Join(projectsDir(), "p", "here.jsonl"), "{}\n")
	t.Setenv("X_REGISTRY_WAIT", "40ms")

	if err := threadRoleRefusal(nil, "here", "codie"); err == nil || !strings.Contains(err.Error(), "not known") {
		t.Errorf("a dispatch or a sync answers %v, want not known", err)
	}
	if threadEnded("here") {
		t.Error("the dispatch calls a running thread ended")
	}
	if _, why := renameOnce("here", "n"); why != "silent" {
		t.Errorf("the rename answers %q, want it tried again", why)
	}
	if left := strings.Join(dispatchLeftBehind(Flags{"session": "me"}, []dispatchTicket{{ID: "FRM-1", lane: "new"}}), " "); !strings.Contains(left, "not known") {
		t.Errorf("the dispatch's list says %q, want it to say a member may be missing", left)
	}
	// long past its launch wait
	old := thread{SessionID: "here", Pid: pid, ProcStart: start, Role: "codie", At: time.Now().Add(-24 * time.Hour).UnixMilli()}
	if rows := joinThreads(time.Now(), []thread{old}); len(rows) != 1 {
		t.Errorf("the store keeps %v, want the running thread's record", rows)
	}
	old.ProcStart = "Mon Jan 1 00:00:00 2001"
	if rows := joinThreads(time.Now(), []thread{old}); len(rows) != 0 {
		t.Errorf("the store keeps %v, whose pid another process took", rows)
	}

	t.Setenv("X_REGISTRY_WAIT", "20s")
	time.AfterFunc(60*time.Millisecond, func() { _ = os.WriteFile(filepath.Join(os.Getenv("X_SESSIONS"), file), []byte(whole), 0o644) })
	if entry, isKnown := registeredSession("here"); !isKnown || entry.Pid != pid {
		t.Errorf("reads %+v, known %v, want it waited for", entry, isKnown)
	}
	// a file a dead process left half written holds nobody up
	write(t, filepath.Join(os.Getenv("X_SESSIONS"), "99999999.json"), "{")
	if _, isKnown := registeredSession("gone"); !isKnown {
		t.Error("a dead pid's torn file keeps another session unknown")
	}
}

// an old torn file whose pid runs something else now is a dead session's; a fresh one, or one a claude process may own, is not known
func TestATornFileLeftBehindHoldsNobodyUp(t *testing.T) {
	// serial: t.Setenv points the registry and PATH at fixtures
	pid, ps := os.Getpid(), t.TempDir()
	t.Setenv("PATH", ps+":"+os.Getenv("PATH"))
	t.Setenv("X_REGISTRY_WAIT", "1ms")
	for _, c := range []struct {
		name, ps string
		age      time.Duration
		isKnown  bool
	}{
		{"old, its pid another program's", "echo /usr/libexec/other", time.Hour, true},
		{"old, its pid a claude's", "echo claude", time.Hour, false},
		{"old, its pid a background claude's", "echo claude bg-spare", time.Hour, false},
		{"old, its pid a claude's titled with a path", "echo 'claude --add-dir /Users/d/x'", time.Hour, false},
		{"old, its pid the desktop app's", "echo /Applications/Claude.app/Contents/Helpers/chrome-native-host", time.Hour, true},
		{"old, its pid the desktop app's own", "echo /Applications/Claude.app/Contents/MacOS/Claude", time.Hour, true},
		{"old, its pid the desktop app's helper", "echo '/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper (Renderer)'", time.Hour, true},
		{"old, its pid a claude's by its versioned path", "echo /Users/d/.local/share/claude/versions/2.1.358", time.Hour, false},
		{"old, its pid a tool's that names a claude folder", `case "$*" in *comm=*) echo bun ;; *) echo bun /Users/d/claude/x.ts ;; esac`, time.Hour, true},
		{"old, ps gives no answer", "exit 1", time.Hour, false},
		{"fresh, its pid another program's", "echo /usr/libexec/other", 10 * time.Second, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			file := fmt.Sprintf("%d.json", pid)
			registryWorld(t, "", map[string]string{file: `{"sessionId":"dead`})
			at := time.Now().Add(-c.age)
			if err := os.Chtimes(filepath.Join(os.Getenv("X_SESSIONS"), file), at, at); err != nil {
				t.Fatal(err)
			}
			write(t, filepath.Join(ps, "ps"), "#!/bin/sh\n"+c.ps+"\n")
			if err := os.Chmod(filepath.Join(ps, "ps"), 0o755); err != nil {
				t.Fatal(err)
			}
			if _, isKnown := registeredSession("another"); isKnown != c.isKnown {
				t.Errorf("another session is known %v, want %v", isKnown, c.isKnown)
			}
		})
	}
}
