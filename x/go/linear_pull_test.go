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

// a ticket whose text and stamp the test moves, as dima's or a peer's hand would; it takes a write the way linear does
type ticketWorld struct {
	*fakeLinear
	mu     sync.Mutex
	text   string
	stamps int
	// run once, right after the next write lands and before its read-back
	afterWrite func()
	// what linear answers the owner label lookup of a set, when a test cares
	onLabels func() string
}

func movingTicket(t *testing.T, text string) *ticketWorld {
	w := &ticketWorld{text: text}
	w.fakeLinear = newFakeLinear(t, func(call gqlCall) string {
		if strings.Contains(call.Query, "issueUpdate") {
			input, _ := call.Variables["input"].(map[string]any)
			w.move(fmt.Sprint(input["description"]))
			answer := fmt.Sprintf(`{"data":{"issueUpdate":{"success":true,"issue":{"updatedAt":%q}}}}`, w.stamp())
			if then := w.afterWrite; then != nil {
				w.afterWrite = nil
				then()
			}
			return answer
		}
		if strings.Contains(call.Query, "ownerLabels") && w.onLabels != nil {
			return w.onLabels()
		}
		w.mu.Lock()
		defer w.mu.Unlock()
		body, _ := json.Marshal(w.text)
		return fmt.Sprintf(`{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","description":%s,"updatedAt":%q}}}`, body, fmt.Sprintf("stamp-%d", w.stamps))
	})
	return w
}

func (w *ticketWorld) move(text string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.text = text
	w.stamps++
}

func (w *ticketWorld) stamp() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return fmt.Sprintf("stamp-%d", w.stamps)
}

func (w *ticketWorld) body() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.text
}

type pullWorld struct {
	*ticketWorld
	t          *testing.T
	state, dir string
}

func newPullWorld(t *testing.T, text string) pullWorld {
	return pullWorld{movingTicket(t, text), t, t.TempDir(), t.TempDir()}
}

func (w pullWorld) at(name string) string { return filepath.Join(w.dir, name) }
func (w pullWorld) cache() string {
	return filepath.Join(w.state, "linear", "bodies", "FRM-1.md")
}

// call runs x linear body FRM-1 and answers its envelope and exit
func (w pullWorld) call(argv ...string) (map[string]any, int) {
	w.t.Helper()
	envelope, got := runBody(w.t, w.fakeLinear, w.state, append([]string{"FRM-1"}, argv...)...)
	return envelope, got.code
}

func (w pullWorld) must(argv ...string) map[string]any {
	w.t.Helper()
	envelope, code := w.call(argv...)
	if code != 0 {
		w.t.Fatalf("x linear body FRM-1 %v: exit %d, %v", argv, code, envelope)
	}
	return envelope
}

// refused wants exit 1, nothing written to linear and the file's text as it was
func (w pullWorld) refused(file string, argv ...string) map[string]any {
	w.t.Helper()
	before, sent := read(w.t, file), len(mutations(w.fakeLinear))
	envelope, code := w.call(argv...)
	if code != 1 || len(mutations(w.fakeLinear)) != sent {
		w.t.Fatalf("x linear body FRM-1 %v: exit %d with %d writes, want 1 and none: %v", argv, code, len(mutations(w.fakeLinear))-sent, envelope)
	}
	if now := read(w.t, file); now != before {
		w.t.Fatalf("%s now holds %q, was %q", file, now, before)
	}
	return envelope
}

func TestASetIsJudgedByItsOwnFilesPull(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must("--to", w.at("a.md"))
	w.move("one\ndima's line")
	w.must("--to", w.at("b.md"))
	w.must()
	write(t, w.at("a.md"), "one, edited")

	next := fmt.Sprint(w.refused(w.at("a.md"), "--set", w.at("a.md"))["next"])

	theirs := w.at("a.md") + ".theirs"
	if !strings.Contains(next, "--to "+theirs) || !strings.Contains(next, "--set "+theirs) {
		t.Fatalf("next %q", next)
	}
	w.must("--to", theirs)
	write(t, theirs, read(t, theirs)+"\none's edit")
	w.must("--set", theirs)
	if w.body() != "one\ndima's line\none's edit" {
		t.Errorf("linear holds %q, want both texts", w.body())
	}
}

