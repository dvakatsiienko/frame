package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// a ticket and the calls of x on it in this process: no fake linear, no binary
type textsWorld struct {
	t      *testing.T
	dir    string
	text   string
	stamps int
}

func (w *textsWorld) as(session string)     { w.t.Setenv("CLAUDE_CODE_SESSION_ID", session) }
func (w *textsWorld) at(name string) string { return filepath.Join(w.dir, name) }
func (w *textsWorld) move(text string)      { w.text, w.stamps = text, w.stamps+1 }
func (w *textsWorld) stamp() string         { return fmt.Sprint("stamp-", w.stamps) }

func (w *textsWorld) pull(file string) {
	w.t.Helper()
	text := w.text
	prunePulls(time.Now(), file)
	if isEdit, err := writePull(pull{ID: "FRM-1", File: file, UpdatedAt: w.stamp(), Base: &text}, text); isEdit || err != nil {
		w.t.Fatal(isEdit, err)
	}
}

func (w *textsWorld) isSettable(file, text string) (pull, bool) {
	w.t.Helper()
	write(w.t, file, text)
	p, unknown := pullOf("FRM-1", file, text)
	held := w.text
	return p, unknown == nil && !p.movedTo(bodyIssue{UpdatedAt: w.stamp(), Description: &held})
}

// set lands text, then linear keeps it as saved; a line typed before the read-back is after
func (w *textsWorld) set(file, text, saved, after string) {
	w.t.Helper()
	p, ok := w.isSettable(file, text)
	if !ok {
		w.t.Fatalf("a set of %q was refused", text)
	}
	w.move(saved)
	p.UpdatedAt = w.stamp()
	if after != "" {
		w.move(after)
	}
	if _, err := recordSet("FRM-1", file, text, p, savedBody{text: w.text, updatedAt: w.stamp()}); err != nil {
		w.t.Fatal(err)
	}
}

// each edit was made from a text the ticket no longer holds, and x is told so by nothing but the words in it
func TestAnEditOfAnOlderTextIsKnownByItsWords(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	for _, c := range []struct {
		name string
		// was is linear's text at the first pull, now after dima's hand
		was, now string
		// the file the edit ends in
		old func(w *textsWorld, now string) string
	}{
		{"its own pull, a line moved", "x\na\ny\nb", "x\nb\ny\na", nil},
		{"its own pull, a line indented", "- a\n- b", "- a\n  - b", nil},
		{"its own pull, a second equal line", "- a\n- done\n- b", "- a\n- done\n- b\n- done", nil},
		{"the pull moved aside, its record pruned since", "one", "one\ndima's", func(w *textsWorld, now string) string {
			w.pull(pullFile("FRM-1"))
			if err := os.Rename(pullFile("FRM-1"), w.at("aside")); err != nil {
				w.t.Fatal(err)
			}
			prunePulls(time.Now(), w.at("another"))
			w.move(now)
			return w.at("aside")
		}},
		{"a scratch from before a /clear", "one", "one\ndima's", func(w *textsWorld, now string) string {
			w.pull(pullFile("FRM-1"))
			w.move(now)
			w.as("after")
			return w.at("scratch")
		}},
		{"a scratch in a shell with no session", "one", "one\ndima's", func(w *textsWorld, now string) string {
			w.as("")
			w.pull(pullFile("FRM-1"))
			w.move(now)
			return w.at("scratch")
		}},
		{"a pull renamed", "one", "one\ndima's", func(w *textsWorld, now string) string {
			w.pull(w.at("a"))
			if err := os.Rename(w.at("a"), w.at("b")); err != nil {
				w.t.Fatal(err)
			}
			w.move(now)
			return w.at("b")
		}},
		{"a pull named in another case", "one", "one\ndima's", func(w *textsWorld, now string) string {
			w.pull(w.at("Body"))
			w.move(now)
			return w.at("body")
		}},
		{"a scratch of a set he typed behind", "none", "one\ndima's", func(w *textsWorld, now string) string {
			w.pull(pullFile("FRM-1"))
			w.set(pullFile("FRM-1"), "one", "one", now)
			return w.at("scratch")
		}},
		{"a scratch of a text only read", "one", "one\ndima's", func(w *textsWorld, now string) string {
			if err := noteText("FRM-1", w.stamp(), w.text, ""); err != nil {
				w.t.Fatal(err)
			}
			w.move(now)
			return w.at("scratch")
		}},
		{"the line he changed, changed from the old one", "state: a", "state: b", func(w *textsWorld, now string) string {
			w.pull(w.at("a"))
			w.move(now)
			return w.at("scratch")
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Setenv("X_STATE", t.TempDir())
			w := &textsWorld{t: t, dir: t.TempDir(), text: c.was}
			w.as("s")
			file, edit := w.at("a"), c.was+"\nmine"
			switch {
			case c.old == nil:
				w.pull(file)
				w.move(c.now)
			default:
				file = c.old(w, c.now)
				if c.was == "none" {
					edit = "one\nmine"
				}
			}
			w.pull(pullFile("FRM-1"))
			if _, ok := w.isSettable(file, edit); ok {
				t.Errorf("%q would be set over %q", edit, c.now)
			}
			if _, ok := w.isSettable(w.at("fresh"), c.now+"\nmine"); !ok {
				t.Error("an edit of the text of now is refused")
			}
		})
	}
}

