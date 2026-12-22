package main

import (
	"bufio"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// the `hang-heal` family (FRM-696): one tick outside every session sees a thread stuck and writes it down; detection
// only, so a delivery reads the event log and the status file and never this code's guesses

// the thresholds, read each tick from the knob file, the one place they live
type hangKnobs struct {
	DialogMin     int `json:"dialogMin"`
	HangMin       int `json:"hangMin"`
	HoldsStaleMin int `json:"holdsStaleMin"`
	LoopRepeat    int `json:"loopRepeat"`
	SleepGapMin   int `json:"sleepGapMin"`
	ToolHintMin   int `json:"toolHintMin"`
	// the shadow rules' lines (hang_heal_shadow.go): a lane member idle, silent, a ping held
	ParkedMin    int `json:"parkedMin"`
	QuietMin     int `json:"quietMin"`
	HeldStuckMin int `json:"heldStuckMin"`
	// the cutover switch: off, the events are only written; on, x-mod-stash delivers them (FRM-696 slice B)
	Deliver bool `json:"deliver"`
}

// one recorded thread as the last tick saw it; the file is the watcher's memory between ticks
type hangRow struct {
	SID         string `json:"sid"`
	Pid         int    `json:"pid"`
	Name        string `json:"name"`
	Role        string `json:"role"`
	Coordinator string `json:"coordinator,omitempty"`
	Lane        string `json:"lane,omitempty"`
	Ticket      string `json:"ticket,omitempty"`
	// working, tool, idle, dialog, hang, crash
	State string `json:"state"`
	// when the state began, in ms
	Since     int64  `json:"since"`
	LastWrite int64  `json:"lastWrite,omitempty"`
	Dialog    string `json:"dialog,omitempty"`
	Tool      string `json:"tool,omitempty"`
	// the kinds already told in this stretch of the state, so a tick says each once
	Told []string `json:"told,omitempty"`
	// the first call of the run a loop hint last named, so one run of calls is told once
	LoopTold string `json:"loopTold,omitempty"`
	// the resumes asked for this thread inside the last hour, in ms
	Resumes []int64 `json:"resumes,omitempty"`
}

type hangStatus struct {
	V int `json:"v"`
	// the heartbeat: the last tick's time in ms; a delivery reads an old stamp as the watcher down
	Stamp int64 `json:"stamp"`
	// the first tick after a sleep gap or a reboot: no age counts from before it
	Awake  int64     `json:"awake"`
	Boot   int64     `json:"boot"`
	LastID int64     `json:"lastId"`
	Rows   []hangRow `json:"rows"`
	// the parked holds told, each by its reason and sessions, so each is told once while it stands
	ToldHolds []string `json:"toldHolds,omitempty"`
	// the shadow rules' stretches already logged, each once while it stands
	ToldShadow []string `json:"toldShadow,omitempty"`
	// the knob file's cutover switch as this tick read it: a delivery reads it here, never the knob file
	Deliver bool `json:"deliver"`
}

type hangEvent struct {
	ID   int64  `json:"id"`
	At   int64  `json:"at"`
	Kind string `json:"kind"`
	// a hint is a line for the coordinator, never an alarm
	Hint bool   `json:"hint,omitempty"`
	SID  string `json:"sid,omitempty"`
	Name string `json:"name,omitempty"`
	Role string `json:"role,omitempty"`
	// who hears it: the member's coordinator label, or dima for a thread no coordinator watches
	To   string `json:"to"`
	Text string `json:"text"`
}

// one registry session with what the tick read about it
type hangSeen struct {
	SID        string
	Pid        int
	Name       string
	Status     string
	WaitingFor string
	StatusAt   int64
	Alive      bool
	Record     *thread
	Tail       hangTail
	Words      func() herdrDialog
}

// a blocked herdr terminal: what it asks, its address, its pane name and the tab it sits in ("" for a pane with no tab)
type herdrDialog struct{ Words, Address, Name, Where string }

// what a transcript's end says: its last write, the first call still open, the run of identical calls it ends on
type hangTail struct {
	LastWrite int64
	OpenTool  string
	OpenSince int64
	LoopCall  string
	LoopID    string
	LoopCount int
}

// cc 2.1.331's dialog words as its registry writes them (x-mod-stash's dialog-wake.ts keeps the same table)
var hangDialogs = map[string]string{
	"goal proposal":     "permission",
	"input needed":      "question",
	"permission prompt": "permission",
	"sandbox request":   "permission",
	"worker request":    "permission",
}

const minuteMs = int64(time.Minute / time.Millisecond)

// one clio's parked holds as x-mod-stash's parked alarm last read them whole (`parked-holds/<owner>.json`): the rule is
// the mod's, which reads its own store; the watcher tells each hold once and routes it to the clio that found it
type parkedHolds struct {
	At    int64  `json:"at"`
	Owner string `json:"owner"`
	Holds []struct {
		Reason string   `json:"reason"`
		Sids   []string `json:"sids"`
		Text   string   `json:"text"`
	} `json:"holds"`
}

// the tick's whole decision, no io: the last status and what this tick saw in, the new status and its events out
func hangStep(prev hangStatus, seen []hangSeen, parked []parkedHolds, now, boot int64, k hangKnobs) (hangStatus, []hangEvent) {
	next := hangStatus{V: 1, Stamp: now, Awake: prev.Awake, Boot: boot, LastID: prev.LastID, ToldHolds: prev.ToldHolds, Deliver: k.Deliver}
	var events []hangEvent
	// a wing or tilde that is gone reads nothing: its members' events go to main, as the parked wake's do
	isOwnerLive := map[string]bool{}
	for _, s := range seen {
		if s.Alive && s.Record != nil {
			isOwnerLive[ownerLabel(*s.Record)] = true
		}
	}
	say := func(kind string, hint bool, r hangRow, text string) {
		next.LastID++
		to := hangTo(r)
		if (strings.HasPrefix(to, ownerWingPrefix) || to == ownerTilde) && !isOwnerLive[to] {
			to = ownerMain
		}
		events = append(events, hangEvent{ID: next.LastID, At: now, Kind: kind, Hint: hint, SID: r.SID, Name: r.Name, Role: r.Role, To: to, Text: text})
	}
	// a boot after the last tick, never a boot time that moved: the kernel shifts it when the clock is stepped
	rebooted := prev.Stamp != 0 && boot > prev.Stamp
	if prev.Stamp == 0 || rebooted || now-prev.Stamp > int64(k.SleepGapMin)*minuteMs {
		next.Awake = now
	}
	if rebooted {
		var open []string
		for _, r := range prev.Rows {
			if r.State != "crash" && r.Coordinator != "" {
				open = append(open, cmp.Or(r.Ticket, r.Lane, r.Name))
			}
		}
		if len(open) > 0 {
			say("reboot", false, hangRow{Name: "the mac"}, "the mac rebooted; the members open before it: "+strings.Join(open, ", ")+"; nothing was resumed")
		}
	}
	before := map[string]hangRow{}
	for _, r := range prev.Rows {
		before[r.SID] = r
	}
	// a resumed session keeps its id under a new pid, its old entry left behind: the live one is the thread
	isLive := map[string]bool{}
	for _, s := range seen {
		isLive[s.SID] = isLive[s.SID] || s.Alive
	}
	for _, s := range seen {
		old, had := before[s.SID]
		if !s.Alive && isLive[s.SID] {
			continue
		}
		// x's refresh drops a dead thread's record, so a crash is named from the watcher's own memory of it
		if s.Record == nil && had && !s.Alive {
			s.Record = &thread{SessionID: s.SID, Display: old.Name, Role: old.Role, Coordinator: old.Coordinator, Lane: old.Lane, Ticket: old.Ticket}
		}
		if s.Record == nil {
			continue
		}
		r := hangRow{SID: s.SID, Pid: s.Pid, Name: cmp.Or(s.Record.Display, s.Name), Role: s.Record.Role, Coordinator: s.Record.Coordinator,
			Lane: s.Record.Lane, Ticket: s.Record.Ticket, LastWrite: s.Tail.LastWrite, LoopTold: old.LoopTold,
			Resumes: slices.DeleteFunc(slices.Clone(old.Resumes), func(at int64) bool { return now-at >= hourMs })}
		if !s.Alive {
			// a dead entry nobody saw alive, or one a reboot left, is history, never a crash
			if !had || rebooted {
				continue
			}
			r.State, r.Since, r.Told = "crash", old.Since, old.Told
			if old.State != "crash" {
				r.Since, r.Told = now, nil
				say("crash", false, r, r.Name+" is gone: its process ended")
				hangResumeDue(&r, now, say)
			}
			next.Rows = append(next.Rows, r)
			continue
		}
		r.State, r.Since = hangState(s, now)
		// a tool stretch is one call, known by when it opened; a dialog stretch outlives cc redrawing it, so a second dialog
		// inside one tick reads as the first (x-mod-stash's dialog wake reads it the same way)
		if had && old.State == r.State && (r.State != "tool" || old.Since == r.Since || s.Tail.OpenSince == 0 && old.Tool == s.Tail.OpenTool) {
			r.Since, r.Told = old.Since, old.Told
		}
		if r.State == "tool" {
			r.Tool = s.Tail.OpenTool
		}
		hangTellLive(&r, s, old, had, now, next.Awake, k, say)
		next.Rows = append(next.Rows, r)
	}
	events = append(events, hangTellParked(&next, parked, now, k)...)
	return next, events
}

const (
	hourMs = int64(time.Hour / time.Millisecond)
	// a crashed lane member's coordinator is asked to resume it this many times an hour; past it dima hears instead
	resumesPerHour = 2
)

// a lane member's crash asks its coordinator for one resume, who resumes it; the watcher never does (FRM-696)
func hangResumeDue(r *hangRow, now int64, say func(string, bool, hangRow, string)) {
	// the ticket is the open chunk: `x lane landed` clears it and leaves the lane, so a member stopped after its land is no stall
	lane := r.Ticket
	if r.Coordinator == "" || lane == "" {
		return
	}
	if len(r.Resumes) >= resumesPerHour {
		toDima := hangRow{SID: r.SID, Name: r.Name, Role: r.Role}
		say("resume-due", false, toDima, fmt.Sprintf("%s crashed a third time inside the hour with %s open: not resumed, yours to look at", r.Name, lane))
		return
	}
	r.Resumes = append(r.Resumes, now)
	say("resume-due", false, *r, fmt.Sprintf("%s is gone with %s open: resume it once from its transcript", r.Name, lane))
}

// what a live thread's state tells this tick, each kind once a stretch; a loop is told once a run of calls
func hangTellLive(r *hangRow, s hangSeen, old hangRow, had bool, now, awake int64, k hangKnobs, say func(string, bool, hangRow, string)) {
	from := max(r.Since, awake)
	switch r.State {
	case "dialog":
		r.Dialog = hangDialogs[s.WaitingFor]
		if now-from >= int64(k.DialogMin)*minuteMs && !slices.Contains(r.Told, "dialog") {
			r.Told = append(r.Told, "dialog")
			var at herdrDialog
			if s.Words != nil {
				at = s.Words()
			}
			// a thread with no name of its own (a probe) is named by its herdr pane, so dima can find it (14 Dec 12:56)
			if r.Name == "" || r.Name == "unknown" {
				r.Name = cmp.Or(at.Name, at.Address, r.Name)
			}
			text := fmt.Sprintf("%s has stood on a %s dialog for %d min", r.Name, r.Dialog, (now-r.Since)/minuteMs)
			// the place before the words: an orbit ask keeps 200 characters
			switch {
			case at.Where != "":
				text += " in herdr's tab " + at.Where + " (hc read " + at.Address + ")"
			case at.Address != "":
				text += " in a herdr pane with no tab (hc read " + at.Address + ")"
			}
			if at.Words != "" {
				text += ": «" + at.Words + "»"
			}
			say("dialog", false, *r, text)
		}
	case "working":
		quiet := now - max(s.Tail.LastWrite, awake)
		if s.Tail.LastWrite > 0 && quiet >= int64(k.HangMin)*minuteMs {
			r.State, r.Since, r.Told = "hang", s.Tail.LastWrite, nil
			if had && old.State == "hang" {
				r.Since, r.Told = old.Since, old.Told
			}
			if !slices.Contains(r.Told, "hang") {
				r.Told = append(r.Told, "hang")
				say("hang", false, *r, fmt.Sprintf("%s is busy with no transcript write for %d min and no tool call open", r.Name, quiet/minuteMs))
			}
		}
	case "tool":
		if now-from >= int64(k.ToolHintMin)*minuteMs && !slices.Contains(r.Told, "tool") {
			r.Told = append(r.Told, "tool")
			say("tool", true, *r, fmt.Sprintf("%s has had one %s call open for %d min", r.Name, r.Tool, (now-r.Since)/minuteMs))
		}
	}
	if s.Tail.LoopCount >= k.LoopRepeat && s.Tail.LoopID != r.LoopTold {
		r.LoopTold = s.Tail.LoopID
		say("loop", true, *r, fmt.Sprintf("%s ran the same %s call %d times in a row", r.Name, s.Tail.LoopCall, s.Tail.LoopCount))
	}
}

// each hold a clio's parked wake found, told once to that clio while its members' states stand
func hangTellParked(next *hangStatus, parked []parkedHolds, now int64, k hangKnobs) []hangEvent {
	var events []hangEvent
	standing := []string{}
	for _, file := range parked {
		// a clio that stopped reading (gone, or its window spent) leaves its last file standing: its holds tell nothing new,
		// and the ones told stay told, so a long turn of hers never tells them twice (14 Dec 11:54)
		if now-file.At > int64(k.HoldsStaleMin)*minuteMs {
			for _, h := range file.Holds {
				if held := parkedHeldKey(file.Owner, "parked:"+h.Reason, h.Sids); slices.Contains(next.ToldHolds, held) {
					standing = append(standing, held)
				}
			}
			continue
		}
		for _, h := range file.Holds {
			key := "parked:" + h.Reason
			// a hold is told once while it stands, with or without its rows: a row one tick missed told it twice (11 Dec 16:46)
			held := parkedHeldKey(file.Owner, key, h.Sids)
			standing = append(standing, held)
			isTold := slices.Contains(next.ToldHolds, held)
			if isTold {
				continue
			}
			next.LastID++
			// a hold on sessions the watcher keeps no row for (no record of x's, or not seen this tick) is still told:
			// the speak codie's park of 4 Dec 18:32 was missed this way
			i := slices.IndexFunc(next.Rows, func(r hangRow) bool { return slices.Contains(h.Sids, r.SID) && r.State != "crash" })
			if i < 0 {
				events = append(events, hangEvent{ID: next.LastID, At: now, Kind: "parked", SID: strings.Join(h.Sids, ","), To: file.Owner, Text: h.Text})
				continue
			}
			r := next.Rows[i]
			events = append(events, hangEvent{ID: next.LastID, At: now, Kind: "parked", SID: r.SID, Name: r.Name, Role: r.Role, To: cmp.Or(file.Owner, hangTo(r)), Text: h.Text})
		}
	}
	next.ToldHolds = standing
	if len(standing) == 0 {
		next.ToldHolds = nil
	}
	return events
}

// a told hold is its clio's: a gone wing's stale file never mutes the same hold when main finds it
func parkedHeldKey(owner, key string, sids []string) string {
	return owner + "|" + key + "|" + strings.Join(sids, ",")
}

// the state a live session reads, and when it began as far as this tick can tell
func hangState(s hangSeen, now int64) (string, int64) {
	// «shell» is a turn ended with a background shell still running (main clio waiting on a Monitor read so, 4 Dec), so
	// only «busy» is a turn in flight
	isBusy := s.Status == "busy"
	switch {
	case s.Status == "waiting" && hangDialogs[s.WaitingFor] != "":
		return "dialog", cmp.Or(s.StatusAt, now)
	case isBusy && s.Tail.OpenTool != "":
		return "tool", cmp.Or(s.Tail.OpenSince, now)
	case isBusy:
		return "working", cmp.Or(s.StatusAt, now)
	}
	return "idle", cmp.Or(s.StatusAt, now)
}

// a member's alarm goes to the clio that runs it; a thread no clio watches (main, crow, a wing on its own) to dima
func hangTo(r hangRow) string {
	return cmp.Or(r.Coordinator, "dima")
}

const hangTailBytes = 256 * 1024

// the end of a transcript, read for its open calls and its last run of identical calls; a call opened before the tail
// window is not seen, which a 256 KB tail makes rare
func readTranscriptTail(path string) hangTail {
	var tail hangTail
	file, err := os.Open(path)
	if err != nil {
		return tail
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return tail
	}
	tail.LastWrite = info.ModTime().UnixMilli()
	if info.Size() > hangTailBytes {
		if _, err := file.Seek(info.Size()-hangTailBytes, io.SeekStart); err != nil {
			return tail
		}
	}
	return parseTranscriptTail(file, tail)
}

type tailCall struct {
	id, name, key string
	at            int64
}

// a cut first line fails its parse and is skipped
func parseTranscriptTail(r io.Reader, tail hangTail) hangTail {
	var calls []tailCall
	closed := map[string]bool{}
	scan := bufio.NewScanner(r)
	scan.Buffer(make([]byte, 0, 64*1024), hangTailBytes+1)
	for scan.Scan() {
		var row struct {
			Type      string `json:"type"`
			Timestamp string `json:"timestamp"`
			Message   struct {
				Content json.RawMessage `json:"content"`
			} `json:"message"`
		}
		if json.Unmarshal(scan.Bytes(), &row) != nil || row.Type != "assistant" && row.Type != "user" {
			continue
		}
		var parts []struct {
			Type      string          `json:"type"`
			ID        string          `json:"id"`
			Name      string          `json:"name"`
			Input     json.RawMessage `json:"input"`
			ToolUseID string          `json:"tool_use_id"`
		}
		if json.Unmarshal(row.Message.Content, &parts) != nil {
			continue
		}
		at, _ := time.Parse(time.RFC3339Nano, row.Timestamp)
		for _, p := range parts {
			switch p.Type {
			case "tool_use":
				calls = append(calls, tailCall{id: p.ID, name: p.Name, key: p.Name + "\x00" + string(p.Input), at: at.UnixMilli()})
			case "tool_result":
				closed[p.ToolUseID] = true
			}
		}
	}
	for _, c := range calls {
		if !closed[c.id] {
			tail.OpenTool, tail.OpenSince = c.name, c.at
			break
		}
	}
	if n := len(calls); n > 0 {
		count := 0
		for i := n - 1; i >= 0 && calls[i].key == calls[n-1].key; i-- {
			count++
		}
		tail.LoopCall, tail.LoopCount, tail.LoopID = calls[n-1].name, count, calls[n-count].id
	}
	return tail
}

func hangHealDir() string { return storePath("X_HANG_HEAL", ".claude/shelf/logs/hang-heal") }

func hangProjectsDir() string { return storePath("X_PROJECTS", ".claude/projects") }

func readParkedHolds() []parkedHolds {
	dir := storePath("X_PARKED_HOLDS", ".claude/shelf/board/parked-holds")
	if dir == "" {
		return nil
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	var all []parkedHolds
	for _, file := range files {
		var one parkedHolds
		if raw, err := os.ReadFile(file); err == nil && json.Unmarshal(raw, &one) == nil {
			all = append(all, one)
		}
	}
	return all
}

func hangKnobsPath() string {
	return filepath.Join(frameRoot(), "schedule/jobs/x-hang-heal/knobs.json")
}

func readHangKnobs() (hangKnobs, error) {
	var k hangKnobs
	path := hangKnobsPath()
	raw, err := os.ReadFile(path)
	if err != nil {
		return k, &Fail{Msg: "no knob file to read: " + err.Error(), Next: "git restore " + path}
	}
	if err := json.Unmarshal(raw, &k); err != nil || k.DialogMin < 1 || k.HangMin < 1 || k.HoldsStaleMin < 1 || k.LoopRepeat < 2 || k.SleepGapMin < 1 || k.ToolHintMin < 1 ||
		k.ParkedMin < 1 || k.QuietMin < 1 || k.HeldStuckMin < 1 {
		return k, &Fail{Msg: path + " does not hold every threshold as a whole number", Next: "git diff " + path}
	}
	return k, nil
}

func readHangStatus(dir string) (hangStatus, error) {
	var status hangStatus
	raw, err := os.ReadFile(filepath.Join(dir, "status.json"))
	if errors.Is(err, os.ErrNotExist) {
		return status, nil
	}
	if err == nil {
		err = json.Unmarshal(raw, &status)
	}
	return status, err
}

// the registry rows with a thread record, live ones with their transcript's end and a way to ask herdr their dialog
// words (spent only when a dialog is told); a dead row comes with no record needed, since x's refresh drops a dead
// thread's, and the step names it from its own memory. a store that does not read stops the tick, so its memory stands
func hangSeeAll() ([]hangSeen, error) {
	store, err := readThreadStore(threadStorePath())
	if err != nil {
		return nil, err
	}
	bySID := map[string]*thread{}
	for i := range store.Threads {
		bySID[store.Threads[i].SessionID] = &store.Threads[i]
	}
	files, _ := filepath.Glob(filepath.Join(sessionsDir(), "*.json"))
	var seen []hangSeen
	var pids []thread
	var starts []string
	for _, file := range files {
		var reg struct {
			Pid             int    `json:"pid"`
			ProcStart       string `json:"procStart"`
			SessionID       string `json:"sessionId"`
			Name            string `json:"name"`
			Status          string `json:"status"`
			WaitingFor      string `json:"waitingFor"`
			StatusUpdatedAt int64  `json:"statusUpdatedAt"`
		}
		raw, err := os.ReadFile(file)
		if err != nil || json.Unmarshal(raw, &reg) != nil || reg.SessionID == "" {
			continue
		}
		s := hangSeen{SID: reg.SessionID, Pid: reg.Pid, Name: reg.Name, Status: reg.Status, WaitingFor: reg.WaitingFor,
			StatusAt: reg.StatusUpdatedAt, Alive: pidAlive(reg.Pid), Record: bySID[reg.SessionID]}
		seen = append(seen, s)
		pids, starts = append(pids, thread{Pid: reg.Pid}), append(starts, strings.Join(strings.Fields(reg.ProcStart), " "))
	}
	// a pid outlives its session as another process: a live pid whose start is not the entry's is a dead entry
	running := procStarts(pids, starts)
	kept := seen[:0]
	for i, s := range seen {
		if s.Alive && starts[i] != "" && running != nil && running[s.Pid] != starts[i] {
			s.Alive = false
		}
		// a live thread with no record is no fleet member; a dead one is named from the watcher's memory
		if s.Alive && s.Record == nil {
			continue
		}
		kept = append(kept, s)
	}
	seen = kept
	for i := range seen {
		s := &seen[i]
		if !s.Alive {
			continue
		}
		if path := hangTranscript(s.SID); path != "" {
			s.Tail = readTranscriptTail(path)
		}
		pid := s.Pid
		s.Words = func() herdrDialog { return herdrDialogAt(pid) }
	}
	return seen, nil
}

// a thread that exits clean (a SIGTERM, an /exit) takes its registry entry with it: a row the last tick saw alive whose
// entry is gone and whose pid is dead is seen once more, dead, so it reads as gone; a live pid is a read that missed it.
// its crash row stays an hour, so a resume and a second exit inside it still count against the 2 an hour
func hangVanished(prev hangStatus, seen []hangSeen, isAlive func(int) bool) []hangSeen {
	listed := map[string]bool{}
	for _, s := range seen {
		listed[s.SID] = true
	}
	for _, r := range prev.Rows {
		isFresh := r.State != "crash" || prev.Stamp-r.Since < hourMs
		// a thread with no coordinator (a wing, a probe) leaving is no stall: only a member is asked after
		if isFresh && r.Coordinator != "" && !listed[r.SID] && !isAlive(r.Pid) {
			seen = append(seen, hangSeen{SID: r.SID, Pid: r.Pid, Name: r.Name})
		}
	}
	return seen
}

// a session moved between trees can leave a transcript under two project dirs: the newest is where it sits
func hangTranscript(sid string) string {
	dir := hangProjectsDir()
	if dir == "" {
		return ""
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*", sid+".jsonl"))
	newest, at := "", time.Time{}
	for _, file := range files {
		if info, err := os.Stat(file); err == nil && info.ModTime().After(at) {
			newest, at = file, info.ModTime()
		}
	}
	return newest
}

var spaceRun = regexp.MustCompile(`\s+`)

// the blocked herdr terminal whose program or foreground is that pid; empty outside herdr
func herdrDialogAt(pid int) herdrDialog {
	bin := hcBin()
	if bin == "" {
		return herdrDialog{}
	}
	listed, err := exec.Command(bin, "ls", "--json").Output()
	var all struct {
		Terminals []struct {
			Address string `json:"address"`
			Status  string `json:"status"`
		} `json:"terminals"`
	}
	if err != nil || json.Unmarshal(listed, &all) != nil {
		return herdrDialog{}
	}
	for _, t := range all.Terminals {
		if t.Status != "blocked" {
			continue
		}
		got, err := exec.Command(bin, "get", t.Address, "--json").Output()
		var one struct {
			Pid        int               `json:"pid"`
			Name       string            `json:"name"`
			Labels     map[string]string `json:"labels"`
			Foreground *struct {
				Pid int `json:"pid"`
			} `json:"foreground"`
			Status *struct {
				Msg string `json:"msg"`
			} `json:"status"`
		}
		if err != nil || json.Unmarshal(got, &one) != nil || one.Status == nil {
			continue
		}
		if one.Pid == pid || one.Foreground != nil && one.Foreground.Pid == pid {
			words := []rune(strings.TrimSpace(spaceRun.ReplaceAllString(one.Status.Msg, " ")))
			where := ""
			if one.Labels["herdr.tab"] != "" {
				where = one.Labels["where"]
			}
			return herdrDialog{Words: string(words[:min(len(words), 200)]), Address: t.Address, Name: one.Name, Where: where}
		}
	}
	return herdrDialog{}
}

var bootSec = regexp.MustCompile(`sec = (\d+)`)

// the mac's boot time in ms, as `sysctl kern.boottime` prints it; 0 when it does not answer, which reads as no reboot
func bootTime() int64 {
	if raw := os.Getenv("X_BOOT_TIME"); raw != "" && os.Getenv("X_TEST") != "" {
		n, _ := strconv.ParseInt(raw, 10, 64)
		return n
	}
	out, err := exec.Command("sysctl", "-n", "kern.boottime").Output()
	if m := bootSec.FindSubmatch(out); err == nil && m != nil {
		n, _ := strconv.ParseInt(string(m[1]), 10, 64)
		return n * 1000
	}
	return 0
}

func hangNow() int64 {
	if raw := os.Getenv("X_NOW"); raw != "" && os.Getenv("X_TEST") != "" {
		n, _ := strconv.ParseInt(raw, 10, 64)
		return n
	}
	return time.Now().UnixMilli()
}

func hangHealTick(_ *Run, _ []string, _ Flags) (any, error) {
	dir := hangHealDir()
	if dir == "" {
		return nil, &Fail{Msg: "no hang-heal folder to write", Next: "set X_HANG_HEAL under X_TEST"}
	}
	knobs, err := readHangKnobs()
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(filepath.Join(dir, "tick.lock"), os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return nil, err
	}
	defer lock.Close()
	if syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
		return map[string]any{"skipped": "another tick runs"}, nil
	}
	prev, err := readHangStatus(dir)
	if err != nil {
		return nil, &Fail{Msg: "status.json does not parse: " + err.Error(), Next: "x hang-heal status"}
	}
	// a tick cut between its events and its status leaves the log ahead of the count: an id is never given twice
	prev.LastID = max(prev.LastID, lastHangEventID(dir))
	seen, err := hangSeeAll()
	if err != nil {
		return nil, &Fail{Msg: "the thread records did not read, so this tick changes nothing: " + err.Error(), Next: "x thread list"}
	}
	now := hangNow()
	next, events := hangStep(prev, hangVanished(prev, seen, pidAlive), readParkedHolds(), now, bootTime(), knobs)
	if err := appendHangEvents(dir, events); err != nil {
		return nil, err
	}
	told, shadow := hangShadow(prev.ToldShadow, next.Rows, readLaneCards(), readQuietLog(now), now, knobs)
	next.ToldShadow = told
	body, _ := json.MarshalIndent(next, "", "  ")
	if err := atomicWrite(filepath.Join(dir, "status.json"), append(body, '\n')); err != nil {
		return nil, err
	}
	// the shadow log never stops a tick: a failed append after the status only loses its own rows
	if err := appendHangShadow(dir, shadow); err != nil {
		fmt.Fprintln(os.Stderr, "hang-heal: the shadow log did not write: "+err.Error())
	}
	return map[string]any{"rows": len(next.Rows), "events": events}, nil
}

// the last id in the event log, read from its end
func lastHangEventID(dir string) int64 {
	file, err := os.Open(filepath.Join(dir, "events.jsonl"))
	if err != nil {
		return 0
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return 0
	}
	const tail = 16 * 1024
	if info.Size() > tail {
		if _, err := file.Seek(info.Size()-tail, io.SeekStart); err != nil {
			return 0
		}
	}
	raw, _ := io.ReadAll(file)
	last := int64(0)
	for line := range strings.Lines(string(raw)) {
		var e hangEvent
		if json.Unmarshal([]byte(line), &e) == nil {
			last = max(last, e.ID)
		}
	}
	return last
}

// the events land before the status that counts them, so a crash between the two repeats an event, never loses one
func appendHangEvents(dir string, events []hangEvent) error {
	if len(events) == 0 {
		return nil
	}
	var lines []byte
	for _, e := range events {
		line, _ := json.Marshal(e)
		lines = append(append(lines, line...), '\n')
	}
	log, err := os.OpenFile(filepath.Join(dir, "events.jsonl"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	_, err = log.Write(lines)
	return errors.Join(err, log.Close())
}

func hangHealStatus(_ *Run, _ []string, _ Flags) (any, error) {
	dir := hangHealDir()
	if dir == "" {
		return nil, &Fail{Msg: "no hang-heal folder to read", Next: "set X_HANG_HEAL under X_TEST"}
	}
	status, err := readHangStatus(dir)
	if err != nil {
		return nil, &Fail{Msg: "status.json does not parse: " + err.Error(), Next: "x hang-heal tick"}
	}
	age := int64(-1)
	if status.Stamp > 0 {
		age = (hangNow() - status.Stamp) / 1000
	}
	return map[string]any{"stampAgeSec": age, "status": status}, nil
}

func hangHealEvents(_ *Run, _ []string, flags Flags) (any, error) {
	dir := hangHealDir()
	if dir == "" {
		return nil, &Fail{Msg: "no hang-heal folder to read", Next: "set X_HANG_HEAL under X_TEST"}
	}
	since := int64(0)
	if raw, _ := flags["since"].(string); raw != "" {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n < 0 {
			return nil, usageFail("--since reads an event id, a whole number", "x hang-heal events --since 0")
		}
		since = n
	}
	raw, err := os.ReadFile(filepath.Join(dir, "events.jsonl"))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	events := []hangEvent{}
	for line := range strings.Lines(string(raw)) {
		var e hangEvent
		if json.Unmarshal([]byte(line), &e) == nil && e.ID > since {
			events = append(events, e)
		}
	}
	return map[string]any{"events": events}, nil
}
