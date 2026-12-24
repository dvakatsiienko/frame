package main

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// how a limit is cut out of the text around it: a cut in the wrong place loses one, or opens a fence nobody closes (FRM-793, round 1)
func TestALimitKeepsWhatStandsUnderIt(t *testing.T) {
	t.Parallel()
	const struck = "- ~~23 Dec 10:00, dima: never run this:~~ lifted 23 Dec 11:00, dima"
	for name, c := range map[string]struct {
		text string
		want []string
	}{
		"a block with no indent":            {"- a: never run this\n```sh\nwipe\n```\n- b", []string{"- a: never run this\n  wipe", "- b"}},
		"a block after a blank row":         {"- a\n\n~~~\nwipe\n~~~\n- b", []string{"- a\n  wipe", "- b"}},
		"an indented block":                 {"- a\n  ```sh\n  wipe\n  ```\n- b", []string{"- a\n    wipe", "- b"}},
		"a heading and a blank in a block":  {"- a\n```\n# b\n\n- c\n```\n- d", []string{"- a\n  # b\n  - c", "- d"}},
		"a block that is the bullet":        {"- ~~~\n  wipe\n  it\n  ~~~\n- b", []string{"- wipe\n    it", "- b"}},
		"a block with nothing above":        {"```\nwipe\n```\n- b", []string{"- wipe", "- b"}},
		"a longer mark holds a shorter":     {"- a\n````\n```\nx\n```\n````\n- b", []string{"- a\n  x", "- b"}},
		"two blocks in a row":               {struck + "\n```\nwipe\n```\n- ```\n  never force\n  ```", []string{struck + "\n  wipe", "- never force"}},
		"a mark nobody closed":              {"- a\n~~~\nwipe\n- b\n```sh\nx\n```\n- c", []string{"- a\n  wipe", "- b\n  x", "- c"}},
		"a sentence behind a mark":          {"- ~~~ never push\n- b", []string{"- never push", "- b"}},
		"a block apart from a lifted one":   {struck + "\n\n```\nnever wipe\n```", []string{struck, "- never wipe"}},
		"a bare row after a block":          {"- a\n```\nwipe\n```\nb", []string{"- a\n  wipe", "- b"}},
		"a sentence wrapped with no indent": {"- ask before each\npush to main\n- b", []string{"- ask before each\n  push to main", "- b"}},
		"rows with no bullet":               {"never push\nnever merge", []string{"- never push", "- never merge"}},
		"a bare row under a lifted one":     {"- ~~a~~ lifted 24 Dec 10:00, dima\nnever merge", []string{"- ~~a~~ lifted 24 Dec 10:00, dima", "- never merge"}},
		"a bare row under a none":           {"- none\nnever merge", []string{"- none", "- never merge"}},
		"a bare row with its own day":       {"- a\n24 Dec 10:00, dima: never merge", []string{"- a", "- 24 Dec 10:00, dima: never merge"}},
	} {
		var got []string
		for _, line := range readLimits(c.text, time.Now()) {
			got = append(got, line.Raw)
		}
		if !slices.Equal(got, c.want) {
			t.Errorf("%s:\n%q\nwant\n%q", name, got, c.want)
		}
		if _, unclosed := readFences(strings.Join(got, "\n")); unclosed >= 0 {
			t.Errorf("%s: the lines leave a block open: %q", name, got)
		}
		var again []string
		for _, line := range readLimits(strings.Join(got, "\n"), time.Now()) {
			again = append(again, line.Raw)
		}
		if !slices.Equal(again, got) {
			t.Errorf("%s: read a second time it differs: %q", name, again)
		}
	}
}

// a refusal prints the heading to paste, so the text may hold it twice; a section is read once
func TestASecondSectionOfTheSameNameIsRead(t *testing.T) {
	t.Parallel()
	const doubts = "# doubts and dropped ways\nnone\n"
	for name, c := range map[string]struct{ body, want string }{
		"the first one empty":       {"# limits that bind now\n\n" + doubts + "# limits that bind now\n- a\n", "- a"},
		"both with a line":          {"# limits that bind now\n- a\n" + doubts + "## Limits that bind now:\n- b\n# S\n- c\n", "- a\n\n- b"},
		"three":                     {"# limits that bind now\n- a\n# limits that bind now\n- b\n" + doubts + "# limits that bind now\n- c", "- a\n\n- b\n\n- c"},
		"the second one in a fence": {"# limits that bind now\n- a\n" + doubts + "```\n# limits that bind now\n- b\n```\n", "- a"},
	} {
		body := withOneOfEach(c.body)
		if got := sectionText(body, limitsHeading); got != c.want || sectionText(body, doubtsHeading) == "" {
			t.Errorf("%s: %q, want %q in\n%s", name, got, c.want, body)
		}
		count := func(text string) int { return len(strings.Fields(strings.ReplaceAll(text, "#", ""))) }
		if lost := count(c.body) - count(body); lost != 4*(strings.Count(strings.ToLower(c.body), limitsHeading)-strings.Count(strings.ToLower(body), limitsHeading)) {
			t.Errorf("%s: words went with the heading:\n%s", name, body)
		}
	}
	deeper := withOneOfEach("### limits that bind now\n- a\n" + doubts + "# limits that bind now\n- c\n## app\n- d\n")
	if want := "### limits that bind now\n- a\n\n- c\n##### app\n- d\n\n" + doubts; strings.TrimSpace(deeper) != strings.TrimSpace(want) {
		t.Errorf("a part under a shallower heading:\n%s", deeper)
	}
	lower := withOneOfEach("# limits that bind now\n- a\n## git\n- b\n" + doubts + "# limits that bind now\n- c\n## app\n- d\n# S\n- e\n")
	if want := "# limits that bind now\n- a\n\n- c\n## git\n- b\n## app\n- d\n" + doubts + "# S\n- e\n"; lower != want {
		t.Errorf("parts that stand lower:\n%s", lower)
	}

	w := newHandoffWorld(t)
	written, _ := w.writes(codieSID, "codie", newCST+"\n# limits that bind now\n- never push\n")
	if strings.Count(written, limitsHeading) != 1 || !strings.Contains(sectionText(written, limitsHeading), "never push") {
		t.Errorf("the handoff as written keeps two sections:\n%s", written)
	}
}

