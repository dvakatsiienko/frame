package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// the file of limits: one a seat, written by its thread with Edit. x adds lines to it and never rewrites one

// a role as threads.json spells it → the token its handoffs carry
var roleTokens = map[string]string{"coordinator": "clio", "wing": "clio", "adviser": "crow"}

func handoffToken(role string) string {
	if token := roleTokens[role]; token != "" {
		return token
	}
	if role == "" {
		return "cc"
	}
	return role
}

// limitsPath is the seat's file, the same for each session that takes the seat; a thread with no role has none
func limitsPath(t thread) string {
	if t.Role == "" {
		return ""
	}
	name := "limits-" + sanitize(t.Role)
	if t.Role == "wing" && t.Wing > 0 {
		name += fmt.Sprintf("-%d", t.Wing)
	}
	if t.Lane != "" && !slices.Contains([]string{"coordinator", "wing", "tilde", "adviser"}, t.Role) {
		return filepath.Join(stateDir(), "lanes", t.Lane, name+".md")
	}
	return filepath.Join(stateDir(), "threads", name+".md")
}

type limitLine struct {
	// the line as it stands, its rows under it too
	Raw string
	// what it says, without its day, its name and its strike
	Words    string
	IsStruck bool
	LiftedAt time.Time
	// a struck line's words with the rows under its strike, which stood under it before the lift too
	WordsBelow string
}

// the hour of a lift stands within this much of its day: `15:15 on 24 Dec`, `24 Dec, dima, 15:15`
const liftHourGap = 12

const monthName = `(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|january|february|march|april|august|september|october|november|december)`

var (
	limitStamp = regexp.MustCompile(`(?s)^\d{1,2} [A-Z][a-z]{2}(?: \d{4})?(?: \d{1,2}:\d{2})?, [^:\n]{1,60}: (.+)$`)
	// a strike alone takes no limit out: the word stands right after it, `~~…~~ lifted 25 Dec 15:10, dima`
	limitStrike = regexp.MustCompile(`(?s)^~~((?:[^~]|~[^~])+)~~[\s,.:;(*_>→=—–-]*(?i:lifted)(?:\b|_)(.*)$`)
	liftDate    = regexp.MustCompile(`\b\d{4}-\d{2}-\d{2}(?:T|\b)`)
	liftDay     = regexp.MustCompile(`(?i)\b(?:(\d{1,2})(?:st|nd|rd|th)? ` + monthName + `|` + monthName + ` (\d{1,2})(?:st|nd|rd|th)?)\b(?:,? (\d{4})\b)?`)
	liftHour    = regexp.MustCompile(`\d{1,2}:\d{2}(?::\d{2})?`)
	bulletHead  = regexp.MustCompile(`^(?:[-*+]|\d{1,2}[.)]) +`)
	noneLine    = regexp.MustCompile(`(?i)^«?none»?\.?$`)
)

// sameWords is what two lines are compared by: case, spacing and a last stop aside
func sameWords(text string) string {
	return strings.TrimRight(strings.ToLower(strings.Join(strings.Fields(text), " ")), ".")
}

// a row of the limits as they are read; isBlock: it stood in a code block
type limitRow struct {
	Text    string
	isBlock bool
}

// plainRows takes the marks off each code block and leaves its rows as indented text: a day, a strike or a cut beside a mark opened a
// block nobody closed, and every limit below stood in it. a mark with no closing one is dropped alone
func plainRows(text string) (plain []limitRow) {
	rows := strings.Split(text, "\n")
	for i := 0; i < len(rows); i++ {
		row := strings.TrimRight(rows[i], " \t\r")
		mark, isItem := fenceLine.FindStringSubmatch(row), false
		if mark == nil {
			mark = fenceOnItem.FindStringSubmatch(row)
			isItem = mark != nil
		}
		if mark == nil || mark[1][0] == '`' && strings.Contains(mark[2], "`") {
			plain = append(plain, limitRow{Text: row})
			continue
		}
		end := slices.IndexFunc(rows[i+1:], func(row string) bool {
			close := fenceLine.FindStringSubmatch(strings.TrimRight(row, " \t\r"))
			return close != nil && close[1][0] == mark[1][0] && len(close[1]) >= len(mark[1]) && close[2] == ""
		})
		if end < 0 {
			// a language is no loss, a sentence behind the mark is
			if said := strings.TrimSpace(mark[2]); strings.Contains(said, " ") {
				plain = append(plain, limitRow{Text: "- " + said})
			}
			continue
		}
		for _, row := range rows[i+1 : i+1+end] {
			row = strings.TrimRight(row, " \t\r")
			switch {
			case row == "" || fenceLine.MatchString(row) || fenceOnItem.MatchString(row):
			case isItem:
				// the bullet's own text is the block
				plain, isItem = append(plain, limitRow{Text: "- " + strings.TrimSpace(row)}), false
			default:
				plain = append(plain, limitRow{Text: "  " + row, isBlock: true})
			}
		}
		i += 1 + end
	}
	return plain
}

