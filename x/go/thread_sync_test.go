package main

import (
	"cmp"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// a sixth sense named for its chunk: its title only spells the role name for FRM-1, the way a summon's -n or an earlier
// rename leaves it
const namedSixthSense = `{"sessionId":"s1","role":"sixth-sense","lane":"drag","laneKind":"quick","ticket":"FRM-1","area":"herdr","title":"⚡ 🔎 herdr | FRM-1"}`

func setEnvs(t *testing.T, env []string) {
	t.Helper()
	for _, pair := range env {
		key, value, _ := strings.Cut(pair, "=")
		t.Setenv(key, value)
	}
}

func TestLandingDropsTheTicketFromEveryPlaceAndFollowsABusyThread(t *testing.T) {
	// serial: clearThreadTicket reads its stores and clis from the env
	w := renameFixture(t, `{"v":1,"threads":[`+namedSixthSense+`]}`, false, false, 1000)
	follow := filepath.Join(t.TempDir(), "follow.log")
	setEnvs(t, append(w.env, "X_TEST=1", "X_RENAME_FOLLOW="+follow))

	detail, err := clearThreadTicket("FRM-1")

	written, _ := readThreadStore(w.store)
	tabs, _ := os.ReadFile(w.tabs)
	followed, _ := os.ReadFile(follow)
	if err != nil || len(written.Threads) != 1 || written.Threads[0].Title != "" || written.Threads[0].Display != "⚡ 🔎 herdr" {
		t.Fatalf("detail %q, err %v, records %+v: want the role-name title gone with the ticket, the display the scope's own", detail, err, written.Threads)
	}
	if !strings.Contains(string(tabs), `"name":"⚡ 🔎 herdr"`) {
		t.Errorf("herdr-app was told %q, want the tab renamed at once", tabs)
	}
	if string(followed) != "thread sync s1\n" || !strings.Contains(detail, "x thread sync s1") {
		t.Errorf("followed %q, detail %q: want the busy thread's cc name followed in the background", followed, detail)
	}
}

func TestLandingKeepsATitleDimaTyped(t *testing.T) {
	for _, title := range []string{"the drag reviewer", "⚡ 🔎 herdr | drag"} {
		t.Run(title, func(t *testing.T) {
			// serial: clearThreadTicket reads its stores and clis from the env
			typed := strings.Replace(namedSixthSense, `"⚡ 🔎 herdr | FRM-1"`, `"`+title+`"`, 1)
			w := renameFixture(t, `{"v":1,"threads":[`+typed+`]}`, false, false, 0)
			setEnvs(t, append(w.env, "X_TEST=1"))

			if _, err := clearThreadTicket("FRM-1"); err != nil {
				t.Fatal(err)
			}

			written, _ := readThreadStore(w.store)
			if len(written.Threads) != 1 || written.Threads[0].Title != title {
				t.Errorf("records %+v, want his own title kept", written.Threads)
			}
		})
	}
}

func TestAFollowStartsOnlyForAPlaceThatDidNotTakeTheName(t *testing.T) {
	// serial: followRename logs to the env's X_RENAME_FOLLOW
	follow := filepath.Join(t.TempDir(), "follow.log")
	t.Setenv("X_TEST", "1")
	t.Setenv("X_RENAME_FOLLOW", follow)
	taken := ordered{{"place", "herdr tab"}, {"renamed", true}}
	absent := ordered{{"place", "herdr tab"}, {"renamed", false}, {"isAbsent", true}}
	pending := ordered{{"session", "s2"}, {"renamed", false}, {"pending", true}}

	if behind := followUntaken("s1", []ordered{taken, absent}); behind != 0 {
		t.Errorf("%d behind, want none for a taken and an absent place", behind)
	}
	if behind := followUntaken("s2", []ordered{taken, pending}); behind != 1 {
		t.Errorf("%d behind, want the pending cc name", behind)
	}

	if followed, _ := os.ReadFile(follow); string(followed) != "thread sync s2\n" {
		t.Errorf("followed %q, want only s2", followed)
	}
}

// a herdr that did not answer one call may well hold the thread, so a follow starts and the name lands once it answers; a machine
// with no herdr holds none, and starts none
func TestARenameWaitsForAHerdrThatDidNotAnswer(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, verb string
		hasNone    bool
	}{
		{"hc ls is silent", "ls", false},
		{"hc get is silent", "get", false},
		{"no hc on this machine", "", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 0)
			follow := filepath.Join(t.TempDir(), "follow.log")
			// two calls of a rename ask herdr, the tab's and the name's: both silent, and a try of the sync after them; the caller never waits
			// on a silent herdr, the follow does
			env := append(w.env, "X_RENAME_FOLLOW="+follow, "SILENT_VERB="+c.verb, "SILENT=3", "X_RENAME_WAIT=5", "X_SYNC_WAIT=5")
			if c.hasNone {
				env = append(env, "X_HC=/nowhere/hc")
			}

			renamed := xIn(t, t.TempDir(), asCaller(t, env, "coordinator"), "thread", "rename", "s1", "a new name")
			started, early := readOr(follow, ""), readOr(w.hcLog, "")
			synced := xIn(t, t.TempDir(), asCaller(t, env, "coordinator"), "thread", "sync", "s1")

			if want := map[bool]string{false: "thread sync s1\n", true: ""}[c.hasNone]; started != want || early != "" {
				t.Fatalf("follow log %q, want %q, hc told %q\n%s", started, want, early, renamed.stdout)
			}
			if sent := readOr(w.hcLog, ""); !c.hasNone && (synced.code != 0 || !strings.Contains(sent, "send t9 /rename a new name\n") || !strings.Contains(readOr(w.tabs, ""), `"name":"a new name"`)) {
				t.Errorf("exit %d, hc told %q: want the tab and the name once herdr answered\n%s", synced.code, sent, synced.stdout)
			}
		})
	}
}

