package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// the changes to a ticket's text, in `linear/turns/<id>.json`, apart from the text log: a lane tree's older x writes that one anew
// without the fields it does not know. the text stands here too, so what such an x noted meanwhile is still seen as a change
type turnLog struct {
	Text  string     `json:"text"`
	Turns []textTurn `json:"turns,omitempty"`
	// why the changes before these are lost, till a write has said so
	Unread string `json:"unread,omitempty"`
}

func turnsPath(id string) string { return filepath.Join(stateDir(), "linear", "turns", id+".json") }

// readTurnLog gives nil for a ticket with none yet
func readTurnLog(id string) (*turnLog, error) {
	raw, err := os.ReadFile(turnsPath(id))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	var log turnLog
	if err == nil {
		err = json.Unmarshal(raw, &log)
	}
	if err != nil {
		return nil, errors.New(turnsPath(id) + " does not read: " + err.Error())
	}
	return &log, nil
}

// noteTurns keeps what made now of before, the text the text log held; one that does not read starts anew and says so to the next write
func noteTurns(id, before, sent, now string, by lineOwner) error {
	log, unread := readTurnLog(id)
	if log == nil {
		log = &turnLog{Text: before}
	}
	if by.Session != "" {
		log.Unread = ""
	} else if unread != nil {
		log.Unread = unread.Error()
	}
	if before != log.Text {
		log.Turns, log.Text = log.turnsAfter(before, before, lineOwner{At: by.At}), before
	}
	log.Turns, log.Text = log.turnsAfter(sent, now, by), now
	raw, err := json.Marshal(log)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(turnsPath(id)), 0o755); err != nil {
		return err
	}
	return writeWhole(turnsPath(id), raw)
}

// a change between two texts x saw, line by line, kept so a later write that turns it back can name it. the words of a line are read as
// textLines does; what that folds and a person can still change on purpose, a list's number and a paragraph's break, stands beside them
type textTurn struct {
	At time.Time `json:"at"`
	// as textChange's
	Session string   `json:"session,omitempty"`
	Kind    turnKind `json:"kind"`
	Was     []string `json:"was,omitempty"`
	Now     []string `json:"now,omitempty"`
	// the line a list number or a break belongs to, a break's with the line above it
	Line string `json:"line,omitempty"`
	// a number that goes on from the item above, as linear numbers a list at its own save
	isInOrder bool
	// the list it stands in, and that an item above it there moved the same way
	list    int
	isAlong bool
	// Line as it was before
	lineWas string
	// a reworded list item's new line as it stands
	Raw string `json:"raw,omitempty"`
}

type turnKind string

const (
	turnReworded turnKind = "reworded"
	turnDeleted  turnKind = "deleted"
	turnAdded    turnKind = "added"
	// one line that became several, or several one, its words as they were
	turnSplit  turnKind = "split"
	turnNumber turnKind = "number"
	turnBreak  turnKind = "break"
)

// turnedLine is a change of somebody else's a write turned back
type turnedLine struct {
	Kind turnKind `json:"kind"`
	// a session has no name anybody knows it by, and after a /clear it may be the writer's own older one
	By string `json:"by"`
	// none for a line they deleted
	His     string `json:"his,omitempty"`
	Written string `json:"written"`
}

type seenLine struct {
	words string
	// the line as it stands, for a reader
	raw string
	// a list item's number and what it is less its place in the list, so an item put in above renumbers nothing; "" for no item
	number, start string
	// one for each list of the text
	list int
	// the number goes on from the item above, or opens the list
	isInOrder bool
	// a blank line that says something stands above it
	isParted bool
}

