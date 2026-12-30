package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode"

	"github.com/charmbracelet/x/ansi"
)

// what dima has not seen yet: one file of events, added, shown and seen, that no thread's reset loses

// what an entry asks of him, the most first
type updateKind int

const (
	kindNeedsHim updateKind = iota
	kindSmall
	kindNotice
)

// a print is five entries, two of them at most that need him; once notices alone are left, seven
const (
	batchSize     = 5
	batchNeedsHim = 2
	batchNotices  = 7
)

type updateEvent struct {
	Kind string `json:"kind"`
	// milliseconds; an added one's is when its news happened
	At     int64  `json:"at"`
	ID     string `json:"id,omitempty"`
	Ticket string `json:"ticket,omitempty"`
	Text   string `json:"text,omitempty"`
	// add, landing, landed or close: the door it came through
	Source string `json:"source,omitempty"`
	Sha    string `json:"sha,omitempty"`
	By     string `json:"by,omitempty"`
	// a door gave no words, so a title stands in for them
	NoWords  bool `json:"noWords,omitempty"`
	NeedsHim bool `json:"needsHim,omitempty"`
	// only to let him know
	Notice bool `json:"notice,omitempty"`
	// it goes ahead of its kind
	First bool `json:"first,omitempty"`
	Away  bool `json:"away,omitempty"`
	// no door told it: the check on his return found it
	Found bool `json:"foundByCheck,omitempty"`
	// the checkout a branch landed in, on its own record alone: the news is true once origin holds the sha
	Home string `json:"home,omitempty"`
	// the branch that landed, on the same record: what it lands later says what a refused push of it could not
	Branch string `json:"branch,omitempty"`
	// it happened now, whatever the same words told before: a ticket closed again after it was opened
	isNews bool
	// a print or a «seen»: whose session, whether it began the list anew, and the events of each number it covered
	Session string        `json:"session,omitempty"`
	IsFirst bool          `json:"isFirst,omitempty"`
	Entries []shownUpdate `json:"entries,omitempty"`
}

type shownUpdate struct {
	N      int      `json:"n"`
	Events []string `json:"events"`
}

// one number of the list: all the news of a ticket, or one line with none
type updateEntry struct {
	n      int
	unseen []updateEvent
}

func (e updateEntry) isAway() bool {
	return slices.ContainsFunc(e.unseen, func(u updateEvent) bool { return u.Away })
}

// since is when its oldest unseen news happened
func (e updateEntry) since() int64 {
	return slices.MinFunc(e.unseen, func(a, b updateEvent) int { return cmp.Compare(a.At, b.At) }).At
}

// kind is the weightiest of its unseen news
func (e updateEntry) kind() updateKind {
	switch {
	case slices.ContainsFunc(e.unseen, func(u updateEvent) bool { return u.NeedsHim }):
		return kindNeedsHim
	case slices.ContainsFunc(e.unseen, func(u updateEvent) bool { return !u.Notice }):
		return kindSmall
	}
	return kindNotice
}

// place is 0 for an entry that goes ahead of its kind
func (e updateEntry) place() int {
	if slices.ContainsFunc(e.unseen, func(u updateEvent) bool { return u.First }) {
		return 0
	}
	return 1
}

// said is one line of news; a title alone says what happened to it
func (u updateEvent) said() string {
	if happened := map[string]string{"landing": "landed: ", "landed": "its lane is over: ", "close": "closed: "}[u.Source]; u.NoWords {
		return happened + u.Text
	}
	return u.Text
}

// words are the entry's unseen lines, the newest first, each once. a «seen» covers all of them, so each is printed; only a lane's end
// with no words goes unsaid beside other news of its ticket
func (e updateEntry) words() (words []string, noWords bool) {
	news := slices.Clone(e.unseen)
	slices.SortStableFunc(news, func(a, b updateEvent) int { return cmp.Compare(b.At, a.At) })
	noWords = true
	isLaneEnd := func(u updateEvent) bool { return u.NoWords && u.Source == "landed" && !u.NeedsHim }
	isOnlyLaneEnds := !slices.ContainsFunc(news, func(u updateEvent) bool { return !isLaneEnd(u) })
	for _, u := range news {
		noWords = noWords && u.NoWords
		if said := u.said(); (isOnlyLaneEnds || !isLaneEnd(u)) && !slices.Contains(words, said) {
			words = append(words, said)
		}
	}
	return words, noWords
}

