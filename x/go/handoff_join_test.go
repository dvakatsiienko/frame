package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"
)

const (
	clioSID   = "c1100000-0000-4000-8000-000000000001"
	codieSID  = "c0d1e000-0000-4000-8000-000000000002"
	senseSID  = "5e45e000-0000-4000-8000-000000000003"
	wingSID   = "41460000-0000-4000-8000-000000000004"
	tildeSID  = "711de000-0000-4000-8000-000000000005"
	noRoleSID = "90000000-0000-4000-8000-000000000006"
)

type handoffWorld struct {
	t                 *testing.T
	home, root, state string
	env               []string
}

func newHandoffWorld(t *testing.T) handoffWorld {
	t.Helper()
	w := handoffWorld{t: t, home: t.TempDir()}
	w.root, w.state = filepath.Join(w.home, "handoffs"), filepath.Join(w.home, "state")
	write(t, filepath.Join(w.home, "threads.json"), fmt.Sprintf(`{"v":1,"threads":[{"sessionId":%q,"role":"coordinator"},{"sessionId":%q,"role":"codie","lane":"l1"},{"sessionId":%q,"role":"sixth-sense","lane":"l1"},{"sessionId":%q,"role":"wing","wing":2},{"sessionId":%q,"role":"tilde"}]}`,
		clioSID, codieSID, senseSID, wingSID, tildeSID))
	w.env = []string{"HOME=" + w.home, "X_PROJECTS=" + filepath.Join(w.home, "projects"), "X_THREADS=" + filepath.Join(w.home, "threads.json"), "X_STATE=" + w.state, "HANDOFF_STORE_ROOT=" + w.root}
	return w
}

func (w handoffWorld) transcript(sid string) string {
	return filepath.Join(w.home, "projects", "-a", sid+".jsonl")
}

func (w handoffWorld) says(sid string, lines ...string) {
	w.t.Helper()
	path := w.transcript(sid)
	had, _ := os.ReadFile(path)
	write(w.t, path, string(had)+strings.Join(lines, "\n")+"\n")
}

func typedLine(minute int, text string) string {
	return spoken(minute, fmt.Sprintf(`"type":"user","message":{"content":%q},"origin":{"kind":"human"}`, text))
}

// one own handoff of a session; body and the answer
func (w handoffWorld) writes(sid, role, cst string, more ...string) (string, ran) {
	w.t.Helper()
	argv := append([]string{"handoff", "write", "--audience", role, "--author", role, "--slug", fmt.Sprintf("n%d", time.Now().UnixNano())}, more...)
	got := xStoreEnv(w.t, append(w.env, "CLAUDE_CODE_SESSION_ID="+sid), cst, argv...)
	if got.code != 0 {
		return "", got
	}
	return read(w.t, got.data["path"].(string)), got
}

func regexpFind(pattern, text string) string { return regexp.MustCompile(pattern).FindString(text) }

func cstWith(limits string) string { return strings.Replace(newCST, "none", limits, 1) }

func sectionText(cst, heading string) string {
	section, _ := sectionOf(strings.Split(cst, "\n"), heading)
	return section.Text
}

// FRM-793 exits 1 and 4
func TestAHandoffWithoutItsTwoSectionsIsRefusedAndKept(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	for name, c := range map[string]struct {
		cst     string
		missing []string
	}{
		"neither":               {"# META\nx\n", []string{limitsHeading, doubtsHeading}},
		"one":                   {"# META\nx\n## Limits That Bind Now\nnone\n", []string{doubtsHeading}},
		"a bare bullet under":   {"# META\n# limits that bind now\n- \n# doubts and dropped ways\nnone\n", []string{limitsHeading}},
		"both, nothing under":   {"# META\n# limits that bind now\n# doubts and dropped ways\n", []string{limitsHeading, doubtsHeading}},
		"named inside a fence":  {"# META\n```\n# limits that bind now\nnone\n```\n# doubts and dropped ways\nnone\n", []string{limitsHeading}},
		"only a deeper heading": {"# limits that bind now\n## git\n# doubts and dropped ways\nnone", []string{limitsHeading}},
	} {
		_, got := w.writes(codieSID, "codie", c.cst)
		if got.code != 2 || len(storeFiles(w.root)) != 0 {
			t.Fatalf("%s: exit %d, store %v", name, got.code, storeFiles(w.root))
		}
		for _, heading := range []string{limitsHeading, doubtsHeading} {
			if strings.Contains(got.stdout, `\n# `+heading) != slices.Contains(c.missing, heading) {
				t.Errorf("%s: names the wrong headings: %s", name, got.stdout)
			}
		}
		command, kept, _ := strings.Cut(got.next, " < ")
		if !strings.HasPrefix(command, "x handoff write --audience codie --author codie --slug n") || read(t, kept) != c.cst {
			t.Errorf("%s: the next command sends no kept text: %s", name, got.next)
		}
	}
	body, got := w.writes(codieSID, "codie", "intro\n\n"+strings.Replace(newCST, "# doubts and dropped ways", "### Doubts and dropped ways:", 1))
	if got.code != 0 || !strings.HasPrefix(body, markSentence+"\n\nintro") {
		t.Fatalf("none under each passes, the sentence on top: %s\n%s", got.stdout, body)
	}
	again, _ := w.writes(codieSID, "codie", body)
	if strings.Count(again, markSentence) != 1 {
		t.Errorf("the sentence stands twice:\n%s", again)
	}
	peek := xStoreEnv(t, w.env, "", "handoff", "peek", storeFiles(w.root)[0])
	if meta, _ := peek.data["meta"].(string); !strings.HasPrefix(meta, "# META") || strings.Contains(meta, markSentence) {
		t.Errorf("peek prints more than META: %q", meta)
	}
}

