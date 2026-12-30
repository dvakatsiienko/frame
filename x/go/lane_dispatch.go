package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
)

const dispatchedLine = "🚀 dispatched "

// a 🚀 line's fields: lane, session, base, sixth sense; a line a hand wrote in another shape reads as none
var dispatchLineOf = regexp.MustCompile(`^🚀 dispatched \S+ — (.+?), codie (\S+?)(?:, main:([0-9a-f]+))?(?:, sixth sense (\S+))?$`)

// one mark a dispatch writes: write when it is missing, set when the ticket already carries it
type dispatchMark struct {
	Mark   string `json:"mark"`
	Status string `json:"status"`
	Detail string `json:"detail"`
}

type dispatchTicket struct {
	ID    string         `json:"id"`
	Marks []dispatchMark `json:"marks"`
	uuid  string
	input map[string]any
	// the mode of the ticket's first lane: line, "" when it has none
	laneKind string
	// the lane the dispatch names, else its 🚀 line's
	lane string
	// its title past the scope prefix
	what string
	// the scope word its title or its project names, "" when neither does
	area string
	// the body the marks were read from, and whether this start repeats its newest 🚀 line's lane
	body  string
	rerun bool
	// why its sign does not hold, "" when it does
	unsigned string
}

type dispatchPlan struct {
	Tickets []dispatchTicket `json:"tickets"`
	Slices  string           `json:"slices,omitempty"`
	Glide   string           `json:"glide"`
	Window  string           `json:"window"`
	// the names the threads it names will draw, so a dry run shows the mode and the scope before any write
	Threads []string `json:"threads,omitempty"`
	// what preflight found on a sealed chunk: none of it refuses a start
	Warnings []string `json:"warnings,omitempty"`
}

// an applied dispatch: its plan, and what became of each named thread's live name
type dispatchDone struct {
	dispatchPlan
	Renames []ordered `json:"renames"`
}

type dispatchLookup struct {
	Issue struct {
		ID          string                      `json:"id"`
		Identifier  string                      `json:"identifier"`
		Title       string                      `json:"title"`
		Description *string                     `json:"description"`
		State       struct{ Name, Type string } `json:"state"`
		Delegate    *named                      `json:"delegate"`
		Project     *named                      `json:"project"`
		Labels      connection[idName]          `json:"labels"`
		Team        struct {
			States connection[idName] `json:"states"`
		} `json:"team"`
	} `json:"issue"`
	Users connection[idName] `json:"users"`
}