func (e updateEntry) row() ordered {
	words, noWords := e.words()
	last := slices.MaxFunc(e.unseen, func(a, b updateEvent) int { return cmp.Compare(a.At, b.At) })
	row := ordered{{"n", e.n}, {"lines", words}, {"at", sinceStamp(time.UnixMilli(last.At))}}
	for _, extra := range []struct {
		key   string
		value string
	}{{"ticket", last.Ticket}, {"by", last.By}} {
		if extra.value != "" {
			row = append(row, kv{extra.key, extra.value})
		}
	}
	for _, mark := range []struct {
		key  string
		isOn bool
	}{{"needsHim", e.kind() == kindNeedsHim}, {"notice", e.kind() == kindNotice}, {"noWords", noWords}, {"foundByCheck", slices.ContainsFunc(e.unseen, func(u updateEvent) bool { return u.Found })}} {
		if mark.isOn {
			row = append(row, kv{mark.key, true})
		}
	}
	return row
}

// updatesEnvRefusal: X_OPERATOR_UPDATES is a test build's alone, so in a real one the call would read and write dima's own list
func updatesEnvRefusal(isFixtureOn bool, fixture string) error {
	if isFixtureOn || fixture == "" {
		return nil
	}
	return &Fail{Refused: true, Msg: "X_OPERATOR_UPDATES=" + fixture + " is read by a test build alone, so this would touch dima's own list: nothing is read or written. X_STATE=<a scratch folder> names another list", Next: "unset X_OPERATOR_UPDATES, or X_STATE=<folder> x operator-updates"}
}

func updatesEnvOf() error {
	return updatesEnvRefusal(mergeTestEnvOn() || isInProcessTest, os.Getenv("X_OPERATOR_UPDATES"))
}

type verbRun = func(r *Run, args []string, flags Flags) (any, error)

func onHisList(run verbRun) verbRun {
	return func(r *Run, args []string, flags Flags) (any, error) {
		if err := updatesEnvOf(); err != nil {
			return nil, err
		}
		return run(r, args, flags)
	}
}

// under X_TEST with no X_STATE there is no list, so no test writes into dima's own
func updatesPath() string {
	if os.Getenv("X_STATE") != "" {
		return filepath.Join(stateDir(), "operator-updates.jsonl")
	}
	return storePath("X_OPERATOR_UPDATES", ".local/state/x/operator-updates.jsonl")
}

// the landing doors' own record of what they landed, apart from the list, so a list that did not write loses no landing
func landingsPath() string {
	if path := updatesPath(); path != "" {
		return filepath.Join(filepath.Dir(path), "landings", "landings.jsonl")
	}
	return ""
}

// a holder writes a few lines and lets go; one that is stopped must not hold a landing or a close with it
const updatesLockWait = 5 * time.Second

func lockUpdates() (release func(), err error) {
	if err := updatesEnvOf(); err != nil {
		return nil, err
	}
	path := updatesPath()
	if path == "" {
		return nil, errors.New("a test names no state folder")
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return nil, err
	}
	for until := time.Now().Add(durationEnv("X_UPDATES_LOCK_WAIT", updatesLockWait)); ; time.Sleep(20 * time.Millisecond) {
		err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if err == nil {
			break
		}
		if !errors.Is(err, syscall.EWOULDBLOCK) && !errors.Is(err, syscall.EINTR) || time.Now().After(until) {
			return nil, errors.Join(fmt.Errorf("its lock %s: %w", path+".lock", err), lock.Close())
		}
	}
	return func() { _ = lock.Close() }, nil
}

// appendEvents adds whole lines in one write; a last line some crash cut short is closed first, so it takes no new one with it
func appendEvents(path string, events ...updateEvent) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}
	var text strings.Builder
	if info, err := file.Stat(); err == nil && info.Size() > 0 {
		last := make([]byte, 1)
		if _, err := file.ReadAt(last, info.Size()-1); err == nil && last[0] != '\n' {
			text.WriteByte('\n')
		}
	}
	for _, event := range events {
		text.WriteString(marshal(event) + "\n")
	}
	_, err = file.WriteString(text.String())
	return errors.Join(err, file.Close())
}

func readEvents(path string) ([]updateEvent, error) {
	raw, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	var events []updateEvent
	for line := range strings.Lines(string(raw)) {
		var event updateEvent
		if json.Unmarshal([]byte(line), &event) == nil {
			events = append(events, event)
		}
	}
	return events, nil
}

