package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
	"unicode"
)

// what became of a ticket's text, in `linear/changes/<id>.json`: linear's text as x last saw it, and each change between two texts x
// saw, kept for pullKept. an edit that lacks what a change of somebody else brought was made from an older text, whatever became of
// the file or the session it was written in
type textLog struct {
	Text      string       `json:"text"`
	UpdatedAt string       `json:"updatedAt"`
	Changes   []textChange `json:"changes,omitempty"`
	// who put a line of the text there, by its place among textLines; a line with none stood before the log did
	Owners map[int]lineOwner `json:"owners,omitempty"`
}

type lineOwner struct {
	// as textChange's
	Session string    `json:"session,omitempty"`
	At      time.Time `json:"at"`
}

type textChange struct {
	At time.Time `json:"at"`
	// the setterName whose set made it, "" for a change x only found
	Session string `json:"session,omitempty"`
	// one line written past every pulled file: an edit of the same session that lacks it is older than it, as with a peer's
	IsPatch bool `json:"isPatch,omitempty"`
	textDelta
}

// lines as textLines reads them
type textDelta struct {
	Gained []string `json:"gained,omitempty"`
	Lost   []string `json:"lost,omitempty"`
	// lost with nothing put in their place: a reworded one that comes back is as old as the line itself
	Cut []string `json:"cut,omitempty"`
}

func changesPath(id string) string { return filepath.Join(stateDir(), "linear", "changes", id+".json") }

func readTextLog(id string) (log textLog, err error) {
	raw, err := os.ReadFile(changesPath(id))
	if errors.Is(err, fs.ErrNotExist) {
		return textLog{}, nil
	}
	if err == nil {
		err = json.Unmarshal(raw, &log)
	}
	if err != nil {
		path := changesPath(id)
		return log, &Fail{Msg: path + ", what x knows of " + id + "'s changes, does not read: " + err.Error(), Next: "trash " + quote(path) + " — then pull " + id + " again before any older edit of it is set"}
	}
	return log, nil
}

// noteText puts a text of the ticket into its log, inside the lock; session made it with a set, "" when x only read it
func noteText(id, updatedAt, text, session string) error {
	return noteChange(id, updatedAt, text, text, session, false)
}

// noteChange takes what was sent beside what linear held after it; a read sends nothing, so there both are the text read
func noteChange(id, updatedAt, sent, text, session string, isPatch bool) error {
	// a test that names no state dir never writes to the real one
	if os.Getenv("X_TEST") != "" && os.Getenv("X_STATE") == "" {
		return nil
	}
	log, err := readTextLog(id)
	if err != nil {
		return err
	}
	now := time.Now()
	log.Changes = slices.DeleteFunc(log.Changes, func(c textChange) bool { return now.Sub(c.At) >= pullKept })
	isFirst := log.UpdatedAt == "" && log.Text == ""
	// a slow read may bring a text older than the last one
	if !isFirst && isStampBefore(updatedAt, log.UpdatedAt) {
		return nil
	}
	if delta := changeBetween(log.Text, text); !isFirst && !delta.isEmpty() {
		log.Changes = append(log.Changes, textChange{At: now, Session: session, IsPatch: isPatch, textDelta: delta})
	}
	before := log.Text
	if isFirst {
		before, sent = text, text
	} else {
		log.Owners = log.ownersIn(textLines(text), lineOwner{session, now})
	}
	log.Text, log.UpdatedAt = text, updatedAt
	raw, err := json.Marshal(log)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(changesPath(id)), 0o755); err != nil {
		return err
	}
	return errors.Join(writeWhole(changesPath(id), raw), noteTurns(id, before, sent, text, lineOwner{session, now}))
}

// noteReads notes what a read showed, since an edit may be written from it; one that does not land costs that knowledge alone
func noteReads(read []ticket) {
	release, err := lockPulls()
	if err != nil {
		return
	}
	defer release()
	for _, t := range read {
		_ = noteText(t.ID, t.UpdatedAt, t.Description, "")
	}
}

// setterName is who a set is noted under: a shell with no session has a name too, or its own sets would read as somebody else's
func setterName() string { return cmp.Or(pullSession(), "no session") }

func isStampBefore(a, b string) bool {
	at, errA := time.Parse(time.RFC3339, a)
	last, errB := time.Parse(time.RFC3339, b)
	return errA == nil && errB == nil && at.Before(last)
}