// dispatchPlanOf reads each ticket and lists the four marks a dispatch writes: the signed label off, In Progress,
// the codie delegate, the 🚀 line closing the sign block. the body above ## signed never changes, so the sign holds
func dispatchPlanOf(r *Run, args []string, flags Flags) (any, error) {
	if err := checkIDs(args, "lane dispatch"); err != nil {
		return nil, err
	}
	// one named twice is one ticket: its second write would meet its own first one
	args = slices.DeleteFunc(slices.Clone(args), func() func(string) bool {
		seen := map[string]bool{}
		return func(id string) bool { was := seen[id]; seen[id] = true; return was }
	}())
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	session, lane := flagString(flags, "session"), flagString(flags, "lane")
	// the 🚀 line takes one word: a lane of more reads as text typed into the ticket, and moves the hash it is sealed on
	if strings.ContainsAny(lane, ", \t\n") {
		return nil, usageFail("a lane is one word, no space and no comma: "+lane, "x lane dispatch "+args[0]+" --session <sid> --lane <name>")
	}
	if _, err := areaFlag(flags); err != nil {
		return nil, err
	}
	mark := dispatchNote{quick: flags["quick"] == true, sixthSense: flagString(flags, "sixth-sense")}
	r.Open("as " + actor)
	plan := dispatchPlan{Tickets: []dispatchTicket{}}
	for _, id := range args {
		var found dispatchLookup
		if err := r.Step("read "+id, "its labels, state, delegate and sign", func() (string, error) {
			data, _, err := gql(actor, `query($id: String!) { issue(id: $id) { id identifier title description state { name type } delegate { name } project { name }
				labels(first: 100) { nodes { id name } } team { states { nodes { id name } } } }
				users(filter: { name: { eqIgnoreCase: "codie" } }) { nodes { id name } } }`, map[string]any{"id": id})
			if err != nil {
				return "", err
			}
			raw, _ := json.Marshal(data)
			_ = json.Unmarshal(raw, &found)
			return found.Issue.State.Name, nil
		}); err != nil {
			return nil, err
		}
		ticket, err := dispatchMarks(id, found, session, lane, mark)
		if err != nil {
			return nil, err
		}
		plan.Tickets = append(plan.Tickets, ticket)
	}
	if err := sealChecks(&plan); err != nil {
		return nil, err
	}
	if flags["quick"] != true {
		if err := agreeingLaneKinds(plan.Tickets); err != nil {
			return nil, err
		}
	}
	dispatched, err := agreeingLanes(plan.Tickets)
	if err != nil {
		return nil, err
	}
	// outside every checkout: a .scratch/ in the worktree would keep the tree from its decamp at land
	// one dir name with codie's lane plan: the spec's feature, else the lane
	feature := ""
	for _, id := range args {
		of := lane
		if path := ticketSpecOf(id).path(); path != "" {
			of = filepath.Base(filepath.Dir(path))
		}
		if feature != "" && of != feature {
			return nil, usageFail(args[0]+" sits in lane spec "+feature+", "+id+" in "+of+": one dispatch is one lane", "x lane dispatch <one lane's ids> --session <sid> --lane <name>")
		}
		feature = of
	}
	if feature != "" {
		plan.Slices = home(filepath.Join(stateDir(), "lanes", feature, "issues")) + "/ — codie's to-tickets slices"
	}
	area, err := dispatchArea(flags, plan.Tickets)
	if err != nil {
		return nil, err
	}
	for _, named := range dispatchNamed(flags, plan.Tickets) {
		if named[1] != "" {
			record := thread{Role: named[0], LaneKind: recordLaneKind(dispatchLaneKind(flags, plan.Tickets), named[1], area), Area: area, Ticket: plan.Tickets[0].ID}
			plan.Threads = append(plan.Threads, named[1]+" → "+threadDisplay(record))
		}
	}
	// landed clears a record's ticket, so one still naming another ticket means that ticket is not stamped: a hint, never a refusal
	store, _ := readThreadStore(threadStorePath())
	for _, sid := range []string{session, flagString(flags, "sixth-sense")} {
		for _, t := range store.Threads {
			if t.SessionID == sid && sid != "" && t.Ticket != "" && !slices.Contains(args, t.Ticket) {
				plan.Warnings = append(plan.Warnings, t.Ticket+" is not stamped yet and this takes "+threadDisplay(t)+" off it: x lane landed "+t.Ticket+" --apply first")
			}
		}
	}
	// the stash reads the lane off the codie's thread record and opens the card itself (FRM-602)
	plan.Glide = "no lane or no --session: no glide card opens"
	if dispatched != "" && session != "" {
		plan.Glide = "x-mod-stash opens the glide card from " + home(filepath.Join(stateDir(), "lanes", dispatched, "lane-plan.md")) + " at clio's next poll, codie linked"
	}
	plan.Window = fiveHourWindow()
	return plan, nil
}

// sealChecks refuses a start whose chunk is not sealed, and prints every other preflight finding as a warning. three kinds refuse, all
// of them one ticket's own: no spec section, no seal hash on one, a hash that is not the ticket's text (and a hash in two specs, since
// one spec binds a ticket); a sign that does not hold joins the same refusal, so a ticket whose text moved hears both at once. a clio step (a first line `lane: main`) has no spec, and a re-run for the lane of the newest 🚀 line
// refuses nothing: its drift came after the start
func sealChecks(plan *dispatchPlan) error {
	frame := mainCheckout(frameRoot())
	var refused []string
	next := ""
	for _, ticket := range plan.Tickets {
		signCheck := "x linear sign-check " + ticket.ID + " --body-file <the ticket's text, above its ## signed>"
		if ticket.unsigned != "" {
			refused = append(refused, ticket.unsigned)
		}
		if ticket.rerun || isLaneMain(ticket.body) {
			if ticket.unsigned != "" {
				next = cmp.Or(next, signCheck)
			}
			continue
		}
		spec := ticketSpecOf(ticket.ID)
		if why := spec.unsealed(ticket.ID, ticket.body); why != "" {
			refused = append(refused, why)
			// the preflight reds on the same reading, names what would pass and prints the hash to set
			at := frame
			if path := spec.path(); path != "" {
				at = filepath.Dir(filepath.Dir(filepath.Dir(path)))
			}
			next = cmp.Or(next, "x brief preflight "+ticket.ID+" --repo "+at)
			continue
		}
		if ticket.unsigned != "" {
			next = cmp.Or(next, signCheck)
			continue
		}
		repo, err := ticketRepo(ticket.ID, ticket.body)
		if err != nil {
			plan.Warnings = append(plan.Warnings, ticket.ID+": "+err.Error()+"; its checks read frame's checkout")
		}
		if err != nil || repo == "" {
			repo = frame
		}
		read, err := preflightFindings(repo, ticket.ID, ticket.body, []string{spec.bound.path}, spec.bound.section, func(_, _ string, work func() (string, error)) error {
			_, err := work()
			return err
		})
		if err != nil {
			return err
		}
		if spec.hashed > 1 {
			plan.Warnings = append(plan.Warnings, fmt.Sprintf("%s has %d sealed sections: the last in %s binds, so remove the stale ones", ticket.ID, spec.hashed, home(spec.bound.path)))
		}
		for _, f := range read.found {
			// a commit on main for the ticket says nothing against a chunk that starts on landed ground
			if f.Line == 0 && f.Kind == "main" {
				continue
			}
			plan.Warnings = append(plan.Warnings, fmt.Sprintf("%s line %d: %s %s — %s", ticket.ID, f.Line, f.Kind, f.What, f.Why))
		}
	}
	if len(refused) > 0 {
		return &Fail{Refused: true, Msg: "a lane starts from a sealed chunk: " + strings.Join(refused, "; ") + " — write the section, or read what changed, fold it in and set the hash", Next: next}
	}
	return nil
}

