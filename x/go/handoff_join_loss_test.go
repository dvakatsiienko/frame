package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func fileOfHandoff(t *testing.T, got ran) string {
	t.Helper()
	path, _ := got.data["path"].(string)
	if got.code != 0 || path == "" {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
	return filepath.Base(path)
}

// one rewritten twice by the coordinator, then taken over by its own thread
func TestARewrittenHandoffStaysItsThreads(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	write(t, filepath.Join(w.state, "lanes", "l1", "limits-codie.md"), "- 24 Dec 14:26, dima: codie's own\n")
	w.says(codieSID, typedLine(1, "to codie"))
	_, got := w.writes(codieSID, "codie", newCST)
	for i := range 2 {
		var body string
		w.says(codieSID, typedLine(2+i, fmt.Sprint("later ", i)))
		// no other codie is known by now, so its mark alone says whose it is
		write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"coordinator"},{"sessionId":%q,"role":"codie","lane":"l2"}]}`, clioSID, senseSID))
		body, got = w.writes(clioSID, "codie", newCST, "--author", "clio", "--replaces", fileOfHandoff(t, got))
		his := sectionText(body, hisLinesHeading)
		if !strings.Contains(body, "codie's own") || strings.Count(his, ": to codie") > 1 || !strings.Contains(his, fmt.Sprint("later ", i)) {
			t.Errorf("rewrite %d:\n%s\n%s", i, body, got.stdout)
		}
	}
	if marks, _ := filepath.Glob(filepath.Join(w.state, "threads", "handoff-marks", "*.json")); len(marks) != 1 || !strings.Contains(read(t, marks[0]), fileOfHandoff(t, got)) {
		t.Errorf("codie's mark names the newest: %v", marks)
	}

	// a handoff no mark names: no seat is guessed, though one codie lives, and the lines it held stay
	stray := "codie--stray--20261224T100000Z.md"
	write(t, filepath.Join(w.root, stray), "# META\n\n## "+hisLinesHeading+"\n- 24 Dec 10:00: held by the old one\n  ```\n  # S\n\n# S\nold\n")
	files := storeFiles(w.root)
	at := slices.IndexFunc(files, func(f string) bool { return strings.Contains(f, "stray") })
	body, got := w.writes(clioSID, "codie", newCST, "--author", "clio", "--replaces", files[at])
	if his := sectionText(body, hisLinesHeading); his != "- 24 Dec 10:00: held by the old one\n  ```\n  # S" || !strings.Contains(got.stdout, "no limits were joined") {
		t.Errorf("a stray one:\n%s\n%s", body, got.stdout)
	}
}

// what does not read is said, and nothing already held goes with it
func TestAnUnreadPieceCostsNoLineOfHis(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	w.says(codieSID, typedLine(1, "one"))
	_, got := w.writes(codieSID, "codie", newCST)
	mark := filepath.Join(w.state, "threads", "handoff-marks", codieSID+".json")

	write(t, mark, "{half")
	w.says(codieSID, typedLine(2, "two"))
	body, got := w.writes(codieSID, "codie", newCST, "--replaces", fileOfHandoff(t, got))
	if his := sectionText(body, hisLinesHeading); !strings.Contains(his, ": one") || !strings.Contains(his, ": two") || !strings.Contains(got.stdout, "from the thread's start") {
		t.Errorf("a broken mark:\n%s\n%s", his, got.stdout)
	}
	if !strings.Contains(read(t, mark), `"bytes"`) {
		t.Errorf("the mark is not written anew: %s", read(t, mark))
	}

	if err := os.Remove(w.transcript(codieSID)); err != nil {
		t.Fatal(err)
	}
	body, got = w.writes(codieSID, "codie", newCST+"\n## "+hisLinesHeading+"\n- 24 Dec 9:00: typed by hand\n", "--replaces", fileOfHandoff(t, got))
	if his := sectionText(body, hisLinesHeading); !strings.Contains(his, ": two") || !strings.Contains(his, "typed by hand") || !strings.Contains(got.stdout, "no transcript here") {
		t.Errorf("no transcript:\n%s\n%s", his, got.stdout)
	}
}