// FRM-793 exits 2 and 3
func TestLimitsJoinTheHandoffAndTheFile(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	file := filepath.Join(w.state, "lanes", "l1", "limits-codie.md")
	today := time.Now().Add(-40 * time.Minute)
	struck := "- ~~24 Dec 10:00, dima: never push on friday~~ lifted " + today.Format("2 Jan 15:04") + ", dima"
	open := "- 24 Dec 14:26, dima: build nothing for BYT-123\n- 24 Dec 14:27, clio guess: the vm holds one suite\n  and its twin"
	write(t, file, "# limits\n\n"+open+"\n"+struck+"\n")
	w.says(codieSID, typedLine(1, "start"), typedLine(5, "never push on friday"))

	body, _ := w.writes(codieSID, "codie", newCST)
	if got := sectionText(body, limitsHeading); got != open {
		t.Errorf("«none» holds the open lines, word for word:\n%s", got)
	}

	section := "- 24 Dec 15:00, dima: no word to Speak\n- Never  push on Friday.\n- stay out of _clio"
	for range 2 {
		body, got := w.writes(codieSID, "codie", cstWith(section))
		text, limits := sectionText(body, limitsHeading), got.data["limits"].(map[string]any)
		if !strings.Contains(text, "dima: no word to Speak") || strings.Contains(text, "riday") || !strings.Contains(text, ", codie: stay out of _clio") {
			t.Errorf("the section:\n%s", text)
		}
		if taken := fmt.Sprint(limits["takenOut"]); !strings.Contains(taken, "Never  push on Friday.") {
			t.Errorf("the answer names no lifted line: %v", limits)
		}
	}
	if text := read(t, file); strings.Count(text, "no word to Speak") != 1 || strings.Count(text, "stay out of _clio") != 1 || !strings.Contains(text, struck) {
		t.Errorf("the file:\n%s", text)
	}

	w.says(codieSID, typedLine(50, "again: Never push on friday, please"))
	body, _ = w.writes(codieSID, "codie", cstWith("- never push on friday"))
	bound := regexpFind(`(?m)^- \d+ \w+ \d\d:\d\d, dima: never push on friday$`, sectionText(body, limitsHeading))
	if bound == "" || !strings.Contains(read(t, file), "\n"+bound+"\n") {
		t.Errorf("said again after the strike, it binds in both:\n%s\n%s", body, read(t, file))
	}

	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(file, 0o755); err != nil {
		t.Fatal(err)
	}
	body, got := w.writes(codieSID, "codie", cstWith("- 24 Dec 15:00, dima: kept as typed"))
	if got.code != 0 || !strings.Contains(sectionText(body, limitsHeading), "kept as typed") || !strings.Contains(got.stdout, "the limits were not read") {
		t.Errorf("a file that does not read: exit %d %s", got.code, got.stdout)
	}
}

