package main

import (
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
	carried, fresh := mark.Carried, mark.New
	// a handoff rewritten before anyone took it is no refresh, so nothing in it grows older
	if from.IsOwn && (replaced == nil || !mark.names(replaced.file)) {
		j.leaving = linesNotIn(carried, slices.Concat(held.Carried, held.New))
		carried, fresh = fresh, nil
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
	// what the writer typed there goes only for lines that were read
	if notRead != "" {
		hand, err := linesInSection(typed.Text)
		if err != nil {
			j.Unread = append(j.Unread, "the lines of dima's you typed point at a file that does not read: "+err.Error())
		}
		fresh = append(fresh, linesNotIn(hand, slices.Concat(carried, fresh))...)
	}
	j.session, j.isOwn = from.SessionID, from.IsOwn
	mark.Carried, mark.New, mark.Limits, mark.Rewritten = carried, fresh, from.Limits, ""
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
	added := append([]string{limits.Depth + " " + hisLinesHeading}, shown...)
	if limits.End < len(rows) {
		added = append(added, "")
	} else {
		added = append([]string{""}, added...)
	}
	j.Body = strings.Join(slices.Concat(rows[:limits.End], added, rows[limits.End:]), "\n")
}

type heldLines struct{ Carried, New []string }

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
	_, mark := markOfHandoff(file)
	held := heldLines{mark.Carried, mark.New}
	section, _ := sectionOf(strings.Split(body, "\n"), hisLinesHeading)
	lines, err := linesInSection(section.Text)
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
	j.mark.Handoff = file
	var err error
	if !j.isOwn {
		// that thread may have written one meanwhile, so its mark is read again and only learns this file's name
		limits := j.mark.Limits
		if j.mark, err = readHandoffMark(j.session); err == nil {
			j.mark.Rewritten, j.mark.Limits = file, limits
		}
	}
	if err == nil {
		err = writeHandoffMark(j.session, j.mark)
	}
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
	if len(j.Unread) > 0 {
		fail.Msg += "\n" + strings.Join(j.Unread, "\n") + "\nso read " + old + " before it goes"
		fail.Next = "x handoff list"
	}
	return fail
}

// takeOverLines hands a session the lines of a handoff it did not write: they stand in its own next one as if it had carried them
func takeOverLines(e stored, body string) error {
	session := os.Getenv("CLAUDE_CODE_SESSION_ID")
	holder, _ := markOfHandoff(e.file)
	if session == "" || holder == session {
		return nil
	}
	held, err := linesHeldIn(e.file, body)
	if len(held.Carried)+len(held.New) == 0 {
		return err
	}
	mark, markErr := readHandoffMark(session)
	if markErr != nil {
		return markErr
	}
	mark.Carried = append(mark.Carried, linesNotIn(held.Carried, slices.Concat(mark.Carried, mark.New))...)
	mark.New = append(mark.New, linesNotIn(held.New, slices.Concat(mark.Carried, mark.New))...)
	if writeErr := writeHandoffMark(session, mark); writeErr != nil {
		return writeErr
	}
	return err
}