func TestAnotherTranscriptUnderTheSamePathHidesNothing(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "t.jsonl")
	write(t, path, typedLine(1, "one")+"\n")
	info, _ := os.Stat(path)
	mark := handoffMark{Transcript: path, Bytes: info.Size(), Before: bytesBefore(path, info.Size()), At: time.Now().Add(-59 * time.Minute)}
	texts := func() (texts []string) {
		found, err := readHisLines(path, mark, time.Now().Add(time.Minute))
		if err != nil {
			t.Error(err)
		}
		for _, row := range found.Rows {
			texts = append(texts, row.Text)
		}
		return texts
	}
	write(t, path, typedLine(1, "one")+"\n"+typedLine(0, "stamped before")+"\n")
	if got := texts(); !slices.Equal(got, []string{"stamped before"}) {
		t.Errorf("the same file, grown: %v", got)
	}
	write(t, path, typedLine(1, "stamped late")+"\n"+typedLine(0, "an old one")+"\n"+typedLine(3, "new")+"\n")
	if got := texts(); !slices.Contains(got, "stamped late") || !slices.Contains(got, "new") {
		t.Errorf("another file, by its time: %v", got)
	}
}

func TestSectionsAreReadAsMarkdownReadsThem(t *testing.T) {
	t.Parallel()
	const his = "# " + hisLinesHeading + "\n- 24 Dec: look\n  ```\n  # S\n- 24 Dec: ```sh\n"
	for name, c := range map[string]struct{ cst, heading, want string }{
		"a deeper heading ends it":        {"# limits that bind now\n- a\n## S\nmove\n", limitsHeading, "- a"},
		"a row of inline code":            {"```x```\n# limits that bind now\n- a\n# S\n", limitsHeading, "- a"},
		"a longer fence round a short":    {"````\n```\n# limits that bind now\n- shown\n````\n# limits that bind now\n- a\n", limitsHeading, "- a"},
		"a fence he pasted":               {his + "# limits that bind now\n- a\n", limitsHeading, "- a"},
		"his lines end at a real heading": {his + "\n# S\nmove\n", hisLinesHeading, "- 24 Dec: look\n  ```\n  # S\n- 24 Dec: ```sh"},
		"his heading shown in a fence":    {"```\n# " + hisLinesHeading + "\n```\n# limits that bind now\n- a\n", limitsHeading, "- a"},
	} {
		if got := sectionText(c.cst, c.heading); got != c.want {
			t.Errorf("%s: %q, want %q", name, got, c.want)
		}
	}

	w := newHandoffWorld(t)
	_, got := w.writes(codieSID, "codie", newCST+"\n```\nopen\n")
	if got.code != 2 || !strings.Contains(got.stdout, "is never closed") || !strings.Contains(got.next, " < ") || len(storeFiles(w.root)) != 0 {
		t.Errorf("an open fence: exit %d %s", got.code, got.stdout)
	}
	if _, got = w.writes(codieSID, "codie", "## META\nx\n"); !strings.Contains(got.stdout, `\n## `+limitsHeading) {
		t.Errorf("the headings to paste stand at another depth: %s", got.stdout)
	}
	body, _ := w.writes(codieSID, "codie", newCST+"\n# R\nit says: "+markSentence+"\n")
	if !strings.HasPrefix(body, markSentence) {
		t.Errorf("a quote of the sentence takes the one on top away:\n%s", body)
	}
}

