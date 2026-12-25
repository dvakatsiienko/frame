package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestLinePatch(t *testing.T) {
	t.Parallel()
	const plan = "# plan\n\n- [ ] one\n- [ ] two\n\n```\n## log\n```\n\n## log\n\n- first\n\n⸻ 🪪 stamp\n"
	for _, c := range []struct {
		name, text string
		patch      linePatch
		want, why  string
	}{
		{"at a part's end, above the run stamp", plan, linePatch{part: "log", add: []string{"- second"}}, strings.Replace(plan, "- first\n", "- first\n- second\n", 1), ""},
		{"under a line", plan, linePatch{after: "- [ ] one", add: []string{"- [ ] one and a half"}}, strings.Replace(plan, "- [ ] two", "- [ ] one and a half\n- [ ] two", 1), ""},
		{"above a heading a fence shows too", plan, linePatch{above: "## log", add: []string{"## new", ""}}, strings.Replace(plan, "\n\n## log\n\n", "\n\n## new\n\n## log\n\n", 1), ""},
		{"a changed line", plan, linePatch{old: []string{"- [ ] two"}, add: []string{"- [x] two"}}, strings.Replace(plan, "[ ] two", "[x] two", 1), ""},
		{"a changed block", plan, linePatch{old: []string{"- [ ] one", "- [ ] two"}, add: []string{"- [ ] both"}}, strings.Replace(plan, "- [ ] one\n- [ ] two", "- [ ] both", 1), ""},
		{"no last newline stays none", "a\nb", linePatch{old: []string{"b"}, add: []string{"c"}}, "a\nc", ""},
		{"no last newline, a line added", "## a\nb", linePatch{part: "a", add: []string{"c"}}, "## a\nb\nc", ""},
		{"windows line ends", "## a\r\nb\r\n", linePatch{part: "a", add: []string{"c"}}, "## a\r\nb\r\nc\r\n", ""},
		{"windows line ends, a changed line", "a\r\nb\r\n", linePatch{old: []string{"a"}, add: []string{"c"}}, "c\r\nb\r\n", ""},
		{"windows line ends, no last one", "## a\r\nb", linePatch{part: "a", add: []string{"c"}}, "## a\r\nb\r\nc", ""},
		{"one windows line end elsewhere", "a\r\nb\nc\n", linePatch{after: "b", add: []string{"d"}}, "a\r\nb\nd\nc\n", ""},
		{"a stamp shown in a fence", "## a\n```\n⸻ x\n```\nb\n", linePatch{part: "a", add: []string{"c"}}, "## a\n```\n⸻ x\n```\nb\nc\n", ""},
		{"an old line that stands twice", "a\na\n", linePatch{old: []string{"a"}, add: []string{"b"}}, "", "2 places read «a»"},
		{"an old line that never stands", "a\n", linePatch{old: []string{"b"}, add: []string{"c"}}, "", "0 places read «b»"},
		{"a part of a line is no line", "a word\n", linePatch{old: []string{"word"}, add: []string{"c"}}, "", "0 places"},
		{"the line in another part", "## a\nx\n## b\ny\n", linePatch{part: "b", old: []string{"x"}, add: []string{"c"}}, "", "0 places"},
		{"a fence left open above a heading", plan, linePatch{after: "- [ ] one", add: []string{"```sh"}}, "", "would stand in a code fence, from «- [ ] two» on"},
		{"a fence whose end is taken", "```\na\n```\n## log\n", linePatch{old: []string{"a", "```"}, add: []string{"a"}}, "", "from «## log» on"},
		{"a whole fence", "a\n## log\n", linePatch{after: "a", add: []string{"```", "b", "```"}}, "a\n```\nb\n```\n## log\n", ""},
		{"an open fence closed", "```\na\n## log\n", linePatch{after: "a", add: []string{"```"}}, "```\na\n```\n## log\n", ""},
		{"an indented twin is another line", "- a\n  - a\n", linePatch{old: []string{"- a"}, add: []string{"- b"}}, "- b\n  - a\n", ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			done, why := c.patch.apply(c.text)
			if c.why != "" && !strings.Contains(why, c.why) || c.why == "" && (why != "" || done.text != c.want) {
				t.Errorf("why %q, text %q\nwant %q %q", why, done.text, c.why, c.want)
			}
		})
	}
}

