package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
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
	write(t, scratch, "one\ndima's line, edited")
	w.must("--set", scratch)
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

func TestAStampedPullThatMovedIsPulledAndSignedAgain(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must()
	write(t, w.cache(), "one\n\n## signed\n\n✍️ signed 2026-12-23 · body 00000000\n")
	w.move("one\ndima's line")
	if next := fmt.Sprint(w.refused(w.cache(), "--set", w.cache())["next"]); !strings.Contains(next, "trash "+w.cache()) || !strings.Contains(next, "sign again") {
		t.Errorf("next %q", next)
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

func TestAFilePulledFromAnotherTicketIsNotSet(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	w.must("--to", w.at("a.md"))
	before := read(t, w.at("a.md"))
	envelope, got := runBody(t, w.fakeLinear, w.state, "FRM-2", "--set", w.at("a.md"))
	if got.code != 1 || !strings.Contains(fmt.Sprint(envelope["error"]), "pulled from FRM-1") || read(t, w.at("a.md")) != before {
		t.Errorf("exit %d: %v", got.code, envelope)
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
