package main

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

// dima's list in a folder of its own; his 💨 as the fleet's state file says it
type updatesWorld struct {
	t            *testing.T
	state, fleet string
	env          []string
}

func newUpdatesWorld(t *testing.T) updatesWorld {
	t.Helper()
	w := updatesWorld{t: t, state: t.TempDir(), fleet: t.TempDir()}
	w.env = []string{"X_STATE=" + w.state, "X_HERDR_STATE=" + w.fleet}
	w.away(true)
	return w
}

func (w updatesWorld) away(isOn bool) {
	write(w.t, filepath.Join(w.fleet, "fleet.json"), fmt.Sprintf(`{"v":1,"afk":{"on":%t,"by":"clock"}}`, isOn))
}

func (w updatesWorld) list() string { return filepath.Join(w.state, "operator-updates.jsonl") }

// run calls the verb as one session
func (w updatesWorld) run(session string, args ...string) ran {
	w.t.Helper()
	return xIn(w.t, w.state, append(slices.Clone(w.env), "CLAUDE_CODE_SESSION_ID="+session), append([]string{"operator-updates"}, args...)...)
}

// lines is what a print holds, `<n> <its lines, joined>` each, a needing one with a bang
func (w updatesWorld) lines(session string, args ...string) (lines []string, got ran) {
	w.t.Helper()
	got = w.run(session, args...)
	if got.code != 0 {
		w.t.Fatalf("%q: exit %d\n%s%s", args, got.code, got.stdout, got.stderr)
	}
	rows, _ := got.data["rows"].([]any)
	for _, one := range rows {
		row := one.(map[string]any)
		words := []string{}
		for _, word := range row["lines"].([]any) {
			words = append(words, word.(string))
		}
		line := fmt.Sprint(row["n"], " ", strings.Join(words, " + "))
		if row["needsHim"] == true {
			line += "!"
		}
		lines = append(lines, line)
	}
	return lines, got
}

func wantLines(t *testing.T, what string, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Errorf("%s\n got %q\nwant %q", what, got, want)
	}
}

// FRM-786 exit 31: every session prints the same first five until he saw them, and what came since a print stays unseen
func TestUpdatesComeUntilHeSawThem(t *testing.T) {
	t.Parallel()
	w := newUpdatesWorld(t)
	for i := range 12 {
		args := []string{"add", fmt.Sprint("line ", i+1), "--ticket", fmt.Sprint("FRM-", i+1)}
		switch i + 1 {
		case 4, 6, 10:
			args = append(args, "--needs-him")
		case 1, 5, 9:
			args = append(args, "--notice")
		case 12:
			args = append(args, "--first")
		}
		if got := w.run("writer", args...); got.code != 0 {
			t.Fatalf("exit %d\n%s", got.code, got.stdout)
		}
	}
	w.away(false)
	w.run("writer", "add", "a small one, here")
	w.run("writer", "add", "needs him, here", "--needs-him")
	w.away(true)
	first := []string{"4 line 4!", "6 line 6!", "12 line 12", "2 line 2", "3 line 3"}
	for _, session := range []string{"a", "b"} {
		got, answer := w.lines(session)
		wantLines(t, "the first print of "+session, got, first...)
		if answer.data["waiting"] != float64(7) || answer.data["toldWhileHere"] != float64(2) {
			t.Errorf("%v: want 7 waiting, 2 told while he was here", answer.data)
		}
	}
	second := []string{"10 line 10!", "7 line 7", "8 line 8", "11 line 11", "1 line 1"}
	for i, batch := range [][]string{second, {"5 line 5", "9 line 9"}, {"14 needs him, here!", "13 a small one, here"}, nil} {
		more, answer := w.lines("b", "--more")
		wantLines(t, "--more", more, batch...)
		if want := []float64{4, 2, 0, 0}[i]; answer.data["waiting"] != want {
			t.Errorf("batch %d: %v waiting, want %v", i+2, answer.data["waiting"], want)
		}
	}
	third, _ := w.lines("c")
	wantLines(t, "a third session", third, first...)
	third, _ = w.lines("c", "--more")
	wantLines(t, "its own --more", third, second...)

	if got := w.run("d", "seen", "4"); got.code != 1 || !strings.Contains(got.stdout, "never printed") {
		t.Errorf("seen by a session that printed nothing: exit %d\n%s", got.code, got.stdout)
	}
	w.run("writer", "add", "line 4, and more", "--ticket", "FRM-4")
	w.run("writer", "add", "a fifteenth", "--needs-him")
	if got := w.run("c", "seen", "4", "6", "12", "2", "3"); got.code != 0 {
		t.Fatalf("exit %d\n%s", got.code, got.stdout)
	}
	after, _ := w.lines("a")
	wantLines(t, "after seen", after, "10 line 10!", "15 a fifteenth!", "7 line 7", "8 line 8", "11 line 11")
	rest, _ := w.lines("a", "--more")
	wantLines(t, "news of a ticket he saw", rest, "4 line 4, and more", "1 line 1", "5 line 5", "9 line 9")
	// fresh news of a number this session was shown, seen or not, comes by its next --more
	w.run("a", "seen", "4")
	w.run("writer", "add", "line 4, once more", "--ticket", "FRM-4", "--needs-him")
	w.run("writer", "add", "line 1, louder", "--ticket", "FRM-1")
	rest, _ = w.lines("a", "--more")
	wantLines(t, "fresh news of old numbers", rest, "4 line 4, once more!", "1 line 1, louder + line 1")
	if got := w.run("writer", "add", "x", "--notice", "--needs-him"); got.code != 2 {
		t.Errorf("a notice that needs him: exit %d", got.code)
	}
}