// a line this session put there or took out itself is nobody's lost word
func TestATextTheSessionReplacedItselfHoldsNoLaterScratch(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	t.Setenv("X_STATE", t.TempDir())
	w := &textsWorld{t: t, dir: t.TempDir(), text: "* state a"}
	w.as("s")
	w.pull(pullFile("FRM-1"))
	for i, state := range []string{"b", "c", "a"} {
		w.set(w.at(fmt.Sprint("scratch", i)), "- state "+state, "* state "+state, "")
	}
}

// a scratch keeps its own bullets, which linear rewrites: they are no lines of his gone
func TestAScratchInItsOwnBulletsIsSetAgain(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	t.Setenv("X_STATE", t.TempDir())
	w := &textsWorld{t: t, dir: t.TempDir(), text: "* one"}
	w.as("s")
	w.pull(pullFile("FRM-1"))
	w.move("* one\n* his")
	w.pull(pullFile("FRM-1"))
	w.set(w.at("first"), "- one\n- his\n- mine", "* one\n* his\n* mine", "")
	w.set(w.at("second"), "- one\n- his\n- mine\n- more", "* one\n* his\n* mine\n* more", "")
}

// two files of one session: what the other file set is no reason to pass the edit that never saw it
func TestAnEditThatMissesTheSessionsOwnLaterSetIsRefused(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	t.Setenv("X_STATE", t.TempDir())
	w := &textsWorld{t: t, dir: t.TempDir(), text: "one"}
	w.as("s")
	w.pull(w.at("a"))
	w.pull(w.at("b"))
	w.set(w.at("b"), "one\nb's", "one\nb's", "")
	if _, ok := w.isSettable(w.at("a"), "one\na's"); ok {
		t.Error("a's edit would drop b's line")
	}
}

// the edit stems from a text x never saw: its age is all that tells it
func TestAScratchOlderThanThePullIsNoEditOfIt(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	t.Setenv("X_STATE", t.TempDir())
	w := &textsWorld{t: t, dir: t.TempDir(), text: "one\ndima's"}
	w.as("s")
	w.pull(pullFile("FRM-1"))
	if _, ok := w.isSettable(w.at("old"), "one\nmine"); !ok {
		t.Fatal("a young scratch is refused")
	}
	past := time.Now().Add(-time.Minute)
	if err := os.Chtimes(w.at("old"), past, past); err != nil {
		t.Fatal(err)
	}
	if _, unknown := pullOf("FRM-1", w.at("old"), "one\nmine"); unknown == nil {
		t.Error("an edit written before the pull would be set")
	}
}

