package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// a write of a ticket's whole text. linear knows no conditional write, so the read text judges is the last request before it, and
// every writer of this mac holds lockTicket around it; a line typed in linear between that read and the write is still lost
type bodyWrite struct {
	actor, id string
	// what holds the new text, as a refusal names it
	source string
	// the way out of a refusal over what the text would damage, "" for the one a set has
	next string
	// fields of the ticket that go in the same write
	input map[string]any
	// the largest size known since the pull, 0 with none
	pulledSize      int
	shrink, restamp bool
	// a dispatch's 🚀 line, which no sign covers, so a sign block above or below it owes no ✏️ line
	isMark bool
	// the new text, made from what linear holds now, or why there is none
	text func(held bodyIssue) (string, error)
}

type writtenBody struct {
	savedBody
	sent string
	// the ticket's stamp after the last write
	stamp   string
	largest int
	// the file that keeps the text the write replaced
	kept string
	// what linear saved otherwise than it was sent, beyond its own rewrites
	differs string
	// what the text turned back of somebody else's changes
	id     string
	turned []turnedLine
	// why nobody could say what it turned back
	turnsUnread error
}

func (w writtenBody) notes() ordered {
	var notes ordered
	if w.kept != "" {
		notes = append(notes, kv{"replaced", w.kept})
	}
	if w.differs != "" {
		notes = append(notes, kv{"differs", w.differs})
		fmt.Fprintln(os.Stderr, "the saved text is not the one sent: "+w.differs)
	}
	if w.turnsUnread != nil {
		notes = append(notes, kv{"turnedBackNotChecked", w.turnsUnread.Error()})
		fmt.Fprintln(os.Stderr, "not checked, whether the write turned back somebody else's words: "+w.turnsUnread.Error())
	}
	if len(w.turned) > 0 {
		putBack := "x linear body " + w.id + ", then their words back in and the same file set again, if the older ones were not meant"
		notes = append(notes, kv{"turnedBack", w.turned}, kv{"putBack", putBack})
		for _, line := range w.turned {
			fmt.Fprintln(os.Stderr, "the write turned back what "+line.By+" changed ("+string(line.Kind)+"): theirs «"+cmp.Or(line.His, "the line deleted")+"», written «"+line.Written+"»")
		}
		if w.kept != "" {
			putBack = "the text before is whole in " + w.kept + "; " + putBack
		}
		fmt.Fprintln(os.Stderr, putBack)
	}
	return notes
}

// writeBody is the one door a ticket's text goes to linear through; the caller holds lockTicket
func writeBody(r *Run, w bodyWrite) (writtenBody, error) {
	var held bodyIssue
	var err error
	r.Wait("checking "+w.id, func() { held, err = fetchBody(w.actor, w.id) })
	if err != nil {
		return writtenBody{}, err
	}
	text, err := w.text(held)
	if err != nil {
		return writtenBody{}, err
	}
	was := deref(held.Description)
	// a record older than its size field reads 0, and a run of sets each just over a fifth of the last would otherwise walk a
	// body down unasked
	largest := max(w.pulledSize, len(was))
	isMarkAlone := w.isMark && slices.Equal(nonBlank(stripDispatchMarks(was)), nonBlank(stripDispatchMarks(text)))
	if damage := bodyDamage(w.id, w.source, was, text, largest, w.shrink); damage != nil && !isMarkAlone {
		damage.Next = cmp.Or(w.next, damage.Next)
		return writtenBody{}, damage
	}
	kept, err := keepReplaced(w.id, was, text)
	if err != nil {
		return writtenBody{}, &Fail{Msg: "the text " + w.id + " holds now could not be kept on disk, so nothing was written: " + err.Error(), Next: "x linear read " + w.id}
	}
	var turned []turnedLine
	log, turnsUnread := readTurnLog(w.id)
	if log != nil {
		if turned = log.turnedBack(was, text); log.Unread != "" {
			turnsUnread = errors.New(log.Unread)
		}
	}
	write := func(input map[string]any) (stamp string, err error) {
		r.Wait("writing "+w.id+" as "+w.actor, func() { stamp, err = updateIssue(w.actor, w.id, held.ID, input) })
		return stamp, err
	}
	input := map[string]any{"description": text}
	maps.Copy(input, w.input)
	stamp, err := write(input)
	if err != nil {
		// the answer may be what was lost, never the write
		now, lookErr := fetchBody(w.actor, w.id)
		switch {
		case lookErr == nil && now.UpdatedAt == held.UpdatedAt:
			return writtenBody{}, err
		// the ticket moved, by this write or a peer's: only its text can say, and one linear redrew cannot
		case lookErr != nil || !slices.Equal(textLines(text), textLines(deref(now.Description))):
			return writtenBody{}, &Fail{Msg: err.Error() + "; the write may have landed all the same", Next: "x linear read " + w.id + ", then the same call only if its text is not there"}
		}
		stamp = now.UpdatedAt
	}
	saved := readBack(r, w.actor, w.id, text, w.restamp, write, &stamp)
	out := writtenBody{savedBody: saved, sent: text, stamp: stamp, largest: largest, kept: kept, id: w.id, turned: turned, turnsUnread: turnsUnread}
	if sent, now := textLines(text), textLines(saved.text); saved.state != "unread" && !saved.restamped && !slices.Equal(sent, now) {
		out.differs = linesChanged(strings.Join(sent, "\n"), strings.Join(now, "\n"))
	}
	return out, nil
}

func updateIssue(actor, id, uuid string, input map[string]any) (updatedAt string, err error) {
	data, _, err := gql(actor, `mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { updatedAt } } }`,
		map[string]any{"id": uuid, "input": input})
	if err != nil {
		return "", err
	}
	var result struct {
		Success bool `json:"success"`
		Issue   struct {
			UpdatedAt string `json:"updatedAt"`
		} `json:"issue"`
	}
	if json.Unmarshal(data["issueUpdate"], &result) != nil || !result.Success {
		return "", &Fail{Msg: "linear did not take the write to " + id, Next: "x linear read " + id}
	}
	return result.Issue.UpdatedAt, nil
}

func replacedDir() string { return filepath.Join(stateDir(), "linear", "replaced") }

// keepReplaced puts the text a write replaces on disk first: linear keeps no history of a description. prunePulls drops it after pullKept
func keepReplaced(id, was, text string) (path string, err error) {
	if was == "" || was == text {
		return "", nil
	}
	if err := os.MkdirAll(replacedDir(), 0o755); err != nil {
		return "", err
	}
	path = filepath.Join(replacedDir(), id+"-"+time.Now().UTC().Format("20060102T150405.000000")+".md")
	return path, writeWhole(path, []byte(was))
}