func patchIn(t *testing.T, env []string, line string, args ...string) ran {
	t.Helper()
	file := filepath.Join(t.TempDir(), "line.md")
	write(t, file, line+"\n")
	return xIn(t, t.TempDir(), append(env, "X_STATE="+t.TempDir()), append(append([]string{"patch-md"}, args...), "--line-file", file)...)
}

func TestPatchAFile(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	real, link := filepath.Join(dir, "real.md"), filepath.Join(dir, "link.md")
	write(t, real, "## log\n\n- first\n\n## next\n")
	if err := os.Chmod(real, 0o666); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("real.md", link); err != nil {
		t.Fatal(err)
	}

	got := patchIn(t, nil, "- `$HOME` second", "add-line", link, "--part", "log")

	if want := "## log\n\n- first\n- `$HOME` second\n\n## next\n"; got.code != 0 || read(t, real) != want {
		t.Fatalf("exit %d, the file holds %q\n%s", got.code, read(t, real), got.stdout)
	}
	info, _ := os.Stat(real)
	if to, err := os.Readlink(link); err != nil || to != "real.md" || info.Mode().Perm() != 0o666 {
		t.Errorf("the link reads %q (%v), the mode %v", to, err, info.Mode())
	}
	if around := fmt.Sprint(got.data["around"]); around != "\n- first\n- `$HOME` second\n\n## next" || got.data["line"] != float64(4) {
		t.Errorf("the answer shows %q at %v", around, got.data["line"])
	}
	if left, _ := os.ReadDir(dir); len(left) != 2 {
		t.Errorf("%d files stand in the folder, want the two", len(left))
	}
}

func TestPatchAFileAPeerWroteMeanwhile(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	plan, old := filepath.Join(dir, "plan.md"), filepath.Join(dir, "old.md")
	write(t, plan, "- [ ] one\n- [ ] two\n")
	write(t, old, "- [ ] two\n")
	got := patchIn(t, []string{"X_PATCH_WAIT=printf 'a peer\\n' >> " + plan}, "- [x] two", "change-line", plan, "--from-file", old)
	if left, _ := os.ReadDir(dir); got.code != 1 || read(t, plan) != "- [ ] one\n- [ ] two\na peer\n" || len(left) != 2 {
		t.Errorf("exit %d, the plan holds %q, %d files\n%s", got.code, read(t, plan), len(left), got.stdout)
	}
	if again := patchIn(t, nil, "- [x] two", "change-line", plan, "--from-file", old); again.code != 0 || again.data["old"] != "- [ ] two" || read(t, plan) != "- [ ] one\n- [x] two\na peer\n" {
		t.Errorf("again: exit %d, %q", again.code, read(t, plan))
	}
}

func TestPatchTakesNoHalfCall(t *testing.T) {
	t.Parallel()
	file := filepath.Join(t.TempDir(), "a.md")
	write(t, file, "one\n")
	for _, args := range [][]string{{"add-line", file}, {"add-line", file, "--after", "one", "--before", "one"}, {"add-line", file, "--after", "one", "--changed", "x"}, {"change-line", file, "--from-file", file + ".none"}} {
		if got := patchIn(t, nil, "two", args...); got.code != 2 || read(t, file) != "one\n" {
			t.Errorf("%v: exit %d, %q", args, got.code, read(t, file))
		}
	}
	if got := patchIn(t, nil, " ", "add-line", file, "--after", "one"); got.code != 2 || read(t, file) != "one\n" {
		t.Errorf("a blank line: exit %d", got.code)
	}
}

/* a ticket */

const patchWish = "## 🌠 wish\n* FRM-1:W1 (dima): one\n\n### the first half\ninside\n\n## 🎯 done test\nit runs\n\n"

func (w pullWorld) patch(line string, args ...string) (map[string]any, int) {
	w.t.Helper()
	file := filepath.Join(w.t.TempDir(), "line.md")
	write(w.t, file, line+"\n")
	envelope, got := runLinear(w.t, w.fakeLinear, []string{"X_STATE=" + w.state}, append(append([]string{"patch-md"}, args...), "--line-file", file)...)
	return envelope, got.code
}

