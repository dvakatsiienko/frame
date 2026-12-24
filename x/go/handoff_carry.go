package main

import (
	"errors"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"
)

// how dima's lines outlive a thread's refreshes: each line stands in two of its handoffs, the one after he said it and the next. the
// mark keeps them whole, so no handoff's text is read for them while a mark names it

var (
	// x's own rows among his lines: his all open with a day
	wholeInFile = regexp.MustCompile(`^- all \d+ of them stand whole in (.+)$`)
	cutByX      = regexp.MustCompile(` \[…\] [\s\S]* \(cut, \d+ characters\)$`)
)

const notReadRow = "- not read: "

func (j *joinedHandoff) joinHisLines(from continuedThread, file string, replaced *stored, transcript string, now, deadline time.Time) {
	held, err := linesHeldBy(replaced)
	if err != nil {
		j.Unread = append(j.Unread, "the lines of dima's the replaced handoff held were not read whole: "+err.Error())
	}
	var mark handoffMark
	if from.SessionID != "" {
		if mark, err = readHandoffMark(from.SessionID); err != nil {
			j.Unread = append(j.Unread, "where the last handoff left off did not read, so dima's lines stand from the thread's start: "+err.Error())
		}
	}
	carried, fresh, taken := mark.Carried, mark.New, mark.Taken
	// a handoff rewritten before anyone took it is no refresh, so nothing in it grows older
	if from.IsOwn && (replaced == nil || !mark.names(replaced.file)) {
		j.leaving = carried
		carried, fresh = fresh, nil
	}
	if from.IsOwn {
		// what it ingested stood in that handoff, and the older half in the one before too
		j.leaving = slices.Concat(j.leaving, taken.Carried)
		carried = append(slices.Clone(carried), linesNotIn(taken.New, slices.Concat(carried, fresh))...)
	} else {
		held.Carried, held.New = slices.Concat(held.Carried, taken.Carried), slices.Concat(held.New, taken.New)
	}
	carried = append(slices.Clone(carried), linesNotIn(held.Carried, slices.Concat(carried, fresh))...)
	fresh = append(slices.Clone(fresh), linesNotIn(held.New, slices.Concat(carried, fresh))...)

	notRead := ""
	switch {
	case transcript != "":
		found, err := readHisLines(transcript, mark, deadline)
		if err != nil {
			j.Unread = append(j.Unread, "dima's words were not read: "+err.Error())
			notRead = notReadRow + oneLine(err.Error()) + ". search " + home(transcript)
			break
		}
		fresh = append(fresh, linesNotIn(hisLineTexts(found), slices.Concat(carried, fresh))...)
		mark.Transcript, mark.Bytes, mark.Before, mark.At = transcript, found.End, bytesBefore(transcript, found.End), now
	case from.SessionID != "":
		notRead = notReadRow + "this thread has no transcript here"
		j.Unread = append(j.Unread, "dima's words were not read: this thread has no transcript here")
	}
	rows := strings.Split(j.Body, "\n")
	typed, isTyped := sectionOf(rows, hisLinesHeading)
	hand, err := linesInSection(typed.Text)
	if err != nil {
		j.Unread = append(j.Unread, "the lines of dima's you typed point at a file that does not read: "+err.Error())
	}
	hand = linesNotIn(hand, slices.Concat(carried, fresh))
	if notRead != "" || from.SessionID == "" {
		fresh = append(fresh, hand...)
	} else if hand = linesNotIn(hand, j.leaving); len(hand) > 0 {
		// his words were read, so what a thread typed as his is not put in his mouth, and not dropped in silence
		j.Unread = append(j.Unread, "what you typed under «"+hisLinesHeading+"» is not among his lines here, so it is out; what binds goes under «"+limitsHeading+"»:\n"+strings.Join(hand, "\n"))
	}
	j.leaving = linesNotIn(j.leaving, slices.Concat(carried, fresh))
	j.session, j.isOwn, j.taken = from.SessionID, from.IsOwn, taken
	mark.Carried, mark.New, mark.Limits, mark.Rewritten, mark.Taken = carried, fresh, from.Limits, "", heldLines{}
	j.mark = mark

	lines := slices.Concat(carried, fresh)
	if len(lines) == 0 && from.SessionID == "" {
		return
	}
	j.HisLines = len(lines)
	shown := j.fitted(lines, file)
	if notRead != "" {
		shown = append(slices.DeleteFunc(shown, func(row string) bool { return row == "none" }), notRead)
	}
	if isTyped {
		j.Body = withSection(rows, typed, shown)
		return
	}
	limits, _ := sectionOf(rows, limitsHeading)
	added, end := append([]string{limits.Depth + " " + hisLinesHeading}, shown...), partEnd(rows, limits)
	if end < len(rows) {
		added = append(added, "")
	} else {
		added = append([]string{""}, added...)
	}
	j.Body = strings.Join(slices.Concat(rows[:end], added, rows[end:]), "\n")
}

type heldLines struct {
	Carried []string `json:"carried,omitempty"`
	New     []string `json:"new,omitempty"`
}

// linesHeldBy is every line of his a pending handoff holds: by the mark that names it, and by its own text for what no mark knows
func linesHeldBy(e *stored) (heldLines, error) {
	if e == nil {
		return heldLines{}, nil
	}
	body, err := os.ReadFile(e.path)
	if err != nil {
		_, mark := markOfHandoff(e.file)
		return heldLines{mark.Carried, mark.New}, err
	}
	return linesHeldIn(e.file, string(body))
}