func seenLines(text string) (seen []seenLine) {
	type list struct{ id, indent, place, start int }
	var open []list
	lists := 0
	isParted := false
	for line := range strings.SplitSeq(tightLines(asSigned(text)), "\n") {
		words := strings.TrimRight(listNumber.ReplaceAllString(line, "${1}1${2} "), " \t\r")
		if words == "" {
			isParted = len(seen) > 0
			continue
		}
		at := seenLine{words: words, raw: strings.TrimSpace(line), isParted: isParted, isInOrder: true}
		isParted = false
		indent := len(line) - len(strings.TrimLeft(line, " \t"))
		open = slices.DeleteFunc(open, func(l list) bool { return l.indent > indent })
		m := listNumber.FindString(line)
		if m == "" {
			// a line of its own ends the list, an item's further lines stand deeper than it
			open = slices.DeleteFunc(open, func(l list) bool { return l.indent == indent })
			seen = append(seen, at)
			continue
		}
		at.number = strings.TrimSpace(strings.TrimRight(strings.TrimSpace(m), ".)"))
		number, _ := strconv.Atoi(at.number)
		if i := len(open) - 1; i >= 0 && open[i].indent == indent {
			open[i].place++
			at.isInOrder = number-open[i].place == open[i].start
			open[i].start = number - open[i].place
		} else {
			lists++
			open = append(open, list{id: lists, indent: indent, start: number})
		}
		at.start, at.list = strconv.Itoa(open[len(open)-1].start), open[len(open)-1].id
		seen = append(seen, at)
	}
	return seen
}

func lineWords(seen []seenLine) []string {
	words := make([]string, len(seen))
	for i, line := range seen {
		words[i] = line.words
	}
	return words
}

// turnsBetween is what makes the text now of was. isKin says a new line is known to be an older wording of a lost one, nil for none
func turnsBetween(was, now string, isKin func(lost, gained string) bool) (turns []textTurn) {
	if was == now {
		return nil
	}
	a, b := seenLines(was), seenLines(now)
	from := linesFrom(lineWords(a), lineWords(b))
	var lost, gained []int
	for i := range a {
		if !slices.Contains(from, i) {
			lost = append(lost, i)
		}
	}
	for j := range b {
		if from[j] < 0 {
			gained = append(gained, j)
		}
	}
	take := func(kind turnKind, was, now []string) {
		turns = append(turns, textTurn{Kind: kind, Was: was, Now: now})
	}
	lost, gained = splitLines(lineWords(a), lineWords(b), lost, gained, func(one string, many []string) { take(turnSplit, []string{one}, many) })
	gained, lost = splitLines(lineWords(b), lineWords(a), gained, lost, func(one string, many []string) { take(turnSplit, many, []string{one}) })
	stayed := slices.Clone(from)
	for _, p := range pairLines(a, b, from, lost, gained, isKin) {
		reworded := textTurn{Kind: turnReworded, Was: []string{a[p[0]].words}, Now: []string{b[p[1]].words}}
		if line := b[p[1]]; line.raw != line.words {
			reworded.Raw = line.raw
		}
		turns, stayed[p[1]] = append(turns, reworded), p[0]
		lost = slices.DeleteFunc(lost, func(i int) bool { return i == p[0] })
		gained = slices.DeleteFunc(gained, func(j int) bool { return j == p[1] })
	}
	for _, i := range lost {
		take(turnDeleted, []string{a[i].words}, nil)
	}
	for _, j := range gained {
		take(turnAdded, nil, []string{b[j].words})
	}
	// behind the rewordings: a walk back meets a line's new number under its new words
	return append(turns, shapeTurns(a, b, stayed)...)
}

// shapeTurns are the numbers and breaks that changed on lines that stayed, their words as they were or not
func shapeTurns(a, b []seenLine, from []int) (turns []textTurn) {
	last := map[int][2]string{}
	for j, i := range from {
		if i < 0 {
			continue
		}
		// a paragraph put into a list starts it anew below, its printed numbers as they were
		if moved, list := [2]string{a[i].start, b[j].start}, b[j].list; moved[0] != "" && moved[1] != "" {
			if moved[0] == moved[1] || a[i].number == b[j].number {
				delete(last, list)
			} else {
				turns = append(turns, textTurn{Kind: turnNumber, Was: []string{a[i].start, a[i].raw}, Now: []string{b[j].start, b[j].raw}, Line: b[j].words, lineWas: a[i].words, isInOrder: b[j].isInOrder, list: list, isAlong: moved == last[list]})
				last[list] = moved
			}
		}
		if i > 0 && j > 0 && from[j-1] == i-1 && a[i].isParted != b[j].isParted {
			turns = append(turns, textTurn{Kind: turnBreak, Was: []string{breakName(a[i])}, Now: []string{breakName(b[j])}, Line: b[j-1].words + "\n" + b[j].words, lineWas: a[i-1].words + "\n" + a[i].words})
		}
	}
	return turns
}