// a clio step has no lane, so no spec
func isLaneMain(body string) bool {
	first, _, _ := strings.Cut(body, "\n")
	return strings.TrimRight(first, " \r") == "lane: main"
}

// a 🚀 mentioned inside a sentence is no start: only a line that opens with it counts
func opensLine(text, held string) bool { return held != "" && strings.Contains("\n"+text, "\n"+held) }

// a ticket's spec sections as a dispatch reads them: only a section whose wish: line records a hash can bind (a rider or a slice
// heading with none cannot), the last such in its file does, and one spec binds a ticket
type ticketSpec struct {
	// every section found, and the one that binds, nil when none records a hash
	sections []specHit
	bound    *specHit
	// the sections that record a hash, and the files they sit in
	hashed int
	files  []string
}

// ticketSpecOf looks for a ticket's spec sections where a lane's spec may live: the checkouts named, frame, then every checkout under
// ~/projects (a bytes chunk's spec sits in bytes, and a ticket's repo: line is not always one a reader finds, so none is read). the
// dispatch and the preflight both bind through it, so a preflight shows what a dispatch refused
func ticketSpecOf(id string, named ...string) ticketSpec {
	roots := append(named, mainCheckout(frameRoot()))
	userHome, _ := os.UserHomeDir()
	checkouts, _ := filepath.Glob(filepath.Join(userHome, "projects", "*"))
	roots = append(roots, checkouts...)
	// a linked tree reads its main checkout's specs beside its own, so one file comes back under two roots
	type source struct{ root, path string }
	read := map[string]source{}
	var spec ticketSpec
	for i, root := range roots {
		if slices.Contains(roots[:i], root) {
			continue
		}
		for _, hit := range specSections(root, id) {
			file, from := hit.path, source{root, hit.path}
			if real, err := filepath.EvalSymlinks(file); err == nil {
				file = real
			}
			if first, ok := read[file]; ok && first != from {
				continue
			}
			read[file] = from
			spec.sections = append(spec.sections, hit)
		}
	}
	for i, hit := range spec.sections {
		if _, recorded := sealRecorded(hit.section, id); recorded == "" {
			continue
		}
		spec.hashed++
		spec.bound = &spec.sections[i]
		if !slices.Contains(spec.files, hit.path) {
			spec.files = append(spec.files, hit.path)
		}
	}
	return spec
}

// the file a lane's slices dir is named after: the binding section's, else the first spec holding one
func (spec ticketSpec) path() string {
	switch {
	case spec.bound != nil:
		return spec.bound.path
	case len(spec.sections) > 0:
		return spec.sections[0].path
	}
	return ""
}

// what a preflight reads: the specs that bind the ticket, more than one a refusal, and the section it lints; with no seal hash
// anywhere, every spec holding a section and the first one's
func (spec ticketSpec) binding() (paths []string, section string) {
	if spec.bound != nil {
		return spec.files, spec.bound.section
	}
	for _, hit := range spec.sections {
		if !slices.Contains(paths, hit.path) {
			paths = append(paths, hit.path)
		}
	}
	if len(spec.sections) > 0 {
		section = spec.sections[0].section
	}
	return paths, section
}

// how the sections fail to seal the ticket's text, "" when they seal it: the one reading of a dispatch and a preflight
func (spec ticketSpec) unsealed(id, body string) string {
	switch {
	case len(spec.sections) == 0:
		return id + " has no spec section"
	case spec.bound == nil:
		return id + "'s spec section has no seal hash (a section binds only when its wish: line records one)"
	case len(spec.files) > 1:
		shown := make([]string, len(spec.files))
		for i, file := range spec.files {
			shown[i] = home(file)
		}
		return id + " has a sealed section in " + plural(len(spec.files), "lane spec") + ": " + strings.Join(shown, ", ") + " — one spec binds a ticket"
	}
	if _, recorded, signed := sealDrift(spec.bound.section, id, body); recorded != "" {
		return fmt.Sprintf("%s's text moved since the seal (the spec records body %s, the ticket's text hashes to body %s)", id, recorded, signed)
	}
	return ""
}

