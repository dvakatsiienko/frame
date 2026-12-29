package main

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"
)

// crow's catch, 3 Dec (four bad closes): a ticket goes Done or Canceled only when its closing word gives each wish W-line and each
// done-test line a verdict. the three bodies are the real ones, saved as they were closed
func closeBody(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile("testdata/close-" + name + ".md")
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestCloseGapsReadsTodaysThreeBadCloses(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, id     string
		wishes       int
		first        string
		doneTestLine int
	}{
		{"frm-726", "FRM-726", 5, "W1", 1},
		{"frm-732", "FRM-732", 8, "FRM-281:W26", 1},
		{"frm-620", "FRM-620", 111, "W1", 17},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			gaps := closeGaps(c.id, closeBody(t, c.name))

			if len(gaps.wishes) != c.wishes || gaps.wishes[0] != c.first || gaps.doneTestLines != c.doneTestLine {
				t.Errorf("gaps = %v, want %d wishes from %s and %d done-test lines", gaps, c.wishes, c.first, c.doneTestLine)
			}
		})
	}
}

func TestCloseGapsReadsEachVerdictForm(t *testing.T) {
	t.Parallel()
	body := func(closing string) string {
		return "## wish\n\n* FRM-5:W1 (a)\n* FRM-5:W2 (b)\n* FRM-5:W3 (c)\n* FRM-8:W1 (joined)\n  * → a nested note, no wish\n* W4 (bare)\n\n" +
			"## 🎯 done test\n\n* given a, then b\n* given c, then d\n\n## closing word\n\n" + closing + "\n\n⸻ 🪪 stamp\n"
	}
	cases := []struct {
		name, closing string
		wishes        []string
		doneLines     int
	}{
		{"a verdict for each id", "* W1 met, W2 moved (FRM-9), W3 open → Todo, W4 met, FRM-8:W1 met\n* done test 1 met\n* done test 2 met", nil, 0},
		{"a range covers its ends and between", "* W1–W4 met, FRM-8:W1 met\n* a\n* b", nil, 0},
		{"a prefixed id", "* FRM-5:W1–W3 met, W4 met, FRM-8:W1 met\n* a\n* b", nil, 0},
		{"a joined ticket's line needs its own prefix", "* W1–W4 met\n* a\n* b", []string{"FRM-8:W1"}, 0},
		{"a prose closing word names none", "✅ done, landed: all of it\n", []string{"W1", "W2", "W3", "FRM-8:W1", "W4"}, 2},
		{"one bullet short of the done test", "* W1–W4 met, FRM-8:W1 met", nil, 1},
		{"a word that only holds a W", "* W1 met, W2 moved, W3C met, W4 met, FRM-8:W1 met\n* a\n* b", []string{"W3"}, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			gaps := closeGaps("FRM-5", body(c.closing))

			if !slices.Equal(gaps.wishes, c.wishes) || gaps.doneTestLines != c.doneLines {
				t.Errorf("gaps = %v, want wishes %v, %d done-test lines", gaps, c.wishes, c.doneLines)
			}
		})
	}
}

// the forms linear's tickets hold: a line moved from another ticket, one linear linked by itself, an indented one, one with no bullet
func TestCloseGapsReadsEachWishForm(t *testing.T) {
	t.Parallel()
	wishes := "## wish\n\n* from FRM-8:W2 (x)\n* [FRM-8](https://l/FRM-8):W3 a link\n  * FRM-8:W4 indented\nFRM-8:W5 no bullet\n* from FRM-9:W10–W12 a range\n* W1 - 5 days\n* W1 again\n1. W2 numbered\n+ W3 a plus\n* **W4** bold\n**FRM-8:W6** bold, no bullet\n\n## closing word\n\n"
	all := []string{"FRM-8:W2", "FRM-8:W3", "FRM-8:W4", "FRM-8:W5", "FRM-9:W10", "FRM-9:W11", "FRM-9:W12", "W1", "W2", "W3", "W4", "FRM-8:W6"}
	for _, c := range []struct {
		name, closing string
		want          []string
	}{
		{"none named", "all done\n", all},
		{"named plain", "* FRM-8:W2–W6 met, FRM-9:W10–W12 met, W1 – W4 met\n", nil},
		{"named by link", "* [FRM-8](https://l/FRM-8):W2 met, [FRM-8](https://l/FRM-8):W3–W5 met, [FRM-9](https://l/FRM-9):W10–W12 met, FRM-8:W6 met, W1-4 met\n", nil},
		{"a count after a dash is no range", "* W1 - 3 commits, met\n", slices.DeleteFunc(slices.Clone(all), func(id string) bool { return id == "W1" })},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := closeGaps("FRM-5", wishes+c.closing).wishes; !slices.Equal(got, c.want) {
				t.Errorf("owed %v, want %v", got, c.want)
			}
		})
	}
}