func breakName(line seenLine) string {
	if line.isParted {
		return "\n\n"
	}
	return "\n"
}

// splitLines finds the lost lines whose words stand whole in a run of gained ones, and takes both out of the lists
func splitLines(was, now []string, lost, gained []int, take func(one string, many []string)) (lostLeft, gainedLeft []int) {
	for _, i := range lost {
		words := strings.Fields(was[i])
		isSplit := false
		for first := 0; first < len(gained) && !isSplit; first++ {
			var run []string
			for last := first; last < len(gained) && gained[last]-gained[first] == last-first && len(run) < len(words); last++ {
				run = append(run, strings.Fields(now[gained[last]])...)
				if last > first && slices.Equal(run, words) {
					many := make([]string, 0, last-first+1)
					for _, j := range gained[first : last+1] {
						many = append(many, now[j])
					}
					take(was[i], many)
					gained, isSplit = slices.Delete(slices.Clone(gained), first, last+1), true
					break
				}
			}
		}
		if !isSplit {
			lostLeft = append(lostLeft, i)
		}
	}
	return lostLeft, gained
}

// pairLines gives each lost line its new wording: one known as such, then the closest, then the only new line where the only lost one stood
func pairLines(a, b []seenLine, from, lost, gained []int, isKin func(lost, gained string) bool) (pairs [][2]int) {
	type pair struct{ lost, gained, rank, shared, longer int }
	var near []pair
	for _, i := range lost {
		for _, j := range gained {
			shared, inNow, inWas := sharedWords(b[j].words, a[i].words)
			p := pair{i, j, 1, shared, max(inNow, inWas, 1)}
			switch {
			case isKin != nil && isKin(a[i].words, b[j].words):
				p.rank = 0
			case !isRewordOf(b[j].words, a[i].words):
				if p.rank = 2; shared == 0 || !isAloneBetween(from, lost, i, j) {
					continue
				}
			}
			near = append(near, p)
		}
	}
	slices.SortStableFunc(near, func(p, q pair) int { return cmp.Or(p.rank-q.rank, q.shared*p.longer-p.shared*q.longer) })
	for _, p := range near {
		if !slices.ContainsFunc(pairs, func(done [2]int) bool { return done[0] == p.lost || done[1] == p.gained }) {
			pairs = append(pairs, [2]int{p.lost, p.gained})
		}
	}
	return pairs
}

// isAloneBetween says one line went and one came at that very place, the lines on both sides as they were
func isAloneBetween(from, lost []int, i, j int) bool {
	above, below := -1, -1
	if j > 0 {
		above = from[j-1]
	}
	if j+1 < len(from) {
		below = from[j+1]
	}
	isAbove := j == 0 && i == 0 || above >= 0 && above == i-1
	isBelow := j+1 == len(from) && !slices.Contains(lost, i+1) || below >= 0 && below == i+1
	return isAbove && isBelow
}

// turnsAfter are the turns up to the text now, in the hands of by. a write goes in as it was sent: what linear's own save made of it, a
// list numbered in order or a blank line, is nobody's change, and anything else that read showed is somebody else's
func (log turnLog) turnsAfter(sent, now string, by lineOwner) []textTurn {
	turns := slices.DeleteFunc(slices.Clone(log.Turns), func(t textTurn) bool { return by.At.Sub(t.At) >= pullKept })
	add := func(made []textTurn, session string) {
		for _, t := range made {
			t.At, t.Session = by.At, session
			turns = append(turns, t)
		}
	}
	add(turnsBetween(log.Text, sent, nil), by.Session)
	add(slices.DeleteFunc(turnsBetween(sent, now, nil), func(t textTurn) bool { return t.Kind == turnBreak || t.Kind == turnNumber && t.isInOrder }), "")
	return turns
}

