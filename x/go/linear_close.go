package main

import (
	"cmp"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strings"
)

// a ticket goes Done or Canceled only when its closing word gives each wish W-line a verdict (met, moved FRM-N, open → Todo) and each
// done-test line a line of its own: crow's catch, four bad closes on 3 Dec. here a verdict is the id
// standing in the closing word; where a ticket is named beside it, linear_close_homes.go reads it too

const (
	fleetName = `(?:dima|clio|wing|tilde|codie|sixth sense|crow|duet|wishkeeper)\b`
	stampDay  = `(?:\d{4}-\d\d-\d\d|\d{1,2} [A-Z][a-z]{2})\b`
)

var (
	// an id in the closing word, alone or the first of a range: `W3`, `FRM-8:W1`, `W1–W4`, `FRM-5:W1–3`, its ticket plain or as the
	// link linear makes of it, `[FRM-8](…):W1`
	wishCited = regexp.MustCompile(`(?:\[?((?:FRM|BYT|PK)-\d+)\]?(?:\([^)\s]*\))?:)?\bW(\d+)\b(?:(?:–|—|-|\.\.|…)W?(\d+)\b|\s?(?:–|—|-|\.\.|…)\s?W(\d+)\b)?`)
	// a wish line of the ticket's own, wherever it stands: `* W3 (24 Dec, dima): …`, `**FRM-8:W3 (…`, `* [ ] **W3–W5** (…`
	ownWish = regexp.MustCompile(`^\s*(?:(?:[*+-]|\d+[.)])\s+(?:\[[ xX]\]\s+)?\**|\*\*)(?:\[?((?:FRM|BYT)-\d+)\]?(?:\([^)\s]*\))?:)?W(\d+)(?:\s?[–—-]\s?W?(\d+))?\** \(`)
	// how a wish line's stamp opens: dima, a day and who said it either way round, or the id it had before. a day alone is a note of progress
	wishStamp = regexp.MustCompile(`^(?:dima\s*[,)]|` + fleetName + `, ` + stampDay + `|` + stampDay + `[^,()]{0,12}, ` + fleetName + `|(?:was|from) (?:PK|FRM|BYT)-\d)`)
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

// ownWishes is the number of each wish line a ticket holds of its own, in the order they stand, under any heading but the closing word
func ownWishes(id, body string) (names []string) {
	eachOwnWish(id, body, func(_ int, name, _ string) { names = append(names, name) })
	return names
}

// wishHolders counts the lines that hold each number: one in the wish part, or one with a stamp anywhere. a line of another part that
// names a wish again, `W1 (the door): built`, holds none, unless the number has no such line at all
func wishHolders(id, body string) map[string]int {
	wish, holders, unstamped, seen := sectionAt(body, "wish"), map[string]int{}, map[string]int{}, map[string]bool{}
	eachOwnWish(id, body, func(i int, name, inParens string) {
		// the same line noted a second time is the same wish
		if copied := name + " " + strings.TrimSpace(inParens); seen[copied] {
			return
		} else {
			seen[copied] = true
		}
		if slices.Contains(wish, i) || wishStamp.MatchString(inParens) {
			holders[name]++
		} else {
			unstamped[name]++
		}
	})
	for name, n := range unstamped {
		holders[name] = cmp.Or(holders[name], n)
	}
	return holders
}

func eachOwnWish(id, body string, found func(line int, name, inParens string)) {
	closing, fenced := sectionAt(body, "closing word"), fencedLines(body)
	for i, line := range strings.Split(body, "\n") {
		at := ownWish.FindStringSubmatchIndex(line)
		if at == nil || at[2] >= 0 && line[at[2]:at[3]] != id || fenced[i] || slices.Contains(closing, i) {
			continue
		}
		to := ""
		if at[6] >= 0 {
			to = line[at[6]:at[7]]
		}
		for _, wish := range wishRange(id, line[at[4]:at[5]], to) {
			found(i, strings.TrimPrefix(wish, id+":"), line[at[1]:])
		}
	}
}

// where a strike stood
const struckOut = "\x00"

// verdictLines is the closing word with nothing shown in a fence or a quote, a mark where something was struck out: what a verdict may
// stand in
func verdictLines(body string) []string {
	lines := section(outsideFences(body), "closing word")
	for i, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), ">") {
			lines[i] = ""
		}
	}
	return strings.Split(struckBy(strings.Join(lines, "\n"), struckOut), "\n")
}