// what the 🚀 line records past its lane and session, x lane landed reads them back
type dispatchNote struct {
	quick      bool
	sixthSense string
}

func dispatchMarks(id string, found dispatchLookup, session, lane string, note dispatchNote) (dispatchTicket, error) {
	issue := found.Issue
	if issue.ID == "" {
		return dispatchTicket{}, &Fail{Msg: id + ": not found", Next: "x linear list --search " + id}
	}
	body := ""
	if issue.Description != nil {
		body = *issue.Description
	}
	_, block, signed := signedBlock(body)
	if note.quick {
		block = body
	}
	labelAt := slices.IndexFunc(issue.Labels.Nodes, func(l idName) bool { return strings.EqualFold(l.Name, "signed") })
	held := heldDispatch(block)
	dispatched := held != ""
	switch {
	// a quick lane has no sign to check
	case note.quick:
	case !signed:
		return dispatchTicket{}, &Fail{Refused: true, Msg: id + " carries no ## signed block: a chunk is signed before its dispatch", Next: "x linear read " + id}
	case labelAt < 0 && !dispatched:
		return dispatchTicket{}, &Fail{Refused: true, Msg: id + " carries neither the signed label nor a 🚀 dispatched line: its sign is missing", Next: "x linear read " + id}
	}

	project := ""
	if issue.Project != nil {
		project = issue.Project.Name
	}
	ticket := dispatchTicket{ID: id, uuid: issue.ID, laneKind: laneKindOf(body), what: ticketWhat(issue.Title), area: ticketArea(issue.Title, project), input: map[string]any{}}
	mark := func(name string, missing bool, detail string) {
		status := "set"
		if missing {
			status = "write"
		}
		ticket.Marks = append(ticket.Marks, dispatchMark{name, status, detail})
	}
	if !note.quick {
		mark("label", labelAt >= 0, "signed off")
	}
	if labelAt >= 0 && !note.quick {
		ticket.input["removedLabelIds"] = []string{issue.Labels.Nodes[labelAt].ID}
	}
	// only a ticket not yet started moves; In Review or Done is past the dispatch, never moved back
	unstarted := slices.Contains([]string{"triage", "backlog", "unstarted"}, issue.State.Type)
	mark("state", unstarted, issue.State.Name+" → In Progress")
	if unstarted {
		at := slices.IndexFunc(issue.Team.States.Nodes, func(s idName) bool { return s.Name == "In Progress" })
		if at < 0 {
			return dispatchTicket{}, &Fail{Msg: id + "'s team has no In Progress state", Next: "x linear read " + id}
		}
		ticket.input["stateId"] = issue.Team.States.Nodes[at].ID
	}
	delegated := issue.Delegate != nil && issue.Delegate.Name == "codie"
	mark("delegate", !delegated, "codie")
	if !delegated {
		if len(found.Users.Nodes) == 0 {
			return dispatchTicket{}, &Fail{Msg: "linear knows no codie user to delegate to", Next: "x linear api"}
		}
		ticket.input["delegateId"] = found.Users.Nodes[0].ID
	}
	was := dispatchLineOf.FindStringSubmatch(held)
	if was == nil {
		was = make([]string, 5)
	}
	newLane, newSession := cmp.Or(lane, was[1]), cmp.Or(session, was[2])
	ticket.lane = newLane
	ticket.body = body
	ticket.rerun = newLane == was[1] && opensLine(block, held)
	// a 🚀 already written stands for its lane: the drift came after the dispatch, and a re-run writes no new mark on it
	if sign, _, _ := bodySign(body); sign != signMatch && !note.quick && !ticket.rerun {
		ticket.unsigned = id + "'s sign reads " + sign + ", so its text is signed again before its dispatch"
	}
	base, sixthSense := "", note.sixthSense
	// the same lane under a new session keeps the range and the verifier its line names; another lane starts fresh
	if newLane == was[1] {
		base, sixthSense = was[3], cmp.Or(sixthSense, was[4])
	}
	named := lane != "" || session != "" || note.sixthSense != ""
	if (!dispatched || named) && (newSession == "" || newLane == "") {
		return dispatchTicket{}, usageFail("the 🚀 line names the lane and the session: pass --lane <name> --session <sid>", "x lane dispatch "+id+" --session <sid> --lane <name>")
	}
	write := !dispatched || (named && (newLane != was[1] || newSession != was[2] || sixthSense != was[4]))
	line := held
	if write {
		if note.quick && base == "" {
			repo, err := ticketRepo(id, body)
			if err != nil {
				return dispatchTicket{}, err
			}
			repo = cmp.Or(repo, mainCheckout(frameRoot()))
			// a stale ref lowers the base, and the range then holds other lanes' commits
			_, _ = gitIn(repo, "fetch", "-q", "origin", "main")
			base, err = mustGitIn(repo, "rev-parse", "rev-parse", "--short=7", "origin/main")
			if err != nil {
				return dispatchTicket{}, err
			}
		}
		line = dispatchedLine + time.Now().Format("2006-01-02") + " — " + newLane + ", codie " + newSession
		if base != "" {
			line += ", main:" + base
		}
		if sixthSense != "" {
			line += sixthSenseMark + sixthSense
		}
	}
	mark("🚀 line", write, line)
	if write {
		ticket.input["description"] = withSignLine(body, line)
		if note.quick {
			ticket.input["description"] = aboveStamp(body, line)
		}
	}
	return ticket, nil
}