// turnedBack are the changes somebody else made that the text sent takes back, each named by its newest turn
func (log turnLog) turnedBack(held, text string) (turned []turnedLine) {
	// what came since x last looked is somebody's too
	turns := slices.Concat(log.Turns, turnsBetween(log.Text, held, nil))
	a, b := seenLines(held), seenLines(text)
	rawOf := func(seen []seenLine, words string) string {
		if at := slices.IndexFunc(seen, func(line seenLine) bool { return line.words == words }); at >= 0 {
			return seen[at].raw
		}
		return words
	}
	name := func(their textTurn, kind turnKind, his, written string) {
		by := "somebody"
		if their.Session != "" {
			by = "another session"
		}
		if line := (turnedLine{kind, by, his, written}); !slices.Contains(turned, line) {
			turned = append(turned, line)
		}
	}
	older := map[string][]textTurn{}
	made := turnsBetween(held, text, func(lost, gained string) bool {
		if _, isWalked := older[lost]; !isWalked {
			older[lost] = olderOf(turns, lost)
		}
		return slices.ContainsFunc(older[lost], func(step textTurn) bool { return step.Was[0] == gained })
	})
	isListNamed := map[int]bool{}
	for _, mine := range made {
		switch mine.Kind {
		case turnNumber:
			isListNamed[mine.list] = isListNamed[mine.list] && mine.isAlong
			// one number moved moves the rest of its list with it: the first says it
			if their := shapeTurnedBack(turns, mine); their != nil && !isListNamed[mine.list] {
				name(*their, turnNumber, mine.Was[1], mine.Now[1])
				isListNamed[mine.list] = true
			}
		case turnBreak:
			if their := shapeTurnedBack(turns, mine); their != nil {
				above, below, _ := strings.Cut(mine.lineWas, "\n")
				aboveNow, belowNow, _ := strings.Cut(mine.Line, "\n")
				name(*their, turnBreak, rawOf(a, above)+mine.Was[0]+rawOf(a, below), rawOf(b, aboveNow)+mine.Now[0]+rawOf(b, belowNow))
			}
		case turnReworded:
			steps := olderOf(turns, mine.Was[0])
			at := slices.IndexFunc(steps, func(step textTurn) bool { return step.isTheirs() && step.isUndoneBy(mine.Was[0], mine.Now[0]) })
			if at >= 0 {
				// the newest words of the one whose change went back
				newest := steps[slices.IndexFunc(steps, func(step textTurn) bool { return step.Session == steps[at].Session })]
				his := rawOf(a, newest.Now[0])
				if his == newest.Now[0] {
					his = cmp.Or(newest.Raw, his)
				}
				name(newest, turnReworded, his, rawOf(b, mine.Now[0]))
				continue
			}
			// a line they deleted, put where one like it stood
			their := deletedByOthers(turns, mine.Now[0], isSame)
			if their == nil {
				their = deletedByOthers(turns, mine.Now[0], isNearlySame)
				if their != nil && !isNearer(mine.Now[0], their.Was[0], mine.Was[0]) {
					their = nil
				}
			}
			if their != nil {
				name(*their, turnDeleted, "", rawOf(b, mine.Now[0]))
			}
		case turnAdded:
			their := deletedByOthers(turns, mine.Now[0], isSame)
			if their == nil {
				their = deletedByOthers(turns, mine.Now[0], isNearlySame)
			}
			if their != nil {
				name(*their, turnDeleted, "", rawOf(b, mine.Now[0]))
			}
		}
	}
	lost, gained := newIn(a, b), newIn(b, a)
	for at, t := range slices.Backward(turns) {
		if t.Kind != turnSplit || !t.isTheirs() || slices.ContainsFunc(turns[at+1:], func(later textTurn) bool { return later.Kind == turnSplit && slices.Equal(later.Now, t.Now) }) {
			continue
		}
		// the parts as they stand now, reworded since or not
		parts := slices.Clone(t.Now)
		for _, later := range turns[at+1:] {
			if later.Kind != turnReworded {
				continue
			}
			if i := slices.Index(parts, later.Was[0]); i >= 0 {
				parts[i] = later.Now[0]
			}
		}
		if written := t.splitUndoneBy(parts, lost, gained); len(written) > 0 {
			his := make([]string, len(parts))
			for i, line := range parts {
				his[i] = rawOf(a, line)
			}
			for i, line := range written {
				written[i] = rawOf(b, line)
			}
			name(t, turnSplit, strings.Join(his, "\n\n"), strings.Join(written, "\n\n"))
		}
	}
	return turned
}