func TestAStampThatMovedWithNoTextIsNoMove(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must("--to", w.at("a.md"))
	write(t, w.at("a.md"), "one, edited")
	w.move("one")
	w.must("--set", w.at("a.md"))
	w.move("one, edited")
	write(t, w.at("a.md"), "one, edited twice")
	w.must("--set", w.at("a.md"))
}

func TestAScratchEditIsJudgedByThePullItWasWrittenAfter(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	scratch := w.at("scratch.md")
	write(t, scratch, "one, edited")
	past := time.Now().Add(-time.Minute)
	if err := os.Chtimes(scratch, past, past); err != nil {
		t.Fatal(err)
	}
	w.move("one\ndima's line")
	w.must()
	if next := fmt.Sprint(w.refused(scratch, "--set", scratch)["next"]); !strings.Contains(next, "--to "+scratch+".theirs") {
		t.Errorf("next %q", next)
	}
	// the same edit saved once more is young now, and still lacks his line
	write(t, scratch, "one, edited more")
	w.refused(scratch, "--set", scratch)
	write(t, scratch, "one\ndima's line\nand my edit")
	w.must("--set", scratch)
}

// a line of his the session dropped on purpose, on a text that held it, is no sign of an old edit later
func TestALineDroppedKnowinglyStopsNoLaterScratch(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one\nan old line")
	w.must()
	w.move("one\ndima's line")
	w.must()
	write(t, w.cache(), "one\nmine")
	w.must("--set", w.cache())
	for i, text := range []string{"one\nmine\nmore", "one\nmore"} {
		scratch := w.at(fmt.Sprint("scratch", i))
		write(t, scratch, text)
		w.must("--set", scratch)
	}
	write(t, w.at("stale"), "one\nan old line")
	w.refused(w.at("stale"), "--set", w.at("stale"))
}

// dima types between a set and its read-back: the next edit was made without his line
func TestALineTypedBeforeTheReadBackIsNotTheNewBase(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must("--to", w.at("a.md"))
	write(t, w.at("a.md"), "two")
	w.afterWrite = func() { w.move("two\ndima's line") }
	w.must("--set", w.at("a.md"))
	write(t, w.at("a.md"), "three")
	w.refused(w.at("a.md"), "--set", w.at("a.md"))
}

// ticket-sign.ts stamps the session's own pull alone: each way out on a signed ticket ends there, never at a `.theirs`
func TestEachWayOutOnASignedTicketEndsInTheOwnPull(t *testing.T) {
	t.Parallel()
	signed := "one\n\n## signed\n\n✍️ signed 2026-12-23 · body 00000000\n"
	for name, own := range map[string]bool{"the own pull": true, "a scratch file": false} {
		for how, again := range map[string]bool{"moved": true, "a line of the block lost": true, "not stamped": false} {
			t.Run(name+", "+how, func(t *testing.T) {
				t.Parallel()
				w := newPullWorld(t, signed)
				w.t = t
				w.must()
				file := w.at("scratch.md")
				if own {
					file = w.cache()
				}
				write(t, file, "an edit\n"+signed)
				switch how {
				case "moved":
					w.move("dima's line\n" + signed)
				case "a line of the block lost":
					write(t, file, "an edit\n\n## signed\n\n✏️ another line\n")
				}
				next := fmt.Sprint(w.refused(file, "--set", file)["next"])
				if strings.Contains(next, ".theirs") || !strings.HasSuffix(next, "ticket-sign.ts changed, then x linear body FRM-1 --set "+w.cache()) || strings.Contains(next, "trash") != (own && again) {
					t.Errorf("next %q", next)
				}
			})
		}
	}
}