// updateList is the file read whole: each entry with what is unseen of it, and what this session's prints covered
type updateList struct {
	events  []updateEvent
	entries []updateEntry
	// the events each number stood for at this session's last print of it
	printed map[int][]string
	// the events this session printed since it last began the list
	paged map[string]bool
}

func readUpdates(session string) (updateList, error) {
	events, err := readEvents(updatesPath())
	list := updateList{events: events, printed: map[int][]string{}, paged: map[string]bool{}}
	numbers, seen := map[string]int{}, map[string]bool{}
	for _, event := range events {
		switch event.Kind {
		case "added":
			key := cmp.Or(event.Ticket, event.ID)
			if numbers[key] == 0 {
				list.entries = append(list.entries, updateEntry{n: len(list.entries) + 1})
				numbers[key] = len(list.entries)
			}
			entry := &list.entries[numbers[key]-1]
			entry.unseen = append(entry.unseen, event)
		case "shown":
			if event.Session != session {
				continue
			}
			if event.IsFirst {
				clear(list.paged)
			}
			for _, one := range event.Entries {
				list.printed[one.N] = one.Events
				for _, id := range one.Events {
					list.paged[id] = true
				}
			}
		case "seen":
			for _, one := range event.Entries {
				for _, id := range one.Events {
					seen[id] = true
				}
			}
		}
	}
	for i := range list.entries {
		list.entries[i].unseen = slices.DeleteFunc(list.entries[i].unseen, func(u updateEvent) bool { return seen[u.ID] })
	}
	return list, err
}

// waiting is what is unseen, told while he was away and while he was here, each by its kind, then its place in it, then the oldest
func (l updateList) waiting() (away, here []updateEntry) {
	for _, entry := range l.entries {
		switch {
		case len(entry.unseen) == 0:
		case entry.isAway():
			away = append(away, entry)
		default:
			here = append(here, entry)
		}
	}
	for _, part := range [][]updateEntry{away, here} {
		slices.SortStableFunc(part, func(a, b updateEntry) int {
			return cmp.Or(cmp.Compare(a.kind(), b.kind()), cmp.Compare(a.place(), b.place()), cmp.Compare(a.since(), b.since()))
		})
	}
	return away, here
}

// batchOf is the next print of the entries left, which stand by their kind
func batchOf(left []updateEntry) (batch []updateEntry) {
	size := batchSize
	if len(left) > 0 && left[0].kind() == kindNotice {
		size = batchNotices
	}
	needing := 0
	for _, entry := range left {
		if entry.kind() == kindNeedsHim {
			if needing++; needing > batchNeedsHim {
				continue
			}
		}
		if batch = append(batch, entry); len(batch) == size {
			break
		}
	}
	return batch
}

// isOperatorAway is x-mod-stash's 💨, on by his hand or by the idle clock. a switch that does not read counts as away, so its
// line is shown to him rather than counted
func isOperatorAway() bool {
	var fleet struct {
		Afk *struct {
			On bool `json:"on"`
		} `json:"afk"`
	}
	raw, err := os.ReadFile(filepath.Join(storePath("X_HERDR_STATE", ".claude/shelf/board/herdr-state"), "fleet.json"))
	if err != nil || json.Unmarshal(raw, &fleet) != nil || fleet.Afk == nil {
		return true
	}
	return fleet.Afk.On
}

// printSession is whose prints a «seen» may cover: a session, or the shell a call came from
func printSession() string {
	return cmp.Or(os.Getenv("CLAUDE_CODE_SESSION_ID"), "shell "+strconv.Itoa(os.Getppid()))
}

func callerName() string {
	store, _ := readThreadStore(threadStorePath())
	for _, t := range store.Threads {
		if t.SessionID == printSession() && t.SessionID != "" {
			return cmp.Or(t.Display, t.Name)
		}
	}
	return ""
}

// holdsWordsOf: nothing u says is lost when only this one is told
func (u updateEvent) holdsWordsOf(other updateEvent) bool {
	return (other.NoWords || !u.NoWords) && (u.NeedsHim || !other.NeedsHim)
}

