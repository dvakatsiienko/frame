package main

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// who said a line of a transcript, the one rule: dima's typed, queued and herdr-joined words, a thread's text, a message it sent, a tool

// one thing said: who is dima, thread, sent, tool or peer; Via says which door brought dima's words when it was not his prompt
type saidRow struct {
	At   time.Time
	Who  string
	Via  string
	Text string
	// what an answer of his answers, in the thread's words
	About string
	// his words on orbit's ask, beside the mark in Text; empty for a mark alone
	Steer string
	// the block's own id, the same in every record that repeats it
	Key string
}

type transcriptEntry struct {
	Type             string          `json:"type"`
	UUID             string          `json:"uuid"`
	Timestamp        time.Time       `json:"timestamp"`
	IsSidechain      bool            `json:"isSidechain"`
	IsMeta           bool            `json:"isMeta"`
	IsCompactSummary bool            `json:"isCompactSummary"`
	ToolUseResult    json.RawMessage `json:"toolUseResult"`
	Origin           *saidOrigin     `json:"origin"`
	PromptSource     string          `json:"promptSource"`
	Entrypoint       string          `json:"entrypoint"`
	Message          struct {
		ID      string          `json:"id"`
		Content json.RawMessage `json:"content"`
	} `json:"message"`
	Attachment struct {
		Type    string          `json:"type"`
		Prompt  json.RawMessage `json:"prompt"`
		Content json.RawMessage `json:"content"`
		Origin  *saidOrigin     `json:"origin"`
	} `json:"attachment"`
}

type saidOrigin struct {
	Kind   string `json:"kind"`
	Name   string `json:"name"`
	AsUser bool   `json:"asUser"`
}

type saidBlock struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	Input     json.RawMessage `json:"input"`
	ToolUseID string          `json:"tool_use_id"`
	Content   json.RawMessage `json:"content"`
}

var (
	// a hook's text, a command's caveat or an interrupt: never words he typed. a prompt that says it is his may open with any other tag
	notHisWords  = regexp.MustCompile(`^\s*(?:<[\w-]+[ >]|\[Request interrupted)`)
	machineWords = regexp.MustCompile(`^\s*(?:<(?:task-notification|local-command-[\w-]+|bash-(?:stdout|stderr)|wake|relay|project_claude_message|scheduled-task|herdr-setting|user-prompt-submit-hook)[ >]|\[Request interrupted)`)
	// what an app puts before, between or after his words in the same prompt: its tag opens a line and its end closes one. anywhere else
	// he writes of the tag himself
	appTag       = regexp.MustCompile(`(?m)^<(system-reminder>|artifact-view-context\b)|</(system-reminder>|artifact-view-context)>?[ \t]*$`)
	shellInput   = regexp.MustCompile(`(?s)^\s*<bash-input>(.*?)</bash-input>`)
	pastedWords  = regexp.MustCompile(`^\s*<pasted_content\b`)
	scriptedLine = regexp.MustCompile(`^\s*<hc from="`)
	peerMessage  = regexp.MustCompile(`^\s*(?:Another Claude session sent a message[^\n]*\n)?\s*<cross-session-message\b`)
	slashCommand = regexp.MustCompile(`^<command-(?:message|name)>`)
	commandName  = regexp.MustCompile(`<command-name>([^<]*)</command-name>`)
	commandArgs  = regexp.MustCompile(`(?s)<command-args>(.*?)</command-args>`)
	// his herdr words that joined a running turn, under whatever emoji the head has now (x-mod-stash's HERDR_WORDS_HEAD)
	joinedHead = regexp.MustCompile(`(?m)^[^\s\w]+ dima wrote (?:this|these (\d+), in order,) in herdr while you worked; it joins this turn as his own words:\n`)
	// what x-mod-stash says itself after his words opens each entry so: the line on his notes, his grades, his reactions, a kind it does
	// not know
	joinedAfter = regexp.MustCompile(`^[^\s\w]+ (?:(?:the line above|\d+ of the lines above) opening «dima on»|(?:grade: )?dima (?:graded|reacted|took back) |unknown kind «)`)
	boardRow    = regexp.MustCompile(`^«[^«»]*»$`)
	// his marks on orbit's asks (x-mod-stash's tickLines): the id and the mark are his, then the ask and the thread's own pick, his steer,
	// the thread's own note
	orbitHead   = regexp.MustCompile(`(?m)^(?:orbit: dima marked|[^\s\w]+ phases: dima) [^\n]*\n?`)
	orbitAnswer = regexp.MustCompile(`(?m)^- (\w+) ([^\s\w]+ (?:accepted|rejected)(?: from herdr)?|wrong(?: assumption)?)(?:: |$)`)
	hisSteer    = regexp.MustCompile(`(?s)(?:^|\) · |\n)his steer: «(.*?)»(?: · your note: «|\s*$)`)
	// an old answer named no pick, so its steer follows the ask itself
	oldSteer = regexp.MustCompile(`(?s) · (his steer: «.*?»(?: · your note: «.*)?\s*)$`)
	// how claude code wraps a prompt a plugin sent
	pluginHead = regexp.MustCompile(`^The [\w-]+ plugin sent a message:\n`)
	pluginTail = "\n\nThis is how Claude Code surfaces a prompt"
)