func TestNoDoorWritesOverAnUnsetEdit(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		// the file that holds the edit, and the call that would write over it
		file func(w pullWorld) string
		argv func(w pullWorld) []string
	}{
		"a plain pull": {pullWorld.cache, func(pullWorld) []string { return nil }},
		"--to":         {func(w pullWorld) string { return w.at("a.md") }, func(w pullWorld) []string { return []string{"--to", w.at("a.md")} }},
		"--insert":     {pullWorld.cache, func(w pullWorld) []string { return []string{"--insert", w.at("block.md"), "--before", "one"} }},
	} {
		for how, spoil := range map[string]func(w pullWorld, record string){
			"its record whole": func(pullWorld, string) {},
			"no record":        func(w pullWorld, record string) { _ = os.Remove(record) },
			"a broken record":  func(w pullWorld, record string) { write(t, record, "{") },
		} {
			t.Run(name+", "+how, func(t *testing.T) {
				t.Parallel()
				w := newPullWorld(t, "one")
				w.t = t
				file := c.file(w)
				w.must("--to", file)
				write(t, file, "one\nmy unsaved line")
				write(t, w.at("block.md"), "added\n")
				spoil(w, filepath.Join(w.state, "linear", "pulls", textSum(realFile(file))+".json"))
				if said := fmt.Sprint(w.refused(file, c.argv(w)...)["error"]); !strings.Contains(said, file) {
					t.Errorf("error %q does not name the file", said)
				}
			})
		}
	}
}

func TestAFileXNeverPulledIsHeldAsAnEdit(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	write(t, w.at("notes.md"), "the caller's own notes")
	w.refused(w.at("notes.md"), "--to", w.at("notes.md"))
	write(t, w.at("empty.md"), "")
	w.must("--to", w.at("empty.md"))
}

func TestASetOfAnotherFileLeavesTheEditedPullAndNamesIt(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	w.must("--to", w.at("a.md"))
	write(t, w.cache(), "one\nmy unsaved line")
	write(t, w.at("a.md"), "one, edited")

	data, _ := w.must("--set", w.at("a.md"))["data"].(map[string]any)

	if read(t, w.cache()) != "one\nmy unsaved line" || !strings.Contains(fmt.Sprint(data["unsetEdits"]), "FRM-1.md") {
		t.Errorf("the pull holds %q, the answer %v", read(t, w.cache()), data)
	}
	// its own older base still judges it
	w.refused(w.cache(), "--set", w.cache())
}

func TestPullsOfOneFileAtOnceLeaveItsOwnRecord(t *testing.T) {
	// serial: t.Setenv moves the state dir for this process
	t.Setenv("X_STATE", t.TempDir())
	file := filepath.Join(t.TempDir(), "a.md")
	for range 20 {
		var all sync.WaitGroup
		for n := range 8 {
			all.Go(func() {
				if _, err := writePull(pull{ID: "FRM-1", File: file}, strings.Repeat(fmt.Sprint(n), 5000)); err != nil {
					t.Error(err)
				}
			})
		}
		all.Wait()
		if last, state := readPull(file); state != knownPull || last.holdsEdit([]byte(read(t, file))) {
			t.Fatal("the record left is another pull's")
		}
	}
}

// two sessions write their edits to one path: the record the first left says nothing of the text the second edited
func TestAnotherSessionsRecordNeverJudgesMyEdit(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	as := func(session string, argv ...string) int {
		_, got := runLinear(t, w.fakeLinear, []string{"X_STATE=" + w.state, "CLAUDE_CODE_SESSION_ID=" + session}, append([]string{"linear", "body", "FRM-1"}, argv...)...)
		return got.code
	}
	shared := w.at("body.md")
	if as("b") != 0 || as("a") != 0 {
		t.Fatal("the pulls failed")
	}
	write(t, shared, "one\na's line")
	if as("a", "--set", shared) != 0 {
		t.Fatal("the first set failed")
	}
	write(t, shared, "one\nb's line")
	if code := as("b", "--set", shared); code != 1 || w.body() != "one\na's line" {
		t.Errorf("exit %d, linear holds %q, want the second refused", code, w.body())
	}
}