// isToldBy: a door that runs again with the same words within a day tells nothing new, nor does one with no words whose landing a
// check found by its record while the door still waited for ci
func (u updateEvent) isToldBy(old updateEvent) bool {
	if old.Kind != "added" || old.Source != u.Source || old.Sha != u.Sha {
		return false
	}
	return u.Sha != "" && u.NoWords && old.holdsWordsOf(u) || old.Ticket == u.Ticket && old.Text == u.Text && old.NeedsHim == u.NeedsHim && u.At-old.At < (24*time.Hour).Milliseconds()
}

// addUpdate writes one line of news
func addUpdate(u updateEvent) (added updateEvent, isNew bool, err error) {
	release, err := lockUpdates()
	if err != nil {
		return u, false, err
	}
	defer release()
	u.Kind, u.ID, u.At, u.By, u.Away = "added", randomUUID()[:13], time.Now().UnixMilli(), callerName(), isOperatorAway()
	if u.Source != "add" && !u.isNews {
		events, err := readEvents(updatesPath())
		if err != nil {
			return u, false, err
		}
		if slices.ContainsFunc(events, u.isToldBy) {
			return u, false, nil
		}
	}
	return u, true, appendEvents(updatesPath(), u)
}

// tellOperator is the last step of a door whose own work succeeded: a list that does not write is a warning, never its failure
func tellOperator(flags Flags, u updateEvent, title func() string) {
	if updatesPath() == "" {
		return
	}
	u.Text, u.NeedsHim = plainWords(flagString(flags, "tell")), flags["needs-him"] == true
	if u.Text == "" {
		u.Text, u.NoWords = cmp.Or(title(), u.Ticket), true
	}
	if _, _, err := addUpdate(u); err != nil {
		fmt.Fprintln(os.Stderr, "warning: it stands, but dima's list of updates did not take it: "+err.Error())
		return
	}
	if u.NoWords {
		fmt.Fprintln(os.Stderr, "dima's list holds this by its title alone: say it in one plain line by --tell '<line>' next time, or now by x operator-updates add")
	}
}

// recordLanding is written before anything that waits, so a landing whose call is killed is still found by the check
func recordLanding(flags Flags, u updateEvent) {
	if updatesPath() == "" {
		return
	}
	u.Kind, u.At, u.Source, u.NeedsHim = "landing", time.Now().UnixMilli(), "landing", flags["needs-him"] == true
	if told := plainWords(flagString(flags, "tell")); told != "" {
		u.Text = told
	} else {
		u.NoWords = true
	}
	err := updatesEnvOf()
	if err == nil {
		err = appendEvents(landingsPath(), u)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "warning: the landing's own record was not written: "+err.Error())
	}
}

// plainWords is one line with no color codes or other marks of a terminal
func plainWords(text string) string {
	return oneLine(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		return r
	}, ansi.Strip(text)))
}

// his own close is no news to him; was is the state the ticket left
func tellOfClose(flags Flags, actor, was, state, id, title string) {
	if closes(state) && actor != "dima" {
		tellOperator(flags, updateEvent{Ticket: id, Source: "close", isNews: !closes(was)}, func() string { return title })
	}
}

func operatorUpdatesAdd(r *Run, args []string, flags Flags) (any, error) {
	text, ticket := plainWords(args[0]), strings.ToUpper(flagString(flags, "ticket"))
	if text == "" {
		return nil, usageFail("the line is empty", "x operator-updates add --help")
	}
	if ticket != "" && !ticketShape.MatchString(ticket) {
		return nil, usageFail(ticket+" is not a ticket id", "x operator-updates add --help")
	}
	u := updateEvent{Text: text, Ticket: ticket, Source: "add", NeedsHim: flags["needs-him"] == true, Notice: flags["notice"] == true, First: flags["first"] == true}
	if u.NeedsHim && u.Notice {
		return nil, usageFail("a line that needs him is no notice: one of the two", "x operator-updates add --help")
	}
	u, _, err := addUpdate(u)
	if err != nil {
		return nil, &Fail{Msg: "the list did not take the line: " + err.Error(), Next: "ls -la " + quote(filepath.Dir(updatesPath()))}
	}
	r.Done("added", "")
	return ordered{{"text", u.Text}, {"away", u.Away}}, nil
}

