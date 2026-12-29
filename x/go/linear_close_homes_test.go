package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

// real closing lines of October to December, and near ones; clio's wish-cover.ts reads the same file
func TestWishVerdictsReadsTheClosingLines(t *testing.T) {
	t.Parallel()
	var rows []struct {
		Ticket, Line string
		Moved        map[string][]string
		// the wishes whose line tells of a move x cannot follow
		Unread []string
	}
	if err := json.Unmarshal([]byte(read(t, "testdata/closing-lines.json")), &rows); err != nil || len(rows) == 0 {
		t.Fatalf("%d rows, %v", len(rows), err)
	}
	for _, row := range rows {
		got, unread := map[string][]string{}, []string(nil)
		for _, said := range wishVerdicts(row.Ticket, row.Line, ticketsAbout{}) {
			if said.homes != nil {
				got[said.wish] = said.homes
			}
			if said.isUnread {
				unread = append(unread, said.wish)
			}
		}
		if jsonOf(got) != jsonOf(row.Moved) || !slices.Equal(unread, row.Unread) {
			t.Errorf("%s\nreads %s, unread %v\nwant  %s, unread %v", row.Line, jsonOf(got), unread, jsonOf(row.Moved), row.Unread)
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
			map[string]string{"FRM-9": home("Done", holds+"\n## closing word\n\n* W2 met\n")}, "FRM-9 is Done and its closing word ends no FRM-1:W2"},
		"a range into a range, its end not there": {"* W1–W3 moved: FRM-9:W4–W6\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W4 a\n")}, "FRM-9:W5, FRM-9:W6 is not there"},
		"a done home that settled one of two": {"* W1 met, W2 moved: FRM-9:W4–W5, W3 met\n",
			map[string]string{"FRM-9": home("Done", "## wish\n\n* W4 a\n* W5 b\n\n## closing word\n\n* W4 met\n")}, "FRM-9 is Done and its closing word ends no FRM-1:W2"},
		"the old numbers share one id there": {"* W1 met\n* W2, W3 moved to FRM-9\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 (was FRM-1:W2, W3) b\n")}, ""},
		"the new number comes later on the line": {"* W1 met, W2 moved (FRM-9): the door, now FRM-9:W5; W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 b\n")}, ""},
		"it stands under another heading, as an item": {"* W1 met, W2 moved to FRM-9, W3 moved to FRM-9\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 b\n\n## the rider\n\n* FRM-1:W2 (dima, 3 Dec) b\n* from [FRM-1](https://linear.app/x/issue/FRM-1)'s re-sign: c (W3)\n")}, ""},
		"it stands in a fence and in the home's closing word": {"* W1 met, W2 moved to FRM-9, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n```\n* FRM-1:W2 b\n```\n\n## closing word\n\n* FRM-1:W2 met\n")}, "FRM-9 holds no FRM-1:W2"},
		"the verdict on the wrapped line": {"* W1 met, W3 met\n* W2\n  moved to FRM-9\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 b\n")}, "FRM-9 holds no FRM-1:W2"},
		"a move x cannot read":                {"* W1 met, W2 moved to the new one, FRM-9; W3 met\n", nil, "x cannot read where FRM-1:W2 went"},
		"a move x cannot read, met elsewhere": {"* W1 met, W2 moved to the new one, FRM-9; W3 met\n* W2 met too\n", nil, ""},
		"the verdict in a bullet under it": {"* W1 met, W3 met\n* W2\n  * moved to\n    FRM-9:W4\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 b\n")}, "FRM-9:W4 is not there"},
		"the old number beside the home's own": {"* W1 met, W2 moved to FRM-9, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 (was FRM-1:W7): a door, beside W2 above\n* W6 never the bug of FRM-1:W2\n")}, "FRM-9 holds no FRM-1:W2"},
		"another wish of the home, named beside": {"* W1 met, W2 moved (FRM-9), beside FRM-9:W7; W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W7 x\n")}, "FRM-9 holds no FRM-1:W2"},
		"the old id there, a typed number not": {"* W1 met, W2 moved to FRM-9:W4–W5, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W4 (was FRM-1:W2) b\n")}, "FRM-9 holds FRM-1:W2, and no FRM-9:W5"},
		"a typed number that stands in the home's done test alone": {"* W1 met, W2 moved to FRM-9:W5, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W1 x\n\n## done test\n\n- W5 holds\n")}, "FRM-9:W5 is not there"},
		"the old id in the new one's stamp": {"* W1 met, W2 moved to FRM-9, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 (dima, 24 Dec, FRM-1:W2) b\n")}, ""},
		"a home in the trash": {"* W1 met, W2 moved (FRM-9), W3 met\n",
			map[string]string{"FRM-9": strings.Replace(home("Todo", holds), "{", `{"trashed":true,`, 1)}, "FRM-9 is in linear's trash"},
		"the ticket named on the line above":                             {"* W1 met, W3 met\n\nmoved to FRM-9:\n\n* W2 the door\n", nil, "«* W2 moved → FRM-9»"},
		"the ticket named in a heading, and the wish said to have moved": {"### moved to FRM-9\n\n* W2 moved: the door\n\n### the rest\n\n* W1 met, W3 met\n", nil, "x cannot read where FRM-1:W2 went"},
		"a verdict under a line that names a ticket":                     {"built beside FRM-9\n\n* W1 met, W2 open → Todo, W3: met\n* done test 1 moved (FRM-9)\n", nil, ""},
		"no verdict and no ticket":                                       {"* W1 met, W2 as he said it, W3 met\n* done test 1 moved (FRM-9)\n", nil, ""},
		"a wish read as another ticket's":                                {"* W1 met, W3 met\n* FRM-9 (W2)\n", nil, "x cannot read where FRM-1:W2 went"},
		"left open under a heading that names a ticket":                  {"### moved to FRM-9\n\n* W2 open\n\n### the rest\n\n* W1 met, W3 open\n", nil, "x cannot read where FRM-1:W2 went"},
		"a range met, and one of it that went away":                      {"* W1–W3 met, except W2, which lives in FRM-9\n", nil, "x cannot read where FRM-1:W2 went"},
		"left open under a line that names a ticket":                     {"moved to FRM-9:\n\n* W2 open\n\n### the rest\n\n* W1 met, W3 open\n", nil, "x cannot read where FRM-1:W2 went"},
		"no verdict, a ticket beside another wish":                       {"* W1 met by FRM-7, W3 met\n* W2 as he said it\n", nil, ""},
		"open on one line, gone on another":                              {"* W1 met, W2 open, W3 met\n* W2 lives in FRM-9 now\n", nil, "x cannot read where FRM-1:W2 went"},
		"talk of it on another line":                                     {"* W1 met, W3 met\n* W2 lives in FRM-9 now\n* done test 2 (W2): the door is open\n", nil, "x cannot read where FRM-1:W2 went"},
		"a home that keeps it out of its scope": {"* W1 met, W2 moved to FRM-9, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 x\n\n## not in scope\n\n* FRM-1:W2 (dima): stays out\n")}, "FRM-9 holds no FRM-1:W2"},
		"an item of the home with no stamp": {"* W1 met, W2 moved to FRM-9, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 x\n\n## decided\n\n* FRM-1:W2: stays out\n")}, "FRM-9 holds no FRM-1:W2"},
		"a done home that left it open": {"* W1 met, W2 moved (FRM-9), W3 met\n",
			map[string]string{"FRM-9": home("Done", holds+"\n## closing word\n\n* W5 open\n")}, "FRM-9 is Done and its closing word ends no FRM-1:W2"},
		"a new number typed bare": {"* W1 met, W2 moved to FRM-9 as W5, W3 met\n",
			map[string]string{"FRM-9": home("Todo", "## wish\n\n* W5 b\n")}, "typed whole: FRM-9:W5"},
		"a wish of no verdict beside a ticket": {"* W1 met, W3 met\n* W2 lives in FRM-9\n", nil, "x cannot read where FRM-1:W2 went"},
		"the ticket itself":                    {"* W1 met, W2 moved to FRM-1, W3 met\n", nil, "FRM-1 is the ticket that closes"},
		"a duplicate home":                     {"* W1 met, W2 moved (FRM-9), W3 met\n", map[string]string{"FRM-9": home("Duplicate", holds)}, "FRM-9 is Duplicate"},
		"a canceled home":                      {"* W1 met, W2 moved (FRM-9), W3 met\n", map[string]string{"FRM-9": home("Canceled", holds)}, "FRM-9 is Canceled"},
		"a home that does not answer":          {"* W1 met, W2 moved (FRM-9), W3 met\n", map[string]string{}, "did not read"},
		"a note, a reminder and a file":        {"* W1 moved (PK-5:W1), W2 moved → clio's ⏰ reminder, W3 moved: docs/a.md\n", nil, ""},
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

// a wish outside the wish part moves like any other, and a move shown in a fence is none
func TestClosingMovesReadsAWishOutsideItsPart(t *testing.T) {
	t.Parallel()
	const body = "## in scope\n\n* W3 (24 Dec, dima): the door\n\n## closing word\n\n"
	if moved, _ := closingMoves("FRM-5", body+"* W3 moved to FRM-9\n"); len(moved) != 1 || !slices.Equal(moved[0].homes, []string{"FRM-9"}) {
		t.Errorf("moved: %+v", moved)
	}
	if moved, unread := closingMoves("FRM-5", body+"```\n* W3 moved to FRM-9\n```\n"); len(moved)+len(unread) != 0 {
		t.Errorf("in a fence: %+v %+v", moved, unread)
	}
}