// after a /clear the file's record is the old session's: it still knows the text the edit stems from
func TestAnEditFromBeforeAClearIsRefusedWhenItMissesALine(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one\ntwo")
	as := func(session string, argv ...string) int {
		_, got := runLinear(t, w.fakeLinear, []string{"X_STATE=" + w.state, "CLAUDE_CODE_SESSION_ID=" + session}, append([]string{"linear", "body", "FRM-1"}, argv...)...)
		return got.code
	}
	file := w.at("a.md")
	if as("before", "--to", file) != 0 {
		t.Fatal("the pull failed")
	}
	w.move("one\ntwo\ndima's line")
	if as("after") != 0 {
		t.Fatal("the second pull failed")
	}
	write(t, file, "one\ntwo\nmy edit")
	if code := as("after", "--set", file); code != 1 {
		t.Errorf("exit %d over a line the edit never saw", code)
	}
	write(t, file, "one\ntwo\ndima's line\nmy edit")
	if code := as("after", "--set", file); code != 0 {
		t.Errorf("exit %d, want the edit that holds his line set", code)
	}
}

func TestAnEditMovedAsideIsStillKnownAsOld(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	write(t, w.cache(), "one\nmine")
	w.move("one\ndima's line")
	w.refused(w.cache())
	if err := os.Rename(w.cache(), w.at("aside")); err != nil {
		t.Fatal(err)
	}
	w.must()
	write(t, w.at("aside"), "one\nmine, more")
	w.refused(w.at("aside"), "--set", w.at("aside"))
}

func TestAScratchWrittenAgainFromAFreshPullIsSet(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	write(t, w.at("s.md"), "one\nmine")
	w.must("--set", w.at("s.md"))
	w.move("one\nmine\na peer's")
	w.must()
	write(t, w.at("s.md"), "one\nmine\na peer's\nmore")
	w.must("--set", w.at("s.md"))
}

