package main

import (
	"regexp"
	"slices"
	"strings"
	"unicode"
)

// a `#` heading alone: a bold line is a label inside its part
var partHeading = regexp.MustCompile(`^ {0,3}(#{1,6})[ \t]+(.*\S)[ \t]*\r?$`)

// one part of a text: its heading line and what stands under it, sub-headings included, as the lines [from, to) that
// strings.Split cuts
type textPart struct {
	heading  string
	level    int
	from, to int
}

func partsOf(text string) []textPart {
	var parts []textPart
	lines, fenced := strings.Split(text, "\n"), fencedLines(text)
	for i, line := range lines {
		if m := partHeading.FindStringSubmatch(line); m != nil && !fenced[i] {
			parts = append(parts, textPart{heading: m[1] + " " + m[2], level: len(m[1]), from: i, to: len(lines)})
		}
	}
	for i := range parts {
		if next := slices.IndexFunc(parts[i+1:], func(p textPart) bool { return p.level <= parts[i].level }); next >= 0 {
			parts[i].to = parts[i+1+next].from
		}
	}
	return parts
}

// headingWords is a heading with its `#`, emoji, markdown marks and case folded away
func headingWords(heading string) string {
	return strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if unicode.In(r, unicode.So, unicode.Sk, unicode.Mn, unicode.Me, unicode.Cf) || strings.ContainsRune("#*`\\", r) {
			return -1
		}
		return unicode.ToLower(r)
	}, heading)), " ")
}

// findPart takes the one heading that reads name whole, else the one that starts with it. why says what stopped it
func findPart(text, name string) (part textPart, why string) {
	want, parts := headingWords(name), partsOf(text)
	if want == "" {
		return part, "«" + name + "» holds no word of a heading"
	}
	for _, matches := range []func(string) bool{
		func(words string) bool { return words == want },
		func(words string) bool { return strings.HasPrefix(words, want) },
	} {
		var found []textPart
		for _, p := range parts {
			if matches(headingWords(p.heading)) {
				found = append(found, p)
			}
		}
		switch len(found) {
		case 0:
		case 1:
			return found[0], ""
		default:
			return part, "more than one heading reads «" + name + "»: " + strings.Join(headingsOf(found), " | ")
		}
	}
	return part, "no heading reads «" + name + "»; the headings: " + strings.Join(headingsOf(parts), " | ")
}

func headingsOf(parts []textPart) []string {
	headings := []string{}
	for _, p := range parts {
		headings = append(headings, p.heading)
	}
	return headings
}

func (p textPart) in(text string) string {
	return strings.Join(strings.Split(text, "\n")[p.from:p.to], "\n")
}

// a ticket read by its part: never under `description`, which a caller writes back whole
type ticketPart struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	State     string   `json:"state"`
	UpdatedAt string   `json:"updatedAt"`
	Part      *string  `json:"part"`
	Why       string   `json:"why,omitempty"`
	Sections  []string `json:"sections"`
	Comments  []note   `json:"comments,omitempty"`
	Relations []link   `json:"relations,omitempty"`
	Capped    []string `json:"capped,omitempty"`
}

// readParts answers one ticket that lacks the part with a refusal, several with a row each
func readParts(read []ticket, name string) ([]ticketPart, error) {
	rows := make([]ticketPart, len(read))
	for i, t := range read {
		rows[i] = ticketPart{ID: t.ID, Title: t.Title, State: t.State, UpdatedAt: t.UpdatedAt, Sections: headingsOf(partsOf(t.Description)),
			Comments: t.Comments, Relations: t.Relations, Capped: t.Capped}
		part, why := findPart(t.Description, name)
		if why == "" {
			text := part.in(t.Description)
			rows[i].Part = &text
			continue
		}
		if len(read) == 1 {
			return nil, &Fail{Refused: true, Msg: t.ID + ": " + why, Next: "x linear read " + t.ID + " --part '<a heading of these, whole>'"}
		}
		rows[i].Why = why
	}
	return rows, nil
}
