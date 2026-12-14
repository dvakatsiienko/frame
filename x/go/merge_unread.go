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
	Verdict string `json:"verdict"`
}

// one session's ledger and whose turns read it: its own, or after a lane takeover the new coordinator's, from `since` on
type unreadRead struct {
	sid, reader string
	since       int64
}

// the messages to sid its reader has not read: held and never delivered, or delivered or passed with no answered turn
// of the reader ending after; a logged note never counts, and a session with no file has received nothing; a stopped
// coordinator's held message reaches its successor at the takeover, so the successor's next turn reads it
func unreadOf(ledger, events string, u unreadRead, now time.Time) ([]ledgerLine, error) {
	sid := u.sid
	if info, err := os.Stat(ledger); err != nil || !info.IsDir() {
		return nil, fmt.Errorf("no delivery ledger at %s", cmp.Or(home(ledger), "(no path)"))
	}
	lines, err := ledgerLines(filepath.Join(ledger, sid+".jsonl"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	// one delivered line releases one held line of that time
	released := map[int64][]int64{}
	for _, l := range lines {
		if l.Verdict == "delivered" {
			released[l.HeldAt] = append(released[l.HeldAt], l.At)
		}
	}
	type reached struct {
		line ledgerLine
		at   int64
	}
	var waiting []ledgerLine
	var reachedTurn []reached
	for _, l := range lines {
		switch l.Verdict {
		case "held":
			if ats := released[l.At]; len(ats) > 0 {
				reachedTurn = append(reachedTurn, reached{l, ats[0]})
				released[l.At] = ats[1:]
				continue
			}
			if u.reader != sid {
				reachedTurn = append(reachedTurn, reached{l, l.At})
				continue
			}
			waiting = append(waiting, l)
		case "passed":
			reachedTurn = append(reachedTurn, reached{l, l.At})
		}
	}
	for i := range reachedTurn {
		reachedTurn[i].at = max(reachedTurn[i].at, u.since)
	}
	if len(reachedTurn) > 0 {
		first := slices.MinFunc(reachedTurn, func(a, b reached) int { return cmp.Compare(a.at, b.at) }).at
		rows, _, _ := statsRows(events, time.UnixMilli(first), now)
		var lastEnd int64
		for _, row := range rows {
			if row.Sid == u.reader && (row.Ended == "answer" || row.Ended == "refusal") {
				lastEnd = max(lastEnd, row.End)
			}
		}
		for _, r := range reachedTurn {
			if lastEnd <= r.at {
				waiting = append(waiting, r.line)
			}
		}
	}
	slices.SortFunc(waiting, func(a, b ledgerLine) int { return cmp.Compare(a.At, b.At) })
	return waiting, nil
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
	return reads, ""
}

// fails closed: no merger session or no ledger refuses, naming what is missing
func unreadCheck(merger, ticket string, now time.Time) mergeCheck {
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
	reads, gone := unreadSessions(merger, ticket, append(stored.Threads, threads...), threads)
	if gone != "" {
		c.Detail = "the lane's coordinator " + gone + " has no live session, so its unread messages cannot be read: x lane takeover <lane> --to <session> --from <its session id>"
		return c
	}
	var said []string
	for _, u := range reads {
		sid := u.sid
		waiting, err := unreadOf(ledgerDir(), statsDir(), u, now)
		if err != nil {
			c.Detail = err.Error() + ", so unread messages cannot be read"
			return c
		}
		for _, l := range waiting {
			said = append(said, fmt.Sprintf("%s from %s at %s to %s", cmp.Or(l.Tag, "a message"), cmp.Or(l.From, l.FromSid, "an unnamed sender"), time.UnixMilli(l.At).Format("15:04"), sid[:min(8, len(sid))]))
		}
	}
	if len(said) > 0 {
		c.Detail = "unread: " + strings.Join(said, "; ") + ": end a turn in that session to read it, then run this again"
		return c
	}
	c.OK, c.Detail = true, "no unread message"
	return c
}
