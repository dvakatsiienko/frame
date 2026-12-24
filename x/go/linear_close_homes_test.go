package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

// real closing lines of October to December, and near ones; clio's wish-cover.ts reads the same file
func TestMovedWishesReadsTheClosingLines(t *testing.T) {
	t.Parallel()
	var rows []struct {
		Ticket, Line string
		Moved        map[string][]string
	}
	if err := json.Unmarshal([]byte(read(t, "testdata/closing-lines.json")), &rows); err != nil || len(rows) == 0 {
		t.Fatalf("%d rows, %v", len(rows), err)
	}
	for _, row := range rows {
		got := map[string][]string{}
		for _, move := range movedWishes(row.Ticket, row.Line) {
			got[move.wish] = move.homes
		}
		if jsonOf(got) != jsonOf(row.Moved) {
			t.Errorf("%s\nreads %s\nwant  %s", row.Line, jsonOf(got), jsonOf(row.Moved))
		}
	}
}

// FRM-786 exit 27: a wish that moved is looked for in its new home before the ticket closes
func TestACloseOpensTheNewHome(t *testing.T) {
	t.Parallel()
	const wish = "## 🌠 wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W3 (dima): c\n\n### later\n\n* W4 (dima): d\n\n## closing word\n\n"
	home := func(state, body string) string {
		return `{"state":{"name":"` + state + `"},"description":` + jsonOf(body) + `}`
	}
	const holds = "## 🌠 wish\n\n* FRM-9:W5 (was FRM-1:W2): b\n"
	for name, c := range map[string]struct {
		closing string
		homes   map[string]string
		says    string
	}{
		"both stand, by the old id and by a new one": {"* W1 moved to FRM-8:W4, W2 moved to FRM-9, W3 met\n",
			map[string]string{"FRM-8": home("Todo", "## wish\n\n* W4 reworded\n"), "FRM-9": home("In Progress", holds)}, ""},
		"the second stands in neither": {"* W1 moved to FRM-9 and FRM-8, W2 moved to FRM-8, W3 met\n",
			map[string]string{"FRM-8": home("Todo", "## wish\n\n* W4 another\n"), "FRM-9": home("Todo", "## wish\n\n* W1 (was FRM-1:W1) a\n")}, "FRM-8 holds no FRM-1:W2"},
		"met, moved, open": {"* W1 met, W2 moved (FRM-9), W3 open → Todo\n", map[string]string{"FRM-9": home("Todo", holds)}, ""},
		"the old id stands outside the wish alone": {"* W1 met, W2 moved (FRM-9), W3 met\n",
			map[string]string{"FRM-9": home("Todo", "FRM-1:W2 is talked of\n\n## wish\n\n* W1 x\n")}, "FRM-9 holds no FRM-1:W2"},
		"a met that tells of a move":       {"* W1 met: the source moved to FRM-7, W2 met, W3 met\n", nil, ""},
		"another ticket's wish that moved": {"* W1 met, W2 met, W3 met, FRM-5:W9 moved (FRM-7)\n", nil, ""},
		"wishes under sub-headings, both sides": {"### the first\n\n* W1 met, W4 moved to FRM-9\n\n**the rest**\n* W2 met, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## 🌠 wish\n\n### cli\n\n* W5 (was FRM-1:W3) c\n")}, "FRM-9 holds no FRM-1:W4"},
		"a home that is done and settled it": {"* W1 met, W2 moved (FRM-9), W3 met\n",
			map[string]string{"FRM-9": home("Done", holds+"\n## closing word\n\n* W5 met\n")}, ""},
		"a home that is done and never said": {"* W1 met, W2 moved (FRM-9), W3 met\n",
			map[string]string{"FRM-9": home("Done", holds+"\n## closing word\n\n* W2 met\n")}, "FRM-9 is Done and its closing word says nothing of FRM-1:W2"},
		"a canceled home":               {"* W1 met, W2 moved (FRM-9), W3 met\n", map[string]string{"FRM-9": home("Canceled", holds)}, "FRM-9 is Canceled"},
		"a home that does not answer":   {"* W1 met, W2 moved (FRM-9), W3 met\n", map[string]string{}, "did not read"},
		"a note, a reminder and a file": {"* W1 moved (PK-5:W1), W2 moved → clio's ⏰ reminder, W3 moved: docs/a.md\n", nil, ""},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			server := newFakeLinear(t, func(call gqlCall) string {
				switch {
				case strings.Contains(call.Query, "mutation"):
					return `{"data":{"issueUpdate":{"success":true}}}`
				case strings.Contains(call.Query, "h0:"):
					data := map[string]json.RawMessage{}
					for alias, id := range call.Variables {
						held, has := c.homes[id.(string)]
						if !has {
							return `{"data":null,"errors":[{"message":"Entity not found: Issue","path":["h0"]}]}`
						}
						data[alias] = json.RawMessage(strings.Replace(held, "{", `{"identifier":"`+id.(string)+`",`, 1))
					}
					return `{"data":` + jsonOf(data) + `}`
				}
				return `{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","title":"t","priority":3,"state":{"name":"In Progress"},"labels":{"nodes":[]},
					"team":{"id":"t-frm","states":{"nodes":[{"id":"s-done","name":"Done"}]}},"projectMilestone":null},"body":{"description":` + jsonOf(wish+strings.Replace(c.closing+"* W4 met\n", "W4 moved to FRM-9\n\n**the rest**\n* W2 met, W3 met\n* W4 met\n", "W4 moved to FRM-9\n\n**the rest**\n* W2 met, W3 met\n", 1)) + `}}}`
			})

			envelope, got := runLinear(t, server, []string{"X_FRAME_ROOT=" + t.TempDir()}, "linear", "set", "FRM-1", "--state", "Done")

			said, _ := envelope["error"].(string)
			if (got.code == 0) != (c.says == "") || (len(mutations(server)) == 0) != (c.says != "") || !strings.Contains(said, c.says) {
				t.Fatalf("exit %d, %d writes, says %q, want %q", got.code, len(mutations(server)), said, c.says)
			}
			if next, _ := envelope["next"].(string); name == "a home that does not answer" && next != "x linear set --state Done FRM-1" {
				t.Errorf("next %q, want the same call", next)
			}
			reads := slices.DeleteFunc(server.requests(), func(call gqlCall) bool { return !strings.Contains(call.Query, "h0:") })
			if len(reads) > 1 || (len(reads) == 0) != (c.homes == nil) {
				t.Errorf("%d reads of homes", len(reads))
			}
		})
	}
}