// what an edit holds of a change somebody else made between the text it was written on and the pull's
func TestAnEditHoldsAChangeOnlyWithItsOwnLines(t *testing.T) {
	t.Parallel()
	const plan = "* the plan is to copy the old store first, then move each reader, then drop the old one"
	for _, c := range []struct {
		name, was, now, text string
		want                 bool
	}{
		{"it adds to the text of now", "one", "one\nhis", "one\nhis\nmine", true},
		{"it adds to the old text", "one", "one\nhis", "one\nmine", false},
		{"a long note that happens to hold his words", "one", "one\n* the title is wrong, please fix it",
			"one\n* the note on the title: what is said is wrong in two places, so please read it, then fix the page and close it", false},
		{"both rewrote one paragraph", plan, "* no copy, delete the old store today", "* shipped in pr 455", false},
		{"he moved a line", "x\na\ny\nb", "x\nb\ny\na", "x\na\ny\nb\nmine", false},
		{"he moved a line, the edit is elsewhere", "x\na\ny\nb\nz", "x\nb\ny\na\nz", "x\nb\ny\na\nz, mine", true},
		{"he indented a line", "- a\n- b", "- a\n  - b", "- a\n- b\nmine", false},
		{"he doubled a line", "- a\n- done\n- b", "- a\n- done\n- b\n- done", "- a\n- done\n- b\nmine", false},
		{"he cut a line, the edit rewords it", "one\n" + plan + "\ntwo", "one\ntwo", "one\n" + plan + ", by friday\ntwo", false},
		{"he cut a line, the edit adds another", "one\n" + plan + "\ntwo", "one\ntwo", "one\nmine\ntwo", true},
		{"the edit moves a section he never touched", "one\ntwo\nthree", "one\ntwo\nthree\nhis", "two\none\nthree\nhis", true},
		{"other bullets, a bare id and an escape", "* one", "* one\n* see [FRM-2](https://linear.app/x-com/issue/FRM-2) and a\\_b", "- one\n- see FRM-2 and a_b\n- mine", true},
		{"a whole new body on an empty ticket", "", "", "one\ntwo", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := holdsChange(c.text, c.was, c.now); got != c.want {
				t.Errorf("holds it: %v, want %v", got, c.want)
			}
		})
	}
}

// a session's log that does not read says nothing of what others changed
func TestAScratchIsRefusedOverALogThatDoesNotRead(t *testing.T) {
	// serial: t.Setenv moves the state dir and the session of this process
	t.Setenv("X_STATE", t.TempDir())
	w := &textsWorld{t: t, dir: t.TempDir(), text: "one"}
	w.as("s")
	w.pull(pullFile("FRM-1"))
	write(t, changesPath("FRM-1"), "torn")
	if _, ok := w.isSettable(w.at("scratch"), "one\nmine"); ok {
		t.Error("a torn log read as no change")
	}
}

// a slow read that brings an older text is no change back
func TestAnOlderReadIsNoChange(t *testing.T) {
	// serial: t.Setenv moves the state dir of this process
	t.Setenv("X_STATE", t.TempDir())
	for _, seen := range [][2]string{{"2026-12-24T01:00:00.000Z", "one"}, {"2026-12-24T01:05:00.000Z", "one\nhis"}, {"2026-12-24T01:00:00.000Z", "one"}} {
		if err := noteText("FRM-1", seen[0], seen[1], ""); err != nil {
			t.Fatal(err)
		}
	}
	if log, err := readTextLog("FRM-1"); err != nil || len(log.Changes) != 1 || log.Text != "one\nhis" {
		t.Errorf("%+v, %v, want his one change", log, err)
	}
}

