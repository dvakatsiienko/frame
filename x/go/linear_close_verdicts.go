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
	// the word right after its id that judges it, in small letters, «moved» for any move to a home x reads; "" for none
	word string
	// where a moved one went, as it is typed, the new number with it when there is one: `FRM-9`, `FRM-9:W3`
	homes []string
	// the numbers the line gives a home further on: `moved (FRM-9): the door, now FRM-9:W5`
	later []string
	// a ticket is named where x reads no verdict of its own for the wish, nor a home
	isUnread bool
}

var (
	// what may stand between two ids that share a verdict: `W4, W6 and W7: moved …`
	idJoint = regexp.MustCompile(`^[\s,+/&]*(?:(?:and|or)\s+)?$`)
	// a verdict is known by its place, right after the id: `W4: met`, `| W4 | met |`. further on the same word is talk
	ownVerdict = regexp.MustCompile(`(?i)^[^\pL\pN]*(met|moved|open|done|answered|partly|dropped|superseded|built|kept|cancell?ed)\b(?:[^?]|$)`)
	// or after a colon, past a few words on what the wish was: `W1–W9, the chat wants: met`
	labelledVerdict = regexp.MustCompile(`(?i)^([^.;:|]*):\s*(met|done|answered|dropped|superseded|cancell?ed)\b(?:[^?]|$)`)
	// these end a wish; the others leave some of it to stand somewhere
	endsWish  = regexp.MustCompile(`^(?:met|done|answered|dropped|superseded|cancell?ed)$`)
	moveAhead = regexp.MustCompile(`(?i)\bmoved\b|→|->`)
	// `done test 12 met as re-signed (W42–W45)`: the word stands ahead of the ids in its parentheses
	judgedAhead  = regexp.MustCompile(`(?i)^\W*done tests? [\d\s,–-]+:?\s*(?:met|done|answered)\b[^;.()]*\($`)
	doneTestLine = regexp.MustCompile(`(?i)^\W*done tests?\b`)
	// a ticket in any spelling, linear's escaped dash too. a `PK-` note is none: x does not open it
	namedTicket = regexp.MustCompile(`(?i)\b(frm|byt|dot)\W{0,2}(\d+)`)

	// the way from «moved» to its ticket, the plain ones first: `moved: <what> →`; `moved to`, `moved (`, or nothing between them; a mark;
	// a few words that end in the way: `moved whole to`, `moved, now`
	moveArrow = regexp.MustCompile(`^\s*:[^;→]*?(?:→|->)\s*`)
	moveMark  = regexp.MustCompile(`^\s*(?:\(|→|->|:|—|to\b)?\s*`)
	moveSign  = regexp.MustCompile(`^([^\pL\pN;.,]{1,12})(?:FRM|BYT)-\d`)
	moveWords = regexp.MustCompile(`^([^;.]{0,40}?(?:\b(?:to|into|now|ticket)\s+|(?:→|->|—|\()\s*)(?:ticket\s+)?)(?:FRM|BYT)-\d`)
	otherWish = regexp.MustCompile(`\bW\d|\bPK-\d`)
	// what leads to a new number further on, and what a wrapped line leaves unsaid
	numberAhead = regexp.MustCompile(`(?i)(?:\b(?:now|as)|→|->)\s*$`)
	leadsOn     = regexp.MustCompile(`(?i)(?:\b(?:moved|to|into|now)|→|->|[:(,])[\s*_]*$`)
	moveNext    = regexp.MustCompile(`(?i)^[^\pL\pN.;]*(?:(?:but|and)\s+)?(?:moved\b|→|->)`)
	homeTicket  = regexp.MustCompile(`^(?:\s*(?:,|and\b|or\b|&|\+|/)\s*)?\[?((?:FRM|BYT)-\d+)\b\]?(?::W(\d+)(?:\s?(?:–|—|-|\.\.|…)\s?W?(\d+)\b)?)?`)

	typedTicket = regexp.MustCompile(`(?i)\b(?:frm|byt|pk)-\d`)
	typedLink   = regexp.MustCompile(`\[([^\]]*)\]\(([^)\s]*)[^)]*\)`)
	issueInURL  = regexp.MustCompile(`\b(?:FRM|BYT|PK)-\d+\b`)
	linkedID    = regexp.MustCompile(`^(?:FRM|BYT|PK)-\d+(?::W\d+)?\b`)
	struckText  = regexp.MustCompile(`(?is)~~.+?~~|<del>.+?</del>|<s>.+?</s>`)
	anyBlock    = regexp.MustCompile(`^\s*(?:#{1,6}\s|\|)`)
	looseMark   = regexp.MustCompile(`(^|\W)_+|_+(\W|$)`)
	idList      = `W\d+(?:\s?[–—-]\s?W?\d+)?(?:(?:\s*[,&+/]\s*|\s+)(?:(?:and|or)\s+)?W\d+(?:\s?[–—-]\s?W?\d+)?)*`
	movedAhead  = regexp.MustCompile(`(?i)^(\W*)moved\s*(?:(?:to|into)\s+|→\s*|->\s*|:\s*)?((?:FRM|BYT)-\d+)\s*(?::\s+|—\s*|\(\s*)(` + idList + `)\)?(\s*(?:[;.].*)?)$`)
	idsInParens = regexp.MustCompile(`\b((?:FRM|BYT)-\d+)\s+\((` + idList + `)\)`)
	bareNumber  = regexp.MustCompile(`\bW\d+`)
	rangeInWord = regexp.MustCompile(`\b(W\d+) to (W\d+)\b`)
	idAhead     = regexp.MustCompile(`^\W*(?:\[?(?:FRM|BYT|PK)-\d+\]?(?:\([^)\s]*\))?:)?W\d+\b`)
)

