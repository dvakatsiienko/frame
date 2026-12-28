package main

import (
	"bufio"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// the delivery ledger x-mod-stash keeps, one file per receiving session (FRM-368 part 3)
func ledgerDir() string { return storePath("X_DELIVERY_LEDGER", ".claude/shelf/delivery-ledger") }

type ledgerLine struct {
	At      int64  `json:"at"`
	From    string `json:"from"`
	FromSid string `json:"fromSid"`
	HeldAt  int64  `json:"heldAt"`
	Tag     string `json:"tag"`
	// the receiving session and its registry name: a /clear moves a thread to a new id, and the name joins its files
	To string `json:"to"`
	// the sender's lane, ticket and role as it was sent, the receiver's lane and ticket when the sender runs none: a sender gone since still counts
	Lane    string `json:"lane"`
	Ticket  string `json:"ticket"`
	Role    string `json:"role"`
	ToName  string `json:"toName"`
	Verdict string `json:"verdict"`
	// the session a line joined from another file addressed, set by threadLedger; empty on the reader's own file
	receiver string
}

// one session's ledger and whose turns read it: its own, or after a lane takeover the new coordinator's, from `since` on
type unreadRead struct {
	sid, reader, name string
	since             int64
	// the live sessions: a file of one but sid is another thread's, never joined by a shared name
	live map[string]bool
}

// the lane's own members by session id and by name; nil when no lane or no member is known, so every sender counts
type laneSenders struct{ sids, names map[string]bool }

func laneMembers(ticket string, records []thread) *laneSenders {
	if ticket == "" {
		return nil
	}
	m := &laneSenders{sids: map[string]bool{}, names: map[string]bool{}}
	add := func(t thread) {
		if t.SessionID != "" {
			m.sids[t.SessionID] = true
		}
		for _, n := range []string{t.Name, t.Display} {
			if k := nameKey(n); k != "" {
				m.names[k] = true
			}
		}
	}
	// a lane works on several tickets at once, so a member of it on another ticket is its member too
	lanes := lanesOf(ticket, records)
	// the lane's coordinator speaks for the lane too: its record holds no ticket, only its label in the members'
	coordinators := map[string]bool{}
	for _, t := range records {
		if t.Ticket != ticket && !lanes[t.Lane] {
			continue
		}
		add(t)
		if t.Coordinator != "" {
			coordinators[t.Coordinator] = true
		}
		if t.CoordinatorFrom != "" {
			m.sids[t.CoordinatorFrom] = true
		}
	}
	for _, t := range records {
		if t.Ticket == "" && coordinators[ownerLabel(t)] {
			add(t)
		}
	}
	if len(m.sids)+len(m.names) == 0 {
		return nil
	}
	return m
}

func (m *laneSenders) has(l ledgerLine) bool {
	return m == nil || m.sids[l.FromSid] || (l.From != "" && m.names[nameKey(l.From)])
}

// the messages to sid its reader has not read: held and never delivered, or delivered or passed with no answered turn
// of the reader ending after; a logged note never counts, and a session with no file has received nothing; a stopped
// coordinator's held message reaches its successor at the takeover, so the successor's next turn reads it; what was delivered
// to it is read by its own next turn too, before the takeover or after; only a lane member's message counts, and the files of the thread's earlier ids, by its registry name, join its own
func unreadOf(ledger, events string, u unreadRead, from *laneSenders, now time.Time) ([]ledgerLine, error) {
	sid := u.sid
	if info, err := os.Stat(ledger); err != nil || !info.IsDir() {
		return nil, fmt.Errorf("no delivery ledger at %s", cmp.Or(home(ledger), "(no path)"))
	}
	lines, readers, err := threadLedger(ledger, u)
	if err != nil {
		return nil, err
	}
	// one delivered line releases one held line of that time, sender and tag: pings glued to one prompt share a time
	type heldKey struct {
		at        int64
		from, tag string
	}
	keyOf := func(at int64, l ledgerLine) heldKey { return heldKey{at, l.From, l.Tag} }
	released := map[heldKey][]ledgerLine{}
	for _, l := range lines {
		if l.Verdict == "delivered" {
			k := keyOf(l.HeldAt, l)
			released[k] = append(released[k], l)
		}
	}
	type reached struct {
		line ledgerLine
		// when it was shown to its own session, 0 for never, and when to the one that took the lane over, 0 with no takeover
		own, taken int64
		shownTo    string
	}
	taken := func(at int64) int64 {
		if u.reader == sid {
			return 0
		}
		return max(at, u.since)
	}
	var waiting []ledgerLine
	var reachedTurn []reached
	for _, l := range lines {
		if !from.has(l) {
			continue
		}
		switch l.Verdict {
		case "held":
			if k := keyOf(l.At, l); len(released[k]) > 0 {
				shown := released[k][0]
				reachedTurn = append(reachedTurn, reached{l, shown.At, taken(shown.At), cmp.Or(shown.receiver, sid)})
				released[k] = released[k][1:]
				continue
			}
			if u.reader != sid {
				reachedTurn = append(reachedTurn, reached{l, 0, taken(l.At), ""})
				continue
			}
			waiting = append(waiting, l)
		case "passed":
			reachedTurn = append(reachedTurn, reached{l, l.At, taken(l.At), cmp.Or(l.receiver, sid)})
		}
	}
	if len(reachedTurn) > 0 {
		first := reachedTurn[0].line.At
		for _, r := range reachedTurn {
			first = min(first, r.line.At)
		}
		rows, _, _ := statsRows(events, time.UnixMilli(first), now)
		lastEnd := map[string]int64{}
		var threadEnd int64
		for _, row := range rows {
			if row.Ended != "answer" && row.Ended != "refusal" {
				continue
			}
			lastEnd[row.Sid] = max(lastEnd[row.Sid], row.End)
			if readers[row.Sid] {
				threadEnd = max(threadEnd, row.End)
			}
		}
		isRead := func(at, end int64) bool { return at > 0 && end > at }
		for _, r := range reachedTurn {
			// a /clear's new id reads for the old one only while the thread still runs the lane: after a takeover a message counts
			// as read by the very session it was shown to, or by the new coordinator
			ownEnd := threadEnd
			if u.reader != sid {
				ownEnd = lastEnd[r.shownTo]
			}
			if !isRead(r.own, ownEnd) && !isRead(r.taken, lastEnd[u.reader]) {
				waiting = append(waiting, r.line)
			}
		}
	}
	slices.SortFunc(waiting, func(a, b ledgerLine) int { return cmp.Compare(a.At, b.At) })
	return waiting, nil
}

// a session's own file, then every line another file addressed to its registry name; the ids those came to read too
func threadLedger(ledger string, u unreadRead) ([]ledgerLine, map[string]bool, error) {
	readers := map[string]bool{u.sid: true}
	lines, err := ledgerLines(filepath.Join(ledger, u.sid+".jsonl"))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, nil, err
	}
	if u.name == "" {
		return lines, readers, nil
	}
	files, err := filepath.Glob(filepath.Join(ledger, "*.jsonl"))
	if err != nil {
		return nil, nil, err
	}
	for _, f := range files {
		if fileSid := strings.TrimSuffix(filepath.Base(f), ".jsonl"); fileSid == u.sid || u.live[fileSid] {
			continue
		}
		other, err := ledgerLines(f)
		if err != nil {
			return nil, nil, err
		}
		for _, l := range other {
			if l.ToName != "" && nameKey(l.ToName) == nameKey(u.name) {
				l.receiver = cmp.Or(l.To, strings.TrimSuffix(filepath.Base(f), ".jsonl"))
				lines = append(lines, l)
				readers[l.receiver] = true
			}
		}
	}
	return lines, readers, nil
}

