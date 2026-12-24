package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

const listReply = `{"data":{"issues":{"nodes":[
	{"identifier":"FRM-7","title":"seven","priority":2,"estimate":1,"state":{"name":"Todo","type":"unstarted"},"project":{"name":"cli"},"labels":{"nodes":[{"name":"agent"}]}},
	{"identifier":"FRM-8","title":"eight","priority":3,"estimate":null,"state":{"name":"Todo","type":"unstarted"},"project":null,"labels":{"nodes":[]}}
	],"pageInfo":{"hasNextPage":%s}}}}`

func listAnswer(more string) func(gqlCall) string {
	return func(call gqlCall) string {
		reply := strings.Replace(listReply, "%s", more, 1)
		if strings.Contains(call.Query, "searchIssues") {
			reply = strings.Replace(reply, `"issues"`, `"searchIssues"`, 1)
		}
		return reply
	}
}

func filterOf(t *testing.T, call gqlCall) string {
	t.Helper()
	raw, _ := json.Marshal(call.Variables["filter"])
	return string(raw)
}

func TestListSendsEachNamedFilterInOneRequest(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, listAnswer("false"))
	envelope, got := runLinear(t, server, nil, "linear", "list", "--team", "FRM", "--state", "In Progress",
		"--label", "agent,feature", "--project", "cli", "--milestone", "v1")
	if got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	if n := len(server.requests()); n != 1 {
		t.Fatalf("%d requests, want 1 — names resolve inside the filter", n)
	}
	filter := filterOf(t, server.requests()[0])
	for _, want := range []string{
		`"team":{"key":{"eqIgnoreCase":"FRM"}}`,
		`"state":{"name":{"eqIgnoreCase":"In Progress"}}`,
		`{"labels":{"some":{"name":{"eqIgnoreCase":"agent"}}}}`,
		`{"labels":{"some":{"name":{"eqIgnoreCase":"feature"}}}}`,
		`"project":{"name":{"eqIgnoreCase":"cli"}}`,
		`"projectMilestone":{"name":{"eqIgnoreCase":"v1"}}`,
	} {
		if !strings.Contains(filter, want) {
			t.Errorf("the filter misses %s:\n%s", want, filter)
		}
	}
	rows := tickets(t, envelope)
	if len(rows) != 2 || rows[0]["id"] != "FRM-7" || rows[0]["project"] != "cli" {
		t.Errorf("rows %v", rows)
	}
}

func TestListWithNoStateLeavesClosedTicketsOut(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, listAnswer("false"))
	if _, got := runLinear(t, server, nil, "linear", "list"); got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	if filter := filterOf(t, server.requests()[0]); !strings.Contains(filter, `"state":{"type":{"nin":["completed","canceled"]}}`) {
		t.Errorf("a bare list does not leave closed tickets out: %s", filter)
	}
}

func TestListSearchSendsTheTerm(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, listAnswer("false"))
	envelope, got := runLinear(t, server, nil, "linear", "list", "--search", "keychain cache")
	if got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	call := server.requests()[0]
	if !strings.Contains(call.Query, "searchIssues(") || call.Variables["term"] != "keychain cache" {
		t.Errorf("want searchIssues with the term, sent %v\n%s", call.Variables, call.Query)
	}
	if len(tickets(t, envelope)) != 2 {
		t.Errorf("search rows: %s", got.stdout)
	}
}

