package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"charm.land/lipgloss/v2"
)

// a thread: claude code's registry entry, plus the role, lane and ticket x wrote when it summoned or dispatched it
type thread struct {
	SessionID string `json:"sessionId"`
	Pid       int    `json:"pid,omitempty"`
	Name      string `json:"name,omitempty"`
	Cwd       string `json:"cwd,omitempty"`
	ProcStart string `json:"procStart,omitempty"`
	Role      string `json:"role,omitempty"`
	Lane      string `json:"lane,omitempty"`
	// the clio that summoned or dispatched a member (its owner label, clio-main or clio-wing-<n>), which hears its idle alarm
	Coordinator string `json:"coordinator,omitempty"`
	// the clio that dispatched it into its lane, whose session opens the lane's card; a summon names none
	DispatchedBy string `json:"dispatchedBy,omitempty"`
	LaneKind     string `json:"laneKind,omitempty"`
	Ticket       string `json:"ticket,omitempty"`
	Wing         int    `json:"wing,omitempty"`
	Area         string `json:"area,omitempty"`
	Title        string `json:"title,omitempty"`
	// what the dispatched ticket builds: its title past the scope prefix, the glide card's «<scope> — <what>»
	What     string `json:"what,omitempty"`
	Fallback bool   `json:"fallback,omitempty"`
	Display  string `json:"display"`
	RoleName string `json:"roleName,omitempty"`
	At       int64  `json:"at,omitempty"`
	// the time a summon or a dispatch last wrote this record: `at` is the heartbeat each sync moves, so a reader asking
	// «did this lane's card end after its dispatch» compares against this one
	DispatchedAt int64 `json:"dispatchedAt,omitempty"`
	// when its lane began: a dispatch to the lane's next ticket leaves it, a member that joins takes the lane's
	LaneSince int64 `json:"laneSince,omitempty"`
	// the main whose seat this coordinator took and when, in ms: x-mod-holds gives it that session's older holds
	SeatTakenFrom string `json:"seatTakenFrom,omitempty"`
	// a lane takeover (FRM-368): the stopped coordinator's session and when, ms; its unread messages count for the new one
	CoordinatorFrom    string `json:"coordinatorFrom,omitempty"`
	CoordinatorTakenAt int64  `json:"coordinatorTakenAt,omitempty"`
	SeatTakenAt        int64  `json:"seatTakenAt,omitempty"`
	// the app this member serves for its lane, which the lane's glide card links
	App *laneApp `json:"app,omitempty"`
}

type threadStore struct {
	V       int      `json:"v"`
	At      int64    `json:"at"`
	Threads []thread `json:"threads"`
	// records signed ahead of their start (--reserve-until): outside threads, so no reader of the store meets one
	Reserved []reservedThread `json:"reserved,omitempty"`
}

// a record a session of its id takes between from and until, ms: joinThreads makes it that thread's, again after a
// resume, and only its time or a cancel drops it
type reservedThread struct {
	thread
	From  int64 `json:"from"`
	Until int64 `json:"until"`
}

// a record written for a summon waits this long for its session to start before a refresh drops it
const threadLaunchWait = 10 * time.Minute

var (
	laneKindMark = map[string]string{"side": "🌗", "quick": "⚡", "shift": "🌘"}
)

// the store x-mod-stash's hooks refresh and a live display reads with no spawn; X_THREADS points a test at a fixture,
// and under X_TEST without it there is no store
func threadStorePath() string { return storePath("X_THREADS", ".claude/shelf/fleet/threads.json") }

// a store a refresh rewrites, or the registry it reads: a fixture env only in a test build, so a line's
// `X_SESSIONS=<dir> x thread list` can never rewrite the real store from a forged registry; under X_TEST in a real build
// there is none at all, so a ts test meets no live session
func storePath(fixture, real string) string {
	return storePathOf(mergeTestEnvOn() || isInProcessTest, os.Getenv(fixture), os.Getenv("X_TEST") != "", real)
}

// go test's own process: its in-process tests write fixture stores; the x binary any session runs never sets it
var isInProcessTest = false

