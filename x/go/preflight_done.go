package main

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// a ticket's done test is dima's «how i'll know it works»; its exit lines are what sixth sense grades. a number the first promises
// (a duration, a count, a size) must stand in the second, or the lane is graded on a bar nobody signed (the seal check, FRM-551)

var (
	// the text whose numbers are no promise: a code span, an id, a date, a clock time, a version, a model's version, an oN or W ref, an ordinal (chunk 6, step 3)
	notNumber = regexp.MustCompile("`[^`\n]*`|\\b[A-Za-z]+-\\d+\\b|\\d{4}-\\d{2}-\\d{2}|\\b\\d{1,2}:\\d{2}\\b" +
		"|\\bv\\d+(?:\\.\\d+)*\\b|\\bgo ?\\d+\\.\\d+(?:\\.\\d+)*\\b|\\b\\d+(?:\\.\\d+){2,}\\b|\\b(?:Opus|Sonnet|Haiku|Fable) \\d+(?:\\.\\d+)*\\b" +
		"|\\b\\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\\b|\\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{1,2}\\b|\\b[oW]\\d+\\b|(?i:\\b(?:chunk|step|slice|exit) \\d+[a-z]?\\b)")
	// a parenthetical is a re-sign note or a gloss («was ≤130 cpu-s»), never the bar
	aside    = regexp.MustCompile(`\([^)\n]*\)`)
	listMark = regexp.MustCompile(`(?m)^\s*(?:[-*+]|\d+[.)])\s+`)
	// a number stands alone (a digit inside a word or a hash is none), its unit after a space or a hyphen: «30 s», «30-second», «35 %»
	numberText = regexp.MustCompile(`\b(\d+(?:,\d{3})*(?:\.\d+)?)(?:\s?(%)|[\s-]?([A-Za-z]+(?:-s)?)\b|\b)`)
	// what ends a done test's own lines: the agent run stamp, and what a dispatch or a size line writes above it
	notDoneLine = regexp.MustCompile(`^\s*(?:🚀|↩️|size:)`)
)

// a unit's kind and its size in the kind's base: «30 seconds» and «0.5 min» are one number
var unitKinds = map[string]struct {
	kind  string
	scale float64
}{
	"ms": {"time", 1}, "s": {"time", 1000}, "sec": {"time", 1000}, "secs": {"time", 1000}, "second": {"time", 1000}, "seconds": {"time", 1000},
	"min": {"time", 60_000}, "mins": {"time", 60_000}, "minute": {"time", 60_000}, "minutes": {"time", 60_000},
	"h": {"time", 3_600_000}, "hr": {"time", 3_600_000}, "hrs": {"time", 3_600_000}, "hour": {"time", 3_600_000}, "hours": {"time", 3_600_000},
	"day": {"time", 86_400_000}, "days": {"time", 86_400_000},
	"%": {"percent", 1}, "percent": {"percent", 1},
	"kb": {"size", 1e3}, "mb": {"size", 1e6}, "gb": {"size", 1e9}, "kib": {"size", 1 << 10}, "mib": {"size", 1 << 20}, "gib": {"size", 1 << 30},
	"cpu-s": {"cpu time", 1000},
}

type measure struct {
	kind string
	size float64
	text string
}

// measures reads the numbers of one text; a bare count is the kind «count», the word after it never read
func measures(text string) []measure {
	text = aside.ReplaceAllString(listMark.ReplaceAllString(text, ""), " ")
	var found []measure
	for _, at := range numberText.FindAllStringSubmatch(notNumber.ReplaceAllString(text, " "), -1) {
		value, _ := strconv.ParseFloat(strings.ReplaceAll(at[1], ",", ""), 64)
		unit, known := unitKinds[strings.ToLower(at[2]+at[3])]
		if !known {
			unit.kind, unit.scale = "count", 1
		}
		found = append(found, measure{unit.kind, math.Round(value*unit.scale*1000) / 1000, strings.TrimSpace(at[0])})
	}
	return found
}

type doneLine struct {
	n        int
	text     string
	measures []measure
}

// the lines under a heading that names the done test
func doneTestLines(ticket string) []doneLine {
	var lines []doneLine
	inDone := false
	for i, line := range strings.Split(ticket, "\n") {
		switch {
		case heading.MatchString(line):
			inDone = strings.Contains(strings.ToLower(line), "done test")
		case strings.HasPrefix(line, "⸻"):
			inDone = false
		case inDone && !notDoneLine.MatchString(line):
			lines = append(lines, doneLine{i + 1, strings.TrimSpace(listMark.ReplaceAllString(line, "")), measures(line)})
		}
	}
	return lines
}

// doneTestFindings holds each number of the ticket's done test against the exit lines (the ticket's own, or its spec section's: inSpec):
// one finding for a number the exit lines never say, and one naming both lines for a number they say differently
func doneTestFindings(ticket string, exits []briefLine, inSpec bool) []finding {
	var found []finding
	for _, done := range doneTestLines(ticket) {
		for _, want := range done.measures {
			var rival *briefLine
			var rivalMeasure measure
			held := false
			for i, exit := range exits {
				if !exit.exit {
					continue
				}
				for _, have := range measures(exit.group) {
					switch {
					case have.kind != want.kind:
					case have.size == want.size:
						held = true
					case rival == nil:
						rival, rivalMeasure = &exits[i], have
					}
				}
			}
			switch {
			case held:
			case rival != nil:
				where := ""
				if inSpec {
					where = " (spec)"
				}
				found = append(found, finding{rival.n, "done test", "exit line" + where, fmt.Sprintf("«%s» says %s, the ticket's done test line %d «%s» says %s: one number in both",
					shorten(listMark.ReplaceAllString(rival.text, "")), rivalMeasure.text, done.n, shorten(done.text), want.text)})
			default:
				found = append(found, finding{done.n, "done test", "«" + want.text + "» (ticket)", fmt.Sprintf("is in no exit line (%s): sixth sense would grade a bar nobody signed", shorten(done.text))})
			}
		}
	}
	return found
}

func shorten(text string) string {
	if runes := []rune(strings.TrimSpace(text)); len(runes) > 70 {
		return string(runes[:69]) + "…"
	}
	return strings.TrimSpace(text)
}