// FRM-786 exit 23
func TestPatchASignedTicket(t *testing.T) {
	t.Parallel()
	first := stamped(patchWish) + "\n" + runStamp + " 🪪 stamp\n"
	server, saved := rewritingServer(t, first, func(text string, _ int) string { return strings.NewReplacer("a_b", `a\_b`, "7. ", "1. ").Replace(text) })
	w := pullWorld{&ticketWorld{fakeLinear: server}, t, t.TempDir(), t.TempDir()}
	// linear numbers a list anew as it saves, which the sign's hash does not forgive
	const line = "7. a_b, two"

	if envelope, code := w.patch(line, "add-line", "FRM-1", "--part", "wish"); code != 1 || !strings.Contains(fmt.Sprint(envelope["next"]), "--changed") || saved() != first {
		t.Fatalf("with no --changed: exit %d, next %v", code, envelope["next"])
	}
	envelope, code := w.patch(line, "add-line", "FRM-1", "--part", "wish", "--changed", "a step added")
	data, _ := envelope["data"].(map[string]any)
	if code != 0 || data["sign"] != signMatch || data["differs"] != nil {
		t.Fatalf("exit %d, %v", code, envelope)
	}
	var kept []string
	for text := range strings.Lines(strings.NewReplacer(`a\_b`, "a_b", "1. ", "7. ").Replace(saved())) {
		if !strings.HasPrefix(text, "✏️ changed ") {
			kept = append(kept, text)
		}
	}
	if want := strings.Replace(first, "inside\n", "inside\n"+line+"\n", 1); strings.Join(kept, "") != want || strings.Count(saved(), "✏️ changed ") != 1 || !strings.Contains(saved(), " — a step added · body ") {
		t.Errorf("linear holds\n%s", saved())
	}
	if state, _, _ := bodySign(saved()); state != signMatch || read(t, fmt.Sprint(data["replaced"])) != first {
		t.Errorf("the sign reads %s, the old text is kept in %v", state, data["replaced"])
	}
}

// linear redraws a bullet, a line's end and the blank lines beside a heading: the sign follows, or every later patch is refused
func TestAPatchLinearRedrewKeepsTheSign(t *testing.T) {
	t.Parallel()
	server, saved := rewritingServer(t, stamped(patchWish)+"\n"+runStamp+" 🪪 stamp\n", func(text string, _ int) string {
		text = regexp.MustCompile(`(?m)^- `).ReplaceAllString(text, "* ")
		text = regexp.MustCompile(`(?m)[ \t]+$`).ReplaceAllString(text, "")
		return regexp.MustCompile("\n+(### .*|```\nx\n```)\n+").ReplaceAllString(text, "\n\n$1\n\n")
	})
	w := pullWorld{&ticketWorld{fakeLinear: server}, t, t.TempDir(), t.TempDir()}
	for _, line := range []string{"- a dash", "a blank at its end  ", "### a head\nwords under it", "- [ ] a box", "words\n### a second", "words\n```\nx\n```\nmore words"} {
		envelope, code := w.patch(line, "add-line", "FRM-1", "--part", "wish", "--changed", "a line")
		data, _ := envelope["data"].(map[string]any)
		if state, _, _ := bodySign(saved()); code != 0 || state != signMatch || data["sign"] != signMatch {
			t.Errorf("%q: exit %d, the sign reads %s, %v", line, code, state, envelope["error"])
		}
	}
}

func TestPatchATicketRefusesWhatASignHolds(t *testing.T) {
	t.Parallel()
	signed := stamped(patchWish)
	for _, c := range []struct {
		name, body, line string
		args             []string
		says             string
	}{
		{"a line into the sign block", signed, "a word", []string{"--part", "signed", "--changed", "x"}, "only a signer writes"},
		{"a grant", signed, "merge: pre-approved", []string{"--part", "wish", "--changed", "x"}, "belongs to a sign"},
		{"a sign heading on an unsigned one", patchWish, "## signed", []string{"--part", "wish"}, "belongs to a sign"},
		{"a text that moved since its sign", strings.Replace(signed, "one", "one more", 1), "a word", []string{"--part", "wish", "--changed", "x"}, "moved since its sign"},
		{"a sign with no hash", patchWish + "## signed\n\n✍️ signed 2026-12-24\nmerge: pre-approved\n", "a word", []string{"--part", "wish", "--changed", "x"}, "nobody signed"},
		{"--changed with no sign", patchWish, "a word", []string{"--part", "wish", "--changed", "x"}, "not signed"},
		{"two headings that start so", patchWish + "## done test two\n", "a word", []string{"--part", "done t"}, "more than one heading"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newPullWorld(t, c.body)
			envelope, code := w.patch(c.line, append([]string{"add-line", "FRM-1"}, c.args...)...)
			if code != 1 || !strings.Contains(fmt.Sprint(envelope["error"]), c.says) || w.body() != c.body {
				t.Errorf("exit %d, %v", code, envelope["error"])
			}
		})
	}
}