// zsh and bash hand a heredoc over as a plain file behind /dev/stdin
func TestAHeredocIsAPipe(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	w.move("two")
	c := exec.Command("bash", "-c", `"$0" linear body FRM-1 --set /dev/stdin <<<"three"`, xbin)
	c.Env = append(asCaller(t, append(cleanEnv(), "X_TEST=1", "X_SESSIONS="+t.TempDir(), "X_STATE="+w.state, "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+w.URL), "coordinator"), "CLAUDECODE=1")
	out, _ := c.Output()
	if !strings.Contains(string(out), "--to "+w.cache()+".theirs") {
		t.Errorf("no file stands beside /dev/stdin: %s", out)
	}
}

func TestOneScratchFileServesTwoTickets(t *testing.T) {
	t.Parallel()
	first, second := "# speak\n\n## wish\n\n## out\n\nthe daemon says each line\n", "# chords\n\nthe board names each key\n"
	for _, c := range []struct {
		name, edit string
		code       int
	}{
		{"the second's own edit", second + "one more\n", 0},
		{"a whole new body with the same headings", "## wish\n\n* another\n\n## out\n", 0},
		{"the first's body by mistake", first + "one more\n", 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newPullWorld(t, first)
			w.t = t
			scratch := w.at("body.md")
			w.must("--to", scratch)
			w.move(second)
			if _, got := runBody(t, w.fakeLinear, w.state, "FRM-2"); got.code != 0 {
				t.Fatal(got.stdout)
			}
			write(t, scratch, c.edit)
			envelope, got := runBody(t, w.fakeLinear, w.state, "FRM-2", "--set", scratch)
			if got.code != c.code || strings.Contains(fmt.Sprint(envelope["next"]), "FRM-1") {
				t.Errorf("exit %d, want %d and no set of the first ticket: %v", got.code, c.code, envelope)
			}
		})
	}
}

func TestAnUnsetEditIsNamedByItsOwnTicket(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must("--to", w.at("a.md"))
	write(t, w.at("a.md"), "one, edited")
	envelope, _ := runBody(t, w.fakeLinear, w.state, "FRM-2", "--to", w.at("a.md"))
	if next := fmt.Sprint(envelope["next"]); !strings.Contains(next, "x linear body FRM-1 --set") {
		t.Errorf("next %q sets the edit on another ticket", next)
	}
}

// a pipe is judged by the session's own pull, read once, and leaves no record a later prune would read
func TestASetFromAPipeWorksEachTime(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	pipe := w.at("pipe")
	if err := syscall.Mkfifo(pipe, 0o600); err != nil {
		t.Fatal(err)
	}
	set := func(text string) (map[string]any, int) {
		go func() { _ = os.WriteFile(pipe, []byte(text), 0o600) }()
		return w.call("--set", pipe)
	}
	for _, text := range []string{"two", "three"} {
		if envelope, code := set(text); code != 0 || w.body() != text {
			t.Fatalf("exit %d, linear holds %q: %v", code, w.body(), envelope)
		}
	}
	w.move("three\ndima's line")
	if envelope, code := set("four"); code != 1 || strings.Contains(fmt.Sprint(envelope["next"]), "pipe") {
		t.Errorf("exit %d, next %v, want a refusal and no file beside a pipe", code, envelope["next"])
	}
	if records, _ := filepath.Glob(filepath.Join(w.state, "linear", "pulls", "*.json")); len(records) != 1 {
		t.Errorf("records %v, want the session's own pull alone", records)
	}
}

func TestAnInsertFromAnOpenPipeHoldsNoOther(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one\nend")
	pipe, block := w.at("pipe"), w.at("block")
	if err := syscall.Mkfifo(pipe, 0o600); err != nil {
		t.Fatal(err)
	}
	write(t, block, "mine\n")
	open := make(chan int, 1)
	go func() {
		_, code := w.call("--insert", pipe, "--before", "end")
		open <- code
	}()
	// it opens once the call reads it, and stays open past the second insert
	writer, err := os.OpenFile(pipe, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan int, 1)
	go func() {
		_, code := w.call("--insert", block, "--before", "end")
		done <- code
	}()
	select {
	case code := <-done:
		if code != 0 {
			t.Errorf("exit %d", code)
		}
	case <-time.After(5 * time.Second):
		t.Error("an insert waits behind another's open pipe")
	}
	_, _ = writer.WriteString("late\n")
	_ = writer.Close()
	<-open
	if !strings.Contains(w.body(), "mine") || !strings.Contains(w.body(), "late") {
		t.Errorf("linear holds %q, want both inserts", w.body())
	}
}

func TestTwoInsertsAtOnceLoseNone(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one\nend")
	var all sync.WaitGroup
	codes := make([]int, 4)
	for i := range codes {
		block := w.at(fmt.Sprint("block", i))
		write(t, block, fmt.Sprintf("line %d\n", i))
		all.Go(func() { _, codes[i] = w.call("--insert", block, "--before", "end") })
	}
	all.Wait()
	for i, code := range codes {
		if landed := strings.Contains(w.body(), fmt.Sprintf("line %d", i)); landed != (code == 0) {
			t.Errorf("insert %d: exit %d, in linear %v", i, code, landed)
		}
	}
}

func TestThePruneLeavesAnUnsetEdit(t *testing.T) {
	// serial: t.Setenv moves the state dir for this process
	state := t.TempDir()
	t.Setenv("X_STATE", state)
	bodies := filepath.Join(state, "linear", "bodies")
	fresh, stale, edited := filepath.Join(bodies, "s-1", "FRM-2.md"), filepath.Join(bodies, "s-2", "FRM-3.md"), filepath.Join(bodies, "s-3", "FRM-4.md")
	outside, keep, gone := filepath.Join(t.TempDir(), "mine.md"), filepath.Join(bodies, "s-4", "FRM-5.md"), filepath.Join(bodies, "s-5", "FRM-6.md")
	oldPlain, oldEdited := filepath.Join(bodies, "s-6", "FRM-7.md"), filepath.Join(bodies, "s-7", "FRM-8.md")
	for _, file := range []string{fresh, stale, edited, outside, keep, gone} {
		if isEdit, err := writePull(pull{ID: "FRM-1", File: file}, "x"); isEdit || err != nil {
			t.Fatal(isEdit, err)
		}
	}
	write(t, edited, "x, edited")
	write(t, oldPlain, "x")
	write(t, oldEdited, "x, edited")
	raw, _ := json.Marshal(map[string]pull{"FRM-7@s-6": {File: oldPlain, Wrote: textSum("x")}, "FRM-8@s-7": {File: oldEdited, Wrote: textSum("x")}})
	write(t, filepath.Join(state, "linear", "pulls.json"), string(raw))
	old := time.Now().Add(-20 * 24 * time.Hour)
	for _, file := range []string{stale, edited, outside, keep, oldPlain, oldEdited} {
		if err := os.Chtimes(file, old, old); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Remove(gone); err != nil {
		t.Fatal(err)
	}

	named := prunePulls(time.Now(), keep)

	for file, want := range map[string]bool{fresh: true, stale: false, edited: true, outside: true, keep: true, oldPlain: false, oldEdited: true} {
		if exists(file) != want {
			t.Errorf("%s kept %v, want %v", file, exists(file), want)
		}
	}
	for file, want := range map[string]bool{fresh: true, stale: false, edited: true, outside: false, keep: true, gone: false} {
		if exists(pullPath(file)) != want {
			t.Errorf("the record of %s kept %v, want %v", file, exists(pullPath(file)), want)
		}
	}
	if len(named) != 2 || named[0] != realFile(edited) || named[1] != realFile(oldEdited) {
		t.Errorf("named %v, want the two edited files", named)
	}
}

// until 6 Jan 2027, with oldPull: a pull made by the x before FRM-785 has its record in pulls.json alone
func TestAPullFromBeforeIsReadFromTheOldMap(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, held string
		refused    bool
	}{
		{"no edit in it", "one", false},
		{"an unset edit", "one, edited", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newPullWorld(t, "one")
			w.t = t
			write(t, w.cache(), c.held)
			raw, _ := json.Marshal(map[string]pull{"FRM-1": {File: w.cache(), UpdatedAt: "stamp-0", Size: 3, Wrote: textSum("one")}})
			write(t, filepath.Join(w.state, "linear", "pulls.json"), string(raw))
			if c.refused {
				w.refused(w.cache())
			} else {
				w.must()
				write(t, w.cache(), "one, edited")
			}
			w.must("--set", w.cache())
			if w.body() != "one, edited" {
				t.Errorf("linear holds %q", w.body())
			}
		})
	}
}

// the log of a ticket's changes is x's own file: one that does not read is named, with the way past it
func TestBodyPullNamesABrokenChangeLog(t *testing.T) {
	t.Parallel()
	server, state := liveBodyServer(t, "the body"), t.TempDir()
	log := filepath.Join(state, "linear/changes/FRM-1.json")
	write(t, log, "{bro")

	envelope, got := runBody(t, server, state, "FRM-1")

	if next := fmt.Sprint(envelope["next"]); got.code != 1 || !strings.Contains(fmt.Sprint(envelope["error"]), log) || !strings.HasPrefix(next, "trash ") {
		t.Errorf("exit %d, next %q, want the log named and its way out:\n%s", got.code, next, got.stdout)
	}

	// a set lands, and says the same of its record
	if err := os.Remove(log); err != nil {
		t.Fatal(err)
	}
	pulled, _ := runBody(t, server, state, "FRM-1")
	data, _ := pulled["data"].(map[string]any)
	file := fmt.Sprint(data["file"])
	write(t, file, "the body, edited")
	write(t, log, "{bro")

	_, got = runBody(t, server, state, "FRM-1", "--set", file)

	if len(mutations(server)) != 1 || !strings.Contains(got.stderr, log) || !strings.Contains(got.stderr, "next: trash ") {
		t.Errorf("exit %d, %d mutations, want the write and the way out of the broken log:\n%s", got.code, len(mutations(server)), got.stderr)
	}
}