// withSignLine adds line after the last line of the closing ## signed block, above a trailing run stamp
func withSignLine(body, line string) string {
	head, _, to, _ := signedSpan(body)
	if stamp := strings.Index(body[head:to], "\n⸻"); stamp >= 0 {
		to = head + stamp
	}
	at := head + len(strings.TrimRightFunc(body[head:to], unicode.IsSpace))
	if rest := strings.IndexByte(body[at:], '\n'); rest >= 0 {
		at += rest
	} else {
		at = len(body)
	}
	return body[:at] + "\n" + line + body[at:]
}

// a quick ticket has no sign block: the line closes the body, above a trailing run stamp
func aboveStamp(body, line string) string {
	at := strings.LastIndex(body, "⸻")
	if at < 0 {
		return strings.TrimRight(body, "\n") + "\n\n" + line + "\n"
	}
	return strings.TrimRight(body[:at], "\n") + "\n\n" + line + "\n\n" + body[at:]
}

// the 5h line the summon reads, from the window file the statusline writes
func fiveHourWindow() string {
	userHome, _ := os.UserHomeDir()
	raw, err := os.ReadFile(filepath.Join(userHome, ".claude/shelf/fleet/cc-usage-window.json"))
	var window struct {
		Limits struct {
			FiveHour struct {
				ResetsAt int64   `json:"resets_at"`
				Used     float64 `json:"used_percentage"`
			} `json:"five_hour"`
		} `json:"rate_limits"`
	}
	if err != nil || json.Unmarshal(raw, &window) != nil || window.Limits.FiveHour.ResetsAt == 0 {
		return "5h window: unread, no ~/.claude/shelf/fleet/cc-usage-window.json"
	}
	resets := time.Unix(window.Limits.FiveHour.ResetsAt, 0).Format("15:04")
	return fmt.Sprintf("5h window: %.0f%% used, resets %s", window.Limits.FiveHour.Used, resets)
}

func askDispatch(planned any) string {
	plan := planned.(dispatchPlan)
	lines := []string{fmt.Sprintf("dispatch %d ticket(s): write their missing marks?", len(plan.Tickets))}
	// the warnings print on the terminal where the yes is asked, as they do in the json
	for _, warning := range plan.Warnings {
		lines = append(lines, "  warning: "+warning)
	}
	return strings.Join(lines, "\n")
}

// asPlanned refuses a ticket whose text is no longer the one its plan read: the write sends that text whole, so a line somebody
// typed meanwhile would be gone
func (t dispatchTicket) asPlanned(actor string) error {
	if t.input["description"] == nil {
		return nil
	}
	now, err := fetchBody(actor, t.ID)
	if err != nil {
		return err
	}
	return t.stillReads(now)
}

func (t dispatchTicket) stillReads(now bodyIssue) error {
	if deref(now.Description) == t.body {
		return nil
	}
	return &Fail{Refused: true, Msg: t.ID + " changed since the plan read it, so its text stands and nothing was written to it", Next: "x linear read " + t.ID + ", then the same x lane dispatch"}
}