// his own words: typed at the prompt, or typed in herdr and handed over by x-mod-stash as his prompt; a claude code before
// origins named none
func (o *saidOrigin) isHis(whenNone bool) bool {
	if o == nil {
		return whenNone
	}
	return o.Kind == "human" || o.Kind == "plugin" && o.Name == "x-mod-stash" && o.AsUser
}

func saidIn(entry transcriptEntry) []saidRow {
	if entry.IsSidechain {
		return nil
	}
	switch entry.Type {
	case "user":
		return entry.userRows()
	case "assistant":
		return entry.threadRows()
	case "attachment":
		return entry.attachedRows()
	}
	return nil
}

func (e transcriptEntry) row(who, text, key string) saidRow {
	return saidRow{At: e.Timestamp, Who: who, Text: text, Key: key}
}

func (e transcriptEntry) userRows() []saidRow {
	rows, texts := []saidRow{}, []string{}
	for _, block := range blocksOf(e.Message.Content) {
		switch block.Type {
		case "text":
			texts = append(texts, block.Text)
		case "tool_result":
			rows = append(rows, e.row("tool", "→ "+textOfBlocks(block.Content), "result "+block.ToolUseID))
		}
	}
	if len(rows) > 0 || len(e.ToolUseResult) > 0 || e.IsMeta || e.IsCompactSummary {
		return rows
	}
	// a prompt a script gave to `claude -p` names no origin either
	isScripted := e.PromptSource == "sdk" || strings.HasPrefix(e.Entrypoint, "sdk")
	return append(rows, e.promptRows(strings.Join(texts, "\n"), e.Origin, !isScripted)...)
}

func (e transcriptEntry) promptRows(text string, origin *saidOrigin, whenNone bool) []saidRow {
	text = strings.TrimPrefix(withoutAppBlocks(text), "\n")
	if origin != nil && origin.Kind == "plugin" && origin.Name == "x-mod-stash" && !origin.AsUser {
		text, _, _ = strings.Cut(pluginHead.ReplaceAllString(text, ""), pluginTail)
		return e.joinedIn(text)
	}
	if peerMessage.MatchString(text) {
		return []saidRow{e.row("peer", text, e.UUID)}
	}
	if slashCommand.MatchString(text) {
		name := commandName.FindStringSubmatch(text)
		// a command claude code ran for a mod carries no origin, as an old one of his own does: neither is taken for his
		if name == nil || origin == nil {
			return nil
		}
		if args := commandArgs.FindStringSubmatch(text); args != nil {
			name[1] += " " + args[1]
		}
		text = name[1]
	}
	if typed := shellInput.FindStringSubmatch(text); typed != nil {
		text = "! " + typed[1]
	}
	notHis := notHisWords
	if origin != nil && origin.Kind == "human" {
		notHis = machineWords
	}
	isNotHis := notHis.MatchString(text) && !pastedWords.MatchString(text) || scriptedLine.MatchString(text)
	if strings.TrimSpace(text) == "" || isNotHis || !origin.isHis(whenNone) {
		return nil
	}
	return []saidRow{e.row("dima", strings.TrimSpace(text), e.UUID)}
}

// withoutAppBlocks cuts each app block from a prompt. a tag he typed at a line's start himself opens none: the last one before an end does,
// and one shown in a code fence is his
func withoutAppBlocks(text string) string {
	fenced, unclosed := readFences(text)
	opened, name := -1, ""
	for _, tag := range appTag.FindAllStringSubmatchIndex(text, -1) {
		// a fence he left open shows nothing: the app's block stands below it
		if line := strings.Count(text[:tag[0]], "\n"); fenced[line] && (unclosed < 0 || line < unclosed) {
			continue
		}
		if tag[2] >= 0 {
			opened, name = tag[0], strings.Trim(text[tag[2]:tag[3]], ">")
			continue
		}
		if opened >= 0 && name == strings.Trim(text[tag[4]:tag[5]], ">") {
			return withoutAppBlocks(strings.TrimRight(text[:opened], " \t\n") + "\n" + strings.TrimLeft(text[tag[1]:], " \t\n"))
		}
	}
	return text
}