// lacksOthers says the text drops a line of the pull's text that somebody else or a patch put there, or brings back one they took out
func (p pull) lacksOthers(text string) (bool, error) {
	log, err := readTextLog(p.ID)
	if err != nil {
		return false, err
	}
	edit, _, _ := deltaOf(*p.Base, text)
	return slices.ContainsFunc(log.Changes, func(c textChange) bool {
		return (c.Session != setterName() || c.IsPatch) && edit.undoes(c.textDelta)
	}), nil
}

// othersLinesDropped are the lines of the held body somebody else put there that the text leaves out; one the text moves or rewords is
// no drop, and one somebody else only moved was never theirs
func othersLinesDropped(id, held, text string) []string {
	log, err := readTextLog(id)
	if err != nil {
		return nil
	}
	was, now := textLines(held), textLines(text)
	owners := log.ownersIn(was, lineOwner{At: time.Now()})
	from := linesFrom(was, now)
	isMine := func(at int) bool { owner, isOwned := owners[at]; return !isOwned || owner.Session == setterName() }
	var lost, mine []string
	var theirs []bool
	for at, line := range was {
		if !slices.Contains(from, at) {
			lost, theirs = append(lost, line), append(theirs, !isMine(at))
		}
	}
	for at, line := range now {
		if from[at] < 0 {
			mine = append(mine, line)
		}
	}
	var dropped []string
	for i, isReworded := range rewordedLines(lost, mine, theirs) {
		if theirs[i] && !isReworded {
			dropped = append(dropped, lost[i])
		}
	}
	return dropped
}

// ownersIn says who put each line of a later text there, by its place in it: a line that stayed or moved keeps its owner, a new one is by's
func (log textLog) ownersIn(now []string, by lineOwner) map[int]lineOwner {
	owners := map[int]lineOwner{}
	for at, was := range linesFrom(textLines(log.Text), now) {
		if owner, isOwned := log.Owners[was]; was < 0 {
			owners[at] = by
		} else if isOwned && time.Since(owner.At) < pullKept {
			owners[at] = owner
		}
	}
	return owners
}

// linesFrom gives each line of now its place in was, -1 for a new one: the longest run both hold in order first, then a line that moved
func linesFrom(was, now []string) []int {
	from := longestRun(was, now)
	isUsed := make([]bool, len(was))
	for _, at := range from {
		if at >= 0 {
			isUsed[at] = true
		}
	}
	for at, line := range now {
		if from[at] >= 0 {
			continue
		}
		for i := range was {
			if !isUsed[i] && was[i] == line {
				from[at], isUsed[i] = i, true
				break
			}
		}
	}
	return from
}

// rewordedLines says of each lost line whether a gained one is its new wording. a gained line's words count once, so one line I add
// excuses one line like it, and two only when it holds the words of both; the closest goes first, and of two as close one of my own,
// for a name too many costs less than a peer's line gone with no word
func rewordedLines(lost, gained []string, theirs []bool) []bool {
	type pair struct{ lost, gained, shared, longer, theirs int }
	var pairs []pair
	for i, line := range lost {
		for j, added := range gained {
			if isRewordOf(added, line) {
				shared, inAdded, inLine := sharedWords(added, line)
				p := pair{i, j, shared, max(inAdded, inLine), 0}
				if theirs[i] {
					p.theirs = 1
				}
				pairs = append(pairs, p)
			}
		}
	}
	slices.SortStableFunc(pairs, func(a, b pair) int { return cmp.Or(b.shared*a.longer-a.shared*b.longer, a.theirs-b.theirs) })
	isReworded, left := make([]bool, len(lost)), make([][]string, len(gained))
	for j, added := range gained {
		left[j] = bareWords(added)
	}
	for _, p := range pairs {
		if isReworded[p.lost] {
			continue
		}
		words := bareWords(lost[p.lost])
		rest := without(left[p.gained], words)
		if shared := len(left[p.gained]) - len(rest); shared == len(words) || shared*2 > p.longer {
			isReworded[p.lost], left[p.gained] = true, rest
		}
	}
	return isReworded
}

// holdsChange says a text keeps all that made now of was
func holdsChange(text, was, now string) bool {
	edit, _, _ := deltaOf(now, text)
	return !edit.undoes(changeBetween(was, now))
}

func (d textDelta) isEmpty() bool { return len(d.Gained)+len(d.Lost) == 0 }

