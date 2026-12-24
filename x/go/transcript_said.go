package main

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"regexp"
	"slices"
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
	// a hook's text, a command's caveat or an interrupt: never words he typed
	notHisWords  = regexp.MustCompile(`^\s*(?:<[\w-]+>|\[Request interrupted)`)
	pastedWords  = regexp.MustCompile(`^\s*<pasted_content\b`)
	scriptedLine = regexp.MustCompile(`^\s*<hc from="`)
	peerMessage  = regexp.MustCompile(`^\s*(?:Another Claude session sent a message[^\n]*\n)?\s*<cross-session-message\b`)
	slashCommand = regexp.MustCompile(`^<command-(?:message|name)>`)
	commandName  = regexp.MustCompile(`<command-name>([^<]*)</command-name>`)
	commandArgs  = regexp.MustCompile(`(?s)<command-args>(.*?)</command-args>`)
	// his herdr words that joined a running turn, under whatever emoji the head has now (x-mod-stash's HERDR_WORDS_HEAD)
	joinedHead = regexp.MustCompile(`^[^\s\w]+ dima wrote (?:this|these \d+, in order,) in herdr while you worked; it joins this turn as his own words:\n`)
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
	isNotHis := notHisWords.MatchString(text) && !pastedWords.MatchString(text) || scriptedLine.MatchString(text)
	if strings.TrimSpace(text) == "" || isNotHis || !origin.isHis(whenNone) {
		return nil
	}
	return []saidRow{e.row("dima", strings.TrimSpace(text), e.UUID)}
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
	add := func(via, text string) {
		row := e.row("dima", text, e.UUID+" "+via+" "+text)
		row.Via = via
		rows = append(rows, row)
	}
	for _, line := range lines {
		if head := joinedHead.FindString(line); head != "" {
			said := strings.TrimSuffix(strings.TrimPrefix(line[len(head):], "«"), "»")
			for one := range strings.SplitSeq(said, "»\n«") {
				add("herdr", one)
			}
		}
		if strings.HasPrefix(line, "orbit: dima marked") {
			_, answers, _ := strings.Cut(line, "\n")
			add("orbit", answers)
		}
	}
	return rows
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

// a call's arguments as a reader wants them: its strings unescaped, a lone command bare
func toolInput(raw json.RawMessage) string {
	keys, values, err := orderedKeys(raw)
	if err != nil {
		return string(raw)
	}
	parts := make([]string, len(keys))
	for i, key := range keys {
		var text string
		if json.Unmarshal(values[key], &text) != nil {
			text = string(values[key])
		}
		if parts[i] = key + ": " + text; key == "command" {
			parts[i] = text
		}
	}
	return strings.Join(parts, " · ")
}

const backwardBlock = 1 << 20

// linesBackward gives a file's lines from the last to the first, holding one line and one block in memory; keep says go on.
// a line is only good until the next one is asked
func linesBackward(path string, keep func(line []byte) bool) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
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
	for at := info.Size(); at > 0; {
		size := min(at, backwardBlock)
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