// FRM-786 exits 43 and 44
func TestPatchTakesNoWishNumberTwice(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, patchWish)
	if envelope, code := w.patch("* W2 (dima): mine", "add-line", "FRM-1", "--part", "wish"); code != 0 {
		t.Fatalf("exit %d, %v", code, envelope)
	}
	body := w.body()
	for _, line := range []string{"* W2 (dima): a peer's", "* FRM-1:W1 (dima): again"} {
		if envelope, code := w.patch(line, "add-line", "FRM-1", "--part", "wish"); code != 1 || !strings.Contains(fmt.Sprint(envelope["error"]), "W3") || w.body() != body {
			t.Errorf("%s: exit %d, %v", line, code, envelope["error"])
		}
	}
	old := w.at("old.md")
	write(t, old, "* W2 (dima): mine\n")
	if envelope, code := w.patch("* W2 (dima): mine, reworded", "change-line", "FRM-1", "--from-file", old); code != 0 {
		t.Errorf("its own line reworded: exit %d, %v", code, envelope)
	}
	if envelope, code := w.patch("* FRM-9:W1 (dima): theirs", "add-line", "FRM-1", "--part", "wish"); code != 0 {
		t.Errorf("another ticket's number: exit %d, %v", code, envelope)
	}
}

// a line that names a wish the ticket holds, its verdict or its place in the scope, takes no number
func TestPatchTellsAWishNamedAgainFromASecondOne(t *testing.T) {
	t.Parallel()
	const body = "## wish\n\n* W1 (dima): a\n\n## in scope\n\nsoon\n\n## closing word\n\nsoon\n"
	for _, c := range []struct {
		part, line string
		isTaken    bool
	}{
		{"closing word", "* W1 (dima) met: shipped", false},
		{"in scope", "* W1 (the door): built", false},
		{"in scope", "* W1 (24 Dec, dima): another door", true},
		{"wish", "* W1 (the door): another", true},
		{"wish", "* W2 (dima): b\n* W2 (dima): c", true},
	} {
		if c.part == "closing word" {
			// a ticket that holds a number twice already may still be written to
			if _, err := patchBody("FRM-5", strings.Replace(body, "## in scope\n", "* W1 (dima): again\n\n## in scope\n", 1), "", linePatch{add: []string{c.line}, part: c.part}); err != nil {
				t.Errorf("beside a double: %v", err)
			}
		}
		_, err := patchBody("FRM-5", body, "", linePatch{add: strings.Split(c.line, "\n"), part: c.part})
		if (err != nil) != c.isTaken || c.isTaken && !strings.Contains(err.Error(), "the next free number is W2") {
			t.Errorf("%s under %s: %v", c.line, c.part, err)
		}
	}
}

func TestPatchChangesNoSignersLine(t *testing.T) {
	t.Parallel()
	for _, line := range []string{"🚀 dispatched 2026-12-24 — a lane", "✍️ signed 2026-12-24", "merge: pre-approved"} {
		w := newPullWorld(t, patchWish+line+"\n")
		body, old := w.body(), w.at("old.md")
		write(t, old, line+"\n")
		if envelope, code := w.patch("a word", "change-line", "FRM-1", "--from-file", old); code != 1 || !strings.Contains(fmt.Sprint(envelope["error"]), "belongs to a sign") || w.body() != body {
			t.Errorf("%s: exit %d, %v", line, code, envelope["error"])
		}
	}
}

func TestPatchNeverDropsAWish(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, patchWish)
	old := w.at("old.md")
	write(t, old, "* FRM-1:W1 (dima): one\n")
	if envelope, code := w.patch("* a bare one", "change-line", "FRM-1", "--from-file", old); code != 1 || !strings.Contains(fmt.Sprint(envelope["error"]), "FRM-1:W1") || w.body() != patchWish {
		t.Errorf("exit %d, %v", code, envelope)
	}
	if envelope, code := w.patch("* FRM-1:W1 (dima): one, reworded", "change-line", "FRM-1", "--from-file", old); code != 0 || !strings.Contains(fmt.Sprint(envelope["data"]), "old:* FRM-1:W1 (dima): one ") {
		t.Errorf("a reword: exit %d, %v", code, envelope)
	}
}