// herdr-app silent is asked again like hc, and a call that never ends is cut, so neither leaves a name behind nor holds the sync
func TestASyncOutlivesASilentWindowAndAHangingCall(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, cli, bin, verb, first string }{
		{"herdr-app is silent", "X_HERDR_APP", "herdr-app", "", "exit 1"},
		{"herdr-app hangs", "X_HERDR_APP", "herdr-app", "", "sleep 30"},
		{"hc hangs", "X_HC", "hc", "", "sleep 30"},
		{"hc hangs as it makes the tab", "X_HC", "hc", "label", "sleep 30"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, c.verb == "label", 0)
			real := filepath.Join(filepath.Dir(w.tabs), c.bin)
			late := filepath.Join(t.TempDir(), "late")
			write(t, late, `#!/bin/sh
case "$1" in `+cmp.Or(c.verb, "*")+`) ;; *) exec "`+real+`" "$@" ;; esac
n=$(cat "$0.n" 2>/dev/null || echo 0); echo $((n+1)) > "$0.n"
[ "$n" -lt 2 ] && `+c.first+`
exec "`+real+`" "$@"
`)
			if err := os.Chmod(late, 0o755); err != nil {
				t.Fatal(err)
			}
			start := time.Now()

			got := xIn(t, t.TempDir(), append(asCaller(t, w.env, "coordinator"), c.cli+"="+late, "X_HERDR_DEADLINE=1", "X_SYNC_WAIT=20"), "thread", "sync", "s1")

			sent, tabs := readOr(w.hcLog, ""), readOr(w.tabs, "")
			if took := time.Since(start); got.code != 0 || took > 15*time.Second || !strings.Contains(sent, "send t9 /rename ") || !strings.Contains(tabs, `"name":"⚡ ⭐ starry | chores"`) {
				t.Errorf("exit %d in %s, hc told %q, herdr-app %q: want both names once herdr answered\n%s", got.code, took, sent, tabs, got.stdout)
			}
		})
	}
}

// a screen that never reads is a silent herdr, no draft of his: a sync that took it for one asked as long as the thread lived
func TestASyncEndsOnAScreenThatNeverReads(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 0)
	start := time.Now()

	got := xIn(t, t.TempDir(), append(asCaller(t, w.env, "coordinator"), "SILENT_VERB=read", "SILENT=1000", "X_HERDR_SILENCE=0.3", "X_SYNC_WAIT=20"), "thread", "sync", "s1")

	if took := time.Since(start); got.code != 1 || took > 10*time.Second || readOr(w.hcLog, "") != "" {
		t.Errorf("exit %d after %s, hc told %q: want it to end once herdr stayed silent, with nothing sent\n%s", got.code, took, readOr(w.hcLog, ""), got.stdout)
	}
}