// write sends every missing mark in one update; the 🚀 line goes through the one writer of a ticket's text
func (t dispatchTicket) write(r *Run, actor string) error {
	text, hasText := t.input["description"].(string)
	if !hasText {
		_, err := updateIssue(actor, t.ID, t.uuid, t.input)
		return err
	}
	marks := maps.Clone(t.input)
	delete(marks, "description")
	wrote, err := writeBody(r, bodyWrite{actor: actor, id: t.ID, source: "the dispatch", input: marks, isMark: true, text: func(held bodyIssue) (string, error) {
		return text, t.stillReads(held)
	}})
	if wrote.kept != "" {
		fmt.Fprintln(os.Stderr, "the text of "+t.ID+" the dispatch replaced is kept in "+wrote.kept)
	}
	if wrote.differs != "" {
		fmt.Fprintln(os.Stderr, "linear saved "+t.ID+" otherwise than the dispatch sent it: "+wrote.differs)
	}
	return err
}

// writeDispatches reads every ticket again before the first write, and each once more right before its own, under the lock its
// body's other writers take. a stop in the middle names what is written, and the same call goes on with the rest
func writeDispatches(r *Run, actor string, tickets []dispatchTicket) error {
	tickets = slices.DeleteFunc(slices.Clone(tickets), func(t dispatchTicket) bool { return len(t.input) == 0 })
	for _, ticket := range tickets {
		if err := ticket.asPlanned(actor); err != nil {
			return err
		}
	}
	var written []string
	for _, ticket := range tickets {
		if err := r.Step("write "+ticket.ID, "every missing mark in one update", func() (string, error) {
			release, err := lockTicket(ticket.ID)
			if err != nil {
				return "", err
			}
			defer release()
			if err := ticket.write(r, actor); err != nil {
				return "", err
			}
			return plural(len(ticket.input), "field"), nil
		}); err != nil {
			if fail, isFail := errors.AsType[*Fail](err); isFail && len(written) > 0 {
				fail.Msg += "; written already: " + strings.Join(written, ", ") + ", and the same call writes only what is missing"
			}
			return err
		}
		written = append(written, ticket.ID)
	}
	return nil
}

func laneDispatch(r *Run, _ []string, flags Flags, planned any) (any, error) {
	plan := planned.(dispatchPlan)
	if flagString(flags, "session") != "" || flagString(flags, "sixth-sense") != "" {
		if err := coordinatorOnly("x lane dispatch --apply"); err != nil {
			return nil, err
		}
	}
	if path := threadStorePath(); path != "" {
		store, err := readThreadStore(path)
		if err != nil {
			return nil, &Fail{Msg: "the thread store did not read: " + err.Error(), Next: "x thread list"}
		}
		for role, sid := range map[string]string{"codie": flagString(flags, "session"), "sixth-sense": flagString(flags, "sixth-sense")} {
			// one that ended is named once the rest is done; an id no thread ever had is refused before any write
			if sid == "" || threadEnded(sid) && slices.Contains([]string{"", role}, recordOf(sid).Role) {
				continue
			}
			if err := threadRoleRefusal(store.Threads, sid, role); err != nil {
				return nil, err
			}
		}
	}
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	if err := writeDispatches(r, actor, plan.Tickets); err != nil {
		return nil, err
	}
	// the threads it names get their record, so a reader asks x by session id and never parses a name
	kind := dispatchLaneKind(flags, plan.Tickets)
	renames, left := []ordered{}, dispatchLeftBehind(flags, plan.Tickets)
	area, err := dispatchArea(flags, plan.Tickets)
	if err != nil {
		return nil, err
	}
	dispatcher := callerOwnerLabel()
	for _, named := range dispatchNamed(flags, plan.Tickets) {
		role, sid := named[0], named[1]
		if sid == "" {
			continue
		}
		if threadEnded(sid) {
			left = append(left, endedLine(sid, role))
			continue
		}
		record := thread{SessionID: sid, Role: role, Lane: plan.Tickets[0].lane, LaneKind: recordLaneKind(kind, sid, area), Ticket: plan.Tickets[0].ID, Area: area, What: plan.Tickets[0].what}
		if record.Lane != "" {
			record.Coordinator, record.DispatchedBy = dispatcher, dispatcher
		}
		if err := writeThreadRecord(record, time.Now(), false); err != nil {
			if fail, isFail := errors.AsType[*Fail](err); isFail {
				return nil, fail
			}
			return nil, &Fail{Msg: "the thread record of " + sid + " was not written: " + err.Error(), Next: "x thread list"}
		}
		// the live name follows the record, so the registry and x's display stay one string; a dispatch never holds for a
		// busy thread, which follows in the background
		places := renamePlaces(sid, threadDisplay(record), 0, 0)[1:]
		followUntaken(sid, places)
		renames = append(renames, places...)
	}
	if len(left) > 0 {
		return nil, &Fail{Msg: "dispatched, but " + strings.Join(left, "; and "), Next: "x thread list"}
	}
	r.Done("dispatched; "+plan.Window, "")
	if len(renames) == 0 {
		return plan, nil
	}
	return dispatchDone{plan, renames}, nil
}

