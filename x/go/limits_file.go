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
}

var (
	limitStamp = regexp.MustCompile(`(?s)^\d{1,2} [A-Z][a-z]{2}(?: \d{4})?(?: \d{1,2}:\d{2})?, [^:\n]{1,60}: (.+)$`)
	// a strike alone takes no limit out: the word stands right after it, `~~…~~ lifted 25 Dec 15:10, dima`
	limitStrike = regexp.MustCompile(`(?s)^~~(.+?)~~[\s,.:;(—–-]*lifted\b(.*)$`)
	liftDay     = regexp.MustCompile(`\b(\d{1,2} [A-Z][a-z]{2})\b(?: (\d{4})\b)?(?:,? (\d{1,2}:\d{2}))?`)
	liftDate    = regexp.MustCompile(`\b(\d{4}-\d{2}-\d{2})\b(?:,? (\d{1,2}:\d{2}))?`)
	bulletHead  = regexp.MustCompile(`^(?:[-*+]|\d{1,2}[.)]) +`)
	noneLine    = regexp.MustCompile(`(?i)^«?none»?\.?$`)
)

// sameWords is what two lines are compared by: case, spacing and a last stop aside
func sameWords(text string) string {
	return strings.TrimRight(strings.ToLower(strings.Join(strings.Fields(text), " ")), ".")
}

// readLimits takes the lines of a file or of a section: a bullet opens one, a row under it belongs to it, a bare row is one of its own
// a heading and a row with no letter or digit are no limit
func readLimits(text string, now time.Time) (lines []limitLine) {
	var raws []string
	isOpen := false
	for row := range strings.Lines(text) {
		row = strings.TrimRight(row, " \t\r\n")
		switch {
		case strings.TrimSpace(row) == "":
			isOpen = false
		case anyHeading.MatchString(row):
			isOpen = false
		case isOpen && (row[0] == ' ' || row[0] == '\t'):
			raws[len(raws)-1] += "\n" + row
		case !hasWords(row):
			isOpen = false
		default:
			raws, isOpen = append(raws, strings.TrimSpace(row)), true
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
	if struck := limitStrike.FindStringSubmatch(text); struck != nil {
		line.IsStruck, text = true, limitText(struck[1])
		if lift := liftDate.FindStringSubmatch(struck[2]); lift != nil {
			if day, err := time.Parse(time.DateOnly, lift[1]); err == nil {
				line.LiftedAt = liftTime(day.Format("2 Jan"), day.Format("2006"), lift[2], now)
			}
		} else if lift := liftDay.FindStringSubmatch(struck[2]); lift != nil {
			line.LiftedAt = liftTime(lift[1], lift[2], lift[3], now)
		}
	}
	line.Words = sameWords(text)
	return line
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
}

// what a lifted line ends with when the thread names it again and dima's words did not read: it binds in that handoff, the file takes none
const unreadLift = " (lifted before; whether dima said it again was not read)"

// joinLimits never drops a line that is not struck. saidAgain finds when dima said a struck line's words once more after its strike
func joinLimits(section, file string, writer string, now time.Time, saidAgain func(words string, after time.Time) (time.Time, bool, error)) joinedLimits {
	var joined joinedLimits
	open, struck := map[string]bool{}, map[string]limitLine{}
	for _, line := range readLimits(file, now) {
		if line.IsStruck {
			if last, ok := struck[line.Words]; !ok || last.LiftedAt.Before(line.LiftedAt) {
				struck[line.Words] = line
			}
		} else if !open[line.Words] {
			open[line.Words] = true
			joined.Section = append(joined.Section, line.Raw)
		}
	}
	for _, line := range readLimits(section, now) {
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
