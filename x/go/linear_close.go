package main

import (
	"cmp"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
)

// a ticket goes Done or Canceled only when its closing word gives each wish W-line a verdict (met, moved FRM-N, open → Todo) and each
// done-test line a line of its own: crow's catch, four bad closes on 3 Dec. a verdict is the id standing in the closing word, the
// reading of «met» or «moved» is clio's

var (
	// a wish line opens a top-level bullet with its id: `FRM-5:W3`, or a bare `W3` of the ticket's own
	closeWishLine = regexp.MustCompile(`^[*-]\s+(?:((?:FRM|BYT|PK)-\d+):)?W(\d+)\b`)
	// an id in the closing word, alone or the first of a range: `W3`, `FRM-8:W1`, `W1–W4`, `FRM-5:W1–3`
	wishCited = regexp.MustCompile(`(?:((?:FRM|BYT|PK)-\d+):)?\bW(\d+)\b(?:\s?(?:–|—|-|\.\.|…)\s?W?(\d+)\b)?`)
	bulletRow = regexp.MustCompile(`^\s*[*-]\s+`)
)

type closeGap struct {
	wishes        []string
	doneTestLines int
}

// section is the lines under the heading that names key, to the next heading
func section(body, key string) []string {
	var lines []string
	in := false
	for line := range strings.SplitSeq(body, "\n") {
		switch {
		case heading.MatchString(line):
			in = strings.Contains(strings.ToLower(line), key)
		case in:
			lines = append(lines, line)
		}
	}
	return lines
}

// closeGaps reads what a close still owes: every wish id the closing word never names, and how many done-test lines it has no line for
func closeGaps(id, body string) closeGap {
	cited := map[string]bool{}
	closing := section(body, "closing word")
	for _, at := range wishCited.FindAllStringSubmatch(strings.Join(closing, "\n"), -1) {
		prefix := cmp.Or(at[1], id)
		from, _ := strconv.Atoi(at[2])
		to := from
		if at[3] != "" {
			to, _ = strconv.Atoi(at[3])
		}
		for n := from; n <= min(to, from+500); n++ {
			cited[prefix+":W"+strconv.Itoa(n)] = true
		}
	}
	var gap closeGap
	for _, line := range section(body, "wish") {
		if at := closeWishLine.FindStringSubmatch(line); at != nil {
			prefix := cmp.Or(at[1], id)
			if !cited[prefix+":W"+at[2]] {
				name := "W" + at[2]
				if prefix != id {
					name = prefix + ":" + name
				}
				gap.wishes = append(gap.wishes, name)
			}
		}
	}
	answers, asked := 0, 0
	for _, line := range closing {
		if bulletRow.MatchString(line) {
			answers++
		}
	}
	for _, line := range section(body, "done test") {
		if bulletRow.MatchString(line) {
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
func closeChecks(r *Run, found setLookup, state string) (reds []string, err error) {
	id := found.Issue.Identifier
	if !closes(state) {
		return nil, nil
	}
	if err := closeRefusal(id, state, found.Body.Description); err != nil {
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
