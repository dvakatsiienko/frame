package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

const (
	searchedSID = "aaaaaaaa-1111-4111-8111-111111111111"
	siblingSID  = "aaaaaaaa-2222-4222-8222-222222222222"
)

type searchWorld struct {
	t        *testing.T
	home     string
	store    string
	projects string
	env      []string
}

// two transcripts of one id start, the first one's thread live and named; a line is `<minute> <json fields>`
func newSearchWorld(t *testing.T, lines ...string) searchWorld {
	t.Helper()
	w := searchWorld{t: t, home: t.TempDir()}
	w.projects, w.store = filepath.Join(w.home, ".claude", "projects"), filepath.Join(w.home, "threads.json")
	sessions := t.TempDir()
	write(t, filepath.Join(sessions, "s.json"), fmt.Sprintf(`{"sessionId":%q,"pid":%d,"name":"⚡ 🔧 cli | FRM-1"}`, searchedSID, os.Getpid()))
	write(t, w.store, `{"v":1,"threads":[]}`)
	write(t, filepath.Join(w.projects, "-a", searchedSID+".jsonl"), strings.Join(lines, "\n"))
	write(t, filepath.Join(w.projects, "-b", siblingSID+".jsonl"), spoken(1, `"type":"user","message":{"content":"a plum in the other thread"},"origin":{"kind":"human"}`)+"\n")
	w.env = []string{"HOME=" + w.home, "X_PROJECTS=" + w.projects, "X_THREADS=" + w.store, "X_SESSIONS=" + sessions, "X_STATE=" + filepath.Join(w.home, "state"), "X_TRACE=1"}
	return w
}

// FRM-786 exit 50: his words whole, however they quote, and an app's block never among them
func TestThreadSearchKeepsHisWordsWhole(t *testing.T) {
	t.Parallel()
	const herdr = "in herdr while you worked; it joins this turn as his own words:\n"
	hook := func(text string) string {
		return fmt.Sprintf(`"type":"attachment","attachment":{"type":"hook_additional_context","content":[%q]}`, text)
	}
	typed := func(blocks ...string) string {
		for i := range blocks {
			blocks[i] = fmt.Sprintf(`{"type":"text","text":%q}`, blocks[i])
		}
		return `"type":"user","message":{"content":[` + strings.Join(blocks, ",") + `]},"origin":{"kind":"human"}`
	}
	const quoting = "say «one»\n\nthen «two»\n«three» and end»\n\nlast"
	w := newSearchWorld(t,
		spoken(1, hook("🥎 dima wrote this "+herdr+"«"+quoting+"»")),
		spoken(2, hook("🥎 dima wrote these 2, in order, "+herdr+"«first»\n«second»")),
		spoken(3, hook("🥎 dima wrote these 2, in order, "+herdr+"«a»\n«b»\n«c»")),
		spoken(4, `"type":"user","message":{"content":`+fmt.Sprintf("%q", "The x-mod-stash plugin sent a message:\n🥎 dima wrote this "+herdr+"«"+quoting+"»\n\nThis is how Claude Code surfaces a prompt a plugin submits")+`},"origin":{"kind":"plugin","name":"x-mod-stash"}`),
		spoken(5, typed("before", "<system-reminder>\nthe app's\n</system-reminder>", "after")),
		spoken(6, typed("words\n<system-reminder>\nthe app's\n</system-reminder>")),
		spoken(7, typed("the `<system-reminder>` tag and its `</system-reminder>` end")),
		spoken(8, hook("orbit: dima marked an ask. answer each\n- a51 wrong assumption: the vm is small · his steer: «it is not»")),
	)
	data, _, failed := w.search(searchedSID, "--who", "dima", "--full")
	var texts []string
	for _, row := range data.Rows {
		texts = append(texts, row.Text)
	}
	want := []string{quoting, "first", "second", "a»\n«b»\n«c", quoting, "before\nafter", "words", "the `<system-reminder>` tag and its `</system-reminder>` end", "a51 wrong assumption · «it is not»"}
	if !slices.Equal(texts, want) || data.Rows[len(want)-1].About != "the vm is small" {
		t.Errorf("%s\n got %q\nwant %q\nabout %+v", failed, texts, want, data.Rows[len(data.Rows)-1])
	}
}