func storePathOf(isFixtureOn bool, fixture string, isXTest bool, real string) string {
	switch {
	case isFixtureOn:
		return fixture
	case isXTest:
		return ""
	}
	if home := systemHome(); home != "" {
		return filepath.Join(home, real)
	}
	return ""
}

// the display name is drawn from the record, never parsed back out of a name: <mode> <role> <area> | <unit>, the area the
// lane's scope word from scopes.json, the unit its ticket or its scope's own word; a standing role draws its whole display
// from roles.json; no record reads as unknown
func threadDisplay(t thread) string { return displayFrom(roles, t) }

// one name to the eye: a registry name that lost an emoji's joiner or variation selector («🐦 ⬛ crow», «🐦⬛ crow») is
// its display's («🐦‍⬛ crow»); spacing never tells two fleet names apart
func sameName(a, b string) bool { return nameKey(a) == nameKey(b) }

// a name with its spaces, zero-width joiners and emoji variation selectors gone
func nameKey(s string) string {
	return strings.Join(strings.Fields(strings.NewReplacer("\u200d", "", "\ufe0f", "").Replace(s)), "")
}

// a title that only spells this member's role name for some ticket and lane mode («⚡ 🔧 mods | FRM-617», a hand rename
// from an earlier chunk): a record written for a new chunk drops it, where a title dima typed stays (FRM-649)
func isRoleName(t thread, title string) bool {
	head, unit, isCut := strings.Cut(title, " | ")
	if !isCut || unit == "" || strings.Contains(unit, " ") {
		return false
	}
	// whatever scope it spells: a hand rename once named one the table lacked, and the next dispatch kept its old ticket
	words := strings.Fields(head)
	if len(words) == 0 {
		return false
	}
	t.Title, t.Ticket, t.Area = "", unit, words[len(words)-1]
	for _, kind := range []string{"", "side", "quick", "shift"} {
		t.LaneKind = kind
		if d, _, _ := strings.Cut(threadDisplay(t), " | "); sameName(d, head) {
			return true
		}
	}
	return false
}

// a renamed thread keeps its role's own display beside the title dima gave, so a reader that owns by name (a wing's
// lane) still finds it after the rename
func drawNames(t *thread) {
	t.Display, t.RoleName = threadDisplay(*t), ""
	if t.Title != "" {
		untitled := *t
		untitled.Title = ""
		t.RoleName = threadDisplay(untitled)
	}
}

// the display under a role table: a rename dima gave (x thread rename) wins, then the table's own
func displayFrom(table []role, t thread) string {
	r := roleIn(table, t.Role)
	switch {
	case t.Role == "":
		return "unknown"
	case t.Title != "":
		return t.Title
	case r.Display != "":
		return strings.ReplaceAll(r.Display, "{n}", strconv.Itoa(t.Wing))
	}
	// a scope's emoji replaces its role's mark and its own unit replaces the ticket (scopes.json)
	sc := scopeOf(t.Area)
	words := []string{}
	for _, w := range []string{laneKindMark[t.LaneKind], cmp.Or(sc.Emoji, r.Mark), t.Area} {
		if w != "" {
			words = append(words, w)
		}
	}
	if unit := cmp.Or(sc.Unit, t.Ticket); unit != "" {
		words = append(words, "|", unit)
	}
	return strings.Join(words, " ")
}

// areaFlag is the scope word a summon or a dispatch names for its lane, one of scopes.json's; "" when it names none
func areaFlag(flags Flags) (string, error) {
	word := flagString(flags, "area")
	if word != "" && scopeOf(word).Word == "" {
		return "", usageFail(word+" is no scope; a lane's scope is one of: "+scopeWords(), "x brief summon … --area <word>")
	}
	return word, nil
}

// a lane member's thread names its scope: no fallback to a ticket's project, which drifts
func areaRequired(flags Flags, verb string) (string, error) {
	word, err := areaFlag(flags)
	if err == nil && word == "" {
		return "", usageFail("a lane member's thread names its scope: --area <word>, one of: "+scopeWords(), "x "+verb+" … --area <word>")
	}
	return word, err
}