func TestReadLimitTellsALiftedLineFromAnOpenOne(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.Local)
	at := func(day, hour, minute int) time.Time { return time.Date(2026, 12, day, hour, minute, 0, 0, time.Local) }
	for raw, c := range map[string]struct {
		words    string
		isStruck bool
		lifted   time.Time
	}{
		"- 24 Dec 14:26, dima: never X.":                              {"never x", false, time.Time{}},
		"- ~~24 Dec 10:00, dima: never X~~ lifted 24 Dec 11:00, dima": {"never x", true, at(24, 11, 1)},
		"- 24 Dec 10:00, dima: ~~never X~~ lifted 24 Dec, dima":       {"never x", true, at(25, 0, 0)},
		"- ~~never X~~, lifted by dima, 24 Dec 11:00":                 {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ (lifted 2026-12-24 11:00)":                     {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted by dima":                                {"never x", true, time.Time{}},
		"- ~~BYT-1~~ BYT-123: build nothing":                          {"~~byt-1~~ byt-123: build nothing", false, time.Time{}},
		"- ~~never X~~":                                               {"~~never x~~", false, time.Time{}},
		"- ~~BYT-1~~ BYT-123: nothing, ~~nor merge~~ lifted 24 Dec":   {"~~byt-1~~ byt-123: nothing, ~~nor merge~~ lifted 24 dec", false, time.Time{}},
		"- 24 Dec 10:00, dima: never X\n  ~~never Y~~ lifted 24 Dec":  {"never x ~~never y~~ lifted 24 dec", false, time.Time{}},
		"- ~~never X~~ Lifted 24 Dec at 11:00, dima":                  {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ → **lifted** 24 Dec (11:00)":                   {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ _lifted_ at 11:00 on 24 December, dima":        {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted Dec 24, 2026 11:00":                     {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted 24 Dec, dima: the 10:00 call is over":   {"never x", true, at(25, 0, 0)},
		"- ~~never X~~ lifted 11:00 Dec 24, dima":                     {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted 24th Dec 11:00, dima":                   {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted Dec 24th at 11:00:30":                   {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted 2026-12-24T11:00, dima":                 {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted 24 Dec 11:00, dima: the 2026-12-31 one": {"never x", true, at(24, 11, 1)},
		"- ~~never X~~ lifted 24 Dec by the wing while it ran 11:00":  {"never x", true, at(25, 0, 0)},
		"- ~~never X~~ lifted 24 Dec, ~~never Y~~":                    {"~~never x~~ lifted 24 dec, ~~never y~~", false, time.Time{}},
		"- 24 Dec 14:26, codie: never X" + unreadLift:                 {"never x", false, time.Time{}},
	} {
		got := readLimit(raw, now)
		if got.Words != c.words || got.IsStruck != c.isStruck || !got.LiftedAt.Equal(c.lifted) {
			t.Errorf("%s: %+v", raw, got)
		}
	}
	rows := readLimits("# limits\n\n#4521 must not merge\n---\n| --- | --- |\n- \n<!-- never on friday -->\n## on the vm\n- one suite\n", now)
	var words []string
	for _, row := range rows {
		words = append(words, row.Words)
	}
	if !slices.Equal(words, []string{"#4521 must not merge", "<!-- never on friday -->", "one suite"}) {
		t.Errorf("rows kept: %q", words)
	}
}

func TestALiftedLimitNamedAgainBindsOnlyByHisWords(t *testing.T) {
	t.Parallel()
	now := time.Now()
	const file = "- ~~never X~~ lifted 24 Dec 2025 11:00, dima\n- ~~never Y~~ lifted by dima\n"
	unread := func(string, time.Time) (time.Time, bool, error) { return time.Time{}, false, errors.New("gone") }
	joined := joinLimits("- never X\n- never Y", file, "codie", now, unread)
	if len(joined.Added) != 0 || len(joined.Section) != 1 || !strings.HasSuffix(joined.Section[0], ", codie: never X"+unreadLift) || !slices.Equal(joined.TakenOut, []string{"- never Y"}) {
		t.Errorf("his words unread: %+v", joined)
	}
	said := func(string, time.Time) (time.Time, bool, error) { return now, true, nil }
	again := joinLimits(joined.Section[0], file, "codie", now, said)
	if len(again.Added) != 1 || !strings.HasSuffix(again.Added[0], ", dima: never X") {
		t.Errorf("read the next time: %+v", again)
	}
}
