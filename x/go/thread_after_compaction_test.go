package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf16"
)

// recompacts runs the real hook of this tree as claude code does, with this test's x on its path
func (w handoffWorld) recompacts(sid, transcript string) string {
	w.t.Helper()
	hook, err := filepath.Abs("../../home/.claude/shelf/hooks/crew-recompact.sh")
	if err != nil {
		w.t.Fatal(err)
	}
	bin := filepath.Join(w.home, "bin")
	if !exists(bin) {
		if err := os.Mkdir(bin, 0o755); err != nil {
			w.t.Fatal(err)
		}
		if err := os.Symlink(xbin, filepath.Join(bin, "x")); err != nil {
			w.t.Fatal(err)
		}
	}
	input, _ := json.Marshal(map[string]string{"session_id": sid, "transcript_path": transcript})
	if sid == "" {
		input, _ = json.Marshal(map[string]string{"transcript_path": transcript})
	}
	c := exec.Command("bash", hook)
	c.Stdin = strings.NewReader(string(input))
	c.Env = append(append(cleanEnv(), "X_TEST=1"), w.env...)
	c.Env = append(c.Env, "PATH="+bin+":"+os.Getenv("PATH"))
	out, err := c.Output()
	if err != nil {
		w.t.Errorf("the hook failed a compaction: %v", err)
	}
	return string(out)
}

// FRM-793 exits 10, 11 and 13
func TestAfterACompactionEachSeatMeetsWhatBindsIt(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	for sid, seat := range map[string]struct{ file, opening string }{
		clioSID:   {"threads/limits-coordinator.md", ""},
		wingSID:   {"threads/limits-wing-2.md", ""},
		tildeSID:  {"threads/limits-tilde.md", ""},
		codieSID:  {"lanes/l1/limits-codie.md", "codie"},
		senseSID:  {"lanes/l1/limits-sixth-sense.md", "sixth-sense"},
		noRoleSID: {"", ""},
	} {
		if seat.file != "" {
			write(t, filepath.Join(w.state, seat.file), "- 24 Dec 14:26, dima: only for "+sid+"\n- ~~24 Dec 10:00, dima: gone by now~~ lifted 24 Dec 11:00, dima\n")
		}
		if seat.opening != "" {
			w.says(sid, spoken(0, fmt.Sprintf(`"type":"user","message":{"content":"<command-name>/x:crew-%s</command-name>"},"origin":{"kind":"human"}`, seat.opening)))
		}
		w.says(sid, typedLine(1, "before the handoff"))
		w.writes(sid, handoffToken(map[string]string{clioSID: "coordinator", wingSID: "wing", tildeSID: "tilde", codieSID: "codie", senseSID: "sixth-sense"}[sid]), newCST)
		w.writes(sid, "designer", newCST, "--author", "crow")
		w.says(sid, typedLine(2, "after it, never on friday"))

		said := w.recompacts(sid, w.transcript(sid))
		if strings.HasPrefix(said, "🛑 STOP") != (seat.opening != "") || strings.Contains(said, "only for "+sid) != (seat.file != "") {
			t.Errorf("%s: its contract line or its limits:\n%s", sid, said)
		}
		limits, his := strings.Index(said, "limits that bind now"), strings.Index(said, ": after it, never on friday")
		if his < 0 || limits > his || strings.Contains(said, "before the handoff") || strings.Contains(said, "gone by now") || !strings.Contains(said, "\n\nthe transcript: "+w.transcript(sid)) {
			t.Errorf("%s: what binds, then his lines since the handoff, then the transcript:\n%s", sid, said)
		}
	}
}