// newIn are the lines of one text the other lacks
func newIn(seen, other []seenLine) []string {
	return without(lineWords(seen), lineWords(other))
}

// splitUndoneBy gives the new lines that join again what the turn split, or split what it joined, a word of them changed or not
func (t textTurn) splitUndoneBy(parts, lost, gained []string) []string {
	if len(without(parts, lost)) > 0 {
		return nil
	}
	if len(t.Was) == 1 {
		for _, line := range gained {
			if holdsMostOfEach(line, t.Now) || holdsMostOfEach(line, parts) {
				return []string{line}
			}
		}
		return nil
	}
	for first := 0; first+len(t.Was) <= len(gained); first++ {
		run := slices.Clone(gained[first : first+len(t.Was)])
		isEach := true
		for i, line := range run {
			isEach = isEach && holdsMostOfEach(line, t.Was[i:i+1]) && !holdsMostOfEach(line, t.Was)
		}
		if isEach {
			return run
		}
	}
	return nil
}

// holdsMostOfEach says a line holds more than half of each part's words, a word of it counted once
func holdsMostOfEach(line string, parts []string) bool {
	left := unmarkedWords(line)
	for _, part := range parts {
		words := unmarkedWords(part)
		rest := without(left, words)
		if (len(left)-len(rest))*2 <= len(words) {
			return false
		}
		left = rest
	}
	return true
}

func (t textTurn) isTheirs() bool { return t.Session != setterName() }

// olderOf are the rewordings on a line's way to what it is now, the newest first; of two lines that became one, both ways
func olderOf(turns []textTurn, line string) (steps []textTurn) {
	lines := map[string]bool{line: true}
	for _, t := range slices.Backward(turns) {
		if t.Kind == turnReworded && lines[t.Now[0]] {
			steps, lines[t.Was[0]] = append(steps, t), true
		}
	}
	return steps
}

// isUndoneBy says the line written over held brings back a word the rewording took out while the one put in its place is gone; or
// that very line, while something of the rewording still stood. a word that stands elsewhere in the line, or a short one, a long
// line written anew holds and drops by chance: it counts beside a word it stood by alone, and so does one with nothing put in its place
func (t textTurn) isUndoneBy(held, written string) bool {
	was, now := t.Was[0], t.Now[0]
	h, w := wordCount(held), wordCount(written)
	stands := false
	for _, hunk := range wordHunks(was, now) {
		isBack := slices.ContainsFunc(hunk.out, func(at placedWord) bool {
			return w[at.word] > h[at.word] && (at.isNewIn(written, held) || len(hunk.in) > 0 && h[at.word] == 0 && at.isTelling())
		})
		isGone := len(hunk.in) == 0 || slices.ContainsFunc(hunk.in, func(at placedWord) bool {
			return w[at.word] == 0 && at.isTelling() || !at.standsIn(held) && !at.standsIn(written) || at.isNewIn(held, written)
		})
		if isBack && isGone {
			return true
		}
		stands = stands || isBack || slices.ContainsFunc(hunk.in, func(at placedWord) bool { return at.isNewIn(held, written) })
	}
	return was == written && (stands || held == now)
}

// placedWord is a word with the ones beside it: a long line written anew holds and drops many a word by chance
type placedWord struct{ before, word, after string }

// isTelling says the word is long enough to mean something by itself
func (at placedWord) isTelling() bool { return len([]rune(at.word)) > 3 }

var lineBox = regexp.MustCompile(`^\s*(?:[*+-]|\d+[.)])\s+\[([ xX])\]\s`)

// unmarkedWords are a line's words less the marks around them, «Monday,» and «**Monday**» the same; a checkbox is one, ticked or not
func unmarkedWords(line string) []string {
	words := bareWords(line)
	for i, word := range words {
		words[i] = strings.TrimFunc(word, func(c rune) bool { return !unicode.IsLetter(c) && !unicode.IsDigit(c) })
	}
	if box := lineBox.FindStringSubmatch(line); box != nil && box[1] == " " {
		words = append([]string{"☐"}, words...)
	}
	return words
}