func linesHeldIn(file, body string) (heldLines, error) {
	holder, mark := markOfHandoff(file)
	held := heldLines{mark.Carried, mark.New}
	section, _ := sectionOf(strings.Split(body, "\n"), hisLinesHeading)
	lines, err := linesInSection(section.Text)
	if holder != "" {
		lines = slices.DeleteFunc(lines, cutByX.MatchString)
	}
	held.New = append(slices.Clone(held.New), linesNotIn(lines, slices.Concat(held.Carried, held.New))...)
	return held, err
}

// linesInSection reads his lines back out of a handoff, whole where the section names the file that holds them
func linesInSection(text string) (lines []string, err error) {
	var rows, whole []string
	for row := range strings.SplitSeq(text, "\n") {
		if strings.HasPrefix(row, "- ") || len(rows) == 0 {
			rows = append(rows, row)
		} else {
			rows[len(rows)-1] += "\n" + row
		}
	}
	for _, row := range rows {
		if named := wholeInFile.FindStringSubmatch(row); named != nil {
			var raw []byte
			if raw, err = os.ReadFile(named[1]); err == nil {
				whole, err = linesInSection(strings.TrimRight(string(raw), "\n"))
			}
			continue
		}
		if !hasWords(row) || strings.HasPrefix(row, notReadRow) || noneLine.MatchString(bulletHead.ReplaceAllString(row, "")) {
			continue
		}
		lines = append(lines, row)
	}
	if whole != nil {
		lines = slices.DeleteFunc(lines, cutByX.MatchString)
	}
	return append(whole, linesNotIn(lines, whole)...), err
}

// linesNotIn leaves out what stands there already, spacing aside; two equal lines he said in one minute both stay
func linesNotIn(lines, there []string) (left []string) {
	key := func(line string) string { return strings.Join(strings.Fields(line), " ") }
	has := map[string]bool{}
	for _, line := range there {
		has[key(line)] = true
	}
	for _, line := range lines {
		if !has[key(line)] {
			left = append(left, line)
		}
	}
	return left
}

// deeperParts names each heading that stands lower inside a section and has lines under it
func deeperParts(rows []string, section cstSection) (titles []string) {
	fenced, _ := shownRows(rows)
	title, isNamed := "", false
	for i := section.End; i < len(rows); i++ {
		if depth, at := headingTitle(rows[i]); depth != "" && !fenced[i] {
			if len(depth) <= len(section.Depth) || at == doubtsHeading || at == hisLinesHeading {
				break
			}
			title, isNamed = at, false
		} else if !isNamed && hasWords(rows[i]) {
			titles, isNamed = append(titles, title), true
		}
	}
	return titles
}

// settle moves the mark and adds the new limits, only once the handoff stands
func (j *joinedHandoff) settle(file string) {
	if err := addLimits(j.file, j.limits.Added); j.file != "" && err != nil {
		j.Unread = append(j.Unread, "the new limits stand in the handoff alone, their file took none: "+err.Error())
	}
	if j.session == "" {
		return
	}
	err := changeHandoffMark(j.session, func(now handoffMark) handoffMark {
		if !j.isOwn {
			// that thread may have written one meanwhile, so its mark only learns this file's name
			now.Rewritten, now.Limits = file, j.mark.Limits
			return now
		}
		mark := j.mark
		mark.Handoff = file
		mark.Taken = heldLines{linesNotIn(now.Taken.Carried, j.taken.Carried), linesNotIn(now.Taken.New, j.taken.New)}
		return mark
	})
	if err != nil {
		j.Unread = append(j.Unread, "the next handoff will hold these lines of dima's again: "+err.Error())
	}
}

// sayLeaving: a limit nobody filed is lost with the line that said it, so the last sight of a line is in front of the thread
func (j *joinedHandoff) sayLeaving(file string) string {
	if len(j.leaving) == 0 {
		return ""
	}
	where := "the handoff's «" + limitsHeading + "»"
	if j.mark.Limits != "" {
		where = j.mark.Limits
	}
	return plural(len(j.leaving), "line") + " of dima's stood in two handoffs and leave now; a limit among these goes into " + where + " now:\n" +
		strings.Join(j.fitted(j.leaving, "leaving--"+file), "\n")
}

func (j *joinedHandoff) failBothStand(file, old string, err error) error {
	fail := &Fail{Msg: file + " is written, but the one it replaces did not go: " + err.Error() + " — both stand", Next: "x handoff delete " + old}
	if leaving := j.sayLeaving(file); leaving != "" {
		fail.Msg += "\n" + leaving
	}
	if len(j.Unread) > 0 {
		fail.Msg += "\n" + strings.Join(j.Unread, "\n") + "\nso read " + old + " before it goes"
		fail.Next = "x handoff list"
	}
	return fail
}

// takeOverLines hands a session the lines of a handoff it ingests, with their age: its own next one holds them. one pulled out of another
// agent's name stays that agent's
func takeOverLines(e stored, body, reader string) error {
	session := os.Getenv("CLAUDE_CODE_SESSION_ID")
	if session == "" || !readableBy(e.Audience, reader) {
		return nil
	}
	held, err := linesHeldIn(e.file, body)
	if len(held.Carried)+len(held.New) == 0 {
		return err
	}
	return errors.Join(err, changeHandoffMark(session, func(mark handoffMark) handoffMark {
		has := slices.Concat(mark.Carried, mark.New, mark.Taken.Carried, mark.Taken.New)
		mark.Taken.Carried = append(mark.Taken.Carried, linesNotIn(held.Carried, has)...)
		mark.Taken.New = append(mark.Taken.New, linesNotIn(held.New, has)...)
		return mark
	}))
}