func (e transcriptEntry) threadRows() []saidRow {
	var rows []saidRow
	for _, block := range blocksOf(e.Message.Content) {
		switch {
		case block.Type == "text" && strings.TrimSpace(block.Text) != "":
			rows = append(rows, e.row("thread", block.Text, e.Message.ID+" "+block.Text))
		case block.Type == "tool_use" && block.Name == "SendMessage":
			var sent struct{ To, Message string }
			_ = json.Unmarshal(block.Input, &sent)
			rows = append(rows, e.row("sent", "to "+sent.To+": "+sent.Message, block.ID))
		case block.Type == "tool_use":
			rows = append(rows, e.row("tool", block.Name+" "+toolInput(block.Input), block.ID))
		}
	}
	return rows
}

func (e transcriptEntry) attachedRows() []saidRow {
	switch e.Attachment.Type {
	case "queued_command":
		return e.promptRows(textOfBlocks(e.Attachment.Prompt), e.Attachment.Origin, false)
	case "hook_additional_context":
		return e.joinedRows()
	}
	return nil
}

// his words that reached a running turn through a hook: the lines he typed in herdr, and his answers on orbit
func (e transcriptEntry) joinedRows() []saidRow {
	var lines []string
	if json.Unmarshal(e.Attachment.Content, &lines) != nil {
		var line string
		if json.Unmarshal(e.Attachment.Content, &line) != nil {
			return nil
		}
		lines = []string{line}
	}
	var rows []saidRow
	for _, line := range lines {
		rows = append(rows, e.joinedIn(line)...)
	}
	return rows
}

// joinedIn reads x-mod-stash's own text for what is his in it
func (e transcriptEntry) joinedIn(text string) (rows []saidRow) {
	add := func(via, said, about, steer string) {
		row := e.row("dima", said, e.UUID+" "+via+" "+said)
		row.Via, row.About, row.Steer = via, about, steer
		rows = append(rows, row)
	}
	if at := orbitHead.FindStringIndex(text); at != nil {
		answers := text[at[1]:]
		if joined := joinedHead.FindStringIndex(answers); joined != nil {
			answers = answers[:joined[0]]
		}
		starts := orbitAnswer.FindAllStringSubmatchIndex(answers, -1)
		for i, start := range starts {
			end := len(answers)
			if i+1 < len(starts) {
				end = starts[i+1][0]
			}
			said, rest := answers[start[2]:start[3]]+" "+answers[start[4]:start[5]], strings.TrimSpace(answers[start[1]:end])
			if at := oldSteer.FindStringSubmatchIndex(rest); at != nil && !strings.Contains(rest, " (your pick: ") {
				rest = rest[:at[0]] + "\n" + rest[at[2]:]
			}
			words := ""
			if steer := hisSteer.FindStringSubmatch(rest); steer != nil {
				words = steer[1]
				said += " · «" + words + "»"
			}
			about, _, _ := strings.Cut(rest, " (your pick: ")
			about, _, _ = strings.Cut(about, "\nhis steer: «")
			add("orbit", said, about, words)
		}
		if steer := hisSteer.FindStringSubmatch(answers); len(starts) == 0 && steer != nil {
			add("orbit", steer[1], "phases", steer[1])
		}
	}
	if head := joinedHead.FindStringSubmatchIndex(text); head != nil {
		// his own text may close and open quotes as the frame does: the frame's last one ends it, and it splits only into the count it names
		said := strings.TrimPrefix(text[head[1]:], "«")
		if end := joinedEndAt(said); end >= 0 {
			said = said[:end]
		}
		parts := strings.Split(said, "»\n«")
		if head[2] < 0 || strconv.Itoa(len(parts)) != text[head[2]:head[3]] {
			parts = []string{said}
		}
		for _, one := range parts {
			add("herdr", one, "", "")
		}
	}
	return rows
}

