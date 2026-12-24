package main

import (
	"cmp"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// a wish the closing word says went to other tickets
type movedWish struct {
	line string
	// the wish by the closing ticket, `FRM-1:W2`
	wish string
	// each home as it is typed, its new number with it when there is one: `FRM-9`, `FRM-9:W3`
	homes []string
}

var (
	// what may stand between two ids that share a verdict: `W4, W6 and W7: moved …`
	idJoint = regexp.MustCompile(`^[\s,+/*]*(?:and\s+)?\**$`)
	// the first of these after an id is its verdict, so a «met» that tells of a move is a met
	verdictWord = regexp.MustCompile(`(?i)\b(met|moved|open|done|answered|partly|dropped|superseded|built|kept|cancell?ed)\b`)
	// the way from «moved» to its ticket: `moved: <what> →`, `moved to`, `moved (`, or nothing between them
	moveArrow  = regexp.MustCompile(`^\**\s*:[^;→]*?(?:→|->)\s*`)
	moveMark   = regexp.MustCompile(`^\**\s*(?:\(|→|->|:|—|to\b)?\s*`)
	bareMark   = regexp.MustCompile(`^[:*\s(—–-]*`)
	homeTicket = regexp.MustCompile(`^(?:\s*(?:,|and|\+)\s*)?\[?((?:FRM|BYT)-\d+)\]?(?:\(<?https?:[^)\s]*\))?(?::W(\d+)(?:\s?(?:–|—|-|\.\.|…)\s?W?(\d+)\b)?)?`)
)

func wishRange(prefix, from, to string) []string {
	first, _ := strconv.Atoi(from)
	last := first
	if to != "" {
		last, _ = strconv.Atoi(to)
	}
	var ids []string
	for n := first; n <= min(last, first+500); n++ {
		ids = append(ids, prefix+":W"+strconv.Itoa(n))
	}
	return ids
}

// citedIDs is every wish id a text names, a range opened, a bare one the ticket's own
func citedIDs(id, text string) map[string]bool {
	cited := map[string]bool{}
	for _, at := range wishCited.FindAllStringSubmatch(text, -1) {
		for _, wish := range wishRange(cmp.Or(at[1], id), at[2], cmp.Or(at[3], at[4])) {
			cited[wish] = true
		}
	}
	return cited
}

// movedWishes pairs each id of a closing line with the verdict that follows it, and keeps the moves that name a ticket. a move to a
// `PK-` note, a reminder or a file names none
func movedWishes(id, line string) (moved []movedWish) {
	for at := 0; at < len(line); {
		var ids []string
		end := at
		for {
			next := wishCited.FindStringSubmatchIndex(line[end:])
			if next == nil || ids != nil && !idJoint.MatchString(line[end:end+next[0]]) {
				break
			}
			group := func(n int) string {
				if next[2*n] < 0 {
					return ""
				}
				return line[end+next[2*n] : end+next[2*n+1]]
			}
			ids = append(ids, wishRange(cmp.Or(group(1), id), group(2), cmp.Or(group(3), group(4)))...)
			end += next[1]
		}
		if ids == nil {
			return moved
		}
		at = end
		said := line[end:]
		if next := wishCited.FindStringIndex(said); next != nil {
			said = said[:next[0]]
		}
		verdict := verdictWord.FindStringIndex(said)
		if verdict == nil || !strings.EqualFold(said[verdict[0]:verdict[1]], "moved") {
			continue
		}
		rest := line[end+verdict[1]:]
		// past the next id the arrow is this wish's own only while no other verdict stands before it
		mark := moveArrow.FindString(rest)
		if next := wishCited.FindStringIndex(mark); mark == "" || next != nil && verdictWord.MatchString(mark[next[1]:]) {
			mark = moveMark.FindString(rest)
		}
		rest = rest[len(mark):]
		var homes []string
		for {
			home := homeTicket.FindStringSubmatch(rest)
			if home == nil || homes == nil && !isTicketFirst(home[0]) || homes != nil && home[2] != "" && isNextWish(id, home[1], rest[len(home[0]):]) {
				break
			}
			if home[2] == "" {
				homes = append(homes, home[1])
			} else {
				homes = append(homes, wishRange(home[1], home[2], home[3])...)
			}
			rest = rest[len(home[0]):]
		}
		at = len(line) - len(rest)
		if homes == nil {
			continue
		}
		for _, wish := range ids {
			moved = append(moved, movedWish{strings.TrimSpace(line), wish, homes})
		}
	}
	return moved
}

func isTicketFirst(home string) bool { return !strings.ContainsAny(home[:1], " ,+a") }

// isNextWish tells a second home from the next wish of the line: an id of the closing ticket, or one a verdict of its own follows
func isNextWish(id, ticket, after string) bool {
	for {
		next := wishCited.FindStringIndex(after)
		if next == nil || !idJoint.MatchString(after[:next[0]]) {
			break
		}
		after = after[next[1]:]
	}
	verdict := verdictWord.FindStringIndex(after)
	return ticket == id || verdict != nil && verdict[0] == len(bareMark.FindString(after))
}

type homeIssue struct {
	Identifier  string  `json:"identifier"`
	State       named   `json:"state"`
	Description *string `json:"description"`
}

// homesHold opens each ticket a wish of this one moved to, once: the wish stands there, or the close would lose it
func homesHold(r *Run, actor, id, body, again string) error {
	own := wishIDs(id, strings.Join(section(body, "wish"), "\n"))
	var moved []movedWish
	var asked []string
	for _, line := range section(body, "closing word") {
		for _, move := range movedWishes(id, line) {
			if !slices.Contains(own, move.wish) {
				continue
			}
			moved = append(moved, move)
			for _, home := range move.homes {
				if ticket, _, _ := strings.Cut(home, ":"); ticket != id && !slices.Contains(asked, ticket) {
					asked = append(asked, ticket)
				}
			}
		}
	}
	if len(moved) == 0 {
		return nil
	}
	homes, err := readHomes(r, actor, asked)
	if err != nil {
		return &Fail{Msg: id + " stays as it was: the homes its closing word names, " + strings.Join(asked, ", ") + ", did not read: " + err.Error(), Next: again}
	}
	var lost []string
	for _, move := range moved {
		if why := move.lostIn(homes); why != "" {
			lost = append(lost, "«"+move.line+"»: "+why)
		}
	}
	if len(lost) == 0 {
		return nil
	}
	return &Fail{Refused: true, Msg: id + " cannot close, a wish that moved does not stand in its new home:\n" + strings.Join(slices.Compact(lost), "\n"),
		Next: "put the wish there with its old id, or correct the verdict under ## closing word, then " + again}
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
		fields = append(fields, alias+": issue(id: $"+alias+") { identifier state { name } description }")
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
func (m movedWish) lostIn(homes map[string]homeIssue) string {
	var why []string
	seen := map[string]bool{}
	for _, home := range m.homes {
		ticket, _, _ := strings.Cut(home, ":")
		held, isRead := homes[ticket]
		if !isRead || seen[ticket] {
			continue
		}
		seen[ticket] = true
		text := deref(held.Description)
		// the wish under each id it goes by there: the old one, the new ones typed, and the number of a line that cites the old one
		names, stands := []string{m.wish}, false
		for _, line := range section(text, "wish") {
			own := wishIDs(ticket, line)
			if citedIDs(ticket, line)[m.wish] {
				names, stands = append(names, own...), true
			}
			for _, typed := range m.homes {
				if slices.Contains(own, typed) {
					names, stands = append(names, typed), true
				}
			}
		}
		closing := citedIDs(ticket, strings.Join(section(text, "closing word"), "\n"))
		switch {
		case !stands:
			why = append(why, ticket+" holds no "+m.wish+" in its wish, by its old id or a new one")
		case strings.EqualFold(held.State.Name, "Canceled"):
			why = append(why, ticket+" is Canceled")
		case strings.EqualFold(held.State.Name, "Done") && !slices.ContainsFunc(names, func(name string) bool { return closing[name] }):
			why = append(why, ticket+" is Done and its closing word says nothing of "+m.wish)
		default:
			return ""
		}
	}
	return strings.Join(why, "; ")
}