// FRM-793 exit 12
func TestAfterACompactionThePrintStaysUnderItsCap(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	file := filepath.Join(w.state, "lanes", "l1", "limits-codie.md")
	write(t, file, "- 24 Dec 14:26, dima: build nothing\n- 24 Dec 14:27, dima: touch no light\n")
	w.says(codieSID, spoken(0, `"type":"user","message":{"content":"<command-name>/x:crew-codie</command-name>"},"origin":{"kind":"human"}`))
	for i := range 17 {
		text := fmt.Sprintf("line %02d %s", i, strings.Repeat("слово ", 80))
		if i == 9 {
			text = "paste " + strings.Repeat("щось ", 600) + "end of paste"
		}
		w.says(codieSID, typedLine(i, text))
	}
	said := w.recompacts(codieSID, w.transcript(codieSID))
	whole := read(t, regexpFind(`/\S+his-lines-after-compaction\.md`, said))
	if n := len(utf16.Encode([]rune(said))); n >= 9000 || !strings.Contains(said, "build nothing") || !strings.Contains(said, "touch no light") {
		t.Errorf("%d characters, every open limit among them:\n%s", n, said)
	}
	if strings.Contains(said, ": line 00 ") || !strings.Contains(said, ": line 16 "+strings.TrimSpace(strings.Repeat("слово ", 80))) || !strings.Contains(whole, ": line 00 ") || !strings.Contains(whole, strings.Repeat("щось ", 600)+"end of paste") {
		t.Errorf("the newest whole in the print, all whole in the file:\n%s", said)
	}

	var many strings.Builder
	for i := range 300 {
		fmt.Fprintf(&many, "- 24 Dec 14:26, dima: limit %03d %s\n", i, strings.Repeat("word ", 10))
	}
	write(t, file, many.String())
	said = w.recompacts(codieSID, w.transcript(codieSID))
	if n := len(utf16.Encode([]rune(said))); n >= 9000 || !strings.Contains(said, "limit 299 ") || strings.Contains(said, "limit 000 ") || !strings.Contains(said, "of the 300 stand here, the newest; read the rest in "+file) || !strings.Contains(said, "stand whole in") {
		t.Errorf("%d characters, limits past the cap:\n%s", n, said)
	}
}

// FRM-793 exit 14's faults: the limits stand whatever else does not read
func TestAfterACompactionAFaultIsSaid(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	file := filepath.Join(w.state, "lanes", "l1", "limits-codie.md")
	write(t, file, "- 24 Dec 14:26, dima: build nothing\n")
	if said := w.recompacts(codieSID, "/gone.jsonl"); !strings.Contains(said, "build nothing") || !strings.Contains(said, "were not read") {
		t.Errorf("no transcript:\n%s", said)
	}
	w.says(codieSID, typedLine(1, "his line"), `{"type":"user","mess`)
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, ": his line") || !strings.Contains(said, "build nothing") || !strings.Contains(said, "last line is broken") {
		t.Errorf("a last line cut in half:\n%s", said)
	}
	write(t, filepath.Join(w.state, "threads", "handoff-marks", codieSID+".json"), "{half")
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "where your last handoff left off did not read") || !strings.Contains(said, ": his line") {
		t.Errorf("a mark that does not read:\n%s", said)
	}
	threads := read(t, filepath.Join(w.home, "threads.json"))
	write(t, filepath.Join(w.home, "threads.json"), `{"v":1,"threads":[]}`)
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "nobody knows its seat") || !strings.Contains(said, ": his line") {
		t.Errorf("a thread with no row:\n%s", said)
	}
	write(t, filepath.Join(w.home, "threads.json"), threads)
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(file, 0o755); err != nil {
		t.Fatal(err)
	}
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "the limits that bind this seat were not read") || !strings.Contains(said, ": his line") {
		t.Errorf("no limits file to read:\n%s", said)
	}
	write(t, filepath.Join(w.home, "threads.json"), "{half")
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "which seat this thread holds was not read") || !strings.Contains(said, ": his line") {
		t.Errorf("no threads to read:\n%s", said)
	}
	broken := filepath.Join(w.home, "bin", "x")
	_ = os.Remove(broken)
	write(t, broken, "#!/bin/sh\nexit 3\n")
	if err := os.Chmod(broken, 0o755); err != nil {
		t.Fatal(err)
	}
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "x did not answer") || !strings.Contains(said, w.transcript(codieSID)) {
		t.Errorf("an x that fails:\n%s", said)
	}
}