// joinedEndAt is where the frame closes his words, -1 for nowhere: the first » with nothing but x-mod-stash's own entries after it, else
// the last one, so a doubt keeps a line of the board's and never cuts one of his
func joinedEndAt(said string) int {
	for from := 0; ; {
		at := strings.Index(said[from:], "»")
		if at < 0 {
			return strings.LastIndex(said, "»")
		}
		if from += at + len("»"); isBoardTail(said[from:]) {
			return from - len("»")
		}
	}
}

// isBoardTail reads a tail line by line: each opens an entry of the board's, stands right under one with no quote of its own, or runs on
// a quote that entry opened. his own words end on the frame's », so where the last » closes such a quote the tail may be his, and is
func isBoardTail(tail string) bool {
	first, rest, _ := strings.Cut(tail, "\n")
	if strings.TrimSpace(first) != "" || strings.Count(tail, "«") < strings.Count(tail, "»") {
		return false
	}
	isInQuote, isUnder, isRow := false, false, false
	left := strings.TrimRight(rest, " \n")
	for line := range strings.SplitSeq(left, "\n") {
		left = strings.TrimPrefix(left[min(len(line), len(left)):], "\n")
		opens, closes := strings.LastIndex(line, "«"), strings.LastIndex(line, "»")
		switch {
		case strings.TrimSpace(line) == "":
			isUnder = false
			continue
		case joinedAfter.MatchString(line):
			isRow = strings.Contains(line, " unknown kind «")
		case isInQuote:
			isLast := closes >= 0 && !strings.Contains(left, "»") && strings.TrimSpace(line[closes+len("»"):]) == ""
			if isLast || left == "" && closes < 0 {
				return false
			}
		case !isUnder || opens+closes >= 0 && (!isRow || !boardRow.MatchString(line)):
			return false
		}
		if opens >= 0 || closes >= 0 {
			isInQuote = opens > closes
		}
		isUnder = true
	}
	return true
}

// a message's content is a list of blocks, or one bare string
func blocksOf(content json.RawMessage) []saidBlock {
	var blocks []saidBlock
	if json.Unmarshal(content, &blocks) == nil {
		return blocks
	}
	var text string
	if json.Unmarshal(content, &text) != nil {
		return nil
	}
	return []saidBlock{{Type: "text", Text: text}}
}

func textOfBlocks(content json.RawMessage) string {
	var texts []string
	for _, block := range blocksOf(content) {
		if block.Type == "text" {
			texts = append(texts, block.Text)
		}
	}
	return strings.Join(texts, "\n")
}

// a call's arguments as a reader wants them: its strings unescaped, inside a list too, a lone command bare
func toolInput(raw json.RawMessage) string {
	var text string
	if json.Unmarshal(raw, &text) == nil {
		return text
	}
	var list []json.RawMessage
	if json.Unmarshal(raw, &list) == nil {
		parts := make([]string, len(list))
		for i, one := range list {
			parts[i] = toolInput(one)
		}
		return strings.Join(parts, ", ")
	}
	keys, values, err := orderedKeys(raw)
	if err != nil || len(keys) == 0 {
		return string(raw)
	}
	parts := make([]string, len(keys))
	for i, key := range keys {
		if parts[i] = key + ": " + toolInput(values[key]); key == "command" {
			parts[i] = toolInput(values[key])
		}
	}
	return strings.Join(parts, " · ")
}

const backwardBlock = 1 << 20

// linesBackward gives a file's lines from the byte `to` back to the byte `from`, where a line starts, holding one line and one block in
// memory; keep says go on. a line is only good until the next one is asked
func linesBackward(path string, from, to int64, keep func(line []byte) bool) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	block := make([]byte, backwardBlock)
	// the end of a line whose start is not read yet, its pieces last first
	var pieces [][]byte
	whole := func(head []byte) []byte {
		if len(pieces) == 0 {
			return head
		}
		joined := bytes.Clone(head)
		for _, piece := range slices.Backward(pieces) {
			joined = append(joined, piece...)
		}
		pieces = pieces[:0]
		return joined
	}
	for at := to; at > from; {
		size := min(at-from, backwardBlock)
		at -= size
		if _, err := file.ReadAt(block[:size], at); err != nil && err != io.EOF {
			return err
		}
		rest := block[:size]
		for {
			cut := bytes.LastIndexByte(rest, '\n')
			if cut < 0 {
				break
			}
			if line := whole(rest[cut+1:]); len(line) > 0 && !keep(line) {
				return nil
			}
			rest = rest[:cut]
		}
		if len(rest) > 0 {
			pieces = append(pieces, bytes.Clone(rest))
		}
	}
	if line := whole(nil); len(line) > 0 {
		keep(line)
	}
	return nil
}