// what the board and the apps say around his words, near what he types himself
func TestHisWordsEndWhereTheModsBegin(t *testing.T) {
	t.Parallel()
	const head, note = "🥎 dima wrote this in herdr while you worked; it joins this turn as his own words:\n", "🥎 the line above opening «dima on» is his note on words he selected: answer it in this reply."
	e := transcriptEntry{UUID: "u"}
	for name, c := range map[string]struct{ said, want string }{
		"a note's line, a paragraph below": {"«dima on \"x\": why?»\n\n" + note, "dima on \"x\": why?"},
		"a note's line, right below":       {"«ship it»\n" + note, "ship it"},
		"many notes, a grade, a reaction":  {"«ship it»\n\n🥎 2 of the lines above opening «dima on» are his notes.\n\n🎚️ grade: dima graded 👍 \"x\": keep «this»\nshape\n\n🎚️ dima graded a reply: name it «so».\n\n🫟 dima reacted 👍 «good» to: «I can push»", "ship it"},
		"a kind it does not know":          {"«ship it»\n\n❓ unknown kind «x»: a row from herdr:\n«the row»", "ship it"},
		"a reaction whose quote runs on":   {"«ship it»\n\n🫟 dima reacted 👍 «good» to: «I can\n\npush» · reacted before your message", "ship it"},
		"a reaction he took back":          {"«ship it»\n\n" + note + "\n\n🫟 dima took back 👍 on: «I can»", "ship it"},
		"his own ends with such a line":    {"«cut this:\n" + note + "»", "cut this:\n" + note},
		"his own holds one":                {"«what is\n❓ unknown kind «x»: a row\nand fix the door»\n" + note, "what is\n❓ unknown kind «x»: a row\nand fix the door"},
		"his own pastes a reaction":        {"«see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\n\nwhat is this line?»", "see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\n\nwhat is this line?"},
		"his paste, then a real one":       {"«see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\n\nwhat is it?»\n\n🫟 dima reacted 👍 «good» to: «z»", "see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\n\nwhat is it?"},
		"a tail of a shape nobody knows":   {"«ship it»\n\na line the board never said", "ship it"},
		"his paste of a quote cut open":    {"«see «x»\n\n🫟 dima reacted 👍 «good» to: «I can «pu…»\n\nwhat is this line?»", "see «x»\n\n🫟 dima reacted 👍 «good» to: «I can «pu…»\n\nwhat is this line?"},
		"his own unclosed quote":           {"«see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\n\nwhat is « this line?»", "see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\n\nwhat is « this line?"},
		"his paste cut inside its quote":   {"«why «x»\n\n🫟 dima reacted 👍 «good» to: «I can\n\nwhat is this?»", "why «x»\n\n🫟 dima reacted 👍 «good» to: «I can\n\nwhat is this?"},
		"his line right under his paste":   {"«see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\nwhat is « this line?»", "see «x»\n\n🫟 dima reacted 👍 «good» to: «y»\nwhat is « this line?"},
		"a quote over two lines, then one": {"«ship it»\n\n🫟 dima reacted 👍 «good» to: «I can\npush»\n🫟 dima reacted 👍 «good» to: «z»", "ship it"},
		"his paste ends on a reaction":     {"«see «x»\n\n🫟 dima reacted 👍 «good» to: «y»»", "see «x»\n\n🫟 dima reacted 👍 «good» to: «y»"},
		"his line goes on past a quote":    {"«see «x» and « now\n\n🫟 dima reacted 👍 «good» to: «y»»", "see «x» and « now\n\n🫟 dima reacted 👍 «good» to: «y»"},
		"a quote the board cut open":       {"«ship it»\n\n🫟 dima reacted 👍 «good» to: «I can «pu…»", "ship it"},
		"he quotes such a line himself":    {"«it said\n\n" + note + "\n\nand «why»?»\n\n" + note, "it said\n\n" + note + "\n\nand «why»?"},
	} {
		if rows := e.joinedIn(head + c.said); len(rows) != 1 || rows[0].Text != c.want {
			t.Errorf("%s: %+v, want %q", name, rows, c.want)
		}
	}
	const block = "<system-reminder>\nthe app's `</system-reminder>` and <system-reminder> words\n</system-reminder>"
	for name, c := range map[string]struct{ typed, want string }{
		"he names the tag bare":            {"what does <system-reminder> do? fix the door\n" + block, "what does <system-reminder> do? fix the door"},
		"he opens a line with it":          {"<system-reminder> is what?\n" + block + "\nand go", "<system-reminder> is what?\nand go"},
		"he shows one in a fence":          {"```\n" + block + "\n```\n" + block, "```\n" + block + "\n```"},
		"a fence he left open":             {"```\nx\n" + block, "```\nx"},
		"two blocks, one of another app's": {block + "\nmine\n<artifact-view-context id=\"1\">\nx\n</artifact-view-context>\n", "mine"},
	} {
		if rows := e.promptRows(c.typed, &saidOrigin{Kind: "human"}, false); len(rows) != 1 || rows[0].Text != c.want {
			t.Errorf("%s: %+v, want %q", name, rows, c.want)
		}
	}
}