func TestASetThatDropsSomebodyElsesLinesNamesThem(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, start, theirs, edit, dropped string }{
		{"dropped", "one", "one\ndima's own new line here", "one\nmy line", "dima's own new line here"},
		{"kept", "one", "one\ndima's own new line here", "one\ndima's own new line here\nmy line", ""},
		{"reworded", "one", "one\ndima's own new line here", "one\ndima's own new line, there\nmy line", ""},
		{"made longer", "one", "one\n* test the login flow", "one\n* test the login flow on a phone, a tablet, the mac and a tv", ""},
		{"moved", "one", "one\ntwo\ncall mum", "call mum\none\ntwo", ""},
		{"my own line cut", "one", "one\ndima's own new line here", "dima's own new line here", ""},
		{"two common words are no reword", "one", "one\n* test the login flow", "one\n* write the docs and test the export", "* test the login flow"},
		{"nor are they in a shorter line", "one", "one\n* write the docs and test the export", "one\n* test the login flow", "* write the docs and test the export"},
		{"nor half of a line as long", "one", "one\n* test the login flow", "one\n* test the new export", "* test the login flow"},
		{"nor most of a short line in a long one", "one", "one\n* test the login flow", "one\n* test the whole app and the flow of each page", "* test the login flow"},
		{"my own lines, cut after he moved one", "one\ntwo\nthree\nfour", "two\nthree\none\nfour", "one\nfour", ""},
		{"one of two copies, one of them mine", "one\n* call the bank\ntwo", "one\n* call the bank\ntwo\n* call the bank", "one\ntwo\n* call the bank", ""},
		{"both copies", "one\n* call the bank\ntwo", "one\n* call the bank\ntwo\n* call the bank", "one\ntwo\nmy line", "* call the bank"},
		{"two lines like the one I add", "one", "one\nthe door is blue and stays open\nthe door is blue and stays shut", "one\nthe door is blue and stays there", "the door is blue and stays shut"},
		{"two lines like it, one closer", "one", "one\nthe door is blue and stays open\nthe door is blue and stays shut", "one\nthe door is blue and stays shut now", "the door is blue and stays open"},
		{"my own line reworded beside a line like it", "one\nthe door is blue and stays shut", "one\nthe door is blue and stays open\nthe door is blue and stays shut", "one\nthe door is blue and stays there", "the door is blue and stays open"},
		{"two lines, both in the one I add", "one", "one\n* call the bank today\n* write to the school", "one\n* call the bank today and write to the school", ""},
		{"two lines, each with its new wording", "one", "one\nthe door is blue and stays open\nthe door is blue and stays shut", "one\nthe door is blue and stays ajar\nthe door is blue and stays there", ""},
		{"his copy, under another heading", "# a\n* call the bank\n# b\ntwo", "# a\n* call the bank\n# b\n* call the bank\ntwo", "# a\n* call the bank\n# b\ntwo", "* call the bank"},
		{"my copy, under another heading", "# a\n* call the bank\n# b\ntwo", "# a\n* call the bank\n# b\n* call the bank\ntwo", "# a\n# b\n* call the bank\ntwo", ""},
		{"both copies, under two headings", "# a\n* call the bank\n# b\ntwo", "# a\n* call the bank\n# b\n* call the bank\ntwo", "# a\n# b\ntwo", "* call the bank"},
		{"his copy, moved under a third heading", "# a\n* call the bank\n# b\ntwo\n# c", "# a\n* call the bank\n# b\n* call the bank\ntwo\n# c", "# a\n* call the bank\n# b\ntwo\n# c\n* call the bank", ""},
		{"his copy cut, its heading renamed", "# a\n* call the bank\n# b\ntwo", "# a\n* call the bank\n# b\n* call the bank\ntwo", "# a\n* call the bank\n# c\ntwo", "* call the bank"},
		{"my copy cut, his heading renamed", "# a\n* call the bank\n# b\ntwo", "# a\n* call the bank\n# b\n* call the bank\ntwo", "# a\n# c\n* call the bank\ntwo", ""},
		{"a row of a table is no reword of another", "one", "one\n| FRM-1 | open | dima |", "one\n| FRM-9 | done | clio |", "| FRM-1 | open | dima |"},
		{"nor is one checkbox of another", "one", "one\n* [ ] fix login", "one\n* [ ] fix export", "* [ ] fix login"},
		{"my short line, moved past his like it", "door stays shut\none", "door stays shut\none\nthe door stays shut", "one\ndoor stays shut", "the door stays shut"},
		{"a heading over two copies renamed", "# a\n* call the bank\n# b\ntwo", "# a\n* call the bank\n# b\n* call the bank\ntwo", "# a\n* call the bank\n# c\n* call the bank\ntwo", ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newPullWorld(t, c.start)
			w.must()
			w.move(c.theirs)
			w.must()
			write(t, w.cache(), c.edit)

			data, _ := w.must("--set", w.cache())["data"].(map[string]any)

			said, _ := data["othersLinesDropped"].([]any)
			if w.body() != c.edit || (c.dropped == "") != (len(said) == 0) || c.dropped != "" && fmt.Sprint(said) != "["+c.dropped+"]" {
				t.Errorf("linear holds %q, the answer names %v, want %q", w.body(), said, c.dropped)
			}
		})
	}
}

