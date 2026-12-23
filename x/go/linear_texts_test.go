package main

import (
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
	seen := w.text
	w.move(saved)
	p.UpdatedAt = w.stamp()
	if after != "" {
		w.move(after)
	}
	if _, err := recordSet("FRM-1", file, seen, text, p, savedBody{text: w.text, updatedAt: w.stamp()}); err != nil {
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
			if err := keepText("FRM-1", w.text, w.text); err != nil {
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

// a text this session replaced itself is nobody's lost word: its next scratch may read as near to it as to the one of now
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

// a scratch keeps its own bullets, which linear rewrites: they make it no nearer to a shorter old text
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

func TestTheNearerTextIsToldByWordsThenByLines(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		text, a, b string
		want       bool
	}{
		{"one\nmine", "one", "one\nhis", true},
		{"one\nmine", "one\nhis", "one", false},
		{"one\nmine", "one", "one", false},
		{"- a\n- b", "* a\n* b", "* a", true},
		{"", "", "one", true},
		{"a long line of his, and mine", "a long line of his", "a long line", true},
		{"a long line, and mine", "a long line of his", "a long line", false},
	} {
		if got := isNearer(c.text, c.a, c.b); got != c.want {
			t.Errorf("%q nearer to %q than to %q: %v", c.text, c.a, c.b, got)
		}
	}
}