// a follow that waited out a long turn asks again when herdr then misses one call: the silence is counted from its own start
func TestASyncOutlivesASilenceAfterALongTurn(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 1000)

	got := xIn(t, t.TempDir(), append(asCaller(t, w.env, "coordinator"), "BUSY_UNTIL_SILENT=1", "SILENT_VERB=ls", "SILENT_AFTER=6", "SILENT=1", "X_HERDR_SILENCE=0.3", "X_SYNC_WAIT=20"), "thread", "sync", "s1")

	if sent := readOr(w.hcLog, ""); got.code != 0 || !strings.Contains(sent, "send t9 /rename ") {
		t.Errorf("exit %d, hc told %q: want the name once herdr answered again\n%s", got.code, sent, got.stdout)
	}
}

func TestThreadSyncGivesTheLivePlacesTheRecordsName(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 2)

	got := xIn(t, t.TempDir(), asCaller(t, w.env, "coordinator"), "thread", "sync", "s1")

	sent, _ := os.ReadFile(w.hcLog)
	tabs, _ := os.ReadFile(w.tabs)
	if got.code != 0 || string(sent) != "send t9 /rename ⚡ ⭐ starry | chores\n" {
		t.Errorf("exit %d, hc was told %q: want the record's name sent once the thread idled:\n%s", got.code, sent, got.stdout)
	}
	if !strings.Contains(string(tabs), `"name":"⚡ ⭐ starry | chores"`) {
		t.Errorf("herdr-app was told %q, want the tab on the record's name", tabs)
	}
}

func TestThreadSyncNeverAsksABusyThreadToEndItsTurn(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 1000)

	got := xIn(t, t.TempDir(), append(asCaller(t, w.env, "codie"), "X_SYNC_WAIT=0.3"), "thread", "sync", "s1")

	if sent, _ := os.ReadFile(w.hcLog); got.code != 1 || len(sent) > 0 {
		t.Errorf("exit %d, hc was told %q: want a quiet wait that fails once past it, no nudge and no send", got.code, sent)
	}
}

// FRM-783 exit 6, 16:54: herdr reads «working» for as long as a background shell runs, so a codie that ended turn after
// turn kept its old name; cc's own registry says `shell` once the turn is over
func TestThreadSyncRenamesAThreadWhoseTurnEndedWithAShellRunning(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ status, herdr, wantSent string }{
		{"shell", "working", "send t9 /rename ⚡ ⭐ starry | chores\n"},
		{"shell", "blocked", ""},
		{"busy", "working", ""},
	} {
		t.Run(c.status+", herdr reads "+c.herdr, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 1000)
			sessions := t.TempDir()
			write(t, filepath.Join(sessions, "s1.json"), fmt.Sprintf(`{"sessionId":"s1","pid":%d,"status":%q}`, os.Getpid(), c.status))

			xIn(t, t.TempDir(), append(asCaller(t, w.env, "codie"), "BUSY_STATE="+c.herdr, "X_SESSIONS="+sessions, "X_SYNC_WAIT=0.3"), "thread", "sync", "s1")

			if sent, _ := os.ReadFile(w.hcLog); string(sent) != c.wantSent {
				t.Errorf("hc was told %q, want %q", sent, c.wantSent)
			}
		})
	}
}

// the lock file a sync holds sits beside the store, one per session: four were left untracked in frame's shelf (24 Nov)
func TestThreadSyncRemovesItsLockFileWhenDone(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		busy int
		env  []string
		code int
	}{
		{"a sync that took", 2, nil, 0},
		{"a sync that failed past its wait", 1000, []string{"X_SYNC_WAIT=0.3"}, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, c.busy)

			got := xIn(t, t.TempDir(), append(asCaller(t, w.env, "coordinator"), c.env...), "thread", "sync", "s1")

			if lock := w.store + ".s1.sync"; got.code != c.code || exists(lock) {
				t.Errorf("exit %d, %s there: %v, want exit %d and the lock file gone:\n%s", got.code, filepath.Base(lock), exists(lock), c.code, got.stdout)
			}
		})
	}
}