// a notice joined by weightier news of its ticket goes up with it, and notices alone come seven at once
func TestUpdatesKindIsTheWeightiestOfAnEntry(t *testing.T) {
	t.Parallel()
	w := newUpdatesWorld(t)
	for i := range 8 {
		w.run("writer", "add", fmt.Sprint("n", i+1), "--notice", "--ticket", fmt.Sprint("FRM-", i+1))
	}
	got, answer := w.lines("a")
	wantLines(t, "notices alone", got, "1 n1", "2 n2", "3 n3", "4 n4", "5 n5", "6 n6", "7 n7")
	if rows, _ := answer.data["rows"].([]any); len(rows) == 0 || rows[0].(map[string]any)["notice"] != true {
		t.Errorf("a notice is not marked as one: %v", answer.data)
	}
	w.run("writer", "add", "more", "--ticket", "FRM-8")
	got, _ = w.lines("a")
	wantLines(t, "a small line on a notice", got, "8 more + n8", "1 n1", "2 n2", "3 n3", "4 n4")
}

func TestUpdatesToldWhileHeWasHereAreCounted(t *testing.T) {
	t.Parallel()
	w := newUpdatesWorld(t)
	w.run("writer", "add", "told away")
	w.away(false)
	w.run("writer", "add", "told here", "--needs-him")
	got, answer := w.lines("a")
	wantLines(t, "the first screen", got, "1 told away")
	if answer.data["toldWhileHere"] != float64(1) || !strings.Contains(answer.next, "--more") {
		t.Errorf("%v, next %q: the other one is counted, with the way to it", answer.data, answer.next)
	}
	got, _ = w.lines("a", "--more")
	wantLines(t, "--more", got, "2 told here!")
	if err := os.Remove(filepath.Join(w.fleet, "fleet.json")); err != nil {
		t.Fatal(err)
	}
	w.run("writer", "add", "his switch did not read")
	got, _ = w.lines("b")
	wantLines(t, "an unread switch", got, "1 told away", "3 his switch did not read")
}

func TestTwentyUpdatesAtOnce(t *testing.T) {
	t.Parallel()
	w := newUpdatesWorld(t)
	// a crash cut the last line
	write(t, w.list(), `{"kind":"added","id":"x","text":"ha`)
	var all sync.WaitGroup
	for i := range 20 {
		all.Go(func() { w.run("writer", "add", fmt.Sprint("line ", i)) })
	}
	all.Wait()
	events, err := readEvents(w.list())
	if err != nil || len(events) != 20 || strings.Count(read(t, w.list()), "\n") != 21 {
		t.Errorf("%d whole lines (%v):\n%s", len(events), err, read(t, w.list()))
	}
}

