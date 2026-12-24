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
)

// what became of a ticket's text, in `linear/changes/<id>.json`: linear's text as x last saw it, and each change between two texts x
// saw, kept for pullKept. an edit that lacks what a change of somebody else brought was made from an older text, whatever became of
// the file or the session it was written in
type textLog struct {
	Text      string       `json:"text"`
	UpdatedAt string       `json:"updatedAt"`
	Changes   []textChange `json:"changes,omitempty"`
}

type textChange struct {
	At time.Time `json:"at"`
	// the setterName whose set made it, "" for a change x only found
	Session string `json:"session,omitempty"`
	// each line that is new under its heading, as linePlaces reads them: it tells two copies of a line apart
	Places []string `json:"places,omitempty"`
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
		log.Changes = append(log.Changes, textChange{At: now, Session: session, Places: placesGained(log.Text, text), textDelta: delta})
	}
	log.Text, log.UpdatedAt = text, updatedAt
	raw, err := json.Marshal(log)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(changesPath(id)), 0o755); err != nil {
		return err
	}
	return writeWhole(changesPath(id), raw)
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

// lacksOthers says the text drops a line of the pull's text that somebody else put there, or brings back one somebody else took out
func (p pull) lacksOthers(text string) (bool, error) {
	log, err := readTextLog(p.ID)
	if err != nil {
		return false, err
	}
	edit, _, _ := deltaOf(*p.Base, text)
	return slices.ContainsFunc(log.Changes, func(c textChange) bool {
		return c.Session != setterName() && edit.undoes(c.textDelta)
	}), nil
}

// othersLinesDropped are the lines of the held body somebody else put there that the text leaves out; one the text moves or rewords is
// no drop, and one somebody else only moved was never theirs
func othersLinesDropped(id, held, text string) []string {
	log, err := readTextLog(id)
	if err != nil {
		return nil
	}
	edit, _, _ := deltaOf(held, text)
	var dropped []string
	kept, was := textLines(text), textLines(held)
	places := linePlaces(held)
	placesLost := without(places, linePlaces(text))
	isReworded := rewordedLines(edit, func(line string) bool { return othersCopies(log.Changes, countOf(was, line), line) == 0 })
	for i, line := range edit.Lost {
		others, named := othersCopies(log.Changes, countOf(was, line), line), countOf(dropped, line)
		isTheirs := countOf(kept, line)+named < others || countOf(kept, line) < countOf(was, line) && lostTheirPlace(log.Changes, places, placesLost, line)
		if isTheirs && named < others && !isReworded[i] {
			dropped = append(dropped, line)
		}
	}
	return dropped
}

// rewordedLines says of each lost line whether a gained one is its new wording. a gained line's words count once, so one line I add
// excuses one line like it, and two only when it holds the words of both; the closest goes first, and of two as close one of my own,
// for a name too many costs less than a peer's line gone with no word
func rewordedLines(edit textDelta, isMine func(line string) bool) []bool {
	type pair struct{ lost, gained, shared, longer, mine int }
	var pairs []pair
	for i, line := range edit.Lost {
		for j, gained := range edit.Gained {
			if isRewordOf(gained, line) {
				shared, inGained, inLine := sharedWords(gained, line)
				p := pair{i, j, shared, max(inGained, inLine), 1}
				if isMine(line) {
					p.mine = 0
				}
				pairs = append(pairs, p)
			}
		}
	}
	slices.SortStableFunc(pairs, func(a, b pair) int { return cmp.Or(b.shared*a.longer-a.shared*b.longer, a.mine-b.mine) })
	isReworded, left := make([]bool, len(edit.Lost)), make([][]string, len(edit.Gained))
	for j, gained := range edit.Gained {
		left[j] = bareWords(gained)
	}
	for _, p := range pairs {
		if isReworded[p.lost] {
			continue
		}
		words := bareWords(edit.Lost[p.lost])
		rest := without(left[p.gained], words)
		if shared := len(left[p.gained]) - len(rest); shared == len(words) || shared*2 > p.longer {
			isReworded[p.lost], left[p.gained] = true, rest
		}
	}
	return isReworded
}

// linePlaces are a text's lines, each with the heading it stands under
func linePlaces(text string) []string {
	heading, places := "", textLines(text)
	for i, line := range places {
		if strings.HasPrefix(line, "#") {
			heading = line
		}
		places[i] = heading + "\n" + line
	}
	return places
}

func placesGained(was, now string) []string { return without(linePlaces(now), linePlaces(was)) }

// lostTheirPlace says a copy of the line is gone from under a heading where every copy was somebody else's; beside one of mine there
// nothing tells the two apart, and the count alone decides
func lostTheirPlace(changes []textChange, held, lost []string, line string) bool {
	return slices.ContainsFunc(lost, func(place string) bool {
		if _, placed, _ := strings.Cut(place, "\n"); placed != line {
			return false
		}
		theirs := 0
		for _, c := range changes {
			if c.Session != setterName() {
				theirs += countOf(c.Places, place)
			}
		}
		return theirs >= countOf(held, place)
	})
}

// how many of the held copies of a line stand by somebody else's hand; a side takes out its own copies first
func othersCopies(changes []textChange, held int, line string) (others int) {
	own := held
	for _, c := range changes {
		own -= countOf(c.Gained, line) - countOf(c.Lost, line)
	}
	own = max(0, own)
	for _, c := range changes {
		mine, theirs := &own, &others
		if c.Session != setterName() {
			mine, theirs = theirs, mine
		}
		*mine += countOf(c.Gained, line) - countOf(c.Lost, line)
		if *mine < 0 {
			*theirs, *mine = max(0, *theirs+*mine), 0
		}
	}
	return others
}

func countOf(lines []string, line string) (n int) {
	for _, l := range lines {
		if l == line {
			n++
		}
	}
	return n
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

func bareWords(line string) []string { return strings.Fields(strings.TrimLeft(line, "*# \t")) }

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
		bare := strings.TrimLeft(line, " \t")
		if strings.HasPrefix(bare, "- ") || strings.HasPrefix(bare, "+ ") {
			line = line[:len(line)-len(bare)] + "*" + bare[1:]
		}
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
	for i, j := 0, 0; i < len(a) || j < len(b); {
		if i < len(a) && j < len(b) && a[i] == b[j] {
			i, j = i+1, j+1
			continue
		}
		fromA, fromB := i, j
		for (i < len(a) || j < len(b)) && (i == len(a) || j == len(b) || a[i] != b[j]) {
			if j == len(b) || i < len(a) && shared[i+1][j] >= shared[i][j+1] {
				i++
			} else {
				j++
			}
		}
		d.Lost, d.Gained = append(d.Lost, a[fromA:i]...), append(d.Gained, b[fromB:j]...)
		if fromB == j {
			d.Cut = append(d.Cut, a[fromA:i]...)
		}
	}
	return d, a, b
}