func TestCloseGapsPassesATicketWithNothingToAnswer(t *testing.T) {
	t.Parallel()
	for _, body := range []string{"", "## want\n\na thing\n", "## wish\n\nnone yet\n\n## 🎯 done test\n\ngiven a, then b\n"} {
		if gaps := closeGaps("FRM-5", body); len(gaps.wishes) != 0 || gaps.doneTestLines != 0 {
			t.Errorf("closeGaps(%q) = %v, want none", body, gaps)
		}
	}
}

// a close refuses before it moves: the refusal names the missing ids and the body edit, and no update goes out
func TestSetToDoneOrCanceledRefusesAClosingWordWithGaps(t *testing.T) {
	t.Parallel()
	for _, state := range []string{"Done", "Canceled", "done"} {
		for _, c := range []struct {
			name, id, body string
			refused        bool
		}{
			{"with gaps", "FRM-726", closeBody(t, "frm-726"), true},
			{"answered", "FRM-1", "## wish\n\n* FRM-1:W1 (a)\n\n## closing word\n\n* W1 met\n", false},
			{"nothing to answer", "FRM-1", "## want\n\na thing\n", false},
		} {
			t.Run(state+" "+c.name, func(t *testing.T) {
				t.Parallel()
				raw, _ := json.Marshal(c.body)
				server := newFakeLinear(t, func(call gqlCall) string {
					if strings.Contains(call.Query, "mutation") {
						return `{"data":{"issueUpdate":{"success":true}}}`
					}
					return `{"data":{"issue":{"id":"uuid-1","identifier":"` + c.id + `","title":"t","priority":3,"state":{"name":"In Progress"},"labels":{"nodes":[]},
						"team":{"id":"t-frm","states":{"nodes":[{"id":"s-done","name":"Done"},{"id":"s-canceled","name":"Canceled"}]}},"projectMilestone":null},"body":{"description":` + string(raw) + `}}}`
				})

				_, got := runLinear(t, server, nil, "linear", "set", c.id, "--state", state)

				if refused := got.code != 0; refused != c.refused || (c.refused && len(mutations(server)) != 0) || (!c.refused && len(mutations(server)) != 1) {
					t.Fatalf("exit %d, %d mutations, want refused %v\n%s%s", got.code, len(mutations(server)), c.refused, got.stdout, got.stderr)
				}
				if !strings.Contains(server.requests()[0].Query, "description") {
					t.Errorf("a move to %s never asked for the body\n%s", state, server.requests()[0].Query)
				}
				if c.refused {
					for _, want := range []string{"closing word", "W1, W2, W3, W4, W5", "1 done-test line", "met, moved (FRM-N) or open → Todo", "x linear body " + c.id} {
						if !strings.Contains(got.stdout, want) {
							t.Errorf("the refusal never says %q\n%s", want, got.stdout)
						}
					}
				}
			})
		}
	}
}

