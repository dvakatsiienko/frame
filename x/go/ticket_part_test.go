package main

import (
	"strings"
	"testing"
)

const partBody = "intro\n\n## 🌠 wish\n* W1 one\n\n### the first half\ninside\n\n## 🎯 Done test\nit runs\n\n```md\n## notes\n```\n\n## done test of the pocket\nother\n\n# Top\nlast"

func TestFindPart(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, ask, want, why string }{
		{"a whole heading beats a longer one that starts with it", "done test", "## 🎯 Done test\nit runs\n\n```md\n## notes\n```\n", ""},
		{"a sub-heading stays in its part, the next equal heading ends it", "## Wish", "## 🌠 wish\n* W1 one\n\n### the first half\ninside\n", ""},
		{"a sub-heading is a part of its own", "the first", "### the first half\ninside\n", ""},
		{"the last part runs to the end", "top", "# Top\nlast", ""},
		{"two that start with it", "done", "", "more than one heading reads «done»: ## 🎯 Done test | ## done test of the pocket"},
		{"a word inside a heading is no start", "test", "", "no heading reads «test»"},
		{"a heading in a fence is none", "notes", "", "no heading reads «notes»"},
		{"an emoji alone", "🎯", "", "holds no word of a heading"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			part, why := findPart(partBody, c.ask)
			if c.why != "" {
				if !strings.Contains(why, c.why) {
					t.Fatalf("why = %q, want %q", why, c.why)
				}
				return
			}
			if got := part.in(partBody); why != "" || got != c.want {
				t.Fatalf("part = %q (%s), want %q", got, why, c.want)
			}
		})
	}
}

func TestLinearReadPart(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, func(call gqlCall) string {
		one := issue{id: "FRM-1", title: "one", description: partBody}.json(call.Query)
		if call.Variables["i1"] == nil {
			return `{"data":{"i0":` + one + `}}`
		}
		return `{"data":{"i0":` + one + `,"i1":` + issue{id: "FRM-2", title: "two", description: "## notes\nx"}.json(call.Query) + `}}`
	})
	envelope, got := runLinear(t, server, nil, "linear", "read", "FRM-1", "FRM-2", "--part", "wish")
	rows := envelope["data"].(map[string]any)["tickets"].([]any)
	first, second := rows[0].(map[string]any), rows[1].(map[string]any)
	if part, _ := first["part"].(string); got.code != 0 || !strings.HasPrefix(part, "## 🌠 wish\n") || first["updatedAt"] == nil || len(first["sections"].([]any)) != 5 {
		t.Fatalf("exit %d, first = %v", got.code, first)
	}
	if _, isWhole := first["description"]; isWhole {
		t.Fatal("a part never prints beside a description")
	}
	if part, has := second["part"]; !has || part != nil || second["sections"].([]any)[0] != "## notes" {
		t.Fatalf("a ticket that lacks the part = %v", second)
	}
	if envelope, got = runLinear(t, server, nil, "linear", "read", "FRM-1", "--part", "done"); got.code != 1 || !strings.Contains(got.stdout, "## done test of the pocket") {
		t.Fatalf("exit %d, %v", got.code, envelope)
	}
}