func (d textDelta) undoes(change textDelta) bool {
	return slices.ContainsFunc(d.Lost, func(line string) bool { return slices.Contains(change.Gained, line) }) ||
		slices.ContainsFunc(d.Gained, func(line string) bool {
			return slices.Contains(change.Lost, line) || slices.ContainsFunc(change.Cut, func(cut string) bool { return isReworded(line, cut) })
		})
}

// isReworded says a line holds at least half of the other's words, when it has enough of them to tell
func isReworded(line, of string) bool {
	shared, _, words := sharedWords(line, of)
	return words >= 4 && shared*2 >= words
}

// isRewordOf is the closer look: the line holds all of the other's words, or more than half of the longer one's, so two common words
// make no pair
func isRewordOf(line, of string) bool {
	shared, inLine, words := sharedWords(line, of)
	return words >= 4 && (shared == words || shared*2 > max(inLine, words))
}

// how many of a line's words the other holds, each once, and how many words the two have
func sharedWords(line, of string) (shared, inLine, inOf int) {
	held, words := bareWords(line), bareWords(of)
	return len(words) - len(without(words, held)), len(held), len(words)
}

// bareWords are a line's words: a bullet, a checkbox and a table's bars are none
func bareWords(line string) []string {
	return slices.DeleteFunc(strings.Fields(line), func(word string) bool {
		return !strings.ContainsFunc(word, func(c rune) bool { return unicode.IsLetter(c) || unicode.IsDigit(c) })
	})
}

// without is a list less the taken entries, each once
func without(list, taken []string) []string {
	left := slices.Clone(list)
	for _, entry := range taken {
		if at := slices.Index(left, entry); at >= 0 {
			left = slices.Delete(left, at, at+1)
		}
	}
	return left
}

// textLines are a text's lines without what linear rewrites on a save: escapes, links, list numbers, bullets, blank lines
func textLines(text string) []string {
	lines := nonBlank(cosmeticForm(text))
	for i, line := range lines {
		lines[i] = strings.TrimRight(line, " \t\r")
	}
	return lines
}

// changeBetween is a delta to hold an edit against. a moved line reads as the lines beside it moved just as well: then each line
// between the first change and the last counts
func changeBetween(was, now string) textDelta {
	d, a, b := deltaOf(was, now)
	if slices.ContainsFunc(d.Lost, func(line string) bool { return slices.Contains(d.Gained, line) }) {
		d.Gained, d.Lost = b, a
	}
	return d
}

// deltaOf is what it takes to make the text now of was, by the longest run of lines both hold in order; a and b are the lines of the
// two from the first change to the last
func deltaOf(was, now string) (d textDelta, a, b []string) {
	a, b = textLines(was), textLines(now)
	for len(a) > 0 && len(b) > 0 && a[0] == b[0] {
		a, b = a[1:], b[1:]
	}
	for len(a) > 0 && len(b) > 0 && a[len(a)-1] == b[len(b)-1] {
		a, b = a[:len(a)-1], b[:len(b)-1]
	}
	from := longestRun(a, b)
	for i, j := 0, 0; i < len(a) || j < len(b); {
		if j < len(b) && from[j] == i {
			i, j = i+1, j+1
			continue
		}
		fromA, fromB := i, j
		for j < len(b) && from[j] < 0 {
			j++
		}
		if i = len(a); j < len(b) {
			i = from[j]
		}
		d.Lost, d.Gained = append(d.Lost, a[fromA:i]...), append(d.Gained, b[fromB:j]...)
		if fromB == j {
			d.Cut = append(d.Cut, a[fromA:i]...)
		}
	}
	return d, a, b
}

// longestRun gives each line of b its place in a along the longest run both hold in order, -1 when it is not on it
func longestRun(a, b []string) []int {
	// shared[i][j] is the longest run a[i:] and b[j:] share
	shared := make([][]int32, len(a)+1)
	for i := range shared {
		shared[i] = make([]int32, len(b)+1)
	}
	for i, v := range slices.Backward(a) {
		for j := len(b) - 1; j >= 0; j-- {
			if shared[i][j] = max(shared[i+1][j], shared[i][j+1]); v == b[j] {
				shared[i][j] = shared[i+1][j+1] + 1
			}
		}
	}
	from := slices.Repeat([]int{-1}, len(b))
	for i, j := 0, 0; i < len(a) && j < len(b); {
		switch {
		case a[i] == b[j]:
			from[j] = i
			i, j = i+1, j+1
		case shared[i+1][j] >= shared[i][j+1]:
			i++
		default:
			j++
		}
	}
	return from
}
