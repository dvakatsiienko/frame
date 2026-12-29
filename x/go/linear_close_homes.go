package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

type homeIssue struct {
	Identifier  string  `json:"identifier"`
	State       named   `json:"state"`
	Trashed     bool    `json:"trashed"`
	Description *string `json:"description"`
}

// closingMoves is what a ticket's closing word says went elsewhere: the wishes with a home x read, and those x read no verdict for where
// a ticket is named, unless another line of the closing word ends the wish or tells its home
func closingMoves(id, body string) (moved, unread []wishVerdict) {
	own := wishIDs(id, strings.Join(section(body, "wish"), "\n"))
	for _, name := range ownWishes(id, body) {
		own = append(own, id+":"+name)
	}
	// the lines that settle a wish: a range's «met» says nothing for the one its own line then takes out
	items, settled := closingItems(closingLines(body)), map[string][]string{}
	var about ticketsAbout
	about.isBeside = slices.ContainsFunc(items, func(item string) bool {
		line := plainLine(item)
		return !wishCited.MatchString(line) && !doneTestLine.MatchString(line) && namesHome(id, id, line)
	})
	for _, item := range items {
		if line := strings.TrimSpace(plainLine(item)); heading.MatchString(item) || strings.HasSuffix(line, ":") {
			about.isOver = namesHome(id, id, line)
		}
		said := wishVerdicts(id, item, about)
		// a wish the reader passed over, as another ticket's in `FRM-9 (W2)`, is one it did not read
		for wish := range citedIDs(id, item) {
			if slices.Contains(own, wish) && namesHome(id, wish, plainLine(item)) && !slices.ContainsFunc(said, func(v wishVerdict) bool { return v.wish == wish }) {
				unread = append(unread, wishVerdict{line: strings.TrimSpace(item), ticket: id, wish: wish})
			}
		}
		for _, said := range said {
			switch {
			case !slices.Contains(own, said.wish):
			case said.isUnread:
				unread = append(unread, said)
			case said.homes != nil:
				moved, settled[said.wish] = append(moved, said), append(settled[said.wish], said.line)
			case endsWish.MatchString(said.word):
				settled[said.wish] = append(settled[said.wish], said.line)
			}
		}
	}
	return moved, slices.DeleteFunc(unread, func(said wishVerdict) bool {
		return slices.ContainsFunc(settled[said.wish], func(line string) bool { return line != said.line })
	})
}

// closingLines is the closing word with its headings, for one may name the home of all under it
func closingLines(body string) (under []string) {
	lines, fenced := strings.Split(body, "\n"), fencedLines(body)
	for _, i := range sectionWithHeadings(body, "closing word") {
		if at := max(i, ^i); !fenced[at] {
			under = append(under, lines[at])
		}
	}
	return under
}

// homesHold opens each ticket a wish of this one moved to, once: the wish stands there, or the close would lose it. a wish x cannot
// follow is refused too, since nobody would look
func homesHold(r *Run, actor, id, body, again string) error {
	moved, unread := closingMoves(id, body)
	var asked, lost []string
	for _, said := range moved {
		for _, home := range said.homes {
			if ticket := ticketOf(home); ticket != id && !slices.Contains(asked, ticket) {
				asked = append(asked, ticket)
			}
		}
	}
	for _, said := range unread {
		lost = append(lost, "«"+said.line+"»: x cannot read where "+said.wish+" went; write it as one of these: "+shapesFor(strings.TrimPrefix(said.wish, id+":")))
	}
	homes, err := readHomes(r, actor, asked)
	if err != nil {
		return &Fail{Msg: id + " stays as it was: the homes its closing word names, " + strings.Join(asked, ", ") + ", did not read: " + err.Error(), Next: again}
	}
	for _, said := range moved {
		if why := said.lostIn(homes); why != "" {
			lost = append(lost, "«"+said.line+"»: "+why)
		}
	}
	if len(lost) == 0 {
		return nil
	}
	return &Fail{Refused: true, Msg: id + " cannot close, a wish that moved does not stand in its new home:\n" + strings.Join(slices.Compact(lost), "\n"),
		Next: "put the wish there with its old id, or correct the verdict under ## closing word, then " + again}
}