func pidAlive(pid int) bool {
	if pid <= 0 {
		return false
	}
	err := syscall.Kill(pid, 0)
	return err == nil || errors.Is(err, syscall.EPERM)
}

// each pid's start time as one ps reads it, in the registry's own form (utc, the c locale, spaces folded); nil when
// ps does not answer, so a row stands on its live pid alone
func procStarts(entries []registryEntry) map[int]string {
	pids := []string{}
	for _, e := range entries {
		pids = append(pids, strconv.Itoa(e.Pid))
	}
	if len(pids) == 0 {
		return map[int]string{}
	}
	c := exec.Command("ps", "-o", "pid=,lstart=", "-p", strings.Join(pids, ","))
	c.Env = append(os.Environ(), "LC_ALL=C", "TZ=UTC")
	out, err := c.Output()
	if err != nil && len(out) == 0 {
		return nil
	}
	running := map[int]string{}
	for line := range strings.Lines(string(out)) {
		if fields := strings.Fields(line); len(fields) > 1 {
			if pid, err := strconv.Atoi(fields[0]); err == nil {
				running[pid] = strings.Join(fields[1:], " ")
			}
		}
	}
	return running
}

// a store that is there and does not parse refuses: a rewrite from it would drop every role
func readThreadStore(path string) (threadStore, error) {
	var store threadStore
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return store, nil
	}
	if err != nil {
		return store, err
	}
	if err := json.Unmarshal(raw, &store); err != nil {
		return store, fmt.Errorf("%s does not parse (%w), so x leaves it as it is", path, err)
	}
	return store, nil
}

// a summon's record and a refresh each read, change and rewrite the whole store, so one runs at a time
// a store named in the env is a test build's alone; a real build says so before it writes the live one instead (a probe
// that named its copy left a dead app in the fleet's store, 23 Dec)
func fixtureStoreRefusal(isFixtureOn bool, fixture string) error {
	if isFixtureOn || fixture == "" {
		return nil
	}
	return &Fail{Refused: true, Msg: "X_THREADS=" + fixture + " is read by a test build alone, so this would write the live thread store: nothing is written", Next: "unset X_THREADS"}
}

func lockThreadStore(path string) (unlock func(), err error) {
	if err := fixtureStoreRefusal(mergeTestEnvOn() || isInProcessTest, os.Getenv("X_THREADS")); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		seatSaid("waiting on the thread store lock")
		if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
			lock.Close()
			return nil, err
		}
	}
	return func() { lock.Close() }, nil
}