// one transcript record at that minute of the last hour
func spoken(minute int, fields string) string {
	at := time.Now().Add(-time.Hour).Truncate(time.Minute).Add(time.Duration(minute) * time.Minute)
	return fmt.Sprintf(`{"uuid":"u-%d",%s,"timestamp":%q}`, minute, fields, at.UTC().Format("2006-01-02T15:04:05.000Z"))
}

func (w searchWorld) search(args ...string) (data struct {
	Rows []struct {
		At, Who, Via, Text, About, Session string
		IsCut                              bool
	}
	Found    int
	IsCapped bool
}, code int, failed string) {
	w.t.Helper()
	got := xIn(w.t, w.home, w.env, append([]string{"thread", "search"}, args...)...)
	var envelope struct {
		Data  json.RawMessage
		Error string
	}
	if err := json.Unmarshal([]byte(got.stdout), &envelope); err != nil {
		w.t.Fatalf("exit %d, no envelope: %s%s", got.code, got.stdout, got.stderr)
	}
	_ = json.Unmarshal(envelope.Data, &data)
	return data, got.code, envelope.Error
}

const plumCall = `"type":"assistant","message":{"id":"m2","content":[{"type":"tool_use","id":"toolu_1","name":"Bash","input":{"command":"grep \"plum\" a.txt"}}]}`

