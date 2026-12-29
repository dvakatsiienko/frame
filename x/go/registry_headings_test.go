package main

import (
	"slices"
	"strings"
	"testing"
)

// strayHeadings names each verb whose heading is none of its family's
func strayHeadings(all []Verb) (stray []string) {
	for _, verb := range all {
		if headings := familyOf(verb.Family()).Headings; !slices.Contains(headings, verb.Heading) && (len(headings) > 0 || verb.Heading != "") {
			stray = append(stray, verb.Name)
		}
	}
	return stray
}

func TestEveryLaneVerbStandsUnderAHeading(t *testing.T) {
	t.Parallel()
	if stray := strayHeadings(verbs); len(stray) != 0 {
		t.Errorf("no heading of their family's: %v", stray)
	}
	planted := []Verb{{Name: "lane new"}, {Name: "lane typo", Heading: "code to mian"}, {Name: "gh new", Heading: "review"}, {Name: "gh plain"}}
	if stray := strayHeadings(planted); !slices.Equal(stray, []string{"lane new", "lane typo", "gh new"}) {
		t.Errorf("of the planted rows it names %v", stray)
	}
	if groups := underHeadings(planted[:2]); len(groups) != 1 || len(groups[0].members) != 2 {
		t.Errorf("a verb with no heading is lost from the board: %v", groups)
	}
}

func TestBareLanePrintsItsVerbsUnderTheirHeadings(t *testing.T) {
	t.Parallel()
	headings := familyOf("lane").Headings
	shown := verbsUnder("lane")
	for _, flags := range [][]string{{"--board"}, {"--help", "--board"}, {"--json"}} {
		got := xIn(t, t.TempDir(), nil, append([]string{"lane"}, flags...)...)
		if flags[0] == "--json" {
			groups, _ := got.data["groups"].(map[string]any)
			rows, _ := groups["lane"].([]any)
			var seen []string
			for _, row := range rows {
				cells := row.(map[string]any)
				verb := verbNamed(t, cells["name"].(string))
				if cells["heading"] != verb.Heading {
					t.Errorf("%s stands under %v", verb.Name, cells["heading"])
				}
				seen = append(seen, verb.Heading)
			}
			if seen = slices.Compact(seen); len(rows) != len(shown) || !slices.Equal(seen, headings) {
				t.Errorf("%d rows of %d, headings %v", len(rows), len(shown), seen)
			}
			continue
		}
		at := 0
		for _, heading := range headings {
			// a narrow cell may wrap a heading, so its first word stands for it
			first, _, _ := strings.Cut(heading, " ")
			next := strings.Index(got.stdout[at:], first)
			if next < 0 {
				t.Errorf("%v: no heading %q after the one before it:\n%s", flags, heading, got.stdout)
				break
			}
			at += next
		}
	}
}

func verbNamed(t *testing.T, name string) Verb {
	t.Helper()
	i := slices.IndexFunc(verbs, func(v Verb) bool { return v.Name == name })
	if i < 0 {
		t.Fatalf("no verb %s", name)
	}
	return verbs[i]
}