// shapesFor writes out the lines x reads for a wish
func shapesFor(wish string) string {
	return "«* " + wish + " met», or answered, dropped, superseded, canceled; «* " + wish + " moved → FRM-9», or FRM-9:W5 where it got a new number; «* " + wish + " open → <who has it>», with no ticket named"
}

// endedIn is each wish a home's own closing word ends or sends on
func endedIn(id, body string) map[string]bool {
	ended := map[string]bool{}
	for _, item := range closingItems(closingLines(body)) {
		for _, said := range wishVerdicts(id, item, ticketsAbout{}) {
			ended[said.wish] = ended[said.wish] || said.word == "moved" || endsWish.MatchString(said.word)
		}
	}
	return ended
}

func readHomes(r *Run, actor string, ids []string) (map[string]homeIssue, error) {
	homes := map[string]homeIssue{}
	if len(ids) == 0 {
		return homes, nil
	}
	var params, fields []string
	vars := map[string]any{}
	for i, id := range ids {
		alias := "h" + strconv.Itoa(i)
		params, vars[alias] = append(params, "$"+alias+": String!"), id
		fields = append(fields, alias+": issue(id: $"+alias+") { identifier trashed state { name } description }")
	}
	var data map[string]json.RawMessage
	var errs []gqlError
	var err error
	r.Wait("opening "+strings.Join(ids, ", "), func() {
		data, errs, err = gql(actor, "query("+strings.Join(params, ", ")+") { "+strings.Join(fields, " ")+" }", vars)
	})
	if err != nil {
		return nil, err
	}
	for i, id := range ids {
		var home homeIssue
		if json.Unmarshal(data["h"+strconv.Itoa(i)], &home) != nil || home.Identifier == "" {
			if len(errs) > 0 {
				return nil, fmt.Errorf("%s", errs[0].Message)
			}
			return nil, fmt.Errorf("no answer for %s", id)
		}
		homes[id] = home
	}
	return homes, nil
}

// lostIn says why none of its homes keeps the wish, "" when one does. a home that is done must have settled it in its own closing word
func (v wishVerdict) lostIn(homes map[string]homeIssue) string {
	var why []string
	seen := map[string]bool{}
	for _, home := range v.homes {
		ticket := ticketOf(home)
		if seen[ticket] {
			continue
		}
		seen[ticket] = true
		if ticket == v.ticket {
			why = append(why, ticket+" is the ticket that closes")
			continue
		}
		held, isRead := homes[ticket]
		if !isRead {
			continue
		}
		text := deref(held.Description)
		stand := v.standingIn(ticket, text)
		closing := endedIn(ticket, text)
		state := held.State.Name
		switch {
		case len(stand.names) == 0:
			reason := ticket + " holds no " + v.wish + " in its wish by its old id, and the line gives no new one, typed whole: " + ticket + ":W5"
			if stand.lacks != nil {
				reason += "; " + strings.Join(stand.lacks, ", ") + " is not there"
			}
			why = append(why, reason)
		case stand.lacks != nil:
			why = append(why, ticket+" holds "+v.wish+", and no "+strings.Join(stand.lacks, ", "))
		case held.Trashed:
			why = append(why, ticket+" is in linear's trash")
		case strings.EqualFold(state, "Canceled") || strings.EqualFold(state, "Duplicate"):
			why = append(why, ticket+" is "+state)
		case strings.EqualFold(state, "Done") && !slices.ContainsFunc(stand.names, func(all []string) bool {
			return !slices.ContainsFunc(all, func(name string) bool { return !closing[name] })
		}):
			why = append(why, ticket+" is Done and its closing word ends no "+v.wish)
		default:
			return ""
		}
	}
	return strings.Join(why, "; ")
}