// FRM-786 exit 24: a line typed between the label lookup and the last read stands, and so do both of two calls at once
func TestPatchesOfOneTicketLoseNone(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, patchWish)
	var once sync.Once
	w.onLabels = func() string {
		once.Do(func() { w.move(w.body() + "typed meanwhile\n") })
		return `{"data":{"issue":{"labels":{"nodes":[]},"team":{"id":"t"}},"ownerLabels":{"nodes":[]}}}`
	}
	var all sync.WaitGroup
	for i := range 2 {
		all.Go(func() {
			if envelope, code := w.patch(fmt.Sprint("line ", i), "add-line", "FRM-1", "--part", "the first half"); code != 0 {
				t.Errorf("exit %d, %v", code, envelope)
			}
		})
	}
	all.Wait()
	for _, line := range []string{"line 0", "line 1", "typed meanwhile"} {
		if strings.Count(w.body(), line+"\n") != 1 {
			t.Errorf("«%s» is gone:\n%s", line, w.body())
		}
	}
}

// the write landed and its answer was lost: the line stands once, and the call says it is there
func TestAPatchWhoseAnswerWasLostIsNotMadeTwice(t *testing.T) {
	t.Parallel()
	body, stamp, isMute, saves := patchWish, 0, false, func(text string) string { return text }
	var mu sync.Mutex
	server := newFakeLinear(t, func(call gqlCall) string {
		mu.Lock()
		defer mu.Unlock()
		if strings.Contains(call.Query, "issueUpdate") {
			if text := saves(call.Variables["input"].(map[string]any)["description"].(string)); text != "" {
				body, stamp = text, stamp+1
			}
			return "the line broke"
		}
		if isMute && stamp > 0 {
			return "the line broke"
		}
		return `{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","description":` + jsonOf(body) + `,"updatedAt":"t` + fmt.Sprint(stamp) + `"}}}`
	})
	w := pullWorld{&ticketWorld{fakeLinear: server}, t, t.TempDir(), t.TempDir()}
	if envelope, code := w.patch("a new line", "add-line", "FRM-1", "--part", "wish"); code != 0 || strings.Count(body, "a new line\n") != 1 {
		t.Errorf("exit %d, %v", code, envelope)
	}
	for name, c := range map[string]struct {
		saves  func(string) string
		isMute bool
		says   bool
	}{
		"a look that fails too":    {func(text string) string { return text }, true, true},
		"linear saved other words": {func(text string) string { return strings.Replace(text, "a new line", "another line", 1) }, false, true},
		"no write at all":          {func(string) string { return "" }, false, false},
	} {
		body, stamp, isMute, saves = patchWish, 0, c.isMute, c.saves
		envelope, code := w.patch("a new line", "add-line", "FRM-1", "--part", "wish")
		if said := fmt.Sprint(envelope["error"], envelope["next"]); code != 1 || strings.Contains(said, "may have landed") != c.says || strings.Contains(said, "x linear read FRM-1") != c.says {
			t.Errorf("%s: exit %d, %v", name, code, envelope)
		}
	}
}

func TestPatchLeavesAnUnsetEditOfThePull(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, patchWish)
	w.must()
	if _, code := w.patch("two", "add-line", "FRM-1", "--part", "wish"); code != 0 || read(t, w.cache()) != w.body() {
		t.Fatalf("exit %d, an unedited pull follows the patch: %q", code, read(t, w.cache()))
	}
	edit := w.body() + "my unsaved line\n"
	write(t, w.cache(), edit)
	if _, code := w.patch("three", "add-line", "FRM-1", "--part", "wish"); code != 0 || read(t, w.cache()) != edit {
		t.Fatalf("exit %d, the pull holds %q", code, read(t, w.cache()))
	}
	if envelope, code := w.call("--set", w.cache()); code != 1 || !strings.Contains(w.body(), "three\n") {
		t.Errorf("the older edit would drop the line: exit %d, %v", code, envelope)
	}
}

