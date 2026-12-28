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

var coordinatorRoles = []string{"coordinator", "wing", ownerTilde}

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

// lanesOf names the lanes on record under a ticket
func lanesOf(ticket string, records []thread) map[string]bool {
	lanes := map[string]bool{}
	for _, t := range records {
		if ticket != "" && t.Ticket == ticket && t.Lane != "" {
			lanes[t.Lane] = true
		}
	}
	return lanes
}

// laneSince is when the lane a record joins began: by the oldest of the threads that stand on it already
func laneSince(joins thread, threads []thread, now int64) int64 {
	if joins.Lane == "" {
		return 0
	}
	since := now
	for _, t := range threads {
		if t.Lane == joins.Lane {
			since = min(since, cmp.Or(t.LaneSince, t.DispatchedAt, now))
		}
	}
	return since
}

// laneStart is when the lane began, 0 when nobody wrote it down, so every message counts
func laneStart(ticket string, records []thread) (start int64) {
	for _, t := range records {
		began := cmp.Or(t.LaneSince, t.DispatchedAt)
		if ticket != "" && t.Ticket == ticket && began > 0 && (start == 0 || began < start) {
			start = began
		}
	}
	return start
}

// a message with the session it reached
type reachedLine struct {
	ledgerLine
	sid string
}

// a line with no sender id is told by its name alone, or two such lines would read as one sender
func (l reachedLine) isBySenderOf(other reachedLine) bool {
	return l.FromSid != "" && l.FromSid == other.FromSid || l.From != "" && nameKey(l.From) == nameKey(other.From)
}

func (l reachedLine) isTo(sid, name string) bool {
	return l.sid == sid || l.ToName != "" && name != "" && nameKey(l.ToName) == nameKey(name)
}

// what a hold is judged by: the ticket that lands, the lanes on record under it, who reads for it and who lives
type holdJudge struct {
	landing string
	lanes   map[string]bool
	reads   []unreadRead
	records []thread
	threads []thread
	// each live session by its id and by its name: a /clear moves it to a new id
	live map[string]bool
	// when each session last wrote a message or ended a turn
	seen map[string]int64
}

func newHoldJudge(landing, ticket string, reads []unreadRead, records, threads []thread) holdJudge {
	j := holdJudge{landing: landing, lanes: lanesOf(ticket, records), reads: reads, records: records, threads: threads, live: map[string]bool{}, seen: map[string]int64{}}
	for _, t := range threads {
		j.live[t.SessionID], j.live[nameKey(t.Name)] = true, true
	}
	delete(j.live, "")
	return j
}

// isOurs says a hold is of the work that lands: by the ticket its sender stood on, which outlives every record, or by its lane. one
// between two coordinators names no lane, so it holds all its receiver lands
func (j holdJudge) isOurs(l reachedLine) bool {
	return l.Ticket != "" && l.Ticket == j.landing || j.lanes[l.Lane] ||
		l.Lane == "" && slices.ContainsFunc(j.reads, func(u unreadRead) bool { return l.isTo(u.sid, u.name) })
}

// roleOf is the sender's role as the ledger wrote it, else as the records know it: the line is the receiver's to write, and one on an
// older mod writes none
func (j holdJudge) roleOf(l reachedLine) string {
	if l.Role != "" {
		return l.Role
	}
	for _, t := range j.records {
		if t.Role != "" && (l.FromSid != "" && t.SessionID == l.FromSid || l.From != "" && nameKey(t.Name) == nameKey(l.From)) {
			return t.Role
		}
	}
	return ""
}

// ends says a coordinator's answer ends a hold: to the one who holds, or, for a hold of her own, to the one she held; once that one is
// gone, to anybody of the lane for a hold of her own, or, where the hold names no lane, to or by the one it was sent to. a member's answer
// is talk between the two builders. another's answer to a gone holder's lane is `seatAnswered`'s
func (j holdJudge) ends(l, hold reachedLine) bool {
	if l.At <= hold.At || !slices.Contains(coordinatorRoles, j.roleOf(l)) {
		return false
	}
	sid, name := hold.FromSid, hold.From
	if l.isBySenderOf(hold) {
		sid, name = hold.sid, hold.ToName
	}
	switch {
	case l.isTo(sid, name):
		return true
	case j.live[sid] || j.live[nameKey(name)]:
		return false
	case hold.Lane != "":
		return l.Lane == hold.Lane && l.isBySenderOf(hold)
	}
	return l.isTo(hold.sid, hold.ToName) || l.FromSid == hold.sid
}

