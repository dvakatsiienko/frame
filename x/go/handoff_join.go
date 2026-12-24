package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
)

// what `x handoff write` adds to a thread's text: the sentence on top, the seat's limits, dima's lines since the last own handoff

const (
	limitsHeading   = "limits that bind now"
	doubtsHeading   = "doubts and dropped ways"
	hisLinesHeading = "dima's lines since the last handoff"
	markSentence    = "a claim about behaviour or state with no mark is assumed; dima's words, decisions and limits carry none and bind."
	hisLinesRoom    = 9000
	refusedKept     = 20
)

var (
	anyHeading   = regexp.MustCompile(`^(#{1,6})\s+(.*?)\s*#*\s*$`)
	refusedName  = regexp.MustCompile(`^x-handoff-\d+\.md$`)
	writtenFlags = []string{"audience", "author", "lane", "slug", "replaces"}
)

// one section of a handoff by its heading, in rows: Start is the heading, End the row after its last
type cstSection struct {
	Start, End int
	Depth      string
	Text       string
}

func headingTitle(row string) (depth, title string) {
	if found := anyHeading.FindStringSubmatch(row); found != nil {
		return found[1], strings.ToLower(strings.Trim(found[2], "*`: "))
	}
	return "", ""
}

// shownRows says which rows stand in a code fence, and the row of one nobody closed, -1 for none. x's own section of dima's lines is
// read as plain rows up to the next heading: a fence he pasted opens nothing there
func shownRows(rows []string) (fenced []bool, unclosed int) {
	plain := slices.Clone(rows)
	for i, row := range rows {
		if _, title := headingTitle(row); title != hisLinesHeading {
			continue
		}
		if above, _ := readFences(strings.Join(plain[:i+1], "\n")); above[i] {
			continue
		}
		for k := i + 1; k < len(rows) && !anyHeading.MatchString(rows[k]); k++ {
			plain[k] = ""
		}
	}
	return readFences(strings.Join(plain, "\n"))
}

// sectionOf finds a heading at any depth and in any case, outside a code fence; its section runs to the next heading of any depth, so it
// never swallows a part that stands lower
func sectionOf(rows []string, heading string) (cstSection, bool) {
	at := cstSection{Start: -1, End: len(rows)}
	fenced, _ := shownRows(rows)
	for i, row := range rows {
		depth, title := headingTitle(row)
		if fenced[i] || depth == "" {
			continue
		}
		if at.Start >= 0 {
			at.End = i
			break
		}
		if title == heading {
			at.Start, at.Depth = i, depth
		}
	}
	if at.Start < 0 {
		return at, false
	}
	at.Text = strings.TrimSpace(strings.Join(rows[at.Start+1:at.End], "\n"))
	return at, true
}

func missingSections(body string) (missing []string) {
	rows := strings.Split(body, "\n")
	for _, heading := range []string{limitsHeading, doubtsHeading} {
		if section, ok := sectionOf(rows, heading); !ok || !hasWords(section.Text) {
			missing = append(missing, heading)
		}
	}
	return missing
}

// partEnd is the row after everything under a heading, the parts that stand lower with it; x's own sections end it at any depth
func partEnd(rows []string, section cstSection) int {
	fenced, _ := shownRows(rows)
	for i := section.End; i < len(rows); i++ {
		depth, title := headingTitle(rows[i])
		if depth != "" && !fenced[i] && (len(depth) <= len(section.Depth) || slices.Contains([]string{limitsHeading, doubtsHeading, hisLinesHeading}, title)) {
			return i
		}
	}
	return len(rows)
}

