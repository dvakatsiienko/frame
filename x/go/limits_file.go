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
	limitStamp  = regexp.MustCompile(`(?s)^\d{1,2} [A-Z][a-z]{2}(?: \d{4})?(?: \d{1,2}:\d{2})?, [^:\n]{1,60}: (.+)$`)
	limitStrike = regexp.MustCompile(`(?s)^~~(.+)~~(.*)$`)
	limitLift   = regexp.MustCompile(`lifted (\d{1,2} [A-Z][a-z]{2})(?: (\d{4}))?(?: (\d{1,2}:\d{2}))?`)
	bulletHead  = regexp.MustCompile(`^(?:[-*+]|\d{1,2}[.)]) +`)
	noneLine    = regexp.MustCompile(`(?i)^«?none»?\.?$`)
)

// sameWords is what two lines are compared by: case, spacing and a last stop aside
func sameWords(text string) string {
	return strings.TrimRight(strings.ToLower(strings.Join(strings.Fields(text), " ")), ".")
}

// readLimits takes the lines of a file or of a section: a bullet opens one, a row under it belongs to it, a bare row is one of its own
func readLimits(text string, now time.Time) (lines []limitLine) {
	var raws []string
	isOpen := false
	for row := range strings.Lines(text) {
		row = strings.TrimRight(row, " \t\r\n")
		switch {
		case strings.TrimSpace(row) == "":
			isOpen = false
		case strings.HasPrefix(row, "#") || strings.HasPrefix(row, "<!--"):
			isOpen = false
		case isOpen && (row[0] == ' ' || row[0] == '\t'):
			raws[len(raws)-1] += "\n" + row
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
	text := bulletHead.ReplaceAllString(raw, "")
	if struck := limitStrike.FindStringSubmatch(text); struck != nil {
		line.IsStruck, text = true, struck[1]
		if lift := limitLift.FindStringSubmatch(struck[2]); lift != nil {
			line.LiftedAt = liftTime(lift[1], lift[2], lift[3], now)
		}
	}
	if stamped := limitStamp.FindStringSubmatch(text); stamped != nil {
		text = stamped[1]
	}
	line.Words = sameWords(text)
	return line
}

// a lift with no hour holds to the end of its day; one with no year is the last such day
func liftTime(day, year, hour string, now time.Time) time.Time {
	isWholeDay, isYearless := hour == "", year == ""
	if isWholeDay {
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
	if isWholeDay {
		at = at.Add(time.Minute)
	}
	return at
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

// joinLimits never drops a line that is not struck. saidAgain finds when dima said a struck line's words once more after its strike
func joinLimits(section, file string, writer string, now time.Time, saidAgain func(words string, after time.Time) (time.Time, bool)) joinedLimits {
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
		raw, by, at := line.Raw, writer, now
		if lifted, ok := struck[line.Words]; ok || line.IsStruck {
			again, isAgain := time.Time{}, false
			if ok && !line.IsStruck {
				again, isAgain = saidAgain(line.Words, lifted.LiftedAt)
			}
			if !isAgain {
				joined.TakenOut = append(joined.TakenOut, line.Raw)
				continue
			}
			by, at, raw = "dima", again, "- "+limitText(line.Raw)
		}
		if !limitStamp.MatchString(bulletHead.ReplaceAllString(raw, "")) {
			raw = "- " + at.Local().Format("2 Jan 15:04") + ", " + by + ": " + bulletHead.ReplaceAllString(raw, "")
		}
		open[line.Words] = true
		joined.Section, joined.Added = append(joined.Section, raw), append(joined.Added, raw)
	}
	return joined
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