// seatAnswered says a coordinator answered whoever sits in a gone holder's seat now: a new name and a /clear leave a holder neither id
// nor name, and a new verifier takes the old one's holds over. a lane may run two pairs, so the seat is the one on the hold's ticket. two in
// it, or a holder whose role nobody knows, so every member may be the one, each need an answer; with nobody there, one to anybody of the
// lane will do, sent after the holder was last seen: one from before was talk with somebody else
func (j holdJudge) seatAnswered(answers []reachedLine, hold reachedLine) bool {
	if hold.Lane == "" || j.live[hold.FromSid] || j.live[nameKey(hold.From)] {
		return false
	}
	var toLane []reachedLine
	for _, l := range answers {
		if l.At > hold.At && l.Lane == hold.Lane && !l.isBySenderOf(hold) && slices.Contains(coordinatorRoles, j.roleOf(l)) {
			toLane = append(toLane, l)
		}
	}
	role, ticket := j.roleOf(hold), cmp.Or(hold.Ticket, j.landing)
	isSeated := func(t thread) bool { return t.Lane == hold.Lane && (role == "" || t.Role == role) }
	if !slices.ContainsFunc(j.threads, isSeated) {
		return slices.ContainsFunc(toLane, func(l reachedLine) bool { return l.At > j.seen[hold.FromSid] })
	}
	isOnTicket := slices.ContainsFunc(j.threads, func(t thread) bool { return isSeated(t) && t.Ticket == ticket })
	for _, t := range j.threads {
		if !isSeated(t) || isOnTicket && t.Ticket != ticket {
			continue
		}
		if !slices.ContainsFunc(toLane, func(l reachedLine) bool { return l.isTo(t.SessionID, t.Name) }) {
			return false
		}
	}
	return len(toLane) > 0
}

// standing are the `[hold]` messages of the work that lands nobody has answered, whoever they were sent to and whether or not they were
// read
func (j holdJudge) standing(ledger, events string, now time.Time) ([]ledgerLine, error) {
	files, err := filepath.Glob(filepath.Join(ledger, "*.jsonl"))
	if err != nil {
		return nil, err
	}
	var holds, answers []reachedLine
	for _, f := range files {
		lines, err := ledgerLines(f)
		if err != nil {
			return nil, err
		}
		for _, l := range lines {
			j.seen[l.FromSid] = max(j.seen[l.FromSid], l.At)
			at := reachedLine{l, cmp.Or(l.To, strings.TrimSuffix(filepath.Base(f), ".jsonl"))}
			switch {
			case l.Verdict != "held" && l.Verdict != "passed":
			case l.tag() == holdTag && j.isOurs(at):
				holds = append(holds, at)
			case l.tag() == "answer":
				answers = append(answers, at)
			}
		}
	}
	if len(holds) > 0 {
		first := slices.MinFunc(holds, func(a, b reachedLine) int { return cmp.Compare(a.At, b.At) }).At
		rows, _, _ := statsRows(events, time.UnixMilli(first), now)
		for _, row := range rows {
			j.seen[row.Sid] = max(j.seen[row.Sid], row.End)
		}
	}
	delete(j.seen, "")
	var standing []ledgerLine
	for _, hold := range holds {
		if !slices.ContainsFunc(answers, func(a reachedLine) bool { return j.ends(a, hold) }) && !j.seatAnswered(answers, hold) {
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
	return fmt.Sprintf("%s: it ends by an answer of the coordinator who runs the lane now: [answer] to %s, or to the one in its seat since, go, or what must change first",
		strings.Join(said, "; "), cmp.Or(holds[0].From, holds[0].FromSid))
}