func TestThreadSyncLeavesAnotherSyncsLockAlone(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 2)
	lock := w.store + ".s1.sync"
	holder, err := os.OpenFile(lock, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		t.Fatal(err)
	}
	defer holder.Close()
	if err := syscall.Flock(int(holder.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		t.Fatal(err)
	}

	got := xIn(t, t.TempDir(), asCaller(t, w.env, "coordinator"), "thread", "sync", "s1")

	if sent, _ := os.ReadFile(w.hcLog); !strings.Contains(got.stdout, "another sync holds it") || !exists(lock) || len(sent) > 0 {
		t.Errorf("lock there: %v, hc was told %q: want the second sync to follow the first, send nothing and leave its lock file:\n%s", exists(lock), sent, got.stdout)
	}
}

func TestThreadSyncRefusesASessionWithNoRecord(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 0)

	got := xIn(t, t.TempDir(), w.env, "thread", "sync", "s9")

	if sent, _ := os.ReadFile(w.hcLog); got.code != 1 || len(sent) > 0 {
		t.Errorf("exit %d, hc was told %q: want a refusal before any send", got.code, sent)
	}
}

func TestARenameWaitReadsTheNameAgainBeforeEachTry(t *testing.T) {
	// serial: renameThread reads its clis from the env
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 1)
	setEnvs(t, append(w.env, "X_TEST=1"))
	names := []string{"⚡ ⭐ starry | FRM-1", "⚡ ⭐ starry | FRM-2"}

	row := renameThread("s1", func() string {
		name := names[0]
		if len(names) > 1 {
			names = names[1:]
		}
		return name
	}, time.Second, time.Minute, 0, renamePoll())

	if sent, _ := os.ReadFile(w.hcLog); !placeTook(row) || string(sent) != "send t9 /rename ⚡ ⭐ starry | FRM-2\n" {
		t.Errorf("row %v, hc was told %q: want the name read again after the busy try", row, sent)
	}
}

// FRM-783: a turn may run for hours, so a sync has no deadline; while cc's file says busy it reads that file alone, and
// it ends with the thread
func TestThreadSyncWaitsOutATurnOnCcsOwnFile(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, then, wantSent string }{
		{"the turn ends", `{"sessionId":"s1","pid":%d,"status":"idle"}`, "send t9 /rename ⚡ ⭐ starry | chores\n"},
		{"the thread ends", `{"sessionId":"gone","pid":%d}`, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 2)
			sessions := t.TempDir()
			file := filepath.Join(sessions, "s1.json")
			write(t, file, fmt.Sprintf(`{"sessionId":"s1","pid":%d,"status":"busy"}`, os.Getpid()))
			gets := filepath.Join(filepath.Dir(w.hcLog), "gets")
			asked := func() string { raw, _ := os.ReadFile(gets); return strings.TrimSpace(string(raw)) }
			tries := make(chan string, 1)
			go func() {
				for asked() != "2" {
					time.Sleep(5 * time.Millisecond)
				}
				time.Sleep(15 * 20 * time.Millisecond) // three slow polls of a sync under X_TEST
				tries <- asked()
				_ = os.WriteFile(file+".new", fmt.Appendf(nil, c.then, os.Getpid()), 0o644)
				_ = os.Rename(file+".new", file)
			}()

			xIn(t, t.TempDir(), append(asCaller(t, w.env, "codie"), "X_SESSIONS="+sessions), "thread", "sync", "s1")

			if sent, _ := os.ReadFile(w.hcLog); string(sent) != c.wantSent {
				t.Errorf("hc was told %q, want %q", sent, c.wantSent)
			}
			if n := <-tries; n != "2" {
				t.Errorf("herdr was asked %s times while the turn ran, want 2: the tab's lookup and the one try", n)
			}
		})
	}
}