// FRM-786 exit 32: a landing and its close are one entry, and the list never fails the door
func TestALandingAndItsCloseAreOneUpdate(t *testing.T) {
	t.Parallel()
	w, lane := newUpdatesWorld(t), newLandWorld(t, `[]`)
	lane.env = append(append(lane.ciOnMain(t, `"status":"completed","conclusion":"failure"`), w.env...), "CLAUDE_CODE_SESSION_ID=lander", "X_DELIVERY_LEDGER="+ledgerOf(t, "lander"))
	if got := lane.land(t, "--apply", "--wait-ci", "--tell", "the search works", "--needs-him"); got.code != 1 || !strings.Contains(got.stdout, "ci is red") {
		t.Fatalf("exit %d, want ci's red after the landing\n%s", got.code, got.stdout)
	}
	// a close reads its lane's landing: never the real checkout's
	root, state := t.TempDir(), "In Progress"
	closeIt := func(more ...string) ran {
		server := newFakeLinear(t, func(call gqlCall) string {
			if strings.Contains(call.Query, "mutation") {
				return `{"data":{"issueUpdate":{"success":true}}}`
			}
			return `{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","title":"the ticket's title","priority":3,"state":{"name":"` + state + `"},"labels":{"nodes":[]},
				"team":{"id":"t-frm","states":{"nodes":[{"id":"s-done","name":"Done"}]}},"projectMilestone":null},"body":{"description":"no wish"}}}`
		})
		_, got := runLinear(t, server, append(slices.Clone(w.env), "X_FRAME_ROOT="+root), append([]string{"linear", "set", "FRM-1", "--state", "Done"}, more...)...)
		return ran{code: got.code, stdout: got.stdout, stderr: got.stderr}
	}
	if got := closeIt(); got.code != 0 || !strings.Contains(got.stderr, "--tell") {
		t.Fatalf("a close with no words: exit %d, stderr %q", got.code, got.stderr)
	}
	lines, _ := w.lines("a")
	wantLines(t, "a close with no words is told beside them", lines, "1 closed: the ticket's title + the search works!")
	state = "Done"
	closeIt("--tell", "\x1b[31mand its\x1b[0m ticket\nis closed")
	lines, _ = w.lines("a")
	wantLines(t, "one entry, the newest first", lines, "1 and its ticket is closed + closed: the ticket's title + the search works!")
	w.run("a", "seen", "1")
	closeIt("--tell", "and its ticket is closed")
	if lines, _ = w.lines("a"); len(lines) != 0 {
		t.Errorf("the same words again are no news: %q", lines)
	}
	state = "In Progress"
	closeIt("--tell", "and its ticket is closed")
	lines, _ = w.lines("a")
	wantLines(t, "opened and closed again, with the same words", lines, "1 and its ticket is closed")
	w.run("a", "seen", "1")
	if got := lane.land(t, "--apply"); got.data["decision"] != landedAlready {
		t.Fatalf("want it landed already: %s", got.stdout)
	}
	if lines, _ = w.lines("a"); len(lines) != 0 {
		t.Errorf("landed already, with no words: %q", lines)
	}
	lane.land(t, "--apply", "--tell", "a second door")
	lines, _ = w.lines("a")
	wantLines(t, "landed already, with new words", lines, "1 a second door")

	if got := closeIt("--as", "dima", "--tell", "his own"); got.code != 0 || strings.Contains(read(t, w.list()), "his own") {
		t.Errorf("his own close is no news to him: exit %d", got.code)
	}
	if got := closeIt("--state", "Todo", "--tell", "x"); got.code != 2 {
		t.Errorf("--tell with no close: exit %d", got.code)
	}
}