// limits that fill the print, and a newest line of any length and script: some of it always stands, under claude code's own count
func TestAfterACompactionTheNewestLineAlwaysShows(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	var many strings.Builder
	for i := range 300 {
		fmt.Fprintf(&many, "- 24 Dec 14:26, dima: limit %03d %s\n", i, strings.Repeat("word ", 10))
	}
	write(t, filepath.Join(w.state, "lanes", "l1", "limits-codie.md"), many.String())
	for _, size := range []int{400, 500, 590, 700, 2000} {
		w.says(codieSID, typedLine(1, fmt.Sprintf("newest %d %s", size, strings.Repeat("я", size))))
		if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, fmt.Sprintf("newest %d ", size)) {
			t.Errorf("%d characters, none of them shown", size)
		}
	}
	for i := range 40 {
		w.says(codieSID, typedLine(2+i%50, fmt.Sprint(i, " ", strings.Repeat("🐞", 300))))
	}
	// no contract line stands here, so all of it is x's own, and a newline
	if n := len(utf16.Encode([]rune(w.recompacts(codieSID, w.transcript(codieSID))))); n > compactionRoom+1 {
		t.Errorf("%d characters with emoji", n)
	}
	// the line that names the file takes its room from the lines
	rows, err := fittedInFile(slices.Repeat([]string{strings.Repeat("a", 99)}, 30), filepath.Join(w.home, "his.md"), 1000)
	if size := len(strings.Join(rows, "\n")) + 1; err != nil || len(rows) < 2 || size > 1000 {
		t.Errorf("%d rows, %d characters in a room of 1000, %v", len(rows), size, err)
	}
}

// what claude code hands the hook, and what the hook hands on
func TestTheCompactionHookReadsItsInput(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	command := func(role string) string {
		return fmt.Sprintf(`"type":"user","message":{"content":"<command-name>/x:crew-%s</command-name>"},"origin":{"kind":"human"}`, role)
	}
	elsewhere := filepath.Join(w.home, "elsewhere", codieSID+".jsonl")
	write(t, elsewhere, typedLine(1, "his line, far off")+"\n")
	write(t, filepath.Join(w.state, "lanes", "l1", "limits-codie.md"), "- ~~24 Dec 10:00, dima: gone by now~~ lifted 24 Dec 11:00, dima\n")
	if said := w.recompacts(codieSID, elsewhere); !strings.Contains(said, ": his line, far off") || !strings.Contains(said, "no limit binds this seat now") {
		t.Errorf("a transcript only the input names, every limit lifted:\n%s", said)
	}
	if said := w.recompacts("", elsewhere); !strings.Contains(said, "no limit binds this seat now") {
		t.Errorf("no session id in the input, so the transcript's name is it:\n%s", said)
	}
	w.says(clioSID, typedLine(1, "morning"), spoken(2, command("codie")))
	if said := w.recompacts(clioSID, w.transcript(clioSID)); strings.Contains(said, "🛑 STOP") {
		t.Errorf("a later mention of a member's command is no opening:\n%s", said)
	}
	w.says(senseSID, spoken(1, command("verifier")))
	if said := w.recompacts(senseSID, w.transcript(senseSID)); !strings.Contains(said, "you are sixth sense ") || !strings.Contains(said, "/crew-sixth-sense/SKILL.md,") {
		t.Errorf("the role's old name reads as today's:\n%s", said)
	}
	w.says(codieSID, spoken(1, command("codie")))
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "/crew-codie/how-you-work.md, in full") {
		t.Errorf("codie reads both of its files:\n%s", said)
	}
	stub := filepath.Join(w.home, "bin", "x")
	_ = os.Remove(stub)
	write(t, stub, "#!/bin/sh\nprintf '{\"data\":{\"text\":\"run in %s\"}}' \"$PWD\"\n")
	if err := errors.Join(os.Chmod(stub, 0o755), os.Mkdir(filepath.Join(w.home, "frame"), 0o755)); err != nil {
		t.Fatal(err)
	}
	if said := w.recompacts(codieSID, w.transcript(codieSID)); !strings.Contains(said, "run in "+filepath.Join(w.home, "frame")) {
		t.Errorf("x runs from the main checkout:\n%s", said)
	}
}

func TestATranscriptPastItsTimeIsNotReadByHalf(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	w.says(codieSID, typedLine(1, "one"))
	if found, err := readHisLines(w.transcript(codieSID), handoffMark{}, time.Now().Add(-time.Second)); err == nil || len(found.Rows) > 0 {
		t.Errorf("%v %v", found.Rows, err)
	}
}
