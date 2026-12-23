package main

import (
	"cmp"
	"encoding/json"
	"slices"
	"strconv"
	"time"
)

// `x thread sync <sid> --ticket <id>` (FRM-784): a lane plan stepped past its last ticket, so the member's record takes the
// next one, and its tab and cc name follow as after a dispatch. x-mod-stash runs it from the lane's coordinator; the lane,
// its role and the dispatch's time stay, since nobody was dispatched
func threadSyncTicket(r *Run, sid, id, dispatchedAt string) (any, error) {
	if err := coordinatorOnly("x thread sync --ticket"); err != nil {
		return nil, err
	}
	if err := checkIDs([]string{id}, "thread sync"); err != nil {
		return nil, err
	}
	found, err := ticketNaming(id)
	if err != nil {
		return nil, err
	}
	path := threadStorePath()
	if path == "" {
		return nil, &Fail{Msg: "no thread store to write", Next: "x thread list"}
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return nil, err
	}
	store, err := readThreadStore(path)
	if err != nil {
		unlock()
		return nil, err
	}
	i := slices.IndexFunc(store.Threads, func(t thread) bool { return t.SessionID == sid && t.Role != "" && !t.Fallback })
	if i < 0 {
		unlock()
		return nil, &Fail{Refused: true, Msg: sid + " has no record to take a ticket", Next: "x thread list"}
	}
	t := &store.Threads[i]
	// linear answered slower than a dispatch: the newer word stands
	if dispatchedAt != "" && dispatchedAt != strconv.FormatInt(t.DispatchedAt, 10) {
		unlock()
		return nil, &Fail{Refused: true, Msg: sid + " was dispatched since that plan was read, so its record stays", Next: "x thread show " + sid}
	}
	if isRoleName(*t, t.Title) {
		t.Title = ""
	}
	t.Ticket, t.What = id, found.what
	// a standing scope, whose unit is its own, keeps its word
	if scopeOf(t.Area).Unit == "" {
		t.Area = cmp.Or(found.area, t.Area)
	}
	drawNames(t)
	display := t.Display
	err = writeThreadStore(path, time.Now(), store.Threads)
	// the store is free before any slow call: every refresh and hook waits on this lock
	unlock()
	if err != nil {
		return nil, err
	}
	places := renamePlaces(sid, display, 0, 0)
	followUntaken(sid, places)
	r.Done(sid+" is "+display, "")
	return ordered{{"session", sid}, {"ticket", id}, {"display", display}, {"places", places}}, nil
}

func ticketNaming(id string) (dispatchTicket, error) {
	data, _, err := gql("codie", `query($id: String!) { issue(id: $id) { title project { name } } }`, map[string]any{"id": id})
	if err != nil {
		return dispatchTicket{}, err
	}
	var found dispatchLookup
	raw, _ := json.Marshal(data)
	if json.Unmarshal(raw, &found) != nil || found.Issue.Title == "" {
		return dispatchTicket{}, &Fail{Msg: "linear gave no title for " + id, Next: "x linear read " + id}
	}
	project := ""
	if found.Issue.Project != nil {
		project = found.Issue.Project.Name
	}
	return dispatchTicket{ID: id, what: ticketWhat(found.Issue.Title), area: ticketArea(found.Issue.Title, project)}, nil
}