func TestAnEmptyListNamesTheNameLinearDoesNotKnow(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, func(call gqlCall) string {
		if strings.Contains(call.Query, "workflowStates") {
			if strings.Contains(call.Query, "first: 250") {
				if call.Variables["team"] != "FRM" {
					t.Errorf("the states were asked for team %v, want FRM's alone", call.Variables["team"])
				}
				return `{"data":{"state":{"nodes":[{"name":"Todo"},{"name":"In Progress"},{"name":"Todo"}]}}}`
			}
			return `{"data":{"q0":{"nodes":[{"id":"t1"}]},"q1":{"nodes":[]},"q2":{"nodes":[{"id":"l1"}]}}}`
		}
		return `{"data":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}`
	})
	envelope, got := runLinear(t, server, nil, "linear", "list", "--team", "FRM", "--state", "Im Progress", "--label", "agent")
	if got.code != 2 || !strings.Contains(fmt.Sprint(envelope["error"]), `no state named "Im Progress" in linear — the states are: In Progress, Todo`) || envelope["next"] != "x linear list --label agent --team FRM --state <one of them>" {
		t.Errorf("exit %d, want 2 naming the unknown state: %s", got.code, got.stdout)
	}
	if strings.Contains(fmt.Sprint(envelope["error"]), "label") {
		t.Errorf("a known label was reported unknown: %s", envelope["error"])
	}
}

func TestTheKnownMilestonesAreThoseOfAKnownProject(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, project string
		filter        any
	}{{"a known project narrows them", `[{"id":"p1"}]`, "cli"}, {"an unknown one does not", `[]`, nil}} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			server := newFakeLinear(t, func(call gqlCall) string {
				switch {
				case strings.Contains(call.Query, "first: 250"):
					if call.Variables["project"] != c.filter {
						t.Errorf("the milestones were asked for project %v, want %v", call.Variables["project"], c.filter)
					}
					return `{"data":{"project":{"nodes":[{"name":"cli"}]},"milestone":{"nodes":[{"name":"shipped"}]}}}`
				case strings.Contains(call.Query, "projectMilestones"):
					return `{"data":{"q0":{"nodes":` + c.project + `},"q1":{"nodes":[]}}}`
				}
				return `{"data":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}`
			})
			envelope, got := runLinear(t, server, nil, "linear", "list", "--project", "cli", "--milestone", "nope")
			if got.code != 2 || !strings.Contains(fmt.Sprint(envelope["error"]), "the milestones are: shipped") {
				t.Errorf("exit %d, want the milestones named: %s", got.code, got.stdout)
			}
		})
	}
}

func TestAnEmptyListOfKnownNamesIsJustEmpty(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, func(call gqlCall) string {
		if strings.Contains(call.Query, "workflowStates") {
			return `{"data":{"q0":{"nodes":[{"id":"s1"}]}}}`
		}
		return `{"data":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}`
	})
	envelope, got := runLinear(t, server, nil, "linear", "list", "--state", "Canceled")
	if got.code != 0 || fmt.Sprint(envelope["data"].(map[string]any)["count"]) != "0" {
		t.Errorf("exit %d, want an ok empty list: %s", got.code, got.stdout)
	}
}