// readLimits takes the lines of a file or of a section: a bullet opens one; a row under it, or a code block there, belongs to it, and so
// does the wrapped end of its sentence. a bare row is one of its own; a heading and a row with no letter or digit are none
func readLimits(text string, now time.Time) (lines []limitLine) {
	var raws []string
	// isOpen: an indented row belongs to the last limit; canWrap: a plain one may too, no block between; canHold: a code block does past
	// a blank row, no heading between
	isOpen, canWrap, canHold := false, false, false
	under := func(row string) { raws[len(raws)-1] += "\n" + row }
	// under a lifted line or a «none» what stands apart would be a limit lost, so there it is one of its own
	isPlain := func() bool {
		last := readLimit(raws[len(raws)-1], now)
		return !last.IsStruck && !noneLine.MatchString(last.Words)
	}
	for _, at := range plainRows(text) {
		row := at.Text
		switch {
		case at.isBlock:
			if isOpen && !noneLine.MatchString(limitText(raws[len(raws)-1])) || canHold && isPlain() {
				under(row)
			} else {
				raws = append(raws, "- "+strings.TrimSpace(row))
			}
			isOpen, canWrap, canHold = true, false, true
		case strings.TrimSpace(row) == "":
			isOpen = false
		case anyHeading.MatchString(row):
			isOpen, canHold = false, false
		case isOpen && (row[0] == ' ' || row[0] == '\t'):
			under(row)
		case !hasWords(row):
			isOpen = false
		case isOpen && canWrap && bulletHead.MatchString(raws[len(raws)-1]) && !bulletHead.MatchString(row) && !limitStamp.MatchString(row) && isPlain():
			under("  " + row)
		default:
			raws, isOpen, canWrap, canHold = append(raws, strings.TrimSpace(row)), true, true, true
		}
	}
	for _, raw := range raws {
		if raw = strings.TrimSpace(raw); !strings.HasPrefix(raw, "- ") {
			raw = "- " + bulletHead.ReplaceAllString(raw, "")
		}
		lines = append(lines, readLimit(raw, now))
	}
	return lines
}

func readLimit(raw string, now time.Time) limitLine {
	line := limitLine{Raw: raw}
	text := strings.TrimSuffix(limitText(raw), unreadLift)
	if struck := limitStrike.FindStringSubmatch(text); struck != nil && !strings.Contains(struck[2], "~~") {
		line.IsStruck, text = true, limitText(struck[1])
		line.LiftedAt = liftedAt(struck[2], now)
		_, below, _ := strings.Cut(struck[2], "\n")
		line.WordsBelow = sameWords(text + " " + below)
	}
	line.Words = sameWords(text)
	return line
}

// liftedAt reads the day after the word `lifted`, and the hour that stands beside that day; an hour further off belongs to the reason
func liftedAt(text string, now time.Time) time.Time {
	// an hour is no part of a day, `15:10 Dec 24`, so the days are looked for with every hour blanked
	days := liftHour.ReplaceAllStringFunc(text, func(hour string) string { return strings.Repeat(" ", len(hour)) })
	day, year := "", ""
	at, named := liftDate.FindStringIndex(days), liftDay.FindStringIndex(days)
	if at != nil && (named == nil || at[0] < named[0]) {
		parsed, err := time.Parse(time.DateOnly, days[at[0]:at[0]+len(time.DateOnly)])
		if err != nil {
			return time.Time{}
		}
		day, year = parsed.Format("2 Jan"), parsed.Format("2006")
	} else {
		if at = named; at == nil {
			return time.Time{}
		}
		found := liftDay.FindStringSubmatch(days)
		month := strings.ToLower(found[2] + found[3])
		day, year = found[1]+found[4]+" "+strings.ToUpper(month[:1])+month[1:3], found[5]
	}
	hour := ""
	for _, spot := range liftHour.FindAllStringIndex(text, -1) {
		between := text[min(at[1], spot[1]):max(at[0], spot[0])]
		if len(between) <= liftHourGap && !strings.Contains(between, ": ") {
			hour = strings.Join(strings.Split(text[spot[0]:spot[1]], ":")[:2], ":")
			break
		}
	}
	return liftTime(day, year, hour, now)
}