// answeredIDs is every wish id the closing word names. where a strike stands beside it, only a verdict right after the id counts: any
// other word there may be what is left of the struck one
func answeredIDs(id string, closing []string) map[string]bool {
	answered := map[string]bool{}
	for _, item := range closingItems(closing) {
		for at := 0; at < len(item); {
			ids, end := idRun(id, item[at:])
			if ids == nil {
				break
			}
			// what stands right before the id, past the verdict of the one ahead of it
			ahead := item[at : at+wishCited.FindStringIndex(item[at:])[0]]
			ahead = ahead[strings.LastIndexAny(ahead, "·;,|")+1:]
			at += end
			part := upToNextWish(item[at:])
			left := strings.ReplaceAll(part, struckOut, "")
			if strings.Contains(ahead+part, struckOut) && !ownVerdict.MatchString(left) && !labelledVerdict.MatchString(left) && !moveNext.MatchString(left) {
				continue
			}
			for _, wish := range ids {
				answered[wish] = true
			}
		}
	}
	return answered
}

// closeGaps reads what a close still owes: every wish id the closing word never names, and how many done-test lines it has no line for
func closeGaps(id, body string) closeGap {
	closing, closingAt := verdictLines(body), sectionAt(body, "closing word")
	cited := answeredIDs(id, closing)
	var gap closeGap
	for _, wish := range wishIDs(id, strings.Join(section(body, "wish"), "\n")) {
		if name := strings.TrimPrefix(wish, id+":"); !cited[wish] && !slices.Contains(gap.wishes, name) {
			gap.wishes = append(gap.wishes, name)
		}
	}
	for _, name := range ownWishes(id, body) {
		if !cited[id+":"+name] && !slices.Contains(gap.wishes, name) {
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
func closeChecks(r *Run, actor string, found setLookup, errs []gqlError, state, again string) (reds []string, err error) {
	id := found.Issue.Identifier
	if !closes(state) {
		return nil, nil
	}
	isUnread := slices.ContainsFunc(errs, func(e gqlError) bool { return len(e.Path) > 0 && fmt.Sprint(e.Path[0]) == "body" })
	if found.Body.Description == nil || isUnread {
		return nil, &Fail{Refused: true, Msg: id + " cannot go " + state + ": linear did not give its text, so its wishes were not read", Next: again}
	}
	body := *found.Body.Description
	if err := closeRefusal(id, state, body); err != nil {
		return nil, err
	}
	if err := homesHold(r, actor, id, body, again); err != nil {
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
	const thenClose = ", then x linear set "
	if _, at := readFences(body); at >= 0 {
		return &Fail{Refused: true, Msg: fmt.Sprintf("%s cannot go %s: the code fence on line %d of its text is never closed, so nothing below it reads", id, state, at+1),
			Next: "x linear body " + id + ", close the fence" + thenClose + id + " --state " + state}
	}
	var twice []string
	holders := wishHolders(id, body)
	for _, name := range ownWishes(id, body) {
		if holders[name] > 1 && !slices.Contains(twice, name) {
			twice = append(twice, name)
		}
	}
	if len(twice) > 0 {
		return &Fail{Refused: true, Msg: id + " cannot go " + state + ": two of its wish lines share a number, " + strings.Join(twice, ", ") + ", so one verdict would close both",
			Next: "x linear body " + id + ", give one of the two a free number" + thenClose + id + " --state " + state}
	}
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