func placedWords(line string) []placedWord {
	words := unmarkedWords(line)
	placed := make([]placedWord, len(words))
	for i, word := range words {
		placed[i].word = word
		if i > 0 {
			placed[i].before = words[i-1]
		}
		if i+1 < len(words) {
			placed[i].after = words[i+1]
		}
	}
	return placed
}

// beside counts where the word stands in a line by either of its neighbours
func (at placedWord) beside(line string) (count int) {
	for _, p := range placedWords(line) {
		if p.word == at.word && (p.before == at.before || p.after == at.after) {
			count++
		}
	}
	return count
}

func (at placedWord) standsIn(line string) bool { return at.beside(line) > 0 }

func (at placedWord) isNewIn(line, other string) bool { return at.beside(line) > at.beside(other) }

func wordCount(line string) map[string]int {
	count := map[string]int{}
	for _, word := range unmarkedWords(line) {
		count[word]++
	}
	return count
}

type wordHunk struct{ out, in []placedWord }

// wordHunks are the runs of words that went and what came in their place
func wordHunks(was, now string) (hunks []wordHunk) {
	from := longestRun(unmarkedWords(was), unmarkedWords(now))
	a, b := placedWords(was), placedWords(now)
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
		hunks = append(hunks, wordHunk{a[fromA:i], b[fromB:j]})
	}
	return hunks
}

// shapeTurnedBack walks a line's number or break back to the value written, and gives somebody else's newest change on that way. a
// number is the same when its place in the list or its print is: a paragraph put above moves the one alone
func shapeTurnedBack(turns []textTurn, mine textTurn) (their *textTurn) {
	isSameValue := func(a, b []string) bool {
		return a[0] == b[0] || mine.Kind == turnNumber && listNumber.FindString(a[1]) == listNumber.FindString(b[1])
	}
	value, lines := mine.Was, strings.Split(mine.lineWas, "\n")
	for _, t := range slices.Backward(turns) {
		if t.Kind == turnReworded {
			if i := slices.Index(lines, t.Now[0]); i >= 0 {
				lines[i] = t.Was[0]
			}
		}
		if t.Kind != mine.Kind || t.Line != strings.Join(lines, "\n") || !isSameValue(t.Now, value) {
			continue
		}
		if value = t.Was; their == nil && t.isTheirs() {
			their = &t
		}
		if their != nil && isSameValue(value, mine.Now) {
			return their
		}
	}
	return nil
}

func isSame(line, other string) bool { return line == other }

// isNearlySame says two lines share two thirds of the longer one's words: a new line about the same thing shares fewer, and one that
// names another thing by its id, FRM-12 against FRM-15, is a new one
func isNearlySame(line, other string) bool {
	shared, inLine, words := sharedWords(line, other)
	if words < 4 || shared*3 < max(inLine, words)*2 {
		return false
	}
	a, b := unmarkedWords(line), unmarkedWords(other)
	return !slices.ContainsFunc(without(b, a), isID) || !slices.ContainsFunc(without(a, b), isID)
}

func isID(word string) bool {
	return strings.ContainsFunc(word, unicode.IsLetter) && strings.ContainsFunc(word, unicode.IsDigit)
}

// isNearer says a line shares more words with one than with the other
func isNearer(line, one, other string) bool {
	near, _, _ := sharedWords(line, one)
	far, _, _ := sharedWords(line, other)
	return near > far
}

// deletedByOthers gives the cut of a line, in any of its wordings, when that is the newest word on it and somebody else's
func deletedByOthers(turns []textTurn, line string, isIt func(line, other string) bool) (cut *textTurn) {
	// a rule or a fence says nothing of its own: any two are the same
	if len(bareWords(line)) == 0 {
		return nil
	}
	wordings := map[string]bool{line: true}
	for i, t := range turns {
		if t.Kind == turnReworded && wordings[t.Was[0]] {
			wordings[t.Now[0]] = true
		}
		switch {
		case t.Kind == turnDeleted && (wordings[t.Was[0]] || isIt(line, t.Was[0])):
			cut = &turns[i]
		case cut != nil && (t.Kind == turnAdded || t.Kind == turnReworded) && isIt(line, t.Now[0]):
			cut = nil
		}
	}
	if cut != nil && !cut.isTheirs() {
		return nil
	}
	return cut
}