func TestAPipedLineLinearDidNotTakeIsKept(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, func(call gqlCall) string {
		if strings.Contains(call.Query, "issueUpdate") {
			return `{"errors":[{"message":"down"}]}`
		}
		return `{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","description":"## a\nb","updatedAt":"2026-10-07T10:00:00.000Z"}}}`
	})
	args := []string{"patch-md", "add-line", "FRM-1", "--part", "a"}
	env := []string{"X_STATE=" + t.TempDir()}
	c := exec.Command(xbin, args...)
	c.Stdin = strings.NewReader("his only copy\n")
	c.Env = append(append(cleanEnv(), "X_TEST=1", "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL), asCaller(t, sealedDispatchEnv(t, server, env, args), "coordinator")...)
	out, _ := c.Output()
	var envelope map[string]any
	_ = json.Unmarshal(out, &envelope)
	_, kept, _ := strings.Cut(fmt.Sprint(envelope["error"]), "is kept in ")
	if kept == "" || read(t, kept) != "his only copy\n" {
		t.Errorf("%s", out)
	}
}

func TestPatchWaitsBehindNoOpenPipe(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, patchWish)
	args := []string{"patch-md", "add-line", "FRM-1", "--part", "wish"}
	c := exec.Command(xbin, args...)
	stdin, _ := c.StdinPipe()
	env := []string{"X_STATE=" + w.state}
	c.Env = append(append(cleanEnv(), "X_TEST=1", "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+w.URL), asCaller(t, sealedDispatchEnv(t, w.fakeLinear, env, args), "coordinator")...)
	if err := c.Start(); err != nil {
		t.Fatal(err)
	}
	began := time.Now()
	if _, code := w.patch("mine", "add-line", "FRM-1", "--part", "wish"); code != 0 || time.Since(began) > 5*time.Second {
		t.Errorf("exit %d after %s", code, time.Since(began))
	}
	_, _ = stdin.Write([]byte("late\n"))
	_ = stdin.Close()
	if err := c.Wait(); err != nil || !strings.Contains(w.body(), "mine\nlate\n") {
		t.Errorf("%v, linear holds\n%s", err, w.body())
	}
}

// FRM-786 exit 24: a patch reads what dima typed since the pull; an edit made from that pull lacks both, and is refused
func TestAnEditOlderThanAPatchIsRefused(t *testing.T) {
	t.Parallel()
	add := []string{"add-line", "FRM-1", "--part", "wish"}
	for _, c := range []struct {
		name             string
		isHis, isPatched bool
		// the edit holds the patch, or all that stands there
		hasPatch, isFresh bool
		patch             []string
		code              int
	}{
		{name: "his line, then a patch", isHis: true, isPatched: true, patch: add, code: 1},
		{name: "his line, then a patch the edit holds", isHis: true, isPatched: true, hasPatch: true, patch: add, code: 1},
		{name: "his line alone", isHis: true, code: 1},
		{name: "a patch alone", isPatched: true, patch: add, code: 1},
		{name: "a line a patch changed", isPatched: true, patch: []string{"change-line", "FRM-1", "--from-file"}, code: 1},
		{name: "an edit of the text after both", isHis: true, isPatched: true, isFresh: true, patch: add},
	} {
		w := newPullWorld(t, patchWish)
		w.must()
		text := w.body()
		if c.isHis {
			w.move(strings.Replace(text, "it runs\n", "it runs\nhis line\n", 1))
		}
		if c.isPatched {
			if c.patch[0] == "change-line" {
				write(t, w.at("old.md"), "it runs\n")
				c.patch = append(c.patch, w.at("old.md"))
			}
			if envelope, code := w.patch("the patch", c.patch...); code != 0 {
				t.Fatalf("%s: the patch: exit %d, %v", c.name, code, envelope)
			}
		}
		if c.isFresh {
			text = w.body()
		}
		if c.hasPatch {
			text = strings.Replace(w.body(), "his line\n", "", 1)
		}
		held := w.body()
		time.Sleep(5 * time.Millisecond)
		write(t, w.at("scratch.md"), strings.Replace(text, "inside\n", "inside, edited\n", 1))
		envelope, code := w.call("--set", w.at("scratch.md"))
		if code != c.code || c.code != 0 && w.body() != held {
			t.Errorf("%s: exit %d, want %d: %v\n%s", c.name, code, c.code, envelope["error"], w.body())
		}
	}
}

func TestASetNamesHisLineAPatchPassedOver(t *testing.T) {
	t.Parallel()
	w := newPullWorld(t, patchWish)
	w.must()
	w.move(strings.Replace(w.body(), "it runs\n", "it runs\nhis line\n", 1))
	if envelope, code := w.patch("the patch", "add-line", "FRM-1", "--part", "wish"); code != 0 {
		t.Fatalf("exit %d, %v", code, envelope)
	}
	write(t, w.cache(), strings.NewReplacer("his line\n", "", "the patch\n", "").Replace(read(t, w.cache())))
	data := w.must("--set", w.cache())["data"].(map[string]any)
	if dropped := fmt.Sprint(data["othersLinesDropped"]); dropped != "[his line]" {
		t.Errorf("the set names %s as dropped, want his line alone", dropped)
	}
}