// FRM-786 exits 41 and 42: a wish of the ticket's own under any heading, and what gives it no verdict
func TestCloseGapsFindsAWishOutsideItsPart(t *testing.T) {
	t.Parallel()
	const fence = "```"
	for _, c := range []struct {
		name, body string
		want       []string
	}{
		{"in the scope", "## in scope\n\n* W3 (24 Dec, dima): the door\n\n## closing word\n\ndone\n", []string{"W3"}},
		{"by the ticket's id, a bold line, two at once", "## notes\n\n- FRM-5:W4 (dima): a\n**W5 (dima): b**\n\n## closing word\n\n* W3 met\n", []string{"W4", "W5"}},
		{"with a verdict", "## in scope\n\n* W3 (dima): the door\n\n## closing word\n\n* W3 met\n", nil},
		{"another ticket's", "## in scope\n\n* FRM-8:W3 (dima): theirs\n* see W4 (dima)\n* W6 with no stamp\n", nil},
		{"struck, fenced, or in the closing word", "## in scope\n\n* ~~W3 (dima): gone~~\n\n" + fence + "\n* W4 (dima): shown\n" + fence + "\n\n## closing word\n\n* W5 (dima) met\n", nil},
		{"a struck verdict", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n\n## closing word\n\n* ~~W1 met~~\n* W2 met ~~W1 met~~\n", []string{"W1"}},
		{"a verdict struck out in html", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W3 (dima): c\n\n## closing word\n\n* W1 <del>met</del>\n* W2 <s>met</s> not yet\n* W3 met <del>open</del>\n", []string{"W1", "W2"}},
		{"a struck verdict with a ~ inside", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n\n## closing word\n\n* ~~W1 met in ~/frame~~\n* ~~old ~/x~~ W2 met ~~gone~~\n", []string{"W1"}},
		{"a strike its bullet wrapped, and marks of two bullets", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n\n## closing word\n\n* ~~the door,\n  W1 met~~\n* a lone ~~ here\n* W2 met, and ~~ there\n", []string{"W1"}},
		{"a strike over a wrapped bold id, and one into a numbered row", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W3 (dima): c\n\n## closing word\n\n* ~~the door,\n  **W1** met~~\n\n1. W2 met ~~x\n2. W3 met ~~old~~\n", []string{"W1"}},
		{"a verdict struck out after its id", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W3 (dima): c\n* W4 (dima): d\n\n## closing word\n\n* W1: ~~met~~\n* W2 ~~met~~ not met yet\n* **W3**: ~~open~~ met\n* W4 ~~met~~ moved to FRM-9\n", []string{"W1", "W2"}},
		{"what a strike leaves is no verdict", strings.Join([]string{"## wish\n", "* W1 (dima): a", "* W2 (dima): b", "* W3 (dima): c", "* W4 (dima): d", "* W5 (dima): e", "* W6 (dima): f", "\n## closing word\n",
			"* W1 ~~met~~ not yet met", "* W2 ~~met~~ no longer met", "* W3 ~~met~~ to be done later", "* W4 ~~met~~ still open?", "* ~~met~~: W5", "* ~~open~~ W6: met\n"}, "\n"), []string{"W1", "W2", "W3", "W4", "W5"}},
		{"an arrow after a strike", "## wish\n\n* W1 (dima): a\n\n## closing word\n\n* W1: ~~met~~ → FRM-9\n", nil},
		{"a strike before the second id of a line", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W3 (dima): c\n\n## closing word\n\n* W1 met · ~~met~~: W2\n* W1 ~~open~~ met, W3 the door\n", []string{"W2"}},
		{"struck for two at once, wrapped", "## wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W3 (dima): c\n\n## closing word\n\n* W1, W2:\n  ~~met~~\n* W3 as built: ~~late~~ met\n", []string{"W1", "W2"}},
		{"a quoted verdict", "## wish\n\n* W1 (dima): a\n\n## closing word\n\n> ```\n> * W1 met\n> ```\n", []string{"W1"}},
		{"bold, a range, a task box", "## in scope\n\n* **W3** (24 Dec, dima): a\n* W4–W6 (24 Dec, dima): b\n* [ ] W7 (24 Dec, dima): c\n* [x] **FRM-5:W8–W9** (dima): d\n\n## closing word\n\n* W5 met\n", []string{"W3", "W4", "W6", "W7", "W8", "W9"}},
		{"a fenced verdict", "## wish\n\n* W1 (dima): a\n\n## closing word\n\n" + fence + "\n* W1 met\n" + fence + "\n", []string{"W1"}},
		{"a fence on a bullet's own line over the wish", "## how\n\n* " + fence + "sh\n  x\n  " + fence + "\n\n## wish\n\n* W1 (dima): a\n\n## closing word\n\ndone\n", []string{"W1"}},
	} {
		if got := closeGaps("FRM-5", c.body).wishes; !slices.Equal(got, c.want) {
			t.Errorf("%s: owed %v, want %v", c.name, got, c.want)
		}
	}
	for name, c := range map[string]struct{ body, says string }{
		"a fence nobody closed":                 {"## wish\n\n* W1 (dima): a\n\n" + fence + "sh\nx\n\n## closing word\n\n* W1 met\n", "line 5"},
		"one number in two parts, both stamped": {"## wish\n\n* W1 (dima): a\n\n## in scope\n\n* W1 (24 Dec, dima): b\n\n## closing word\n\n* W1 met\n", "W1"},
		"two unstamped lines, no other":         {"## what\n\n* W2 (the door): a\n* W2 (the bell): b\n\n## closing word\n\n* W2 met\n", "W2"},
		"stamped by another":                    {"## wish\n\n* W1 (dima): a\n\n## what\n\n* W1 (clio, 24 Dec): b\n\n## closing word\n\n* W1 met\n", "W1"},
		"one number twice, once in bold":        {"## wish\n\n* W2 (dima): b\n* **W2** (dima): c\n\n## closing word\n\n* W2 met\n", "W2"},
		"one number twice":                      {"## wish\n\n* W1 (dima): a\n* W2 (dima): b\n* W2 (dima): c\n\n## closing word\n\n* W1, W2 met\n", "W2"},
	} {
		if err := closeRefusal("FRM-5", "Done", c.body); err == nil || !strings.Contains(err.Error(), c.says) {
			t.Errorf("%s: %v, want it to name %s", name, err, c.says)
		}
	}
}

func TestAWishNamedAgainIsNoSecondWish(t *testing.T) {
	t.Parallel()
	for _, again := range []string{"W1 (the door): built", "W1 (24 Dec): built", "W1 (dima's door): built", "W1 (24 Dec, built): the door", "W1 (dima): the door"} {
		body := "## wish\n\n* W1 (dima): the door\n\n## progress\n\n* " + again + "\n\n## closing word\n\n* W1 met\n"
		if err := closeRefusal("FRM-5", "Done", body); err != nil {
			t.Errorf("%s: %v", again, err)
		}
	}
}

// a text linear did not give is no empty text: a close waits for it
func TestACloseNeedsTheTicketsText(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		body    string
		refused bool
	}{
		"null":                     {`"body":{"description":null}}`, true},
		"an error beside the data": {`"body":null},"errors":[{"message":"timed out","path":["body"]}]`, true},
		"no text field":            {`"body":{}}`, true},
		"a text and a late error":  {`"body":{"description":""}},"errors":[{"message":"timed out","path":["body","description"]}]`, true},
		"an empty text":            {`"body":{"description":""}}`, false},
	} {
		state := "Done"
		if !c.refused {
			state = "Canceled"
		}
		{
			server := newFakeLinear(t, func(call gqlCall) string {
				if strings.Contains(call.Query, "mutation") {
					return `{"data":{"issueUpdate":{"success":true}}}`
				}
				return `{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","title":"t","priority":3,"state":{"name":"In Progress"},"labels":{"nodes":[]},
					"team":{"id":"t-frm","states":{"nodes":[{"id":"s-done","name":"Done"},{"id":"s-canceled","name":"Canceled"}]}},"projectMilestone":null},` + c.body + `}`
			})

			_, got := runLinear(t, server, nil, "linear", "set", "FRM-1", "--state", state)

			if (got.code != 0) != c.refused || (len(mutations(server)) == 0) != c.refused {
				t.Errorf("%s, %s: exit %d, %d mutations: %s", name, state, got.code, len(mutations(server)), got.stdout)
			}
			if c.refused && !strings.Contains(got.stdout, `"next":"x linear set --state `+state+` FRM-1"`) {
				t.Errorf("%s: the next is not the same call: %s", name, got.stdout)
			}
		}
	}
}

func TestSetToAnyOtherStateNeverReadsTheBody(t *testing.T) {
	t.Parallel()
	server := setServer(t)

	_, got := runLinear(t, server, nil, "linear", "set", "FRM-1", "--state", "in progress")

	if got.code != 0 || strings.Contains(server.requests()[0].Query, "description") {
		t.Fatalf("exit %d: a move to In Progress asked for the body\n%s", got.code, got.stdout)
	}
}

func TestCloseRefusalShowsTwelveIdsAndCountsTheRest(t *testing.T) {
	t.Parallel()

	err := closeRefusal("FRM-620", "Done", closeBody(t, "frm-620"))

	fail, _ := err.(*Fail)
	if fail == nil || !strings.Contains(fail.Msg, "111 wish lines (W1, W2, W3, W4, W5, W6, W7, W8, W9, W10, W11, W12, … +99 more)") {
		t.Errorf("refusal = %v", err)
	}
}