func ledgerLines(path string) ([]ledgerLine, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	var lines []ledgerLine
	scan := bufio.NewScanner(f)
	scan.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scan.Scan() {
		var l ledgerLine
		if json.Unmarshal(scan.Bytes(), &l) == nil && l.Verdict != "" {
			lines = append(lines, l)
		}
	}
	return lines, scan.Err()
}

// the merger's own session and the lane's coordinator: a warning waiting in either holds the merge; after a takeover the
// stopped coordinator's too, read by the new one's turns; `gone` names a coordinator label no live session holds, whose
// unread messages cannot be read until a takeover moves the lane
func unreadSessions(merger, ticket string, records, threads []thread) (reads []unreadRead, gone string) {
	reads = []unreadRead{{sid: merger, reader: merger}}
	label, from, since := "", "", int64(0)
	// a member summoned after a takeover carries no from: any record of the ticket that names one counts, a member that
	// already ended included, since a refresh drops its record
	for _, t := range records {
		if ticket == "" || t.Ticket != ticket || t.Coordinator == "" {
			continue
		}
		label = cmp.Or(label, t.Coordinator)
		if t.CoordinatorFrom != "" {
			from, since = t.CoordinatorFrom, t.CoordinatorTakenAt
		}
	}
	coordinator, isLive := merger, label == ""
	for _, t := range threads {
		if label != "" && ownerLabel(t) == label && t.SessionID != "" {
			coordinator, isLive = t.SessionID, true
			if t.SessionID != merger {
				reads = append(reads, unreadRead{sid: t.SessionID, reader: t.SessionID})
			}
		}
	}
	if from != "" && from != coordinator && from != merger {
		reads = append(reads, unreadRead{sid: from, reader: coordinator, since: since})
	}
	if !isLive {
		return nil, label
	}
	live := map[string]bool{}
	for _, t := range threads {
		live[t.SessionID] = t.SessionID != ""
	}
	for i := range reads {
		reads[i].live = live
		for _, t := range records {
			if t.SessionID == reads[i].sid && t.Name != "" {
				reads[i].name = t.Name
			}
		}
	}
	return reads, ""
}