// FRM-786 exits 29 and 30: whose line it is, each kind once, a call three records repeat too, and a last line cut in half
func TestThreadSearchKnowsWhoSaidIt(t *testing.T) {
	t.Parallel()
	w := newSearchWorld(t,
		spoken(1, `"type":"user","message":{"content":"Plum, typed"},"origin":{"kind":"human"}`),
		spoken(2, `"type":"attachment","attachment":{"type":"queued_command","prompt":"plum, sent by the stash as his","origin":{"kind":"plugin","name":"x-mod-stash","asUser":true}}`),
		spoken(3, `"type":"attachment","attachment":{"type":"hook_additional_context","content":["now 10:00","🥎 dima wrote these 2, in order, in herdr while you worked; it joins this turn as his own words:\n«plum one»\n«plum two»"]}`),
		spoken(4, `"type":"attachment","attachment":{"type":"hook_additional_context","content":["orbit: dima marked 2 asks. answer each\n- o2 🛎️ accepted from herdr: the thread's plum ask (your pick: a plum) · his steer: «a «ripe»\nplum» · your note: «plum note»\n- o3 ↩️ rejected: b (your pick: plum c)"]}`),
		spoken(5, plumCall), spoken(5, plumCall), spoken(6, plumCall),
		spoken(7, `"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"dima wrote: plum, typed"}]},"toolUseResult":{}`),
		spoken(8, `"type":"assistant","message":{"id":"m3","content":[{"type":"text","text":"your plum is in"},{"type":"tool_use","id":"toolu_2","name":"SendMessage","input":{"to":"clio","message":"the plum landed"}}]}`),
		spoken(9, `"type":"user","message":{"content":"<cross-session-message from=\"a\">plum from a peer</cross-session-message>"},"origin":{"kind":"peer"}`),
		spoken(10, `"type":"user","message":{"content":"<hc from=\"t1\">plum by a script"},"origin":{"kind":"human"}`),
		spoken(11, `"type":"user","message":{"content":"<command-name>/compact</command-name><command-args>keep the plum</command-args>"}`),
		spoken(12, `"type":"user","message":{"content":"<command-name>/rename</command-name><command-args>plum</command-args>"},"origin":{"kind":"human"}`),
		spoken(13, `"type":"user","message":{"content":"a plum notice"},"origin":{"kind":"task-notification"}`),
		spoken(14, `"type":"user","isMeta":true,"message":{"content":"a meta plum"}`),
		spoken(15, `"type":"assistant","isSidechain":true,"message":{"id":"m9","content":[{"type":"text","text":"a card's plum"}]}`),
		spoken(16, `"type":"user","promptSource":"sdk","message":{"content":"a plum a script asked claude -p"}`),
		spoken(17, `"type":"user","entrypoint":"sdk-cli","message":{"content":"an older script's plum"}`),
		spoken(18, `"type":"user","entrypoint":"cli","message":{"content":"a plum typed before origins"}`),
		spoken(19, `"type":"user","message":{"content":"The x-mod-stash plugin sent a message:\norbit: dima marked an ask. answer each\n- o4 🛎️ accepted: x (your pick: y) · his steer: «plum again»\n\n🍕 dima wrote this in herdr while you worked; it joins this turn as his own words:\n«plum three»\n\nThis is how Claude Code surfaces a prompt a plugin submits, no plum"},"origin":{"kind":"plugin","name":"x-mod-stash"}`),
		spoken(20, `"type":"user","message":{"content":"The x-mod-stash plugin sent a message:\nkeep-hot plum"},"origin":{"kind":"plugin","name":"x-mod-stash"}`),
		spoken(21, `"type":"user","message":{"content":[{"type":"text","text":"<system-reminder>\na plum link\n</system-reminder>"},{"type":"text","text":"plum on the desktop"}]},"origin":{"kind":"human"}`),
		spoken(22, `"type":"user","message":{"content":"<bash-input>eat plum</bash-input><bash-stdout>plum gone</bash-stdout>"},"origin":{"kind":"human"}`),
		spoken(23, `"type":"user","message":{"content":"<plum>@a.b"},"origin":{"kind":"human"}`),
		spoken(24, `"type":"user","message":{"content":"<wake reason=\"plum\">"},"origin":{"kind":"human"}`),
		spoken(25, `"type":"attachment","attachment":{"type":"hook_additional_context","content":["🌔 phases: dima left a steer on your phases; take it into account in this reply.\nhis steer: «plum first»"]}`),
		`{"type":"assistant","message":{"id":"m4","content":[{"type":"text","text":"half a plum`,
	)
	for _, c := range []struct {
		who  string
		want []string
	}{
		{"dima", []string{"Plum, typed", "plum, sent by the stash as his", "plum one", "plum two", "o2 🛎️ accepted from herdr · «a «ripe»\nplum»", "/rename plum", "a plum typed before origins", "o4 🛎️ accepted · «plum again»", "plum three", "plum on the desktop", "! eat plum", "<plum>@a.b", "plum first"}},
		{"thread", []string{"your plum is in"}},
		{"sent", []string{"to clio: the plum landed"}},
		{"tool", []string{`Bash grep "plum" a.txt`, "→ dima wrote: plum, typed"}},
		{"", nil},
	} {
		argv := []string{"⚡ 🔧 cli | FRM-1", "plum"}
		if c.who != "" {
			argv = append(argv, "--who", c.who)
		}
		data, code, failed := w.search(argv...)
		var texts []string
		for _, row := range data.Rows {
			texts = append(texts, row.Text)
		}
		if c.who == "" {
			if len(texts) != 18 || !slices.ContainsFunc(texts, func(s string) bool { return strings.Contains(s, "plum from a peer") }) {
				t.Errorf("no --who: %d rows, want the seventeen and the peer's: %q", len(texts), texts)
			}
			continue
		}
		if code != 0 || !slices.Equal(texts, c.want) {
			t.Errorf("--who %s: exit %d %s\n got %q\nwant %q", c.who, code, failed, texts, c.want)
		}
	}
	for words, about := range map[string]string{"o2 🛎️ accepted": "the thread's plum ask", "o3 ↩️ rejected": "b", "/rename plum": "", "to clio: the plum": ""} {
		if data, _, _ := w.search(searchedSID, words); len(data.Rows) != 1 || data.Rows[0].About != about {
			t.Errorf("a row's own words find it, %s: %+v", words, data.Rows)
		}
	}
	if data, _, _ := w.search(searchedSID, `"plum"`); len(data.Rows) != 1 || data.Rows[0].Who != "tool" {
		t.Errorf("a word with quotes, escaped in the file: %+v", data.Rows)
	}
}

