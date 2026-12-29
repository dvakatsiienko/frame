package main

import (
	"cmp"
	"slices"
	"strconv"
	"strings"
	"time"
)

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
	Kind    turnKind `json:"kind"`
	His     string   `json:"his"`
	Written string   `json:"written"`
}

type seenLine struct {
	words string
	// a list item's number and what it is less its place in the list, so an item put in above renumbers nothing; "" for no item
	number, start string
	// the number goes on from the item above, or opens the list
	isInOrder bool
	// a blank line that says something stands above it
	isParted bool
}

func seenLines(text string) (seen []seenLine) {
	type list struct{ indent, place, start int }
	var open []list
	isParted := false
	for line := range strings.SplitSeq(tightLines(asSigned(text)), "\n") {
		words := strings.TrimRight(listNumber.ReplaceAllString(line, "${1}1${2} "), " \t\r")
		if words == "" {
			isParted = len(seen) > 0
			continue
		}
		at := seenLine{words: words, isParted: isParted, isInOrder: true}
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
			open = append(open, list{indent: indent, start: number})
		}
		at.start = strconv.Itoa(open[len(open)-1].start)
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
	a, b := seenLines(was), seenLines(now)
	from := linesFrom(lineWords(a), lineWords(b))
	turns = append(shapeTurns(a, b, from), turns...)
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
	for _, p := range pairLines(a, b, from, lost, gained, isKin) {
		take(turnReworded, []string{a[p[0]].words}, []string{b[p[1]].words})
		lost = slices.DeleteFunc(lost, func(i int) bool { return i == p[0] })
		gained = slices.DeleteFunc(gained, func(j int) bool { return j == p[1] })
	}
	for _, i := range lost {
		take(turnDeleted, []string{a[i].words}, nil)
	}
	for _, j := range gained {
		take(turnAdded, nil, []string{b[j].words})
	}
	return turns
}

