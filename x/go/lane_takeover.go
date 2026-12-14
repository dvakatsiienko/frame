package main

import (
	"path/filepath"
	"time"
)

type laneTakeoverResult struct {
	Lane        string `json:"lane"`
	Coordinator string `json:"coordinator"`
	// the stopped coordinator whose unread messages now count for the new one, until its next answered turn
	From     string `json:"from,omitempty"`
	Members  int    `json:"members"`
	LaneFile string `json:"laneFile,omitempty"`
}

// x lane takeover <lane> --to <session> (FRM-368): the lane's members name the new coordinator, so their alarms reach
// it; read off the raw store, since a refresh drops a stopped coordinator's record and its session id with it
func laneTakeover(r *Run, args []string, flags Flags) (any, error) {
	if err := coordinatorOnly("x lane takeover"); err != nil {
		return nil, err
	}
	lane, to, from := args[0], flagString(flags, "to"), flagString(flags, "from")
	usage := "x lane takeover <lane> --to <session id> [--from <the old coordinator's session id>]"
	if to == "" {
		return nil, usageFail("--to names the session that takes the lane", usage)
	}
	path := threadStorePath()
	if path == "" {
		return nil, &Fail{Msg: "no thread store to write", Next: "x thread list"}
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return nil, err
	}
	defer unlock()
	store, err := readThreadStore(path)
	if err != nil {
		return nil, err
	}
	label, old := "", ""
	for _, t := range store.Threads {
		if t.SessionID == to {
			label = ownerLabel(t)
		}
		if t.Lane == lane && t.Coordinator != "" {
			old = t.Coordinator
		}
	}
	if label == "" {
		return nil, &Fail{Refused: true, Msg: to + " holds no coordinator, wing or tilde record, so no member's alarm could reach it", Next: "x thread list"}
	}
	for _, t := range store.Threads {
		if from == "" && old != "" && ownerLabel(t) == old && t.SessionID != to {
			from = t.SessionID
		}
	}
	// a held warning to the stopped coordinator must still hold the merge: a takeover that cannot name it moves nothing
	if from == "" && old != "" && old != label {
		return nil, usageFail("no session of the lane's coordinator "+old+" is in the store, so its unread messages could not carry: pass --from <its session id>, from the lane file's coordinator: line", usage)
	}
	result := laneTakeoverResult{Lane: lane, Coordinator: label, From: from}
	now := time.Now().UnixMilli()
	for i := range store.Threads {
		t := &store.Threads[i]
		if t.Lane != lane || t.Role == "" || roleOf(t.Role).IsCoordinator {
			continue
		}
		t.Coordinator, t.CoordinatorFrom, t.CoordinatorTakenAt = label, from, now
		result.Members++
	}
	if result.Members == 0 {
		return nil, &Fail{Msg: "no member record in lane " + quote(lane), Next: "x thread list"}
	}
	if err := writeThreadStore(path, time.Now(), store.Threads); err != nil {
		return nil, err
	}
	if file := filepath.Join(stateDir(), "lanes", lane, "lane.md"); exists(file) {
		result.LaneFile = home(file)
	}
	r.Done(plural(result.Members, "member")+" → "+label, "x lane show "+lane)
	return result, nil
}