// the mode a dispatched thread's name opens with: --quick says it, else the tickets' lane: line, "" when none says one
func dispatchLaneKind(flags Flags, tickets []dispatchTicket) string {
	if flags["quick"] == true {
		return "quick"
	}
	for _, ticket := range tickets {
		if ticket.laneKind != "" {
			return ticket.laneKind
		}
	}
	return ""
}

// the scope of the threads a dispatch names: --area, else a standing scope the codie's record holds (starry, whose unit is
// its own), else the ticket's; never the lane's last one, which once drew vellum's lane as speak (FRM-783). a dispatch that
// names a thread and finds no scope is refused; one that names none writes no record
func dispatchArea(flags Flags, tickets []dispatchTicket) (string, error) {
	word, err := areaFlag(flags)
	session := flagString(flags, "session")
	if err != nil || word != "" || len(tickets) == 0 || session == "" && flagString(flags, "sixth-sense") == "" {
		return word, err
	}
	if held := recordOf(session).Area; scopeOf(held).Unit != "" {
		return held, nil
	}
	if tickets[0].area == "" {
		return "", usageFail(tickets[0].ID+"'s title opens with no scope and it sits in no project: --area <word>, one of: "+scopeWords(), "x lane dispatch "+tickets[0].ID+" … --area <word>")
	}
	return tickets[0].area, nil
}

// the record the store holds for a session, zero when it holds none
func recordOf(sid string) thread {
	store, _ := readThreadStore(threadStorePath())
	for _, t := range store.Threads {
		if t.SessionID == sid && sid != "" {
			return t
		}
	}
	return thread{}
}

// a named thread that ran once and runs no more: its record says so, or a refresh dropped the record and its transcript is
// what still knows it
func threadEnded(sid string) bool {
	record := recordOf(sid)
	if record.isGone() {
		return true
	}
	transcript, _ := newestTranscript(sid)
	return record.SessionID == "" && transcript != "" && !mayBeLive(sid)
}

func endedLine(sid, role string) string {
	return sid + " (" + role + ") no longer runs, so its record and name stay as they were"
}

// the threads a dispatch moves: its codie, and its sixth sense, else the ones the lane's records hold, so a sixth sense
// summoned before the chunk takes the chunk's ticket in its name too
func dispatchNamed(flags Flags, tickets []dispatchTicket) [][2]string {
	if len(tickets) == 0 {
		return nil
	}
	named := [][2]string{{"codie", flagString(flags, "session")}}
	if sid := flagString(flags, "sixth-sense"); sid != "" || tickets[0].lane == "" {
		return append(named, [2]string{"sixth-sense", sid})
	}
	// a resummoned one leaves two for a while: the newest that still runs is the lane's
	var newest thread
	sixthSenses := laneSixthSenses(named[0][1], tickets[0].lane)
	gone := goneThreads(sixthSenses)
	for _, t := range sixthSenses {
		if !gone[t.SessionID] && t.DispatchedAt >= newest.DispatchedAt {
			newest = t
		}
	}
	if newest.SessionID != "" {
		named = append(named, [2]string{"sixth-sense", newest.SessionID})
	}
	return named
}

// the sixth senses a codie's lane may hold: under the lane's new name, and under the name its record still holds, or its
// last ticket when the record holds no lane. another live codie's lane keeps its own, unless this codie takes it over
// with no lane of its own (a resummon)
func laneSixthSenses(session, lane string) []thread {
	store, _ := readThreadStore(threadStorePath())
	last, ticket := recordOf(session).Lane, lastTicket(session)
	gone := goneThreads(store.Threads)
	isHeld := func(name string) bool {
		return name != "" && slices.ContainsFunc(store.Threads, func(t thread) bool {
			return t.Role == "codie" && t.Lane == name && t.SessionID != session && !gone[t.SessionID]
		})
	}
	var found []thread
	for _, t := range store.Threads {
		if t.Role != "sixth-sense" || t.SessionID == session {
			continue
		}
		isNew := t.Lane == lane && (last == "" || last == lane || !isHeld(lane))
		isOld := last != "" && t.Lane == last && !isHeld(last)
		isOnTicket := last == "" && ticket != "" && t.Ticket == ticket && !isHeld(t.Lane)
		if isNew || isOld || isOnTicket {
			found = append(found, t)
		}
	}
	return found
}

// the ticket a thread was on: its record's, else the one its live name spells
func lastTicket(sid string) string {
	names, _ := liveNames()
	return cmp.Or(recordOf(sid).Ticket, roleNameTicket("codie", names[sid]))
}