// withOneOfEach moves what stands under a second heading of the same name to the first, since a section is read once
func withOneOfEach(body string) string {
	rows := strings.Split(body, "\n")
	for _, heading := range []string{limitsHeading, doubtsHeading} {
		for {
			first, ok := sectionOf(rows, heading)
			if !ok {
				break
			}
			later, isTwice := sectionOf(slices.Concat(make([]string, first.End), rows[first.End:]), heading)
			if !isTwice {
				break
			}
			own, lower := rows[later.Start+1:later.End], rows[later.End:partEnd(rows, later)]
			// what stood lower than its own heading stands lower than the first one too
			lower = slices.Clone(lower)
			for i, row := range lower {
				if depth, _ := headingTitle(row); depth != "" && len(depth) <= len(first.Depth) {
					lower[i] = first.Depth + row
				}
			}
			end := partEnd(rows, first)
			rows = slices.Concat(rows[:first.End], []string{""}, own, rows[first.End:end], lower, rows[end:later.Start], rows[later.End+len(lower):])
		}
	}
	return strings.Join(rows, "\n")
}

// topOf is what stands above the first heading, and that heading's depth
func topOf(body string) (top, depth string) {
	rows := strings.Split(body, "\n")
	fenced, _ := shownRows(rows)
	for i, row := range rows {
		if depth, _ := headingTitle(row); depth != "" && !fenced[i] {
			return strings.Join(rows[:i], "\n"), depth
		}
	}
	return body, "#"
}

// a bare bullet or a heading alone says nothing
func hasWords(section string) bool {
	return slices.ContainsFunc(strings.Split(section, "\n"), func(row string) bool {
		return !anyHeading.MatchString(row) && strings.ContainsFunc(row, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) })
	})
}

// a thread short of context never types its handoff twice: the text waits in a file, and the refusal ends in the command that sends it
func refuseWithoutSections(body string, missing []string, flags Flags) error {
	var paste strings.Builder
	_, depth := topOf(body)
	for _, heading := range missing {
		paste.WriteString(depth + " " + heading + "\n- \n")
	}
	msg := "nothing is written: the handoff has no line right under «" + strings.Join(missing, "» and «") + "»\n" +
		"limits: `- <day hour>, <who said it>: <what must not happen>`. doubts and dropped ways: one line of why each. nothing to say → type none under the heading"
	return refuseKept(body, msg, "add there, with a line under each:\n"+paste.String(), flags)
}

// refuseKept: the fix is what to do in the kept text
func refuseKept(body, msg, fix string, flags Flags) error {
	file, err := keepRefused(filepath.Join(stateDir(), "refused-handoffs"), body)
	if err != nil {
		return usageFail(msg+"\nthe text could not be kept: "+err.Error()+"\n"+fix, "x handoff write --help")
	}
	var command strings.Builder
	command.WriteString("x handoff write")
	for _, flag := range writtenFlags {
		if value := flagString(flags, flag); value != "" {
			command.WriteString(" --" + flag + " " + quote(value))
		}
	}
	if flags["shared"] == true {
		command.WriteString(" --shared")
	}
	return usageFail(msg+"\nyour text is kept in "+file+"; "+fix+"then run the next command, nothing is typed again", command.String()+" < "+quote(file))
}

func keepRefused(dir, body string) (string, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	keepNewest(dir, refusedKept, refusedName)
	file, err := os.CreateTemp(dir, "x-handoff-*.md")
	if err != nil {
		return "", err
	}
	_, err = file.WriteString(body)
	return file.Name(), errors.Join(err, file.Close())
}

// joinedHandoff is the text to write, and what to do once it stands
type joinedHandoff struct {
	Body     string
	HisLines int
	// one line for each thing that could not be read or saved
	Unread []string
	limits joinedLimits
	file   string
	// his lines the last handoff carried for the second time: this one holds them no more, so the answer does
	leaving []string
	// the mark to write: the thread's own, moved on, or another thread's, which only learns the name of its new file
	session string
	mark    handoffMark
	isOwn   bool
	// what of its mark's taken lines this handoff holds or lets go
	taken heldLines
}

// the thread a handoff continues: this one when both its names are this one's, else the seat the replaced handoff or the audience names
type continuedThread struct {
	thread
	Limits string
	IsOwn  bool
	// nothing but its audience says whose it is, and one live thread answers to that
	IsGuess bool
}