func TestASetThatDropsItsOwnEarlierLineNamesNothing(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, "one")
	for _, edit := range []string{"one\nmine", "one\nand two"} {
		w.must()
		write(t, w.cache(), edit)
		data, _ := w.must("--set", w.cache())["data"].(map[string]any)
		if said := data["othersLinesDropped"]; w.body() != edit || said != nil {
			t.Errorf("linear holds %q, the answer names %v, want %q and none", w.body(), said, edit)
		}
	}
}

// one copy mine, one his below it: the cut that takes his names it, and the later one of mine names nothing
func TestTwoCopiesDroppedInTwoSetsNameHisOnce(t *testing.T) {
	t.Parallel()
	const line = "* call the bank"
	w := newPullWorld(t, "one\n"+line+"\ntwo")
	w.must()
	w.move("one\n" + line + "\ntwo\n" + line)
	for _, c := range []struct{ edit, want string }{{"one\n" + line + "\ntwo", "[" + line + "]"}, {"one\ntwo", "<nil>"}} {
		w.must()
		write(t, w.cache(), c.edit)
		data, _ := w.must("--set", w.cache())["data"].(map[string]any)
		if said := fmt.Sprint(data["othersLinesDropped"]); said != c.want {
			t.Errorf("set to %q, the answer names %s, want %s", c.edit, said, c.want)
		}
	}
}

func TestALineOlderThanTwoWeeksIsNobodys(t *testing.T) {
	t.Parallel()
	const text = "one long line of text"
	w := newPullWorld(t, text)
	w.must()
	w.move(text + "\n* call the bank")
	w.must()
	logs, _ := filepath.Glob(filepath.Join(w.state, "linear", "changes", "*.json"))
	if len(logs) != 1 {
		t.Fatalf("logs: %v", logs)
	}
	var log textLog
	if err := json.Unmarshal([]byte(read(t, logs[0])), &log); err != nil || len(log.Owners) != 1 {
		t.Fatalf("%v, owners %v", err, log.Owners)
	}
	log.Owners[1] = lineOwner{At: time.Now().Add(-pullKept - time.Hour)}
	raw, _ := json.Marshal(log)
	write(t, logs[0], string(raw))
	write(t, w.cache(), text)
	data, _ := w.must("--set", w.cache())["data"].(map[string]any)
	if said := data["othersLinesDropped"]; said != nil {
		t.Errorf("the answer names %v", said)
	}
}

// his line that I cut and put back is mine from then on
func TestALineIPutBackIsMine(t *testing.T) {
	t.Parallel()
	const text, line = "one long line of text", "* call the bank"
	w := newPullWorld(t, text)
	w.must()
	w.move(text + "\n" + line)
	for _, c := range []struct{ edit, want string }{{text, "[" + line + "]"}, {text + "\n" + line, "<nil>"}, {text, "<nil>"}} {
		w.must()
		write(t, w.cache(), c.edit)
		data, _ := w.must("--set", w.cache())["data"].(map[string]any)
		if said := fmt.Sprint(data["othersLinesDropped"]); said != c.want {
			t.Errorf("set to %q, the answer names %s, want %s", c.edit, said, c.want)
		}
	}
}