func TestWhatAHandoffCannotDoWithALimitIsSaid(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	file := filepath.Join(w.state, "lanes", "l1", "limits-codie.md")
	write(t, file, "- ~~24 Dec 09:00, dima: never merge~~ lifted 24 Dec 10:00, dima\n- 24 Dec 09:00, dima: never push\n")
	w.says(codieSID, typedLine(1, "take over. the old handoff said: never merge"))

	body, got := w.writes(codieSID, "codie", cstWith("- never merge\n- ~~24 Dec 09:00, dima: never push~~ lifted 24 Dec 11:00, dima\n\n## app lane\n- no ui"))

	limits := sectionText(body, limitsHeading)
	if !strings.Contains(limits, "codie: never merge"+unreadLift) || strings.Contains(read(t, file), "codie: never merge") {
		t.Errorf("a brief that quotes a lifted limit is not his word:\n%s\n%s", limits, read(t, file))
	}
	if !strings.Contains(limits, "dima: never push") || !strings.Contains(got.stdout, "still binding") {
		t.Errorf("a strike in the handoff alone lifts nothing, and that is said:\n%s\n%s", limits, got.stdout)
	}
	if his := strings.Index(body, "# "+hisLinesHeading); his < strings.Index(body, "- no ui") || his > strings.Index(body, "# "+doubtsHeading) {
		t.Errorf("his lines stand after the whole part of the limits:\n%s", body)
	}
	if _, got = w.writes(clioSID, "codie", cstWith("- no ui here"), "--author", "clio"); !strings.Contains(got.stdout, "the one live thread «codie» names") {
		t.Errorf("a limit filed by a guess is said: %s", got.stdout)
	}
}

// every shape a block took through the join once: none may leave the text below it in an open block, nor bind a lifted limit again
func TestNoBlockUnderALimitHidesWhatFollows(t *testing.T) {
	t.Parallel()
	const day = "23 Dec 10:00, dima: "
	for name, c := range map[string]struct {
		file, section string
		open          int
	}{
		"a block that is the bullet":       {"", "- ```sh\n  wipe store\n  ```\n- never push\n- ```\n  x\n  ```", 3},
		"a mark nobody closed in the file": {"- " + day + "a\n~~~\nwipe\n- b\n```sh\nx\n```\n- " + day + "never z\n", "none", 3},
		"a block inside the strike":        {"- ~~" + day + "never run:\n  ```sh\n  wipe\n  ```\n  ~~ lifted 23 Dec 11:00, dima\n", "- never run:\n  ```sh\n  wipe\n  ```", 1},
		"a block under the strike":         {"- ~~" + day + "never run this:~~ lifted 23 Dec 11:00, dima\n```sh\nwipe\n```\n", "- " + day + "never run this:\n```sh\nwipe\n```", 0},
		"a tilde block under the strike":   {"- ~~" + day + "never run this~~ lifted 23 Dec 11:00, dima\n~~~\nwipe\n~~~\n", "- never run this", 0},
		"a reason on a second row":         {"- ~~" + day + "never merge~~ lifted 23 Dec 11:00, dima, because\n  the wing is back\n", "- never merge", 0},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newHandoffWorld(t)
			if c.file != "" {
				write(t, filepath.Join(w.state, "lanes", "l1", "limits-codie.md"), c.file)
			}
			// the strike is quoted by the first prompt of one of them alone
			brief := "take over"
			if c.open == 1 {
				brief = "take over: never run: wipe"
			}
			w.says(codieSID, typedLine(1, brief), typedLine(2, "a SECOND line"))
			body, got := w.writes(codieSID, "codie", cstWith(c.section))
			limits := readLimits(sectionText(body, limitsHeading), time.Now())
			if c.open == 0 && len(limits) == 1 && noneLine.MatchString(limits[0].Words) {
				limits = nil
			}
			if len(limits) != c.open || !strings.Contains(sectionText(body, hisLinesHeading), "SECOND") || sectionText(body, doubtsHeading) == "" {
				t.Errorf("%d open, want %d:\n%s\n%s", len(limits), c.open, body, got.stdout)
			}
			if again, _ := w.writes(codieSID, "codie", body); sectionText(again, limitsHeading) != sectionText(body, limitsHeading) {
				t.Errorf("sent again it differs:\n%s\n%s", body, again)
			}
		})
	}
}