func TestLaneLandedTellsHim(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	w.done(t)
	_, got := w.landed(t, "--apply", "--tell", "the lane is over")
	if got.code != 0 || !strings.Contains(read(t, filepath.Join(w.state, "operator-updates.jsonl")), `"text":"the lane is over","source":"landed"`) {
		t.Errorf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
}

// FRM-786 exit 33: what no door told is found once, a source that is silent is named, and its time is looked at again
func TestTheCheckFindsWhatNoDoorTold(t *testing.T) {
	t.Parallel()
	w, lane := newUpdatesWorld(t), newLandWorld(t, `[]`)
	// the list cannot be written at the landing, and he is here
	w.away(false)
	if err := os.Mkdir(w.list(), 0o755); err != nil {
		t.Fatal(err)
	}
	lane.env = append(append(lane.env, w.env...), "CLAUDE_CODE_SESSION_ID=lander", "X_DELIVERY_LEDGER="+ledgerOf(t, "lander"))
	if got := lane.land(t, "--apply", "--tell", "told into the void"); got.code != 0 || !strings.Contains(got.stderr, "warning: it stands") {
		t.Fatalf("exit %d, want the landing whole and a warning\n%s%s", got.code, got.stdout, got.stderr)
	}
	if err := os.Remove(w.list()); err != nil {
		t.Fatal(err)
	}
	// a close a door told half an hour after it, and he saw it
	told := updateEvent{Kind: "added", ID: "told", At: time.Now().Add(-8 * time.Minute).UnixMilli(), Ticket: "FRM-5", Text: "told", Source: "close"}
	// one told two days ago and seen, then opened and closed again by hand
	older := updateEvent{Kind: "added", ID: "older", At: time.Now().Add(-48 * time.Hour).UnixMilli(), Ticket: "FRM-9", Text: "older", Source: "close"}
	if err := appendEvents(w.list(), told, older, updateEvent{Kind: "seen", Entries: []shownUpdate{{1, []string{"told"}}, {2, []string{"older"}}}}); err != nil {
		t.Fatal(err)
	}

	bin, ago := t.TempDir(), func(d time.Duration) string { return time.Now().Add(-d).UTC().Format(time.RFC3339) }
	pull := `{"number":7,"title":"a page","headRefName":"codie/BYT-7-page","mergedAt":"` + ago(time.Hour) + `","mergeCommit":{"oid":"abc"}}`
	write(t, filepath.Join(bin, "gh"), "#!/bin/sh\n[ -e "+bin+"/silent ] && { case \"$*\" in *bytes*) exec sleep 20 ;; esac; echo 'gh: no route' >&2; exit 1; }\ncase \"$*\" in *dvakatsiienko/bytes*) echo '["+pull+"]' ;; *) echo '[]' ;; esac\n")
	if err := os.Chmod(filepath.Join(bin, "gh"), 0o755); err != nil {
		t.Fatal(err)
	}
	server := newFakeLinear(t, func(call gqlCall) string {
		if call.Variables["after"] == nil {
			return `{"data":{"issues":{"nodes":[{"identifier":"FRM-1","title":"by hand","completedAt":"` + ago(30*time.Minute) + `"},{"identifier":"FRM-5","title":"told","completedAt":"` + ago(40*time.Minute) + `"}],"pageInfo":{"hasNextPage":true,"endCursor":"c1"}}}}`
		}
		return `{"data":{"issues":{"nodes":[{"identifier":"FRM-9","title":"given up","canceledAt":"` + ago(20*time.Minute) + `"}],"pageInfo":{"hasNextPage":false}}}}`
	})
	w.env = append(w.env, "PATH="+bin+":"+os.Getenv("PATH"), "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL, "X_GITHUB_LIMIT=700ms")

	write(t, filepath.Join(bin, "silent"), "")
	lines, got := w.lines("a", "--check")
	firstFrom := got.data["checkedSince"]
	time.Sleep(1100 * time.Millisecond)
	wantLines(t, "github silent", lines, "3 told into the void + closed: by hand", "2 closed: given up")
	if unread := fmt.Sprint(got.data["unread"]); !strings.Contains(unread, "github frame: gh: no route") || !strings.Contains(unread, "github bytes: no answer in 700ms") || got.data["found"] != float64(3) {
		t.Errorf("%v", got.data)
	}
	if err := os.Remove(filepath.Join(bin, "silent")); err != nil {
		t.Fatal(err)
	}
	lines, got = w.lines("a", "--check")
	wantLines(t, "github answers", lines, "4 landed: a page", "3 told into the void + closed: by hand", "2 closed: given up")
	if got.data["checkedSince"] != firstFrom {
		t.Errorf("the first checks look from %v, then %v: news slides out between them", firstFrom, got.data["checkedSince"])
	}
	if since, _ := sinceTime(got.data["checkedSince"].(string), time.Now()); time.Since(since) < 23*time.Hour {
		t.Errorf("a check that missed a source moved the start on: %v", got.data["checkedSince"])
	}
	if rows := got.data["rows"].([]any); rows[0].(map[string]any)["foundByCheck"] != true || got.data["found"] != float64(1) {
		t.Errorf("%v", got.data)
	}
	if _, got = w.lines("a", "--check"); got.data["found"] != float64(0) {
		t.Errorf("a second check adds %v", got.data["found"])
	}
	if since, _ := sinceTime(got.data["checkedSince"].(string), time.Now()); time.Since(since) > time.Hour {
		t.Errorf("a whole check moves the start on: %v", got.data["checkedSince"])
	}
}

// a landing whose call died before it told the list is still found, once github holds it and no sooner
func TestTheCheckFindsALandingThatWasCutShort(t *testing.T) {
	t.Parallel()
	w, lane := newUpdatesWorld(t), newLandWorld(t, `[]`)
	lane.env = append(lane.env, w.env...)
	gitT(t, lane.main, "config", "--unset-all", "url."+lane.origin+".pushInsteadOf")
	gitT(t, lane.main, "config", "url."+lane.origin+"-gone.pushInsteadOf", "https://github.com/o/r.git")
	if got := lane.land(t, "--apply", "--tell", "it works", "--needs-him"); got.code != 1 || !strings.Contains(got.stdout, "on main here") {
		t.Fatalf("exit %d, want a push that failed\n%s", got.code, got.stdout)
	}
	if held := read(t, filepath.Join(w.state, "landings", "landings.jsonl")); !strings.Contains(held, `"branch":"`) {
		t.Errorf("the record names no branch, so a later landing of it says nothing of this one: %s", held)
	}
	server := newFakeLinear(t, func(gqlCall) string {
		return `{"data":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}`
	})
	bin := t.TempDir()
	write(t, filepath.Join(bin, "gh"), "#!/bin/sh\necho '[]'\n")
	if err := os.Chmod(filepath.Join(bin, "gh"), 0o755); err != nil {
		t.Fatal(err)
	}
	w.env = append(w.env, "PATH="+bin+":"+os.Getenv("PATH"), "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL)
	lines, _ := w.lines("a", "--check")
	wantLines(t, "on main here alone", lines)
	gitT(t, lane.main, "push", "-q", lane.origin, "main")
	gitT(t, lane.main, "fetch", "-q", "origin", "main")
	for range 2 {
		lines, _ = w.lines("a", "--check")
		wantLines(t, "github holds it", lines, "1 it works!")
	}
}

// a landing that reached github on its own and was cut before it told is news beside a later one; one github refused went out with it
func TestTheCheckTellsALandingCutBeforeALaterOne(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		isPushed bool
		want     []string
	}{"it reached github": {true, []string{"A", "B"}}, "github refused it": {false, []string{"B"}}} {
		t.Run(name, func(t *testing.T) {
			lane := newLandWorld(t, `[]`)
			path, now := filepath.Join(t.TempDir(), "landings.jsonl"), time.Now().UnixMilli()
			first := gitT(t, lane.tree, "rev-parse", "HEAD~1")
			if c.isPushed {
				gitT(t, lane.main, "push", "-q", "origin", first+":main")
			}
			gitT(t, lane.main, "push", "-q", "origin", lane.tip+":main")
			record := func(text, sha string) string {
				return fmt.Sprintf(`{"kind":"added","at":%d,"text":%q,"source":"landing","sha":%q,"home":%q,"branch":%q}`, now, text, sha, lane.main, landed)
			}
			write(t, path, record("A", first)+"\n"+record("B", lane.tip)+"\n")

			found, err := landingsSince(path, time.UnixMilli(now-1000), nil)

			var texts []string
			for _, u := range found {
				texts = append(texts, u.Text)
			}
			if err != nil || !slices.Equal(texts, c.want) {
				t.Errorf("found %v, %v, want %v", texts, err, c.want)
			}
		})
	}
}

// a session that names a list by the tests' own variable would write into dima's
func TestTheListIsNamedByXStateAlone(t *testing.T) {
	t.Parallel()
	if err := updatesEnvRefusal(false, "/tmp/mine.jsonl"); err == nil || !strings.Contains(err.Error(), "X_OPERATOR_UPDATES") || !strings.Contains(err.Error(), "X_STATE") {
		t.Errorf("a real build: %v", err)
	}
	if updatesEnvRefusal(true, "/tmp/mine.jsonl") != nil || updatesEnvRefusal(false, "") != nil {
		t.Error("a test's own list, or none named, is refused")
	}
}

func TestAStoppedHolderCostsADoorNoMoreThanItsWait(t *testing.T) {
	t.Parallel()
	w := newUpdatesWorld(t)
	lock, err := os.Create(w.list() + ".lock")
	if err != nil {
		t.Fatal(err)
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		t.Fatal(err)
	}
	w.env = append(w.env, "X_UPDATES_LOCK_WAIT=100ms")
	if got := w.run("a", "add", "a line"); got.code != 1 || !strings.Contains(got.stdout, "its lock") {
		t.Errorf("exit %d\n%s", got.code, got.stdout)
	}
}

func TestNewsWithNoWords(t *testing.T) {
	t.Parallel()
	landing := updateEvent{Kind: "added", Source: "landing", Sha: "abc", Ticket: "FRM-1", Text: "codie/FRM-1-page", NoWords: true}
	laneEnd := updateEvent{Kind: "added", Source: "landed", Ticket: "FRM-1", Text: "a page", NoWords: true}
	for want, unseen := range map[string][]updateEvent{
		"landed: codie/FRM-1-page": {landing, laneEnd},
		"its lane is over: a page": {laneEnd},
	} {
		if words, noWords := (updateEntry{unseen: unseen}).words(); !noWords || !slices.Equal(words, []string{want}) {
			t.Errorf("%q, want %q", words, want)
		}
	}
	neededEnd := laneEnd
	neededEnd.NeedsHim = true
	if words, _ := (updateEntry{unseen: []updateEvent{landing, neededEnd}}).words(); len(words) != 2 {
		t.Errorf("%q: a lane's end that needs him is said", words)
	}
	titled, worded, other, needed := landing, landing, landing, landing
	titled.Text, other.Sha, needed.NeedsHim = "a page", "def", true
	worded.Text, worded.NoWords = "it works", false
	if !titled.isToldBy(landing) || worded.isToldBy(landing) || other.isToldBy(landing) || needed.isToldBy(landing) || !titled.isToldBy(needed) {
		t.Error("one landing is told once by its title; its words, or that it needs him, are always news")
	}
}

// what the doors' record says of landings asked for twice, and of a checkout that is gone
func TestTheRecordOfLandingsSaysEachOnce(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	commitOf := func(text string) string {
		gitT(t, dir, "commit", "-q", "--allow-empty", "-m", text)
		return gitT(t, dir, "rev-parse", "HEAD")
	}
	refused, fixed := commitOf("refused"), commitOf("fixed")
	gitT(t, dir, "update-ref", "refs/remotes/origin/main", fixed)
	ahead := commitOf("on main here alone")
	landing := func(sha, text string) updateEvent {
		return updateEvent{Kind: "landing", Source: "landing", At: 1, Sha: sha, Text: text, NoWords: text == "", Branch: "codie/FRM-1", Home: dir}
	}
	needing := func(u updateEvent) updateEvent { u.NeedsHim = true; return u }
	told := func(u updateEvent) updateEvent { u.Kind = "added"; return u }
	gone := landing(refused, "x")
	gone.Home = filepath.Join(dir, "gone")
	for _, c := range []struct {
		name          string
		records, told []updateEvent
		want          []string
		isUnread      bool
	}{
		{name: "a refused push, fixed and landed again", records: []updateEvent{landing(refused, "it works"), landing(fixed, "it works now")}, told: []updateEvent{told(landing(fixed, "it works now"))}},
		{name: "the second one gave no words", records: []updateEvent{landing(refused, "it works"), landing(fixed, "")}, told: []updateEvent{told(landing(fixed, ""))}, want: []string{"it works"}},
		{name: "the second one is on main here alone", records: []updateEvent{landing(fixed, "it works"), landing(ahead, "more")}, want: []string{"it works"}},
		{name: "one sha twice, the words in the first", records: []updateEvent{needing(landing(fixed, "it works")), landing(fixed, "")}, want: []string{"it works!"}},
		{name: "told by its title before the words came", records: []updateEvent{landing(fixed, "it works")}, told: []updateEvent{told(landing(fixed, ""))}, want: []string{"it works"}},
		{name: "told, and it needs him after all", records: []updateEvent{landing(fixed, "it works"), needing(landing(fixed, "it works"))}, told: []updateEvent{told(landing(fixed, "it works"))}, want: []string{"it works!"}},
		{name: "a checkout that is gone", records: []updateEvent{gone, landing(fixed, "it works")}, want: []string{"it works"}, isUnread: true},
		{name: "a commit git does not know", records: []updateEvent{landing(strings.Repeat("a", 40), "x")}, isUnread: true},
	} {
		path := filepath.Join(t.TempDir(), "landings.jsonl")
		if err := appendEvents(path, c.records...); err != nil {
			t.Fatal(err)
		}
		found, err := landingsSince(path, time.UnixMilli(0), c.told)
		var got []string
		for _, u := range found {
			if u.NeedsHim {
				u.Text += "!"
			}
			got = append(got, u.Text)
		}
		if !slices.Equal(got, c.want) || (err != nil) != c.isUnread {
			t.Errorf("%s: got %q (%v), want %q", c.name, got, err, c.want)
		}
	}
}