// FRM-793 exit 6
func TestEachSeatHasItsOwnLimits(t *testing.T) {
	t.Parallel()
	seats := map[string]thread{
		"lanes/l1/limits-codie.md":       {Role: "codie", Lane: "l1"},
		"lanes/l1/limits-sixth-sense.md": {Role: "sixth-sense", Lane: "l1"},
		"threads/limits-coordinator.md":  {Role: "coordinator", Lane: "l1"},
		"threads/limits-wing-1.md":       {Role: "wing", Wing: 1},
		"threads/limits-wing-2.md":       {Role: "wing", Wing: 2},
		"threads/limits-tilde.md":        {Role: "tilde"},
		"threads/limits-codie.md":        {Role: "codie"},
	}
	for want, seat := range seats {
		seat.SessionID = fmt.Sprint(time.Now().UnixNano())
		if got := limitsPath(seat); got != filepath.Join(stateDir(), want) {
			t.Errorf("%+v: %s, want %s", seat, got, want)
		}
	}
	if got := limitsPath(thread{SessionID: noRoleSID}); got != "" {
		t.Errorf("no role, no file: %s", got)
	}

	w := newHandoffWorld(t)
	write(t, filepath.Join(w.state, "lanes", "l1", "limits-codie.md"), "- 24 Dec 14:26, dima: codie's own\n")
	write(t, filepath.Join(w.state, "threads", "limits-coordinator.md"), "- 24 Dec 14:26, dima: clio's own\n")
	w.says(codieSID, typedLine(1, "to codie, one"))
	w.says(clioSID, typedLine(1, "to clio, one"))
	first, _ := w.writes(codieSID, "codie", newCST)
	w.writes(clioSID, "clio", newCST)
	w.says(codieSID, typedLine(2, "to codie, two"))
	w.says(clioSID, typedLine(2, "to clio, two"))
	mark := read(t, filepath.Join(w.state, "threads", "handoff-marks", clioSID+".json"))

	replaces := storeFiles(w.root)[slices.IndexFunc(storeFiles(w.root), func(f string) bool { return strings.HasPrefix(f, "codie--") })]
	rewritten := xStoreEnv(t, append(w.env, "CLAUDE_CODE_SESSION_ID="+clioSID), newCST, "handoff", "write", "--audience", "codie", "--author", "clio", "--slug", "rewritten", "--replaces", replaces)
	body := read(t, rewritten.data["path"].(string))
	if !strings.Contains(first, "codie's own") || !strings.Contains(body, "codie's own") || strings.Contains(body, "clio, ") || strings.Contains(body, "clio's own") {
		t.Errorf("codie's limits alone:\n%s", body)
	}
	if his := sectionText(body, hisLinesHeading); !strings.Contains(his, "to codie, one") || !strings.Contains(his, "to codie, two") {
		t.Errorf("the replaced one's lines and the newer ones:\n%s", his)
	}
	if after := read(t, filepath.Join(w.state, "threads", "handoff-marks", clioSID+".json")); after != mark {
		t.Errorf("clio's mark moved: %s", after)
	}
	next, _ := w.writes(clioSID, "clio", newCST)
	if his := sectionText(next, hisLinesHeading); !strings.Contains(his, ": to clio, one\n") || !strings.HasSuffix(his, ": to clio, two") {
		t.Errorf("clio's next holds her last one's lines and the newer:\n%s", his)
	}

	tilde, got := w.writes(tildeSID, "tilde", newCST)
	if got.code != 0 || sectionText(tilde, limitsHeading) != "none" {
		t.Errorf("tilde writes her own: %s", got.stdout)
	}
	stray, got := w.writes("", "designer", newCST)
	if got.code != 0 || strings.Contains(stray, hisLinesHeading) || !strings.Contains(got.stdout, "no limits were joined") {
		t.Errorf("a thread nobody knows: %s", got.stdout)
	}
}

