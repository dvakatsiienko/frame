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
	Description *string `json:"description"`
}

// homesHold opens each ticket a wish of this one moved to, once: the wish stands there, or the close would lose it. a move x cannot
// read is refused too, since nobody would look
func homesHold(r *Run, actor, id, body, again string) error {
	own := wishIDs(id, strings.Join(section(body, "wish"), "\n"))
	var moved, unread []wishVerdict
	var asked []string
	settled := map[string]bool{}
	for _, line := range closingItems(section(body, "closing word")) {
		for _, said := range wishVerdicts(id, line) {
			switch {
			case !slices.Contains(own, said.wish):
			case said.isUnread:
				unread = append(unread, said)
			case said.homes != nil:
				moved = append(moved, said)
				settled[said.wish] = true
				for _, home := range said.homes {
					if ticket := ticketOf(home); ticket != id && !slices.Contains(asked, ticket) {
						asked = append(asked, ticket)
					}
				}
			case said.word != "":
				settled[said.wish] = true
			}
		}
	}
	var lost []string
	for _, said := range unread {
		if !settled[said.wish] {
			_, number, _ := strings.Cut(said.wish, ":")
			lost = append(lost, "«"+said.line+"»: x cannot read where "+said.wish+" went; write «* "+number+" moved → <ticket>», or its verdict right after its id, a note or a reminder with no ticket beside it")
		}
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
		closing := citedIDs(ticket, strings.Join(section(text, "closing word"), "\n"))
		state := held.State.Name
		switch {
		case len(stand.names) == 0:
			reason := ticket + " holds no " + v.wish + " in its wish, by its old id or a new one"
			if stand.lacks != nil {
				reason += "; " + strings.Join(stand.lacks, ", ") + " is not there"
			}
			why = append(why, reason)
		case strings.EqualFold(state, "Canceled") || strings.EqualFold(state, "Duplicate"):
			why = append(why, ticket+" is "+state)
		case strings.EqualFold(state, "Done") && !slices.ContainsFunc(stand.names, func(all []string) bool {
			return !slices.ContainsFunc(all, func(name string) bool { return !closing[name] })
		}):
			why = append(why, ticket+" is Done and its closing word says nothing of "+v.wish)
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
	inWish, inClosing, fenced := sectionAt(text, "wish"), sectionAt(text, "closing word"), fencedLines(text)
	numbers := map[string]bool{}
	for i, line := range strings.Split(text, "\n") {
		isWish := slices.Contains(inWish, i)
		isTaken := bulletRow.MatchString(line) && (wishItem.MatchString(line) || takenFrom.MatchString(line))
		if fenced[i] || slices.Contains(inClosing, i) || !isWish && !isTaken {
			continue
		}
		own := wishIDs(ticket, line)
		if citesOld(ticket, line, v.wish) {
			stand.names = append(stand.names, []string{v.wish})
			for _, name := range own {
				stand.names = append(stand.names, []string{name})
			}
		}
		for _, name := range own {
			numbers[name] = numbers[name] || isWish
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

// citesOld reads an old id on a home's line. past a mention of the old ticket a bare number is that ticket's: `(was FRM-1:W2, W3)`
func citesOld(ticket, line, wish string) bool {
	line = plainLine(line)
	if citedIDs(ticket, line)[wish] {
		return true
	}
	old := ticketOf(wish)
	at := regexp.MustCompile(`\b` + old + `\b`).FindStringIndex(line)
	return at != nil && old != ticket && citedIDs(old, line[at[0]:])[wish]
}