func refreshThreads(now time.Time) ([]thread, error) {
	path := threadStorePath()
	if path == "" {
		return joinThreads(now, nil), nil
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
	store.Threads = joinThreads(now, store.Threads, store.Reserved...)
	return store.Threads, writeThreadStore(path, now, store)
}

// the live registry, each entry joined to its record by session id, or by its pid and start when /clear or /resume
// minted a new id for the same process; a joined record's time moves to now, a dead pid or a gone file drops out, and
// a record not seen stays only through its launch wait, once seen live only while its registry file reads torn. a
// reserved record counts only here, once a live session with no record bears its id inside its times: it then reads as
// written now
func joinThreads(now time.Time, stored []thread, reserved ...reservedThread) []thread {
	records, byProcess := map[string]thread{}, map[string]string{}
	for _, t := range stored {
		if t.Role != "" && !t.Fallback {
			records[t.SessionID] = t
			if t.Pid > 0 && t.ProcStart != "" {
				byProcess[strconv.Itoa(t.Pid)+" "+t.ProcStart] = t.SessionID
			}
		}
	}
	signed := map[string]thread{}
	for _, r := range reserved {
		if r.From <= now.UnixMilli() && now.UnixMilli() < r.Until {
			signed[r.SessionID] = r.thread
		}
	}
	threads, seen := []thread{}, map[string]bool{}
	torn := map[int]bool{}
	for _, entry := range readSessions(sessionsDir(), nil) {
		if entry.state == sessionTorn {
			torn[entry.Pid] = true
		}
		if !entry.isAlive() {
			continue
		}
		key := entry.SessionID
		if _, ok := records[key]; !ok && entry.ProcStart != "" {
			if old, ok := byProcess[strconv.Itoa(entry.Pid)+" "+entry.ProcStart]; ok {
				key = old
			}
		}
		t, isRecorded := records[key]
		if r, isSigned := signed[key]; isSigned && !isRecorded {
			t, t.DispatchedAt = r, now.UnixMilli()
		}
		t.SessionID, t.Pid, t.Name, t.Cwd, t.ProcStart = entry.SessionID, entry.Pid, entry.Name, entry.Cwd, entry.ProcStart
		if t.Role != "" {
			t.At = now.UnixMilli()
		}
		threads = append(threads, t)
		seen[t.SessionID], seen[key] = true, true
	}
	// a record never seen live waits out its launch; one seen live (its start known) stays only through a torn read
	for sid, t := range records {
		isWaiting := now.Sub(time.UnixMilli(t.At)) < threadLaunchWait
		if !seen[sid] && (isWaiting && t.ProcStart == "" || torn[t.Pid] && !t.isGone()) {
			threads = append(threads, t)
		}
	}
	nameFallback(threads)
	for i := range threads {
		ownBatchOnly(&threads[i])
		drawNames(&threads[i])
		if sameName(threads[i].Name, threads[i].Display) {
			threads[i].Name = threads[i].Display
		}
	}
	slices.SortFunc(threads, func(a, b thread) int { return strings.Compare(a.SessionID, b.SessionID) })
	return threads
}

var wingName = regexp.MustCompile(`^🦉🪽c?clio:wing(\d+)$`)

// dima, 15:47 («stop locking yourself out»): while no live thread holds a coordinator record — a missed backfill, a
// restart — today's name check still seats clio and her wings, the row marked fallback so every reader can say so, and
// a refresh never keeps it as a record
func nameFallback(threads []thread) {
	// main's seat and the wings only: a live tilde coordinates lanes and never takes main's name fallback away
	if slices.ContainsFunc(threads, func(t thread) bool { return t.Role == "coordinator" || t.Role == "wing" }) {
		return
	}
	for i, t := range threads {
		if t.Role != "" {
			continue
		}
		bare := strings.NewReplacer(" ", "", "\u200d", "").Replace(t.Name)
		if bare == "🦉clio" || bare == "🦉cclio" {
			threads[i].Role, threads[i].Fallback = "coordinator", true
		} else if m := wingName.FindStringSubmatch(bare); m != nil {
			n, _ := strconv.Atoi(m[1])
			threads[i].Role, threads[i].Wing, threads[i].Fallback = "wing", n, true
		}
		if threads[i].Fallback {
			fmt.Fprintf(os.Stderr, "x: %s holds no coordinator record, so its name %q seats it (the name fallback); run the backfill\n", t.SessionID, t.Name)
		}
	}
}

// every writer hands back the store it read, so a reservation outlives each rewrite until its time
func writeThreadStore(path string, now time.Time, store threadStore) error {
	store.V, store.At = 1, now.UnixMilli()
	store.Reserved = slices.DeleteFunc(slices.Clone(store.Reserved), func(r reservedThread) bool { return now.UnixMilli() >= r.Until })
	if store.Threads == nil {
		store.Threads = []thread{}
	}
	body, err := json.Marshal(store)
	if err != nil {
		return err
	}
	return atomicWrite(path, append(body, '\n'))
}

// who may give a role: dima at his own terminal, or a coordinator by its record's role, the session found by the
// registry file of the nearest claude x runs under (an ancestor pid), never by a name or an id the line could pass
func callerIsCoordinator() bool {
	chain, err := callers()
	if err != nil {
		return false
	}
	if len(chain) == 0 {
		return isOwnTerminal(chain)
	}
	return callerRole(chain[0], false).IsCoordinator
}

var roleRefusalNext = "ask the coordinator: x lane dispatch --apply gives a role, x brief summon starts a thread with one"

func coordinatorOnly(verb string) error {
	if callerIsCoordinator() {
		return nil
	}
	return &Fail{Refused: true, Msg: verb + " gives a thread its role, so only the coordinator or dima runs it", Next: roleRefusalNext}
}

// the thread a dispatch names: one whose record holds that role, or a live session with no role yet (a reused thread,
// one started before x wrote records); never another role, and never an id no thread holds, so a dispatch cannot mint one
func threadRoleRefusal(stored []thread, sid, role string) error {
	for _, t := range stored {
		if t.SessionID == sid && t.Role != "" && !t.Fallback {
			if t.Role == role {
				return nil
			}
			return &Fail{Refused: true, Msg: sid + " is already a " + t.Role + ": x keeps a thread's role once it is given", Next: "x thread list --json"}
		}
	}
	entry, isKnown := registeredSession(sid)
	if !isKnown {
		return &Fail{Refused: true, Msg: errRegistryTorn.Error() + ": " + sid + "; nothing was written", Next: "x thread list, then the same call"}
	}
	if !entry.isAlive() {
		return &Fail{Refused: true, Msg: sid + " names no thread: a role goes to a thread x brief summon started or one already running", Next: "x thread list"}
	}
	return nil
}

// a thread once seen running whose process ended; a summon's record waiting for its session has no pid yet
func (t thread) isGone() bool { return goneThreads([]thread{t})[t.SessionID] }

// which of the threads are gone, by session id, one ps for them all
func goneThreads(threads []thread) map[string]bool {
	gone := map[string]bool{}
	var claimed []registryEntry
	for _, t := range threads {
		switch {
		case t.Pid > 0 && !pidAlive(t.Pid):
			gone[t.SessionID] = true
		case t.Pid > 0 && t.ProcStart != "":
			claimed = append(claimed, registryEntry{SessionID: t.SessionID, Pid: t.Pid, ProcStart: t.ProcStart})
		}
	}
	running := procStarts(claimed)
	for _, t := range claimed {
		if running != nil && running[t.Pid] != t.ProcStart {
			gone[t.SessionID] = true
		}
	}
	return gone
}

// brief summon and lane dispatch write a thread's role, lane and ticket under its session id, before it runs; a summon's id
// is minted fresh, a dispatch's names a thread and meets threadRoleRefusal under the lock
func writeThreadRecord(record thread, now time.Time, isMinted bool) error {
	path := threadStorePath()
	if path == "" {
		return nil
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return err
	}
	defer unlock()
	store, err := readThreadStore(path)
	if err != nil {
		return err
	}
	if !isMinted {
		if err := threadRoleRefusal(store.Threads, record.SessionID, record.Role); err != nil {
			return err
		}
	}
	// only a write naming a lane dispatches into it: one naming none keeps the summon's lane and its dispatch time
	named, before := record.Lane, slices.Clone(store.Threads)
	// a record for a live thread keeps what the registry gave it, and a dispatch naming no lane keeps the summon's
	if i := slices.IndexFunc(store.Threads, func(t thread) bool { return t.SessionID == record.SessionID }); i >= 0 {
		live := store.Threads[i]
		record.Pid, record.ProcStart, record.Name, record.Cwd = live.Pid, live.ProcStart, live.Name, live.Cwd
		record.DispatchedAt = live.DispatchedAt
		record.Coordinator = cmp.Or(record.Coordinator, live.Coordinator)
		if record.Role == live.Role {
			record.SeatTakenFrom, record.SeatTakenAt = live.SeatTakenFrom, live.SeatTakenAt
		}
		if record.Lane == "" {
			record.Lane, record.DispatchedBy = live.Lane, live.DispatchedBy
		}
		// an app is its lane's: a dispatch into another lane leaves it behind
		if record.Lane == live.Lane {
			record.App = live.App
		}
		// a kind the call named (a dispatch reads it off the ticket) outranks the record's old one
		record.LaneKind = cmp.Or(record.LaneKind, live.LaneKind)
		record.Area = cmp.Or(record.Area, live.Area)
		if record.Title == "" && !isRoleName(record, live.Title) {
			record.Title = live.Title
		}
		store.Threads = slices.Delete(store.Threads, i, i+1)
	}
	record.At = now.UnixMilli()
	ownBatchOnly(&record)
	// a lane swapped for the starry's own batch is no dispatch into that batch; a fresh summon is the member's own start
	if isMinted || named != "" && record.Lane == named {
		record.DispatchedAt = now.UnixMilli()
	}
	record.LaneSince = laneSince(record, before, now.UnixMilli())
	drawNames(&record)
	store.Threads = append(store.Threads, record)
	return writeThreadStore(path, now, store)
}

// a record signed ahead of its start: it waits in the store's reserved list, one a standing role, so a later one for
// the same role takes its place
func reserveThreadRecord(record thread, now, from, until time.Time) error {
	path := threadStorePath()
	if path == "" {
		return nil
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return err
	}
	defer unlock()
	store, err := readThreadStore(path)
	if err != nil {
		return err
	}
	record.At = now.UnixMilli()
	drawNames(&record)
	store.Reserved = slices.DeleteFunc(store.Reserved, func(r reservedThread) bool { return r.isFor(record) })
	store.Reserved = append(store.Reserved, reservedThread{record, from.UnixMilli(), until.UnixMilli()})
	return writeThreadStore(path, now, store)
}

func (r reservedThread) isFor(role thread) bool { return r.Role == role.Role && r.Wing == role.Wing }

// drops the role's reservation; false when none waits
func cancelReservation(role thread, now time.Time) (bool, error) {
	path := threadStorePath()
	if path == "" {
		return false, nil
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return false, err
	}
	defer unlock()
	store, err := readThreadStore(path)
	if err != nil {
		return false, err
	}
	held := len(store.Reserved)
	store.Reserved = slices.DeleteFunc(store.Reserved, func(r reservedThread) bool { return r.isFor(role) && now.UnixMilli() < r.Until })
	if len(store.Reserved) == held {
		return false, nil
	}
	return true, writeThreadStore(path, now, store)
}

// the stash hooks run this at session start, turn end and exit: it rewrites the store, so a display reads it with no spawn
func threadList(r *Run, _ []string, _ Flags) (any, error) {
	r.Open("the session registry")
	threads, err := refreshThreads(time.Now())
	if err != nil {
		return nil, &Fail{Msg: "the thread store was not written: " + err.Error(), Next: "ls -la " + quote(filepath.Dir(threadStorePath()))}
	}
	if r.human && len(threads) > 0 {
		r.Show(threadRows(threads, r.board.inner()), 0)
	}
	r.Done(plural(len(threads), "thread"), "")
	return map[string]any{"store": threadStorePath(), "threads": threads}, nil
}

// one board row a thread: its name, its role, where it sits, and whether it runs yet; a refresh already dropped the dead
func threadRows(threads []thread, width int) []string {
	cells := make([][4]string, len(threads))
	widths := [3]int{}
	for i, t := range threads {
		role := cmp.Or(t.Role, "no role")
		if t.Role == "wing" && t.Wing > 0 {
			role += " " + strconv.Itoa(t.Wing)
		}
		if t.Fallback {
			role += " (by name)"
		}
		state := ui.ok.Render("alive")
		if t.Pid == 0 {
			state = ui.dim.Render("starting")
		}
		// a thread with no record draws «unknown»; its own cc name says more
		name := cmp.Or(t.Display, t.Name, t.SessionID)
		if t.Role == "" {
			name = cmp.Or(t.Name, name)
		}
		// the path goes last, since it alone runs long and the clip takes its end
		cells[i] = [4]string{name, role, state, cmp.Or(home(t.Cwd), "—")}
		for c := range widths {
			widths[c] = max(widths[c], lipgloss.Width(cells[i][c]))
		}
	}
	rows := make([]string, len(cells))
	for i, cell := range cells {
		var row strings.Builder
		for c := range widths {
			row.WriteString(cell[c] + strings.Repeat(" ", widths[c]-lipgloss.Width(cell[c])+2))
		}
		rows[i] = clip(row.String()+cell[3], width)
	}
	return rows
}