// the ticket a member's role name spells, "" for any other name
func roleNameTicket(role, name string) string {
	if !isRoleName(thread{Role: role}, name) {
		return ""
	}
	_, ticket, _ := strings.Cut(name, " | ")
	return ticket
}

// the lane's members a dispatch does not move, each a line: a verifier that ended, a live member whose name spells the
// lane's ticket but holds no record, and, when nothing says which verifier is the lane's, each live one with no codie
func dispatchLeftBehind(flags Flags, tickets []dispatchTicket) []string {
	session := flagString(flags, "session")
	if len(tickets) == 0 || session == "" || tickets[0].lane == "" {
		return nil
	}
	named := dispatchNamed(flags, tickets)
	isMoved := func(sid string) bool {
		return slices.ContainsFunc(named, func(n [2]string) bool { return n[1] == sid })
	}
	var left []string
	if len(named) == 1 {
		for _, t := range laneSixthSenses(session, tickets[0].lane) {
			left = append(left, endedLine(t.SessionID, t.Role))
		}
	}
	names, isWhole := liveNames()
	if !isWhole {
		left = append(left, errRegistryTorn.Error()+": a member of this lane may be missing here")
	}
	last := lastTicket(session)
	for _, sid := range slices.Sorted(maps.Keys(names)) {
		if isMoved(sid) || recordOf(sid).Role != "" {
			continue
		}
		for _, role := range []string{"codie", "sixth-sense"} {
			if on := roleNameTicket(role, names[sid]); on != "" && (on == last || on == tickets[0].ID) {
				left = append(left, sid+" («"+names[sid]+"») runs with no record, so its name stays as it was: name it by --session or --sixth-sense")
			}
		}
	}
	// a standing thread (starry) never holds a lane, and has no verifier to look for
	isStanding := scopeOf(cmp.Or(flagString(flags, "area"), recordOf(session).Area)).Unit != ""
	if len(named) > 1 || len(left) > 0 || recordOf(session).Lane != "" || isStanding {
		return left
	}
	store, _ := readThreadStore(threadStorePath())
	gone := goneThreads(store.Threads)
	for _, t := range store.Threads {
		if t.Role == "sixth-sense" && !gone[t.SessionID] && !slices.ContainsFunc(store.Threads, func(c thread) bool { return c.Role == "codie" && c.Lane == t.Lane && !gone[c.SessionID] }) {
			left = append(left, t.SessionID+" («"+threadDisplay(t)+"») has no codie, and the record of "+session+" named no lane: if it is this lane's, name it by --sixth-sense")
		}
	}
	return left
}

// a scope with its own mode keeps it whatever the tickets say (the starry works quick on main); else a dispatch that names
// no mode keeps the one its record holds; side only when the record has none either
func recordLaneKind(kind, sid, area string) string {
	held := recordOf(sid)
	if mode := scopeOf(cmp.Or(area, held.Area)).Mode; mode != "" {
		return mode
	}
	return cmp.Or(kind, held.LaneKind, "side")
}

// a ticket title's scope prefix, `x-mod-stash: ` or `x + x-mod-stash: `: names joined by « + », then a colon
var scopePrefix = regexp.MustCompile(`^[\w.-]+(?: \+ [\w.-]+)*: `)

func ticketWhat(title string) string { return scopePrefix.ReplaceAllString(title, "") }

// one dispatch is one lane: the lane --lane or the tickets' 🚀 lines name, "" when none does
func agreeingLanes(tickets []dispatchTicket) (string, error) {
	var named []string
	lanes := map[string]bool{}
	for _, ticket := range tickets {
		if ticket.lane != "" && !lanes[ticket.lane] {
			named = append(named, ticket.ID+": "+ticket.lane)
			lanes[ticket.lane] = true
		}
	}
	if len(lanes) > 1 {
		return "", usageFail("the 🚀 lines of these tickets name different lanes ("+strings.Join(named, ", ")+"): one dispatch is one lane", "x lane dispatch <tickets of one lane> --session <sid> --lane <name>")
	}
	for lane := range lanes {
		return lane, nil
	}
	return "", nil
}

// one dispatch is one lane, so its tickets' lane: lines name one mode between them; a ticket with none says nothing
func agreeingLaneKinds(tickets []dispatchTicket) error {
	var named []string
	kinds := map[string]bool{}
	for _, ticket := range tickets {
		if ticket.laneKind != "" {
			named = append(named, ticket.ID+": "+ticket.laneKind)
			kinds[ticket.laneKind] = true
		}
	}
	if len(kinds) > 1 {
		return usageFail("the lane: lines of these tickets disagree ("+strings.Join(named, ", ")+"): one dispatch is one lane", "x lane dispatch <tickets of one mode> --session <sid> --lane <name>")
	}
	return nil
}