func TestThreadSearchTakesTheNewestAndCutsAroundTheWord(t *testing.T) {
	t.Parallel()
	long := strings.Repeat("é", 400) + " PLUM " + strings.Repeat("z", 400)
	var lines []string
	for i := range 5 {
		lines = append(lines, spoken(10*i+1, fmt.Sprintf(`"type":"assistant","message":{"id":"m%d","content":[{"type":"text","text":"plum %d"}]}`, i, i)))
	}
	// an old line that quotes a time inside the window
	quoted := time.Now().Add(-30 * time.Minute).UTC().Format(time.RFC3339)
	lines[0] = strings.Replace(lines[0], `"type"`, `"snapshot":{"timestamp":"`+quoted+`"},"type"`, 1)
	w := newSearchWorld(t, append(lines, spoken(55, `"type":"assistant","message":{"id":"m9","content":[{"type":"text","text":"`+long+`"}]}`))...)

	data, _, _ := w.search(searchedSID, "plum", "--limit", "2")
	if len(data.Rows) != 2 || data.Found != 6 || !data.IsCapped || data.Rows[0].Text != "plum 4" {
		t.Fatalf("want the newest two of 6, oldest first: %+v", data)
	}
	last := data.Rows[1]
	if !last.IsCut || !strings.Contains(last.Text, "é PLUM z") || len([]rune(last.Text)) != searchCut+2 {
		t.Errorf("%d characters: %s", len([]rune(last.Text)), last.Text)
	}
	if data, _, _ := w.search(searchedSID, "plum", "--full", "--limit", "1"); data.Rows[0].Text != long || data.Rows[0].IsCut {
		t.Errorf("--full: %+v", data.Rows)
	}
	if data, _, _ := w.search(searchedSID, "--limit", "2"); len(data.Rows) != 2 || data.Rows[0].Text != "plum 4" {
		t.Errorf("no word is the last rows: %+v", data)
	}
	if data, _, _ := w.search(searchedSID, "--since", "45m", "--until", "25m"); len(data.Rows) != 2 || data.Rows[0].Text != "plum 2" || data.Rows[1].Text != "plum 3" {
		t.Errorf("the window between 45 and 25 minutes back: %+v", data.Rows)
	}
}

// FRM-786 exit 30, and ADR X-0004: no word of a search is in the trace, whichever argument holds it
func TestThreadSearchLeavesNoWordInTheTrace(t *testing.T) {
	t.Parallel()
	w := newSearchWorld(t, spoken(1, `"type":"user","message":{"content":"quince FRM-9876543210"},"origin":{"kind":"human"}`))
	// ten digits: the nanoseconds of a trace line have nine, and once held a shorter id by chance
	before := read(t, w.store)
	for _, argv := range [][]string{
		{searchedSID, "quince FRM-9876543210"}, {"--all", "quince FRM-9876543210"}, {"--all", "FRM-9876543210"}, {searchedSID, "FRM-9876543210"},
	} {
		data, code, failed := w.search(argv...)
		if code != 0 || len(data.Rows) != 1 || (argv[0] == "--all") != (data.Rows[0].Session == searchedSID) {
			t.Fatalf("%q: exit %d %s, %+v", argv, code, failed, data.Rows)
		}
	}
	xIn(t, w.home, w.env, "as", "codie", "thread", "search", searchedSID, "FRM-9876543210")
	files, _ := filepath.Glob(filepath.Join(w.home, "state", "traces", "*"))
	if len(files) != 1 {
		t.Fatalf("no trace to read: %q", files)
	}
	if trace := read(t, files[0]); strings.Count(trace, "thread search") != 4 || strings.Contains(trace, "quince") || strings.Contains(trace, "9876543210") {
		t.Errorf("the trace holds\n%s", trace)
	}
	if read(t, w.store) != before {
		t.Error("the thread store was rewritten")
	}
}

func TestThreadSearchRefusals(t *testing.T) {
	t.Parallel()
	w := newSearchWorld(t, spoken(1, `"type":"user","message":{"content":"a"}`))
	for _, c := range []struct {
		argv []string
		code int
		says string
	}{
		{nil, 2, "name a thread"},
		{[]string{"--all"}, 2, "needs a word"},
		{[]string{"--all", "a", "--full"}, 2, "never every thread's"},
		{[]string{"--all", "a", "word"}, 2, "one quoted argument"},
		{[]string{searchedSID, "--who", "clio"}, 2, "dima, thread, sent, tool"},
		{[]string{searchedSID, "--since", "soon"}, 2, "14:30"},
		{[]string{searchedSID, "--limit", "0"}, 2, "1 or more"},
		{[]string{searchedSID, "--since", "1h", "--until", "2h"}, 2, "before --since"},
		{[]string{"aaaaaaaa"}, 1, siblingSID},
		{[]string{"bbbbbbbb"}, 1, "no transcript"},
		{[]string{"a stopped thread"}, 1, "by its session id"},
	} {
		if _, code, failed := w.search(c.argv...); code != c.code || !strings.Contains(failed, c.says) {
			t.Errorf("%q: exit %d «%s», want %d naming «%s»", c.argv, code, failed, c.code, c.says)
		}
	}
	if data, _, failed := w.search("aaaaaaaa-2222"); len(data.Rows) != 1 {
		t.Errorf("a stopped thread by its id's start: %s", failed)
	}
}