func TestARenameToTheRecordsOwnNamePinsNoTitle(t *testing.T) {
	t.Parallel()
	w := renameFixture(t, `{"v":1,"threads":[`+quickCodie+`]}`, false, false, 0)

	got := xIn(t, t.TempDir(), asCaller(t, w.env, "coordinator"), "thread", "rename", "s1", "⚡ ⭐ starry | chores")

	written, _ := readThreadStore(w.store)
	if got.code != 0 || len(written.Threads) != 1 || written.Threads[0].Title != "" {
		t.Errorf("exit %d, records %+v: want no title pinned, so a later chunk redraws the name:\n%s", got.code, written.Threads, got.stdout)
	}
}

// FRM-784 exit 6: a lane plan stepped past its last ticket, so the member's record, tab and cc name take the next one
func TestThreadSyncTicketMovesTheRecordAndItsNames(t *testing.T) {
	t.Parallel()
	const member = `{"sessionId":"s1","role":"codie","lane":"mods-lane-9","laneKind":"quick","ticket":"FRM-1","area":"mods","what":"the old chunk","dispatchedBy":"clio-main","dispatchedAt":7`
	for _, c := range []struct{ name, record, wantTitle, wantName string }{
		{"a title that only spells its role name goes", member + `,"title":"⚡ 🔧 mods | FRM-1"}`, "", "⚡ 🔧 cli | FRM-2"},
		{"a title dima typed stays", member + `,"title":"the drag coder"}`, "the drag coder", "the drag coder"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, `{"v":1,"threads":[`+c.record+`]}`, false, false, 0)
			server := newFakeLinear(t, func(gqlCall) string {
				return `{"data":{"issue":{"title":"cli: the next chunk","project":{"name":"mods"}}}}`
			})
			env := append(asCaller(t, w.env, "tilde"), "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL)

			got := xIn(t, t.TempDir(), env, "thread", "sync", "s1", "--ticket", "FRM-2", "--dispatched-at", "7")

			written, _ := readThreadStore(w.store)
			if got.code != 0 || len(written.Threads) != 1 {
				t.Fatalf("exit %d, records %+v:\n%s", got.code, written.Threads, got.stdout)
			}
			r := written.Threads[0]
			if r.Ticket != "FRM-2" || r.What != "the next chunk" || r.Title != c.wantTitle || r.Display != c.wantName || r.Lane != "mods-lane-9" || r.DispatchedAt != 7 {
				t.Errorf("record %+v, want FRM-2 and its words, the lane and the dispatch's time as they were", r)
			}
			if tabs, _ := os.ReadFile(w.tabs); !strings.Contains(string(tabs), `"name":"`+c.wantName+`"`) {
				t.Errorf("herdr-app was told %q, want the tab on %q", tabs, c.wantName)
			}
		})
	}
}

func TestThreadSyncTicketRefusesBeforeAnyWrite(t *testing.T) {
	t.Parallel()
	const record = `{"v":1,"threads":[` + quickCodie + `]}`
	for _, c := range []struct{ name, caller, sid, ticket, at, answer string }{
		{"a member's own call", "codie", "s1", "FRM-2", "0", `{"data":{"issue":{"title":"cli: next"}}}`},
		{"a session with no record", "coordinator", "s9", "FRM-2", "0", `{"data":{"issue":{"title":"cli: next"}}}`},
		{"a record a newer dispatch wrote", "coordinator", "s1", "FRM-2", "5", `{"data":{"issue":{"title":"cli: next"}}}`},
		{"a ticket that is none", "coordinator", "s1", "next", "0", `{"data":{"issue":{"title":"cli: next"}}}`},
		{"a ticket linear does not hold", "coordinator", "s1", "FRM-2", "0", `{"data":{"issue":null}}`},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := renameFixture(t, record, false, false, 0)
			server := newFakeLinear(t, func(gqlCall) string { return c.answer })
			env := append(asCaller(t, w.env, c.caller), "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL)

			got := xIn(t, t.TempDir(), env, "thread", "sync", c.sid, "--ticket", c.ticket, "--dispatched-at", c.at)

			held, _ := os.ReadFile(w.store)
			if tabs, _ := os.ReadFile(w.tabs); got.code == 0 || string(held) != record || len(tabs) > 0 {
				t.Errorf("exit %d, store %s, tab told %q: want a refusal and nothing moved:\n%s", got.code, held, tabs, got.stdout)
			}
		})
	}
}