// FRM-793 exits 8, 9 and 10: each shape as real records hold it
func TestHisLinesStandInTheHandoffWordForWord(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	w.says(codieSID,
		typedLine(1, "the brief that started codie"),
		typedLine(2, "typed, with a # heading\n# not a section\nand its end"),
		spoken(3, `"type":"attachment","attachment":{"type":"queued_command","prompt":"typed while it ran","origin":{"kind":"human"}}`),
		spoken(4, `"type":"attachment","attachment":{"type":"queued_command","prompt":"sent from herdr","origin":{"kind":"plugin","name":"x-mod-stash","asUser":true}}`),
		spoken(5, `"type":"attachment","attachment":{"type":"hook_additional_context","content":["orbit: dima marked 2 asks. answer each\n- o2 🛎️ accepted from herdr: the lime button (your pick: pink) · his steer: «not lime»\n- o3 🛎️ accepted: a mark alone (your pick: c)"]}`),
		spoken(5, `"type":"user","message":{"content":"💥 o5 is wrong, never merge it"},"origin":{"kind":"human"},"n":2`),
		spoken(5, `"type":"user","message":{"content":"💥 o5 is wrong, never merge it"},"origin":{"kind":"human"},"n":2`),
		typedLine(6, "[ask] from Duet: where is the shelf"),
		typedLine(7, `<hc from="t1">a peer through herdr`),
		typedLine(8, "💥 o5 ticked"),
		spoken(9, `"type":"user","message":{"content":"<cross-session-message from=\"a\">dima said «typed, a peer's quote»</cross-session-message>"},"origin":{"kind":"peer"}`),
		spoken(10, `"type":"user","message":{"content":"a job's notice"},"origin":{"kind":"task-notification"}`),
		spoken(11, `"type":"user","isMeta":true,"message":{"content":"a skill's body"}`),
		spoken(12, `"type":"user","isCompactSummary":true,"message":{"content":"a summary: dima said typed"}`),
		spoken(13, `"type":"attachment","attachment":{"type":"queued_command","prompt":"a plugin's own word","origin":{"kind":"plugin","name":"x-mod-stash"}}`),
		spoken(14, `"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t","content":"dima wrote: a tool's"}]},"toolUseResult":{}`),
	)
	body, got := w.writes(codieSID, "codie", newCST)
	want := []string{", the prompt that started this thread: the brief that started codie",
		": typed, with a # heading\n  # not a section\n  and its end", ": typed while it ran", ": sent from herdr",
		", on «the lime button»: not lime", ": 💥 o5 is wrong, never merge it", ", from Duet: [ask] from Duet: where is the shelf"}
	his := sectionText(body, hisLinesHeading)
	entries := strings.Split(his, "\n- ")
	if len(entries) != len(want) || got.data["hisLines"] != float64(len(want)) {
		t.Fatalf("%d lines, want %d:\n%s", len(entries), len(want), his)
	}
	for i, entry := range entries {
		if !strings.HasSuffix(entry, want[i]) || regexpFind(`^(- )?\d+ \w+ \d\d:\d\d[,:]`, entry) == "" {
			t.Errorf("line %d:\n%q\nwant it to end\n%q", i, entry, want[i])
		}
	}
	if doubts := sectionText(body, doubtsHeading); doubts != "none" {
		t.Errorf("his heading broke a section: %q", doubts)
	}

	// a refused write and one for another thread leave the mark, a line written late by its stamp is still new
	w.says(codieSID, typedLine(1, "stamped before, written after"))
	w.writes(codieSID, "codie", "# META\n")
	w.writes(codieSID, "sixth-sense", newCST)
	body, _ = w.writes(codieSID, "codie", newCST)
	if his := sectionText(body, hisLinesHeading); !strings.HasSuffix(his, "\n- "+regexpFind(`\d+ \w+ \d\d:\d\d: stamped before, written after`, his)) || strings.Count(his, ": sent from herdr") != 1 {
		t.Errorf("the last own one's lines once more, then the new:\n%s", his)
	}
	w.says(codieSID, typedLine(20, "after the handoff"))
	for sid, want := range map[string]string{codieSID: "after the handoff", clioSID: "none written yet"} {
		if sid == clioSID {
			w.says(sid, typedLine(1, want))
		}
		found := xIn(t, w.home, append(w.env, "X_SESSIONS="+w.home), "thread", "search", sid, "--who", "dima", "--since", "last-handoff")
		if rows, _ := found.data["rows"].([]any); len(rows) != 1 || !strings.Contains(found.stdout, want) || (sid == codieSID) != strings.Contains(found.stdout, `"handoff":"codie--`) {
			t.Errorf("the search since the last handoff: %s", found.stdout)
		}
	}
	if all := xIn(t, w.home, append(w.env, "X_SESSIONS="+w.home), "thread", "search", "--all", "plum", "--since", "last-handoff"); all.code != 2 {
		t.Errorf("every thread's last handoff is no window: %s", all.stdout)
	}
	for range 2 {
		w.writes(codieSID, "codie", newCST)
	}
	if body, _ = w.writes(codieSID, "codie", newCST); sectionText(body, hisLinesHeading) != "none" {
		t.Errorf("nothing new:\n%s", body)
	}
}

func TestHisLinesPastTheRoomStandWholeInAFile(t *testing.T) {
	t.Parallel()
	w := newHandoffWorld(t)
	paste := "paste " + strings.Repeat("щось ", 1400) + "end of paste"
	for i := range 17 {
		text := fmt.Sprintf("line %02d %s", i, strings.Repeat("word ", 130))
		if i == 9 {
			text = paste
		}
		w.says(codieSID, typedLine(i, text))
	}
	body, _ := w.writes(codieSID, "codie", newCST)
	his := sectionText(body, hisLinesHeading)
	path := regexpFind(`/\S+\.md`, his)
	whole := read(t, path)
	if n := len([]rune(his)); n > hisLinesRoom {
		t.Errorf("%d characters", n)
	}
	for i := range 17 {
		if head := fmt.Sprintf(": line %02d ", i); i != 9 && !strings.Contains(whole, head) {
			t.Errorf("the file lacks line %d", i)
		}
	}
	if !strings.Contains(whole, strings.TrimSpace(paste)) || !strings.Contains(his, ": line 16 "+strings.TrimSpace(strings.Repeat("word ", 130))) || strings.Contains(his, ": line 00 ") {
		t.Errorf("the newest whole in the section, the rest in %s:\n%s", path, his)
	}
	if !strings.Contains(his, " […] ") || !strings.Contains(his, "end of paste (cut, ") {
		t.Errorf("the paste shows both its ends:\n%s", his)
	}
}
