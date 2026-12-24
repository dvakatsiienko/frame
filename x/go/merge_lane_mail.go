package main

import (
	"cmp"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// which of a lane's messages may hold its merge back (FRM-792). the ledger keeps a message's tag, never its text, so a stop is told
// from other mail by `[hold]` alone; a warning with no tag still makes the merge wait until it is read

const holdTag = "hold"

func (l ledgerLine) tag() string { return strings.Trim(l.Tag, "[] ") }

// holdsBack says an unread message is one this lane may be waiting on: newer than its start, and no word of work done
func (l ledgerLine) holdsBack(start int64) bool {
	return l.At >= start && !slices.Contains([]string{"progress", "done"}, l.tag())
}

func (l ledgerLine) said(layout string) string {
	return cmp.Or(l.Tag, "a message") + " from " + cmp.Or(l.From, l.FromSid, "an unnamed sender") + " at " + time.UnixMilli(l.At).Format(layout)
}

// laneOnRecord is the lane that lands, by the ticket its records stand under: the one that lands, or, when no record holds it since its
// lane is on another, the merger's own; a coordinator has none of its own, so every lane it runs stands under that ticket
func laneOnRecord(ticket, merger string, records []thread) (string, []thread) {
	if ticket != "" && slices.ContainsFunc(records, func(t thread) bool { return t.Ticket == ticket }) {
		return ticket, records
	}
	label := ""
	for _, t := range records {
		if t.SessionID != merger {
			continue
		}
		if t.Lane != "" && t.Ticket != "" {
			return t.Ticket, records
		}
		label = cmp.Or(label, ownerLabel(t))
	}
	run := slices.Clone(records)
	for i, t := range run {
		if label != "" && t.Coordinator == label && t.Lane != "" && t.Ticket != "" {
			ticket = cmp.Or(ticket, t.Ticket)
			run[i].Ticket = ticket
		}
	}
	return ticket, run
}

// laneStart is when the lane's first member was dispatched, 0 when nobody wrote it down, so every message counts
func laneStart(ticket string, records []thread) (start int64) {
	for _, t := range records {
		if ticket != "" && t.Ticket == ticket && t.DispatchedAt > 0 && (start == 0 || t.DispatchedAt < start) {
			start = t.DispatchedAt
		}
	}
	return start
}

// standingHolds are the lane's `[hold]` messages nobody has answered, whoever they were sent to and whether or not they were read. an
// `[answer]` to the one who holds clears it; to any member of the lane, once that one is gone
func standingHolds(ledger string, start int64, members *laneSenders, live map[string]bool) ([]ledgerLine, error) {
	files, err := filepath.Glob(filepath.Join(ledger, "*.jsonl"))
	if err != nil || members == nil {
		return nil, err
	}
	type reached struct {
		ledgerLine
		sid string
	}
	var holds, answers []reached
	for _, f := range files {
		lines, err := ledgerLines(f)
		if err != nil {
			return nil, err
		}
		for _, l := range lines {
			at := reached{l, cmp.Or(l.To, strings.TrimSuffix(filepath.Base(f), ".jsonl"))}
			switch {
			case l.Verdict != "held" && l.Verdict != "passed" || l.At < start || !members.has(l):
			case l.tag() == holdTag:
				holds = append(holds, at)
			case l.tag() == "answer":
				answers = append(answers, at)
			}
		}
	}
	var standing []ledgerLine
	for _, hold := range holds {
		isAnswered := slices.ContainsFunc(answers, func(a reached) bool {
			if a.At <= hold.At || a.FromSid == hold.FromSid {
				return false
			}
			isToHolder := a.sid == hold.FromSid || a.ToName != "" && nameKey(a.ToName) == nameKey(hold.From)
			return isToHolder || !live[hold.FromSid] && members.sids[a.sid]
		})
		if !isAnswered {
			standing = append(standing, hold.ledgerLine)
		}
	}
	slices.SortFunc(standing, func(a, b ledgerLine) int { return cmp.Compare(a.At, b.At) })
	return standing, nil
}

func holdsSaid(holds []ledgerLine) string {
	var said []string
	for _, l := range holds {
		said = append(said, l.said("15:04"))
	}
	return fmt.Sprintf("%s: it ends by an answer alone, whoever runs the lane now: [answer] to %s, go, or what must change first",
		strings.Join(said, "; "), cmp.Or(holds[0].From, holds[0].FromSid))
}