// a forked thread carries its parent's lines, and a call's list its quotes
func TestThreadSearchCountsAForksLineOnce(t *testing.T) {
	t.Parallel()
	asked := spoken(2, `"type":"assistant","message":{"id":"m2","content":[{"type":"tool_use","id":"toolu_9","name":"Ask","input":{"list":[{"q":"say \"fig\" twice"}]}}]}`)
	w := newSearchWorld(t, spoken(1, `"type":"user","message":{"content":"a fig"},"origin":{"kind":"human"}`), asked)
	write(t, filepath.Join(w.projects, "-c", "cccccccc-1111-4111-8111-111111111111.jsonl"), strings.Replace(read(t, filepath.Join(w.projects, "-a", searchedSID+".jsonl")), "u-1", "u-9", 1))
	if data, _, _ := w.search("--all", "fig"); len(data.Rows) != 2 || data.Found != 0 {
		t.Errorf("want the line and the call once each: %+v", data)
	}
	if data, _, _ := w.search(searchedSID, `say "fig" twice`); len(data.Rows) != 1 {
		t.Errorf("quoted words inside a list: %+v", data)
	}
}

// a clock time after --until ends the window that --since began, or today
func TestSearchWindowByTheClock(t *testing.T) {
	t.Parallel()
	noon := time.Date(2026, 12, 24, 12, 0, 0, 0, time.Local)
	for _, c := range []struct{ since, until, from, to string }{
		{"", "23:57", "", "24 23:57"}, {"", "9:00", "", "24 09:00"}, {"10:00", "11:00", "24 10:00", "24 11:00"},
		{"22:00", "23:57", "23 22:00", "23 23:57"}, {"22:00", "9:00", "23 22:00", "24 09:00"}, {"10:00", "23:57", "24 10:00", "24 23:57"},
	} {
		s, _, _ := readThreadSearch([]string{"none", "x"}, Flags{"since": c.since, "until": c.until}, noon)
		at := func(at time.Time) string {
			if at.IsZero() {
				return ""
			}
			return at.Format("2 15:04")
		}
		if at(s.since) != c.from || at(s.until) != c.to {
			t.Errorf("--since %q --until %q: %q to %q, want %q to %q", c.since, c.until, at(s.since), at(s.until), c.from, c.to)
		}
	}
}

func TestLinesBackwardAcrossItsBlocks(t *testing.T) {
	t.Parallel()
	lines := []string{"first", strings.Repeat("a", 2*backwardBlock+7), "", "mid", strings.Repeat("b", backwardBlock-5), "last"}
	for _, end := range []string{"", "\n"} {
		path := filepath.Join(t.TempDir(), "f")
		write(t, path, strings.Join(lines, "\n")+end)
		var got []string
		if err := linesBackward(path, 0, int64(len(read(t, path))), func(line []byte) bool { got = append(got, string(line)); return true }); err != nil {
			t.Fatal(err)
		}
		slices.Reverse(got)
		if want := slices.DeleteFunc(slices.Clone(lines), func(s string) bool { return s == "" }); !slices.Equal(got, want) {
			t.Errorf("%d lines back, want %d", len(got), len(want))
		}
		got = nil
		from := int64(len(lines[0]) + 1)
		if _ = linesBackward(path, from, from+int64(len(lines[1])+1), func(line []byte) bool { got = append(got, string(line)); return true }); len(got) != 1 || got[0] != lines[1] {
			t.Errorf("between two bytes stands the one line, got %d", len(got))
		}
	}
}

func TestSearchTimeTakesTheLastClockTime(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 24, 10, 0, 0, 0, time.Local)
	for raw, want := range map[string]string{"9:30": "2026-12-24 09:30", "14:30": "2026-12-23 14:30"} {
		if at, ok := searchTime(raw, now); !ok || at.Format("2006-01-02 15:04") != want {
			t.Errorf("%s reads %s %v, want %s", raw, at, ok, want)
		}
	}
}