// a lift holds to the end of its minute, one with no hour to the end of its day; one with no year is the last such day
func liftTime(day, year, hour string, now time.Time) time.Time {
	isYearless := year == ""
	if hour == "" {
		hour = "23:59"
	}
	if isYearless {
		year = now.Local().Format("2006")
	}
	at, err := time.ParseInLocation("2 Jan 2006 15:04", day+" "+year+" "+hour, time.Local)
	if err != nil {
		return time.Time{}
	}
	if isYearless && at.After(now.AddDate(0, 0, 1)) {
		at = at.AddDate(-1, 0, 0)
	}
	return at.Add(time.Minute)
}

// joinedLimits is what a handoff's section and the seat's file make together
type joinedLimits struct {
	// what the section says now: the file's open lines, then the new ones
	Section []string
	// went into the file
	Added []string
	// lifted lines the section had still named
	TakenOut []string
	// lines the section strikes and the file holds open: they bind on, since only the file lifts one
	StillOpen []string
}

// what a lifted line ends with when the thread names it again and dima's words did not read: it binds in that handoff, the file takes none
const unreadLift = " (lifted before; whether dima said it again was not read)"

// joinLimits never drops a line that is not struck. saidAgain finds when dima said a struck line's words once more after its strike
func joinLimits(section, file string, writer string, now time.Time, saidAgain func(words string, after time.Time) (time.Time, bool, error)) joinedLimits {
	var joined joinedLimits
	open, struck := map[string]bool{}, map[string]limitLine{}
	for _, line := range readLimits(file, now) {
		if line.IsStruck {
			for _, words := range []string{line.Words, line.WordsBelow} {
				if last, ok := struck[words]; !ok || last.LiftedAt.Before(line.LiftedAt) {
					struck[words] = line
				}
			}
		} else if !open[line.Words] {
			open[line.Words] = true
			joined.Section = append(joined.Section, line.Raw)
		}
	}
	for _, line := range readLimits(section, now) {
		if open[line.Words] && line.IsStruck {
			joined.StillOpen = append(joined.StillOpen, line.Raw)
		}
		if open[line.Words] || noneLine.MatchString(line.Words) {
			continue
		}
		raw, by, at := strings.TrimSuffix(line.Raw, unreadLift), writer, now
		if lifted, ok := struck[line.Words]; ok || line.IsStruck {
			var again time.Time
			var isAgain bool
			var err error
			// a lift that names no day may be newer than any word of his
			if ok && !line.IsStruck && !lifted.LiftedAt.IsZero() {
				again, isAgain, err = saidAgain(line.Words, lifted.LiftedAt)
			}
			if err != nil {
				// a limit too many is cheaper than one lost, and nobody may put it in his mouth
				open[line.Words] = true
				joined.Section = append(joined.Section, stampedLimit(raw, writer, now)+unreadLift)
				continue
			}
			if !isAgain {
				joined.TakenOut = append(joined.TakenOut, line.Raw)
				continue
			}
			by, at, raw = "dima", again, "- "+limitText(raw)
		}
		raw = stampedLimit(raw, by, at)
		open[line.Words] = true
		joined.Section, joined.Added = append(joined.Section, raw), append(joined.Added, raw)
	}
	return joined
}

func stampedLimit(raw, by string, at time.Time) string {
	text := bulletHead.ReplaceAllString(raw, "")
	if limitStamp.MatchString(text) {
		return raw
	}
	return "- " + at.Local().Format("2 Jan 15:04") + ", " + by + ": " + text
}

// a line's words as typed, without its day and name
func limitText(raw string) string {
	text := bulletHead.ReplaceAllString(raw, "")
	if stamped := limitStamp.FindStringSubmatch(text); stamped != nil {
		return stamped[1]
	}
	return text
}

// readLimitsFile: a file that is not there yet holds no limit; one that does not read is said, never taken for empty
func readLimitsFile(path string) (string, error) {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	return string(raw), err
}

// addLimits only appends, so a line the thread edits at this moment is never written over
func addLimits(path string, lines []string) error {
	if len(lines) == 0 {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	text := strings.Join(lines, "\n") + "\n"
	had, err := readLimitsFile(path)
	switch {
	case err != nil:
		return err
	case had == "":
		text = "# limits that bind this seat\n\n" + text
	case !strings.HasSuffix(had, "\n"):
		text = "\n" + text
	}
	file, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	_, err = file.WriteString(text)
	return errors.Join(err, file.Close())
}