// operatorUpdates prints the first batch of what is unseen, or the next one; what it printed is noted for this session's own «seen»
func operatorUpdates(r *Run, _ []string, flags Flags) (any, error) {
	isMore := flags["more"] == true
	var checked ordered
	if flags["check"] == true {
		if isMore {
			return nil, usageFail("--check begins the list anew and --more goes on with it: one of the two", "x operator-updates --check")
		}
		found, err := checkUpdates(r, flags)
		if err != nil {
			return nil, err
		}
		checked = found
	}
	release, err := lockUpdates()
	if err != nil {
		return nil, updatesUnread(err)
	}
	defer release()
	list, err := readUpdates(printSession())
	if err != nil {
		return nil, updatesUnread(err)
	}
	away, here := list.waiting()
	left, later := away, 0
	if isMore {
		// fresh news of a number he was shown brings it again
		isPaged := func(e updateEntry) bool {
			return !slices.ContainsFunc(e.unseen, func(u updateEvent) bool { return !list.paged[u.ID] })
		}
		away, here = slices.DeleteFunc(away, isPaged), slices.DeleteFunc(here, isPaged)
		// what was told while he was here waits until the away ones are through
		if left, later = away, len(here); len(away) == 0 {
			left, later = here, 0
		}
	}
	shown := batchOf(left)
	rest := len(left) - len(shown) + later
	rows, note, lines := []ordered{}, updateEvent{Kind: "shown", At: time.Now().UnixMilli(), Session: printSession(), IsFirst: !isMore}, []string{}
	for _, entry := range shown {
		rows, note.Entries = append(rows, entry.row()), append(note.Entries, entry.shown())
		words, _ := entry.words()
		lines = append(lines, wrapped(strconv.Itoa(entry.n)+"  "+strings.Join(words, " · "), frameWidth()-6)...)
	}
	if err := appendEvents(updatesPath(), note); err != nil {
		return nil, updatesUnread(err)
	}
	// a terminal that stopped would keep the list from every other thread
	release()
	if r.human && len(lines) > 0 {
		r.Show(lines, 0)
	}
	answer := append(ordered{{"rows", rows}, {"waiting", rest}}, checked...)
	said := plural(len(shown), "update")
	if rest > 0 {
		said += ", " + strconv.Itoa(rest) + " more"
	}
	if !isMore {
		answer = append(answer, kv{"toldWhileHere", len(here)})
		if len(here) > 0 {
			said += ", " + strconv.Itoa(len(here)) + " told while he was here"
		}
	}
	next := ""
	if len(shown) > 0 {
		next = "x operator-updates seen <n…>, in the turn you tell them; one that needs him, once he answers"
	}
	if rest > 0 || !isMore && len(here) > 0 {
		next = strings.TrimPrefix(next+"; x operator-updates --more", "; ")
	}
	r.Done(said, next)
	return answer, nil
}

func (e updateEntry) shown() shownUpdate {
	one := shownUpdate{N: e.n}
	for _, u := range e.unseen {
		one.Events = append(one.Events, u.ID)
	}
	return one
}

func updatesUnread(err error) *Fail {
	return &Fail{Msg: "the list of updates did not read or take its note: " + err.Error(), Next: "ls -la " + quote(filepath.Dir(updatesPath()))}
}

// operatorUpdatesSeen takes the numbers this session printed, each with the news its last print showed and none that came since
func operatorUpdatesSeen(r *Run, args []string, _ Flags) (any, error) {
	release, err := lockUpdates()
	if err != nil {
		return nil, updatesUnread(err)
	}
	defer release()
	list, err := readUpdates(printSession())
	if err != nil {
		return nil, updatesUnread(err)
	}
	note, numbers := updateEvent{Kind: "seen", At: time.Now().UnixMilli(), Session: printSession()}, []int{}
	for _, arg := range args {
		n, err := strconv.Atoi(arg)
		if err != nil {
			return nil, usageFail("«"+arg+"» is no number of the list; there is no «all»", "x operator-updates")
		}
		events, wasPrinted := list.printed[n]
		if !wasPrinted {
			return nil, &Fail{Refused: true, Msg: "this session never printed update " + arg + ", so he has not seen it here; nothing was marked", Next: "x operator-updates"}
		}
		note.Entries, numbers = append(note.Entries, shownUpdate{n, events}), append(numbers, n)
	}
	if err := appendEvents(updatesPath(), note); err != nil {
		return nil, updatesUnread(err)
	}
	r.Done("seen: "+strings.Join(args, ", "), "")
	return ordered{{"seen", numbers}}, nil
}