// a stamp comes after the work is on main, so a message nobody can read any more is only named; before a merge the same
// message may be the one warning nobody has read, so it refuses
const (
	isMergeCheck  = false
	isLandedCheck = true
)

// fails closed: no merger session or no ledger refuses, naming what is missing
func unreadCheck(merger, ticket string, isLanded bool, now time.Time) mergeCheck {
	c := mergeCheck{Name: "unread"}
	if merger == "" {
		c.Detail = "no session id for the merger (CLAUDE_CODE_SESSION_ID is unset), so its unread messages cannot be read"
		return c
	}
	// the raw store first: it still holds a member that ended since the last refresh
	stored, storeErr := readThreadStore(threadStorePath())
	threads, err := refreshThreads(now)
	if err = cmp.Or(storeErr, err); err != nil && threadStorePath() != "" {
		c.Detail = "the thread store did not read (" + err.Error() + "), so the lane coordinator's unread messages cannot be read"
		return c
	}
	return unreadIn(ledgerDir(), statsDir(), merger, ticket, isLanded, append(stored.Threads, threads...), threads, now)
}

// unreadIn asks it of the records given, `threads` the live ones of them
func unreadIn(ledger, events, merger, ticket string, isLanded bool, records, threads []thread, now time.Time) mergeCheck {
	c := mergeCheck{Name: "unread"}
	landing := ticket
	ticket, records = laneOnRecord(ticket, merger, records)
	reads, gone := unreadSessions(merger, ticket, records, threads)
	if gone != "" {
		c.Detail = "the lane's coordinator " + gone + " has no live session, so its unread messages cannot be read: x lane takeover <lane> --to <session> --from <its session id>"
		return c
	}
	judge := newHoldJudge(landing, ticket, reads, records, threads)
	var said, left, passed []string
	members, start := laneMembers(ticket, records), laneStart(ticket, records)
	for _, u := range reads {
		sid := u.sid
		waiting, err := unreadOf(ledger, events, u, members, now)
		if err != nil {
			c.Detail = err.Error() + ", so unread messages cannot be read"
			return c
		}
		for _, l := range waiting {
			// a lane whose members moved on has none to name: a message held for a stopped session can never be read
			if isLanded && ticket != "" && members == nil && u.reader == sid && l.receiver != "" && l.receiver != sid && !u.live[l.receiver] {
				left = append(left, l.said("2006-01-02 15:04")+" to "+l.receiver[:min(8, len(l.receiver))])
				continue
			}
			switch {
			case l.tag() == holdTag && judge.isOurs(reachedLine{l, cmp.Or(l.To, l.receiver, sid)}):
				// it ends by an answer, asked below; one that is not known as ours waits until it is read, as any mail
			case l.holdsBack(start):
				said = append(said, l.said("15:04")+" to "+sid[:min(8, len(sid))])
			default:
				passed = append(passed, l.said("2006-01-02 15:04"))
			}
		}
	}
	holds, err := judge.standing(ledger)
	if err != nil {
		c.Detail = err.Error() + ", so a hold on this lane cannot be read"
		return c
	}
	if len(holds) > 0 {
		c.Detail = holdsSaid(holds)
		return c
	}
	if len(said) > 0 {
		c.Detail = "unread: " + strings.Join(said, "; ") + ": end a turn in that session to read it, then run this again"
		return c
	}
	c.OK, c.Detail = true, "no unread message"
	if len(left) > 0 {
		c.Detail += "; left for a stopped session: " + strings.Join(left, "; ")
	}
	if len(passed) > 0 {
		c.Detail += " that holds it back; still unread: " + strings.Join(passed, "; ")
	}
	return c
}
