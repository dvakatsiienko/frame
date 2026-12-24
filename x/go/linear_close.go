package main

import (
	"fmt"
	"os"
	"regexp"
	"slices"
	"strings"
)

// a ticket goes Done or Canceled only when its closing word gives each wish W-line a verdict (met, moved FRM-N, open → Todo) and each
// done-test line a line of its own: crow's catch, four bad closes on 3 Dec. here a verdict is the id
// standing in the closing word; where a ticket is named beside it, linear_close_homes.go reads it too

var (
	// an id in the closing word, alone or the first of a range: `W3`, `FRM-8:W1`, `W1–W4`, `FRM-5:W1–3`, its ticket plain or as the
	// link linear makes of it, `[FRM-8](…):W1`
	wishCited = regexp.MustCompile(`(?:\[?((?:FRM|BYT|PK)-\d+)\]?(?:\([^)\s]*\))?:)?\bW(\d+)\b(?:(?:–|—|-|\.\.|…)W?(\d+)\b|\s?(?:–|—|-|\.\.|…)\s?W(\d+)\b)?`)
	bulletRow = regexp.MustCompile(`^\s*(?:[*+-]|\d+[.)])\s+`)
)

type closeGap struct {
	wishes        []string
	doneTestLines int
}

// section is the lines under the heading that opens with key, what stands under its sub-headings too
func section(body, key string) []string {
	lines, under := strings.Split(body, "\n"), []string{}
	for _, i := range sectionAt(body, key) {
		under = append(under, lines[i])
	}
	return under
}

// sectionAt is where those lines stand. a whole bold line heads a section only outside a `#` one, a title's own ends at the first
// `##`, and a heading shown in a fence is none
func sectionAt(body, key string) []int {
	return slices.DeleteFunc(sectionWithHeadings(body, key), func(i int) bool { return i < 0 })
}

// sectionWithHeadings is the same with each heading of the section too, as the bitwise complement of its line's number
func sectionWithHeadings(body, key string) []int {
	var at []int
	fenced, level := fencedLines(body), 0
	for i, line := range strings.Split(body, "\n") {
		if heading.MatchString(line) && !fenced[i] {
			own := 7
			if m := partHeading.FindStringSubmatch(line); m != nil {
				own = len(m[1])
			}
			isNamed := strings.HasPrefix(headingWords(line), key)
			switch {
			case isNamed && (level == 0 || own <= max(level, 2)):
				level = own
			case level > 0 && own <= max(level, 2):
				level = 0
			}
			if level > 0 {
				at = append(at, ^i)
			}
			continue
		}
		if level > 0 {
			at = append(at, i)
		}
	}
	return at
}

// closeGaps reads what a close still owes: every wish id the closing word never names, and how many done-test lines it has no line for
func closeGaps(id, body string) closeGap {
	closing, closingAt := section(body, "closing word"), sectionAt(body, "closing word")
	cited := citedIDs(id, strings.Join(closing, "\n"))
	var gap closeGap
	for _, wish := range wishIDs(id, strings.Join(section(body, "wish"), "\n")) {
		if name := strings.TrimPrefix(wish, id+":"); !cited[wish] && !slices.Contains(gap.wishes, name) {
			gap.wishes = append(gap.wishes, name)
		}
	}
	answers, asked := 0, 0
	for _, line := range closing {
		if bulletRow.MatchString(line) {
			answers++
		}
	}
	lines := strings.Split(body, "\n")
	for _, i := range sectionAt(body, "done test") {
		// the closing word may answer it under a sub-heading of that name
		if bulletRow.MatchString(lines[i]) && !slices.Contains(closingAt, i) {
			asked++
		}
	}
	gap.doneTestLines = max(0, asked-answers)
	return gap
}

// closes reads a move to Done or Canceled, the two states a closing word answers to
func closes(state string) bool {
	return strings.EqualFold(state, "Done") || strings.EqualFold(state, "Canceled")
}

// closeFields asks for the ticket's body when the move closes it
func closeFields(state string) []string {
	if closes(state) {
		return []string{"body: issue(id: $id) { description }"}
	}
	return nil
}

// closeChecks runs what a close owes before it moves: the verdict check refuses, and a close to Done past a red landed warns first,
// never refuses (FRM-572 exit 7); reds are the warnings printed
func closeChecks(r *Run, actor string, found setLookup, state, again string) (reds []string, err error) {
	id := found.Issue.Identifier
	if !closes(state) {
		return nil, nil
	}
	if err := closeRefusal(id, state, found.Body.Description); err != nil {
		return nil, err
	}
	if err := homesHold(r, actor, id, found.Body.Description, again); err != nil {
		return nil, err
	}
	if strings.EqualFold(state, "Done") {
		reds = landedReds(r, id)
		for _, red := range reds {
			fmt.Fprintln(os.Stderr, "⚠ x lane landed "+id+": "+red)
		}
	}
	return reds, nil
}

// closeRefusal is the refusal for a close with gaps, nil when it has none
func closeRefusal(id, state, body string) error {
	gap := closeGaps(id, body)
	if len(gap.wishes) == 0 && gap.doneTestLines == 0 {
		return nil
	}
	var owed []string
	if n := len(gap.wishes); n > 0 {
		shown := gap.wishes
		if n > 12 {
			shown = append(shown[:12:12], fmt.Sprintf("… +%d more", n-12))
		}
		owed = append(owed, plural(n, "wish line")+" ("+strings.Join(shown, ", ")+")")
	}
	if gap.doneTestLines > 0 {
		owed = append(owed, plural(gap.doneTestLines, "done-test line"))
	}
	return &Fail{Refused: true, Msg: id + " cannot go " + state + ": its closing word gives no verdict for " + strings.Join(owed, " and ") +
		": each wish line is met, moved (FRM-N) or open → Todo, and each done-test line gets a line of its own",
		Next: "x linear body " + id + ", write the verdicts under ## closing word, then x linear set " + id + " --state " + state}
}