func continuedBy(n name, replaced *stored) (continuedThread, error) {
	store, err := readThreadStore(threadStorePath())
	if err != nil {
		return continuedThread{}, err
	}
	session := os.Getenv("CLAUDE_CODE_SESSION_ID")
	self := thread{SessionID: session}
	if i := slices.IndexFunc(store.Threads, func(t thread) bool { return session != "" && t.SessionID == session }); i >= 0 {
		self = store.Threads[i]
	}
	token := handoffToken(self.Role)
	isMine := func(name string) bool { return cmp.Or(name, "any") == "any" || name == token }
	holder, held := "", handoffMark{}
	if replaced != nil {
		holder, held = markOfHandoff(replaced.file)
	}
	// a write that names nobody goes to the thread whose handoff it replaces
	isAnothers := n.Audience == "any" && cmp.Or(n.Author, "any") == "any" && holder != "" && holder != session && (held.Limits == "" || held.Limits != limitsPath(self))
	if session != "" && isMine(n.Audience) && isMine(n.Author) && !isAnothers {
		return continuedThread{thread: self, Limits: limitsPath(self), IsOwn: true}, nil
	}
	if replaced != nil {
		if holder != "" {
			return continuedThread{SessionID: holder, Limits: held.Limits}, nil
		}
		return continuedThread{}, fmt.Errorf("no thread's mark names %s", replaced.file)
	}
	if self.Role == "" && n.Audience == n.Author {
		return continuedThread{}, fmt.Errorf("this one has no role, and says it is «%s»", n.Author)
	}
	reader := n.Audience
	if reader == "any" {
		reader = n.Author
	}
	var seats []thread
	for _, t := range store.Threads {
		if t.Role != "" && handoffToken(t.Role) == reader && t.SessionID != session {
			seats = append(seats, t)
		}
	}
	if len(seats) == 1 {
		return continuedThread{thread: seats[0], Limits: limitsPath(seats[0]), IsGuess: true}, nil
	}
	return continuedThread{}, fmt.Errorf("%s for «%s»", plural(len(seats), "live seat"), reader)
}

// markOfHandoff is the thread whose own handoff a file was
func markOfHandoff(file string) (string, handoffMark) {
	marks, _ := filepath.Glob(filepath.Join(handoffMarksDir(), "*.json"))
	for _, path := range marks {
		session := strings.TrimSuffix(filepath.Base(path), ".json")
		if mark, err := readHandoffMark(session); err == nil && mark.names(file) {
			return session, mark
		}
	}
	return "", handoffMark{}
}

func joinHandoff(body string, n name, file string, replaced *stored, now time.Time) joinedHandoff {
	joined := joinedHandoff{Body: body}
	deadline := now.Add(hisLinesDeadline)
	from, err := continuedBy(n, replaced)
	if err != nil {
		joined.Unread = append(joined.Unread, "no limits were joined, and no line of dima's: the thread it continues is not known, "+err.Error())
	}
	transcript := ""
	if from.SessionID != "" {
		transcript = hangTranscript(from.SessionID)
	}
	joined.joinLimitsOf(from, n, transcript, now, deadline)
	joined.joinHisLines(from, file, replaced, transcript, now, deadline)
	if top, _ := topOf(joined.Body); !strings.Contains(top, markSentence) {
		joined.Body = markSentence + "\n\n" + joined.Body
	}
	return joined
}

