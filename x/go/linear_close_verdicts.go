package main

import (
	"cmp"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// wishVerdict is what a closing line says of one wish
type wishVerdict struct {
	// the line as it is typed, and the ticket that closes by it
	line, ticket string
	// the wish by its own ticket, `FRM-1:W2`
	wish string
	// the word that judges it, in small letters; "" when the line has none after its id
	word string
	// where a moved one went, as it is typed, the new number with it when there is one: `FRM-9`, `FRM-9:W3`
	homes []string
	// the numbers the line gives a home further on: `moved (FRM-9): the door, now FRM-9:W5`
	later []string
	// its line names a ticket, and x reads neither a verdict nor a home for it
	isUnread bool
}

var (
	// what may stand between two ids that share a verdict: `W4, W6 and W7: moved …`
	idJoint = regexp.MustCompile(`^[\s,+/&]*(?:(?:and|or)\s+)?$`)
	// the first of these after an id is its verdict, so a «met» that tells of a move is a met
	verdictWord = regexp.MustCompile(`(?i)\b(met|moved|open|done|answered|partly|dropped|superseded|built|kept|cancell?ed)\b`)
	deniedWord  = regexp.MustCompile(`(?i)(?:\b(?:not|never|nor)|n[\x27’]t)(?:\s+\pL+){0,2}\s+$`)
	// a wish that is any of these may still have moved, whole or in part: `partly met, the rest moved to FRM-9`
	halfVerdict = regexp.MustCompile(`^(?:open|partly|kept|built)$`)
	// `the open door` is no verdict, `open → Todo` is one
	plainWordNext = regexp.MustCompile(`^\s+\pL`)
	tellsOfMove   = regexp.MustCompile(`(?i)\bmoved\b|→|->`)
	movedWord     = regexp.MustCompile(`(?i)\bmoved\b`)
	anyTicket     = regexp.MustCompile(`\b(?:FRM|BYT|PK)-\d+\b`)

	// the way from «moved» to its ticket, the plain ones first: `moved: <what> →`; `moved to`, `moved (`, or nothing between them; a mark;
	// a few words that end in the way: `moved whole to`, `moved, now`
	moveArrow = regexp.MustCompile(`^\s*:[^;→]*?(?:→|->)\s*`)
	moveMark  = regexp.MustCompile(`^\s*(?:\(|→|->|:|—|to\b)?\s*`)
	moveSign  = regexp.MustCompile(`^([^\pL\pN;.,]{1,12})(?:FRM|BYT)-\d`)
	moveWords = regexp.MustCompile(`^([^;.]{0,40}?(?:\b(?:to|into|now|ticket)\s+|(?:→|->|—|\()\s*)(?:ticket\s+)?)(?:FRM|BYT)-\d`)
	otherWish = regexp.MustCompile(`\bW\d|\bPK-\d`)
	// `W2 → FRM-9`, a move that needs no word
	bareMove = regexp.MustCompile(`^[\s:(|]*(?:→|->)\s*(?:FRM|BYT)-\d`)
	// what leads to a new number further on, and what a wrapped line leaves unsaid
	numberAhead = regexp.MustCompile(`(?i)(?:\b(?:now|as)|→|->)\s*$`)
	leadsOn     = regexp.MustCompile(`(?i)(?:\b(?:moved|to|into|now)|→|->|[:(,])[\s*_]*$`)
	bareMark    = regexp.MustCompile(`^[:\s(—–-]*`)
	homeTicket  = regexp.MustCompile(`^(?:\s*(?:,|and\b|or\b|&|\+|/)\s*)?\[?((?:FRM|BYT)-\d+)\b\]?(?::W(\d+)(?:\s?(?:–|—|-|\.\.|…)\s?W?(\d+)\b)?)?`)

	typedTicket = regexp.MustCompile(`(?i)\b(?:frm|byt|pk)-\d`)
	typedLink   = regexp.MustCompile(`\[([^\]]*)\]\([^)\s]*\)`)
	linkedID    = regexp.MustCompile(`^(?:FRM|BYT|PK)-\d+(?::W\d+)?\b`)
	looseMark   = regexp.MustCompile(`(^|\W)_+|_+(\W|$)`)
	idList      = `W\d+(?:\s?[–—-]\s?W?\d+)?(?:(?:\s*[,&+/]\s*|\s+)(?:(?:and|or)\s+)?W\d+(?:\s?[–—-]\s?W?\d+)?)*`
	movedAhead  = regexp.MustCompile(`(?i)^(\W*)moved\s*(?:(?:to|into)\s+|→\s*|->\s*|:\s*)?((?:FRM|BYT)-\d+)\s*(?::\s+|—\s*|\(\s*)(` + idList + `)\)?(\s*(?:[;.].*)?)$`)
	idsInParens = regexp.MustCompile(`\b((?:FRM|BYT)-\d+)\s+\((` + idList + `)\)`)
	bareNumber  = regexp.MustCompile(`\bW\d+`)
	rangeInWord = regexp.MustCompile(`\b(W\d+) to (W\d+)\b`)
	idAhead     = regexp.MustCompile(`^\W*(?:\[?(?:FRM|BYT|PK)-\d+\]?(?:\([^)\s]*\))?:)?W\d+\b`)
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

// closingItems joins an item's wrapped lines and the bullets under it that name no wish: its verdict may stand there
func closingItems(lines []string) (items []string) {
	isOpen, depth := false, 0
	for _, line := range lines {
		bare := strings.TrimSpace(line)
		indent := len(line) - len(strings.TrimLeft(line, " \t"))
		var isOwn bool
		switch {
		case bare == "" || heading.MatchString(line) || strings.HasPrefix(bare, "|"):
			isOwn = true
		case bulletRow.MatchString(line):
			isOwn = indent <= depth || wishCited.MatchString(line)
		case idAhead.MatchString(line):
			isOwn = len(items) == 0 || !leadsOn.MatchString(items[len(items)-1])
		}
		if isOpen && !isOwn {
			items[len(items)-1] += " " + bulletRow.ReplaceAllString(bare, "")
			continue
		}
		items, depth = append(items, line), indent
		isOpen = bare != "" && !heading.MatchString(line) && !strings.HasPrefix(bare, "|")
	}
	return items
}

// plainLine is a closing line without its marks and its links, and three ways to write ids made one
func plainLine(line string) string {
	line = typedLink.ReplaceAllStringFunc(line, func(link string) string {
		text := typedLink.FindStringSubmatch(link)[1]
		return cmp.Or(linkedID.FindString(text), text)
	})
	line = strings.NewReplacer("*", "", "`", "").Replace(line)
	line = typedTicket.ReplaceAllStringFunc(line, strings.ToUpper)
	line = looseMark.ReplaceAllString(line, "$1$2")
	line = rangeInWord.ReplaceAllString(line, "$1–$2")
	line = movedAhead.ReplaceAllString(line, "$1$3 moved to $2$4")
	return idsInParens.ReplaceAllStringFunc(line, func(typed string) string {
		m := idsInParens.FindStringSubmatch(typed)
		return bareNumber.ReplaceAllString(m[2], m[1]+":$0")
	})
}

// wishVerdicts pairs each id of a closing line with the verdict that follows it. a move to a `PK-` note, a reminder or a file has no home
func wishVerdicts(id, typed string) (verdicts []wishVerdict) {
	line, before := plainLine(typed), ""
	for at := 0; at < len(line); {
		ids, end := idRun(id, line[at:])
		if ids == nil {
			break
		}
		at += end
		if verdicts == nil {
			before = wishCited.ReplaceAllString(line[:at], "")
		}
		said, used := verdictIn(id, ids, before, line[at:])
		at += used
		said.line, said.ticket = strings.TrimSpace(typed), id
		for _, wish := range ids {
			said.wish = wish
			verdicts = append(verdicts, said)
		}
	}
	// `done test 12 met as re-signed (W42–W45)`: one word for the whole line, and none of a move
	isJudgedAhead := verdictWord.MatchString(before) && !tellsOfMove.MatchString(line)
	for i, v := range verdicts {
		verdicts[i].isUnread = v.word == "" && !isJudgedAhead && namesHome(id, v.wish, line) || v.word == "moved" && v.homes == nil && v.isUnread
	}
	return verdicts
}

// idRun is the next ids of a text that share a verdict, and where they end
func idRun(id, text string) (ids []string, end int) {
	for {
		next := wishCited.FindStringSubmatchIndex(text[end:])
		if next == nil || ids != nil && !idJoint.MatchString(text[end:end+next[0]]) {
			return ids, end
		}
		group := func(n int) string {
			if next[2*n] < 0 {
				return ""
			}
			return text[end+next[2*n] : end+next[2*n+1]]
		}
		ids = append(ids, wishRange(cmp.Or(group(1), id), group(2), cmp.Or(group(3), group(4)))...)
		end += next[1]
	}
}

// verdictIn reads the text after some ids: their verdict, and how far it goes. before is what the line says ahead of its first id
func verdictIn(id string, ids []string, before, text string) (said wishVerdict, used int) {
	upToNext := text
	if next := wishCited.FindStringIndex(text); next != nil {
		upToNext = text[:next[0]]
	}
	word, end := firstVerdict(upToNext)
	if word == "" && bareMove.MatchString(text) {
		word, end = "moved", 0
	}
	said.word = word
	if word != "moved" {
		return said, 0
	}
	homes, used := homesIn(id, text[end:])
	used += end
	if said.homes = homes; homes == nil {
		said.isUnread = namesHome(id, ids[0], before+ownPart(id, ids[0], text))
		return said, used
	}
	for {
		next := wishCited.FindStringSubmatch(text[used:])
		if next == nil || next[1] == "" || !numberAhead.MatchString(text[used:used+wishCited.FindStringIndex(text[used:])[0]]) || !slices.ContainsFunc(homes, func(home string) bool { return ticketOf(home) == next[1] }) {
			return said, used
		}
		said.later = append(said.later, wishRange(next[1], next[2], cmp.Or(next[3], next[4]))...)
		used += wishCited.FindStringIndex(text[used:])[1]
	}
}

// firstVerdict passes over a word that is denied, an «open» that tells of a thing and a half verdict, when a better one follows; past a
// half one only «moved» is better
func firstVerdict(text string) (word string, end int) {
	passed, passedEnd := "", 0
	isHalf := false
	for _, at := range verdictWord.FindAllStringIndex(text, -1) {
		word := strings.ToLower(text[at[0]:at[1]])
		isDenied := deniedWord.MatchString(text[:at[0]])
		isThing := word == "open" && plainWordNext.MatchString(text[at[1]:])
		if !isDenied && !isThing && !halfVerdict.MatchString(word) && (!isHalf || word == "moved") {
			return word, at[1]
		}
		if isDenied {
			word = "not " + word
		} else if !isThing {
			isHalf = isHalf || halfVerdict.MatchString(word)
		}
		if passed == "" {
			passed, passedEnd = word, at[1]
		}
	}
	return passed, passedEnd
}

// homesIn reads the tickets a «moved» leads to, and where they end
func homesIn(id, text string) (homes []string, end int) {
	mark := moveArrow.FindString(text)
	// past the next id the arrow is this wish's own only while no other verdict stands before it
	if next := wishCited.FindStringIndex(mark); mark != "" && (next == nil || !verdictWord.MatchString(mark[next[1]:])) {
		homes, end = ticketsAt(id, text[len(mark):])
		return homes, len(mark) + end
	}
	mark = moveMark.FindString(text)
	if homes, end = ticketsAt(id, text[len(mark):]); homes != nil {
		return homes, len(mark) + end
	}
	for _, way := range []*regexp.Regexp{moveSign, moveWords} {
		if m := way.FindStringSubmatch(text); m != nil && !otherWish.MatchString(m[1]) {
			homes, end = ticketsAt(id, text[len(m[1]):])
			return homes, len(m[1]) + end
		}
	}
	return nil, len(mark)
}

func ticketsAt(id, text string) (homes []string, end int) {
	for {
		rest := text[end:]
		home := homeTicket.FindStringSubmatch(rest)
		if home == nil || homes == nil && !strings.HasPrefix(strings.TrimPrefix(home[0], "["), home[1]) ||
			homes != nil && home[2] != "" && isNextWish(id, home[1], rest[len(home[0]):]) {
			return homes, end
		}
		if home[2] == "" {
			homes = append(homes, home[1])
		} else {
			homes = append(homes, wishRange(home[1], home[2], home[3])...)
		}
		end += len(home[0])
	}
}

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

// ownPart is a line up to the next wish of this ticket
func ownPart(id, wish, text string) string {
	for _, at := range wishCited.FindAllStringSubmatchIndex(text, -1) {
		if at[2] < 0 || text[at[2]:at[3]] == id || text[at[2]:at[3]] == ticketOf(wish) {
			return text[:at[0]]
		}
	}
	return text
}

// namesHome says a text names a ticket which may be a wish's home. a `PK-` note right after the word is one x does not open
func namesHome(id, wish, text string) bool {
	if at := movedWord.FindStringIndex(text); at != nil {
		if strings.HasPrefix(anyTicket.FindString(text[at[1]:]), "PK-") {
			return false
		}
	}
	return slices.ContainsFunc(anyTicket.FindAllString(text, -1), func(ticket string) bool {
		return !strings.HasPrefix(ticket, "PK-") && ticket != id && ticket != ticketOf(wish)
	})
}

func ticketOf(wish string) string {
	ticket, _, _ := strings.Cut(wish, ":")
	return ticket
}