func TestTheSignedListReadsEachSignAgainstItsBody(t *testing.T) {
	t.Parallel()
	signedAs := "lane: side\n\nsee FRM-12, PK-3 and https://e.com/a\n\n"
	linked := "lane: side\n\nsee [FRM-12](https://linear.app/x-com/issue/FRM-12/s) and [https://e.com/b](https://e.com/b)\n\n"
	cases := []struct{ id, body, want string }{
		{"FRM-1", signedBody("lane: side\n\nedited after the sign\n\n", "", signedAs), signDrifted},
		{"FRM-2", signedBody("lane: side\n\nsee [FRM-12](https://linear.app/x-com/issue/FRM-12/s), [PK-3](https://linear.app/x-com/issue/PK-3) and <https://e.com/a>\n\n", "", signedAs), signMatch},
		{"FRM-3", signedBody(signedAs+"\n\n", "", signedAs), signMatch},
		{"FRM-4", signedBody(linked, "", linked), signMatch},
		{"FRM-5", signedAs + "## signed\n\n✍️ signed 2026-10-23 — no hash line\n", signNoHash},
		{"FRM-6", signedAs, signNoHash},
		{"FRM-7", signedBody("lane: side\n\nsee [FRM-12](https://evil.example/x), PK-3 and https://e.com/a\n\n", "", signedAs), signDrifted},
		{"FRM-8", signedBody("lane: side\n\nsee [[FRM-12](https://linear.app/x-com/issue/FRM-12)] here\n\n", "", "lane: side\n\nsee [FRM-12] here\n\n"), signMatch},
		{"FRM-10", signedBody("lane: side\n\nsee [FRM-12](https://linear.app/evil/issue/FRM-12), PK-3 and https://e.com/a\n\n", "", signedAs), signDrifted},
		{"FRM-9", signedBody("lane: side\n\nsee [FRM-12](https://linear.app/x-com/issue/FRM-13/s), PK-3 and https://e.com/a\n\n", "", signedAs), signDrifted},
	}
	var nodes []string
	for _, c := range cases {
		description, _ := json.Marshal(c.body)
		nodes = append(nodes, `{"identifier":"`+c.id+`","title":"t","priority":3,"estimate":null,"description":`+string(description)+
			`,"state":{"name":"Todo","type":"unstarted"},"project":null,"labels":{"nodes":[{"name":"signed"}]}}`)
	}
	server := newFakeLinear(t, func(gqlCall) string {
		return `{"data":{"issues":{"nodes":[` + strings.Join(nodes, ",") + `],"pageInfo":{"hasNextPage":false}}}}`
	})

	envelope, got := runLinear(t, server, nil, "linear", "list", "--team", "FRM", "--label", "signed")

	if got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	rows := tickets(t, envelope)
	if len(rows) != len(cases) {
		t.Fatalf("%d rows, want %d:\n%s", len(rows), len(cases), got.stdout)
	}
	for i, c := range cases {
		t.Run(c.id, func(t *testing.T) {
			if rows[i]["sign"] != c.want {
				t.Errorf("sign %v, want %q", rows[i]["sign"], c.want)
			}
		})
	}
}

func TestAListWithoutTheSignedLabelCarriesNoSign(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, listAnswer("false"))
	envelope, _ := runLinear(t, server, nil, "linear", "list", "--team", "FRM")
	if call := server.requests()[0]; strings.Contains(call.Query, "description") {
		t.Errorf("a plain list fetched bodies:\n%s", call.Query)
	}
	if _, has := tickets(t, envelope)[0]["sign"]; has {
		t.Errorf("a plain list row carries a sign: %v", tickets(t, envelope)[0])
	}
}

func TestListMarksACappedPage(t *testing.T) {
	t.Parallel()
	// each page holds 50, the cursor the number of the next
	pagesOf := func(all int) func(gqlCall) string {
		return func(call gqlCall) string {
			from := 0
			_, _ = fmt.Sscan(fmt.Sprint(call.Variables["after"]), &from)
			var nodes []string
			for i := from; i < min(from+50, all); i++ {
				nodes = append(nodes, fmt.Sprintf(`{"identifier":"FRM-%d","title":"t","state":{"name":"Todo","type":"unstarted"},"labels":{"nodes":[]}}`, i+1))
			}
			return fmt.Sprintf(`{"data":{"issues":{"nodes":[%s],"pageInfo":{"hasNextPage":%t,"endCursor":"%d"}}}}`, strings.Join(nodes, ","), from+50 < all, from+50)
		}
	}
	for _, c := range []struct {
		all, want int
		isCapped  bool
		next      any
	}{
		{51, 51, false, nil},
		{250, 250, false, nil},
		{300, 250, true, "x linear list --team FRM --state <name>"},
	} {
		envelope, got := runLinear(t, newFakeLinear(t, pagesOf(c.all)), nil, "linear", "list", "--team", "FRM")
		if got.code != 0 {
			t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
		}
		listed := tickets(t, envelope)
		if data, _ := envelope["data"].(map[string]any); len(listed) != c.want || listed[c.want-1]["id"] != fmt.Sprintf("FRM-%d", c.want) || data["capped"] != c.isCapped || envelope["next"] != c.next {
			t.Errorf("of %d: %d listed, capped %v, next %v", c.all, len(listed), data["capped"], envelope["next"])
		}
	}
}