// how a wish stands in a home: each way it is named there, the ids of one way all needed; and the typed numbers the home lacks
type standing struct {
	names [][]string
	lacks []string
}

// a line that says where it came from: `* from FRM-288's re-sign: the voice list (W34, W35)`
var takenFrom = regexp.MustCompile(`\b(?:from|was) \[?(?:FRM|BYT|PK)-\d+\b`)

// standingIn looks for the old id on a wish line, or on an item anywhere else that says it took the wish, and for the new numbers in the
// wish: numbers typed for a home must all stand, or a range would close over the wishes its end lost
func (v wishVerdict) standingIn(ticket, text string) (stand standing) {
	inWish, fenced := sectionAt(text, "wish"), fencedLines(text)
	keepsNone := slices.Concat(sectionAt(text, "closing word"), sectionAt(text, "not in scope"), sectionAt(text, "out of scope"))
	numbers := map[string]bool{}
	for i, line := range strings.Split(text, "\n") {
		isWish := slices.Contains(inWish, i)
		isTaken := bulletRow.MatchString(line) && (itemStamp.MatchString(plainLine(line)) || takenFrom.MatchString(line))
		if fenced[i] || slices.Contains(keepsNone, i) || !isWish && !isTaken {
			continue
		}
		own := wishIDs(ticket, line)
		isOld := citesOld(ticket, line, v.wish)
		if isOld {
			stand.names = append(stand.names, []string{v.wish})
			for _, name := range own {
				stand.names = append(stand.names, []string{name})
			}
		}
		for _, name := range own {
			numbers[name] = numbers[name] || isWish || isOld
		}
	}
	isTyped := func(home string) bool { return strings.HasPrefix(home, ticket+":") }
	typed := slices.DeleteFunc(slices.Clone(v.homes), func(home string) bool { return !isTyped(home) })
	if len(typed) == 0 {
		typed = slices.DeleteFunc(slices.Clone(v.later), func(home string) bool { return !isTyped(home) })
	}
	for _, name := range typed {
		if !numbers[name] {
			stand.lacks = append(stand.lacks, name)
		}
	}
	if len(typed) > 0 && stand.lacks == nil {
		stand.names = append(stand.names, typed)
	}
	return stand
}

// the ids a parenthesis opens with, and an item's stamp, the parenthesis right after its id
var (
	idsOpenParens = regexp.MustCompile(`\((` + idList + `)`)
	itemStamp     = regexp.MustCompile(`^\W*(?:(?:FRM|BYT|PK)-\d+:)?W\d+\s*\(([^)]*)\)`)
)

// citesOld says a home's line took the wish: it opens with the old id, its stamp holds it, or it says so by «was» or «from», the bare
// numbers beside that id the old ticket's too: `(was FRM-1:W2, W3)`, `from FRM-1's re-sign … (W2)`. a mention elsewhere is talk
func citesOld(ticket, line, wish string) bool {
	line = plainLine(line)
	if slices.Contains(wishIDs(ticket, line), wish) {
		return true
	}
	if stamp := itemStamp.FindStringSubmatch(line); stamp != nil && citedIDs(ticket, stamp[1])[wish] {
		return true
	}
	old := ticketOf(wish)
	for _, at := range regexp.MustCompile(`(?i)\b(?:was|from)\s+`+old+`\b`).FindAllStringIndex(line, -1) {
		tail := line[at[1]-len(old):]
		if strings.HasPrefix(tail, old+":W") {
			if ids, _ := idRun(old, tail); slices.Contains(ids, wish) {
				return true
			}
		}
		for _, held := range idsOpenParens.FindAllStringSubmatch(tail, -1) {
			if citedIDs(old, held[1])[wish] {
				return true
			}
		}
	}
	return false
}