// shapeTurns are the numbers and breaks that changed on lines whose words stayed
func shapeTurns(a, b []seenLine, from []int) (turns []textTurn) {
	last := [2]string{}
	for j, i := range from {
		if i < 0 {
			continue
		}
		line := b[j].words
		// one number moved moves the rest of its list with it: the first says it
		if moved := [2]string{a[i].start, b[j].start}; moved[0] != moved[1] && moved[0] != "" && moved[1] != "" && moved != last {
			turns, last = append(turns, textTurn{Kind: turnNumber, Was: []string{a[i].start, a[i].number}, Now: []string{b[j].start, b[j].number}, Line: line, isInOrder: b[j].isInOrder}), moved
		} else if moved[0] != "" && moved[0] == moved[1] {
			last = [2]string{}
		}
		if i > 0 && j > 0 && a[i-1].words == b[j-1].words && a[i].isParted != b[j].isParted {
			turns = append(turns, textTurn{Kind: turnBreak, Was: []string{breakName(a[i])}, Now: []string{breakName(b[j])}, Line: b[j-1].words + "\n" + line})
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
func (log textLog) turnsAfter(sent, now string, by lineOwner) []textTurn {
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
func (log textLog) turnedBack(held, text string) (turned []turnedLine) {
	turns := log.Turns
	if held != log.Text && log.UpdatedAt+log.Text != "" {
		// what came since x last looked is somebody's too
		turns = slices.Concat(turns, turnsBetween(log.Text, held, nil))
	}
	name := func(kind turnKind, his, written string) {
		if line := (turnedLine{kind, his, written}); !slices.Contains(turned, line) {
			turned = append(turned, line)
		}
	}
	for _, mine := range turnsBetween(held, text, func(lost, gained string) bool {
		return slices.ContainsFunc(olderOf(turns, lost), func(step wordStep) bool { return step.was == gained })
	}) {
		switch mine.Kind {
		case turnNumber, turnBreak:
			if turnsShapeBack(turns, mine) && mine.Kind == turnNumber {
				_, words, _ := strings.Cut(mine.Line, " ")
				name(mine.Kind, mine.Was[1]+". "+words, mine.Now[1]+". "+words)
			} else if turnsShapeBack(turns, mine) {
				above, below, _ := strings.Cut(mine.Line, "\n")
				name(mine.Kind, above+mine.Was[0]+below, above+mine.Now[0]+below)
			}
		case turnSplit:
			if slices.ContainsFunc(turns, func(t textTurn) bool {
				return t.isTheirs() && t.Kind == turnSplit && slices.Equal(t.Was, mine.Now) && slices.Equal(t.Now, mine.Was)
			}) {
				name(turnSplit, strings.Join(mine.Was, "\n\n"), strings.Join(mine.Now, "\n\n"))
			}
		case turnReworded:
			his := ""
			for _, step := range olderOf(turns, mine.Was[0]) {
				if !step.isTheirs {
					continue
				}
				if his = cmp.Or(his, step.now); step.isUndoneBy(mine.Was[0], mine.Now[0]) {
					name(turnReworded, his, mine.Now[0])
					break
				}
			}
		case turnAdded:
			if deletedByOthers(turns, mine.Now[0]) {
				name(turnDeleted, "", mine.Now[0])
			}
		}
	}
	return turned
}

func (t textTurn) isTheirs() bool { return t.Session != setterName() }

// wordStep is one rewording on a line's way to what it is now
type wordStep struct {
	was, now string
	isTheirs bool
}

// olderOf walks a line back through its rewordings, the newest first
func olderOf(turns []textTurn, line string) (steps []wordStep) {
	for _, t := range slices.Backward(turns) {
		if t.Kind == turnReworded && t.Now[0] == line {
			steps, line = append(steps, wordStep{t.Was[0], t.Now[0], t.isTheirs()}), t.Was[0]
		}
	}
	return steps
}

// isUndoneBy says the line written over held brings back a word the step took out, beside a word it stood by, the one put in its place gone;
// or that very line, while something of the step still stood
func (step wordStep) isUndoneBy(held, written string) bool {
	h, w := wordCount(held), wordCount(written)
	stands := false
	for _, hunk := range wordHunks(step.was, step.now) {
		isBack := slices.ContainsFunc(hunk.out, func(at placedWord) bool { return w[at.word] > h[at.word] && at.isNewIn(written, held) })
		isGone := slices.ContainsFunc(hunk.in, func(at placedWord) bool {
			return !at.standsIn(held) && !at.standsIn(written) || at.isNewIn(held, written)
		})
		if isBack && isGone {
			return true
		}
		stands = stands || isBack || slices.ContainsFunc(hunk.in, func(at placedWord) bool { return at.isNewIn(held, written) })
	}
	return step.was == written && (stands || held == step.now)
}

// placedWord is a word with the ones beside it: a long line written anew holds and drops many a word by chance
type placedWord struct{ before, word, after string }

func placedWords(line string) []placedWord {
	words := bareWords(line)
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
	for _, word := range bareWords(line) {
		count[word]++
	}
	return count
}

type wordHunk struct{ out, in []placedWord }

// wordHunks are the runs of words that went and what came in their place
func wordHunks(was, now string) (hunks []wordHunk) {
	from := longestRun(bareWords(was), bareWords(now))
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

// turnsShapeBack walks a line's number or break back to the value written, past a change of somebody else's
func turnsShapeBack(turns []textTurn, mine textTurn) bool {
	value, isTheirs := mine.Was[0], false
	for _, t := range slices.Backward(turns) {
		if t.Kind != mine.Kind || t.Line != mine.Line || t.Now[0] != value {
			continue
		}
		if value, isTheirs = t.Was[0], isTheirs || t.isTheirs(); isTheirs && value == mine.Now[0] {
			return true
		}
	}
	return false
}

// deletedByOthers says the newest word on that line, in any of its wordings, is somebody else's cut
func deletedByOthers(turns []textTurn, line string) bool {
	isIt := func(words string) bool { return words == line || isRewordOf(line, words) }
	for at, t := range slices.Backward(turns) {
		switch {
		case (t.Kind == turnAdded || t.Kind == turnReworded) && isIt(t.Now[0]):
			return false
		case t.Kind == turnDeleted && (isIt(t.Was[0]) || slices.ContainsFunc(olderOf(turns[:at], t.Was[0]), func(step wordStep) bool { return step.was == line })):
			return t.isTheirs()
		}
	}
	return false
}