// withoutStruck drops what is struck out: a strike, in html's tags too, runs to the next mark, one lone ~ inside it, over a line its bullet wrapped too, never
// past a blank line or into the next bullet, heading or row
func withoutStruck(text string) string { return struckBy(text, "") }

func struckBy(text, mark string) string {
	var blocks []string
	for i, line := range strings.Split(text, "\n") {
		opens := strings.TrimSpace(line) == "" || bulletRow.MatchString(line) || anyBlock.MatchString(line)
		if i == 0 || opens || strings.TrimSpace(blocks[len(blocks)-1]) == "" {
			blocks = append(blocks, line)
		} else {
			blocks[len(blocks)-1] += "\n" + line
		}
	}
	for i := range blocks {
		blocks[i] = struckText.ReplaceAllString(blocks[i], mark)
	}
	return strings.Join(blocks, "\n")
}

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
		parts := typedLink.FindStringSubmatch(link)
		if id := linkedID.FindString(parts[1]); id != "" {
			return id
		}
		return strings.TrimSpace(issueInURL.FindString(parts[2]) + " " + parts[1])
	})
	line = withoutStruck(line)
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

// ticketsAbout says where a closing word names a ticket outside a wish's own line: on any line that holds no wish, a done test's aside,
// and right over the wish, in its heading or a line that ends in a colon
type ticketsAbout struct{ isBeside, isOver bool }

// wishVerdicts pairs each id of a closing line with its verdict
func wishVerdicts(id, typed string, about ticketsAbout) (verdicts []wishVerdict) {
	line, start := plainLine(typed), 0
	for at := 0; at < len(line); {
		ids, end := idRun(id, line[at:])
		if ids == nil {
			break
		}
		ahead := line[:at+wishCited.FindStringIndex(line[at:])[0]]
		at += end
		said, used := verdictIn(id, line[at:])
		at += used
		part := line[start:at] + ownPart(id, ids[0], line[at:])
		start = at
		said.line, said.ticket = strings.TrimSpace(typed), id
		if said.word == "" && judgedAhead.MatchString(ahead) && !moveAhead.MatchString(ahead) {
			said.word = "met"
		}
		for _, wish := range ids {
			said.wish = wish
			switch {
			case said.homes != nil || endsWish.MatchString(said.word):
				said.isUnread = false
			case said.word == "moved":
				said.isUnread = about.isBeside || namesHome(id, wish, part)
			case said.word != "":
				said.isUnread = about.isOver || namesHome(id, wish, part)
			default:
				said.isUnread = about.isBeside || namesHome(id, wish, line)
			}
			verdicts = append(verdicts, said)
		}
	}
	return verdicts
}

// ownPart is a text up to the next wish of this ticket, another's named on the way with it
func ownPart(id, wish, text string) string {
	for _, at := range wishCited.FindAllStringSubmatchIndex(text, -1) {
		if at[2] < 0 || text[at[2]:at[3]] == id || text[at[2]:at[3]] == ticketOf(wish) {
			return text[:at[0]]
		}
	}
	return text
}

func upToNextWish(text string) string {
	if next := wishCited.FindStringIndex(text); next != nil {
		return text[:next[0]]
	}
	return text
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

// verdictIn reads the text after some ids: their verdict, and how far it goes. a word that ends the wish holds unless a move follows it
// at once; past any other, the first move that leads to a ticket is the verdict, whatever stands before it, since a home is opened
func verdictIn(id, text string) (said wishVerdict, used int) {
	own := ownVerdict.FindStringSubmatchIndex(text)
	if own == nil {
		label := labelledVerdict.FindStringSubmatchIndex(upToNextWish(text))
		if label != nil && !namedTicket.MatchString(text[:label[3]]) {
			own = label[2:]
		}
	}
	if own != nil {
		said.word = strings.ToLower(text[own[2]:own[3]])
		if endsWish.MatchString(said.word) {
			if !moveNext.MatchString(text[own[3]:]) {
				return said, 0
			}
			// it moved after all, to a home x may not read
			said.word = "moved"
		}
	}
	for _, move := range moveAhead.FindAllStringIndex(upToNextWish(text), -1) {
		homes, end := homesIn(id, text[move[1]:])
		if homes == nil {
			continue
		}
		said.word, said.homes, used = "moved", homes, move[1]+end
		for {
			next := wishCited.FindStringSubmatchIndex(text[used:])
			if next == nil || next[2] < 0 || !numberAhead.MatchString(text[used:used+next[0]]) {
				return said, used
			}
			cited := wishCited.FindStringSubmatch(text[used:])
			if !slices.ContainsFunc(homes, func(home string) bool { return ticketOf(home) == cited[1] }) {
				return said, used
			}
			said.later = append(said.later, wishRange(cited[1], cited[2], cmp.Or(cited[3], cited[4]))...)
			used += next[1]
		}
	}
	return said, 0
}

// homesIn reads the tickets a «moved» leads to, and where they end
func homesIn(id, text string) (homes []string, end int) {
	mark := moveArrow.FindString(text)
	// past the next id the arrow is this wish's own only while no other verdict stands before it
	if next := wishCited.FindStringIndex(mark); mark != "" && (next == nil || !ownVerdict.MatchString(mark[next[1]:])) {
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
	return ticket == id || ownVerdict.MatchString(after)
}

// namesHome says a text names a ticket which may be a wish's home
func namesHome(id, wish, text string) bool {
	return slices.ContainsFunc(namedTicket.FindAllStringSubmatch(text, -1), func(named []string) bool {
		ticket := strings.ToUpper(named[1]) + "-" + named[2]
		return ticket != id && ticket != ticketOf(wish)
	})
}

func ticketOf(wish string) string {
	ticket, _, _ := strings.Cut(wish, ":")
	return ticket
}