// signedListRow serves body as FRM-1's description to `x linear list` and returns its row
func signedListRow(t *testing.T, body string) map[string]any {
	t.Helper()
	description, _ := json.Marshal(body)
	node := `{"identifier":"FRM-1","title":"t","priority":3,"estimate":null,"description":` + string(description) +
		`,"state":{"name":"Todo","type":"unstarted"},"project":null,"labels":{"nodes":[{"name":"signed"}]}}`
	server := newFakeLinear(t, func(gqlCall) string {
		return `{"data":{"issues":{"nodes":[` + node + `],"pageInfo":{"hasNextPage":false}}}}`
	})
	envelope, got := runLinear(t, server, nil, "linear", "list", "--team", "FRM", "--label", "signed")
	if got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	return tickets(t, envelope)[0]
}

func TestTheSignedListReadsTheLegacyStampOfItsBody(t *testing.T) {
	t.Parallel()
	stored := "lane: side\n\ncost \\~5, see [FRM-12](https://linear.app/x-com/issue/FRM-12)\n\n"
	legacy := "lane: side\n\ncost ~5, see [FRM-12](https://linear.app/x-com/issue/FRM-12)\n\n"
	if got := signedListRow(t, signedBody(stored, "", legacy))["sign"]; got != signMatch {
		t.Errorf("sign %v, want %q for the legacy stamp", got, signMatch)
	}
	edited := strings.Replace(stored, "cost", "price", 1)
	if got := signedListRow(t, signedBody(edited, "", legacy))["sign"]; got != signDrifted {
		t.Errorf("sign %v, want %q for a body changed after the sign", got, signDrifted)
	}
}

func TestKnownNamesAreCappedAndSayIt(t *testing.T) {
	t.Parallel()
	var names []string
	for i := range namesShown + 5 {
		names = append(names, fmt.Sprintf("label-%02d", i))
	}
	if got := knownNames("label", names, false); !strings.HasPrefix(got, "the labels are: label-00, ") || !strings.HasSuffix(got, "label-59, and more: these are the first 60") {
		t.Errorf("said %q", got)
	}
	// linear holds «Todo» once a team
	if got := knownNames("state", []string{"Todo", "Done", "Todo"}, false); got != "the states are: Done, Todo" {
		t.Errorf("said %q, want each name once", got)
	}
}

func TestAnUnknownLabelLeavesTheKnownOneInTheNext(t *testing.T) {
	t.Parallel()
	server := newFakeLinear(t, func(call gqlCall) string {
		switch {
		case strings.Contains(call.Query, "first: 250"):
			return `{"data":{"label":{"nodes":[{"name":"agent"}]},"team":{"nodes":[{"name":"FRM"}]},"state":{"nodes":[{"name":"Todo"}]}}}`
		case strings.Contains(call.Query, "issueLabels"):
			return `{"data":{"q0":{"nodes":[]},"q1":{"nodes":[{"id":"l1"}]}}}`
		case strings.Contains(call.Query, "workflowStates"):
			return `{"data":{"q0":{"nodes":[]},"q1":{"nodes":[]}}}`
		}
		return `{"data":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":false}}}}`
	})
	for want, args := range map[string][]string{
		"x linear list --label agent,<one of them>":                {"--label", "nope,agent"},
		"x linear list --label 'clio owner',<one of them>":         {"--label", "nope,clio owner"},
		"x linear list --team <one of them> --state <one of them>": {"--team", "XX", "--state", "Doing"},
	} {
		envelope, got := runLinear(t, server, nil, append([]string{"linear", "list"}, args...)...)
		if got.code != 2 || envelope["next"] != want {
			t.Errorf("exit %d, next %v, want %q\n%s", got.code, envelope["next"], want, got.stdout)
		}
	}
	// a state of a team that is not there is looked for in every team
	for _, call := range server.calls {
		if strings.Contains(call.Query, "first: 250") && call.Variables["team"] != nil {
			t.Errorf("the states of the unknown team %v were asked", call.Variables["team"])
		}
	}
}