func (j *joinedHandoff) joinLimitsOf(from continuedThread, n name, transcript string, now, deadline time.Time) {
	if from.Limits == "" {
		if from.SessionID != "" {
			j.Unread = append(j.Unread, "no limits were joined: the thread it continues has no role, so no file of limits")
		}
		return
	}
	j.file = from.Limits
	text, err := readLimitsFile(from.Limits)
	if err != nil {
		j.file = ""
		j.Unread = append(j.Unread, "the limits were not read, so the section stands as typed: "+err.Error())
		return
	}
	rows := strings.Split(j.Body, "\n")
	section, _ := sectionOf(rows, limitsHeading)
	for _, title := range deeperParts(rows, section) {
		j.Unread = append(j.Unread, "the lines under «"+title+"» are not in "+from.Limits+": a limit stands right under «"+limitsHeading+"», with no heading between")
	}
	allHis := sync.OnceValues(func() (hisLines, error) {
		all, err := hisLines{}, errors.New("no transcript here")
		if transcript != "" {
			all, err = readHisLines(transcript, handoffMark{}, deadline)
		}
		if err != nil {
			j.Unread = append(j.Unread, "a lifted limit named again binds in this handoff alone, since dima's words were not read: "+err.Error())
		}
		return all, err
	})
	j.limits = joinLimits(section.Text, text, cmp.Or(n.Author, "any"), now, func(words string, after time.Time) (time.Time, bool, error) {
		all, err := allHis()
		if err != nil {
			return time.Time{}, false, err
		}
		for i, row := range slices.Backward(all.Rows) {
			if row.At.After(after) && !fromDuet.MatchString(row.Text) && strings.Contains(sameWords(row.Text), words) {
				// a member's first prompt is its brief, typed by nobody
				if i == 0 && all.HasOpening {
					j.Unread = append(j.Unread, "a lifted limit named again binds in this handoff alone: only the prompt that started the thread says it")
					return time.Time{}, false, errors.New("said by the first prompt alone")
				}
				return row.At, true, nil
			}
		}
		return time.Time{}, false, nil
	})
	if still := j.limits.StillOpen; len(still) > 0 {
		j.Unread = append(j.Unread, "struck here, and still binding: a limit is lifted in "+from.Limits+" alone:\n"+strings.Join(still, "\n"))
	}
	if from.IsGuess && len(j.limits.Added) > 0 {
		j.Unread = append(j.Unread, "its limits went to "+cmp.Or(from.Display, from.Name, from.Role)+", the one live thread «"+n.Audience+"» names, into "+from.Limits+": meant for another, they move by hand:\n"+strings.Join(j.limits.Added, "\n"))
	}
	lines := j.limits.Section
	if len(lines) == 0 {
		lines = []string{"none"}
	}
	j.Body = withSection(rows, section, lines)
}

// withSection puts new rows under a heading that stands
func withSection(rows []string, section cstSection, lines []string) string {
	head := append(slices.Clone(rows[:section.Start+1]), lines...)
	if section.End < len(rows) {
		head = append(head, "")
	}
	return strings.Join(append(head, rows[section.End:]...), "\n")
}

// past the room every line stands whole in a file beside the handoff, and the section says where
func (j *joinedHandoff) fitted(lines []string, file string) []string {
	if len(lines) == 0 {
		return []string{"none"}
	}
	shown, isAll := fitLines(lines, hisLinesRoom)
	if isAll {
		return shown
	}
	path := filepath.Join(storeRoot(), "his-lines", file)
	err := os.MkdirAll(filepath.Dir(path), 0o700)
	if err == nil {
		err = os.WriteFile(path, []byte(strings.Join(lines, "\n")+"\n"), 0o600)
	}
	if err != nil {
		j.Unread = append(j.Unread, "dima's older lines found no file, so all of them stand in the handoff: "+err.Error())
		return lines
	}
	shown, _ = fitLines(lines, hisLinesRoom-len(path)-80)
	return append([]string{fmt.Sprintf("- all %d of them stand whole in %s", len(lines), path)}, shown...)
}

func (j *joinedHandoff) said() string {
	return plural(len(j.limits.Section), "limit") + ", " + plural(j.HisLines, "line") + " of dima's"
}

func (j *joinedHandoff) answer() any {
	if j.file == "" {
		return nil
	}
	return ordered{{"file", j.file}, {"open", len(j.limits.Section)}, {"added", j.limits.Added}, {"takenOut", j.limits.TakenOut}}
}
