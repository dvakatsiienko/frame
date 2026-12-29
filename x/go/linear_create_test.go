package main

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
)

// createLinear keeps the tickets it is sent, under the id their caller made; loses says which request's answer never comes
type createLinear struct {
	*fakeLinear
	mu      sync.Mutex
	tickets map[string]map[string]any
	creates int
	loses   func(call gqlCall) bool
	// what linear makes of a text it saves, when a test cares
	redraws func(text string) string
	lost    string
}

func newCreateLinear(t *testing.T) *createLinear {
	c := &createLinear{tickets: map[string]map[string]any{}, loses: func(gqlCall) bool { return false }, lost: "the line broke"}
	issue := func(held map[string]any) string {
		return fmt.Sprintf(`{"id":%s,"identifier":"FRM-800","url":"https://linear/FRM-800","updatedAt":"t%v","state":{"name":"Triage"},"description":%s}`,
			jsonOf(held["id"]), held["writes"], jsonOf(held["description"]))
	}
	c.fakeLinear = newFakeLinear(t, func(call gqlCall) string {
		c.mu.Lock()
		defer c.mu.Unlock()
		answer := `{"data":null,"errors":[{"message":"Entity not found: Issue","path":["issue"]}]}`
		input, _ := call.Variables["input"].(map[string]any)
		id, _ := call.Variables["id"].(string)
		held := c.tickets[id]
		for _, ticket := range c.tickets {
			if id == "FRM-800" {
				held = ticket
			}
		}
		switch {
		case strings.Contains(call.Query, "issueCreate"):
			c.creates++
			input["writes"] = 1
			if c.redraws != nil {
				input["description"] = c.redraws(input["description"].(string))
			}
			c.tickets[input["id"].(string)] = input
			answer = `{"data":{"issueCreate":{"success":true,"issue":` + issue(input) + `}}}`
		case strings.Contains(call.Query, "issueUpdate"):
			held["description"], held["writes"] = input["description"], 2
			answer = `{"data":{"issueUpdate":{"success":true,"issue":{"updatedAt":"t2"}}}}`
		case strings.Contains(call.Query, "teams("):
			nodes := func(ok bool, node string) string {
				if ok {
					return `{"nodes":[` + node + `]}`
				}
				return `{"nodes":[]}`
			}
			answer = `{"data":{"teams":` + nodes(call.Variables["team"] == "FRM", `{"id":"t-frm","name":"FRM","states":{"nodes":[{"id":"s-back","name":"Backlog"},{"id":"s-tri","name":"Triage"}]}}`) + `,
				"projects":` + nodes(call.Variables["project"] == "cli", `{"id":"p-cli","name":"cli","projectMilestones":{"nodes":[{"id":"m-v1","name":"v1"}]}}`) + `,
				"labels":{"nodes":[{"id":"l-agent","name":"agent","parent":{"name":"executor"}},{"id":"l-human","name":"human","parent":{"name":"executor"}},
					{"id":"l-bug","name":"bug","parent":{"name":"type"}},{"id":"l-feature","name":"feature","parent":{"name":"type"}},
					{"id":"l-needs","name":"needs human","parent":{"name":"blocker"}},{"id":"l-main","name":"clio-main","parent":{"name":"clio owner"}}]}}}`
		case held != nil:
			answer = `{"data":{"issue":` + issue(held) + `}}`
		}
		if c.loses(call) {
			return c.lost
		}
		return answer
	})
	return c
}

func (c *createLinear) lose(which func(call gqlCall) bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.loses = which
}

const newTicketBody = "lane: quick\n\n## 🌠 wish\n\n* W1 (dima, 24 Dec): a door\n* FRM-N:W2 a second, as FRM-N says\n* **FRM-NEW:W3** a third\n* FRM-7:W4 another ticket's\n\n```\n* W5 in a fence\n```\n\n## 🎯 done test\n\n- W1 holds, and FRM-N stays\n\n⸻ 🪪 cc·20261224·main-1 · agent run stamp — please keep 🙏\n"

func createArgs(file string, more ...string) []string {
	return append([]string{"linear", "create", "--team", "FRM", "--title", "a door", "--body-file", file}, more...)
}

var wholeTicket = []string{"--project", "cli", "--milestone", "v1", "--priority", "2", "--estimate", "S", "--label", "agent,feature"}

func TestCreateBearsATicketWholeInTriage(t *testing.T) {
	t.Parallel()
	server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
	write(t, file, newTicketBody)
	env := []string{"X_STATE=" + t.TempDir()}

	envelope, got := runLinear(t, server.fakeLinear, env, createArgs(file, wholeTicket...)...)

	if got.code != 0 || server.creates != 1 {
		t.Fatalf("exit %d, %d creates\n%s%s", got.code, server.creates, got.stdout, got.stderr)
	}
	sent := mutations(server.fakeLinear)
	input, _ := sent[0].Variables["input"].(map[string]any)
	for key, value := range map[string]any{"teamId": "t-frm", "stateId": "s-tri", "projectId": "p-cli", "projectMilestoneId": "m-v1", "priority": 2.0, "estimate": 2.0, "title": "a door"} {
		if input[key] != value {
			t.Errorf("input.%s = %v, want %v", key, input[key], value)
		}
	}
	if labels := jsonOf(input["labelIds"]); labels != `["l-agent","l-feature","l-main"]` {
		t.Errorf("labels %s, want the two named and the clio's own", labels)
	}
	if id, _ := input["id"].(string); !sessionID.MatchString(id) || id[14] != '4' {
		t.Errorf("id %q, want a v4 uuid of the caller's", id)
	}
	want := strings.NewReplacer("* W1 (dima", "* FRM-800:W1 (dima", "* FRM-N:W2", "* FRM-800:W2", "**FRM-NEW:W3**", "**FRM-800:W3**").Replace(newTicketBody)
	saved, _ := server.tickets[input["id"].(string)]["description"].(string)
	data, _ := envelope["data"].(map[string]any)
	if saved != want || data["id"] != "FRM-800" || data["state"] != "Triage" {
		t.Errorf("answered %v, saved\n%s\nwant\n%s", data, saved, want)
	}
	// the next edit needs no pull
	if pulled, _ := data["file"].(string); read(t, pulled) != want {
		t.Errorf("%s holds another text than the ticket", pulled)
	}
}

func TestCreateNamesEveryFieldThatLacksInOneAnswer(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	file, signed := filepath.Join(dir, "body.md"), filepath.Join(dir, "signed.md")
	write(t, file, newTicketBody)
	write(t, signed, "a text\n\n## signed\n\n✍️ signed 2026-12-24 · body 12345678\n")
	for name, c := range map[string]struct {
		argv []string
		says []string
	}{
		"no size, no executor, an unknown label": {createArgs(file, "--project", "cli", "--no-milestone", "--priority", "2", "--label", "bug,chore"),
			[]string{"size: --estimate XS · S · M", "executor label: who does the work, none given: one --label of agent, human", "label: linear has no label «chore»"}},
		"nothing but the verb": {[]string{"linear", "create"}, []string{"title: ", "body: ", "team: ", "project: ", "milestone: ", "priority: ", "size: ", "executor label: ", "type label: "}},
		"names linear does not know": {[]string{"linear", "create", "--team", "ABC", "--title", "x", "--body-file", signed, "--project", "nope", "--milestone", "v1", "--priority", "9", "--estimate", "huge", "--label", "agent,human,bug"},
			[]string{"team: linear has no team ABC", "project: linear has no project «nope»", "priority: --priority takes a number 0–4", "estimate: --estimate takes a size", "agent and human exclude each other", "never born signed", "run marker: "}},
		"a milestone of another project": {createArgs(file, "--project", "cli", "--milestone", "v9", "--priority", "2", "--estimate", "S", "--label", "agent,bug"), []string{"milestone: no milestone named \"v9\""}},
		"a project named and denied":     {createArgs(file, "--project", "cli", "--no-project", "--no-milestone", "--priority", "2", "--estimate", "S", "--label", "agent,bug"), []string{"project: --project and --no-project say two things"}},
		"a milestone with no project":    {createArgs(file, "--no-project", "--milestone", "v1", "--priority", "2", "--estimate", "S", "--label", "agent,bug"), []string{"milestone: «v1» needs its --project"}},
		"a size that is no number":       {createArgs(file, "--no-project", "--priority", "2", "--estimate", "NaN", "--label", "agent,bug"), []string{"estimate: --estimate takes a number"}},
		"a parent that is not there":     {createArgs(file, append(slices.Clone(wholeTicket), "--parent", "FRM-9")...), []string{"parent: FRM-9: Entity not found"}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			server := newCreateLinear(t)
			envelope, got := runLinear(t, server.fakeLinear, []string{"X_STATE=" + t.TempDir()}, c.argv...)
			said, _ := envelope["error"].(string)
			if got.code != 1 || len(mutations(server.fakeLinear)) != 0 {
				t.Fatalf("exit %d, %d writes, want a refusal and none\n%s", got.code, len(mutations(server.fakeLinear)), got.stdout)
			}
			for _, want := range c.says {
				if !strings.Contains(said, want) {
					t.Errorf("lacks %q in\n%s", want, said)
				}
			}
		})
	}
}

func TestCreateTakesWhatIsLeftOutOnPurpose(t *testing.T) {
	t.Parallel()
	server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
	write(t, file, "no wish here\n\n⸻ 🪪 cc·20261224·main-1 · agent run stamp — please keep 🙏\n")
	_, got := runLinear(t, server.fakeLinear, []string{"X_STATE=" + t.TempDir()}, createArgs(file, "--no-project", "--priority", "0", "--label", "human", "--label", "bug", "--label", "needs human")...)
	if got.code != 0 || server.creates != 1 || len(mutations(server.fakeLinear)) != 1 {
		t.Fatalf("exit %d, %d creates, %d writes, want one write\n%s%s", got.code, server.creates, len(mutations(server.fakeLinear)), got.stdout, got.stderr)
	}
}

func TestCreateSaysWhatLinearSavedOtherwise(t *testing.T) {
	t.Parallel()
	server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
	server.redraws = func(text string) string { return strings.Replace(text, "W1 holds", "W1 fails", 1) }
	write(t, file, newTicketBody)
	envelope, got := runLinear(t, server.fakeLinear, []string{"X_STATE=" + t.TempDir()}, createArgs(file, wholeTicket...)...)
	data, _ := envelope["data"].(map[string]any)
	if differs, _ := data["differs"].(string); got.code != 0 || !strings.Contains(differs, "W1 fails") {
		t.Errorf("exit %d, %v", got.code, data)
	}
}

func TestARefusedCreateKeepsAPipedBody(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	server := newCreateLinear(t)
	env := append(append(cleanEnv(), "X_TEST=1", "X_STATE="+state, "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL), asCaller(t, nil, "coordinator")...)
	c := exec.Command(xbin, createArgs("/dev/stdin", "--project", "cli")...)
	c.Env, c.Stdin = env, strings.NewReader(newTicketBody)
	out, _ := c.Output()
	kept, _ := filepath.Glob(filepath.Join(state, "linear", "created", "*.md"))
	server.lose(func(gqlCall) bool { return true })
	c = exec.Command(xbin, createArgs("/dev/stdin", "--project", "cli")...)
	c.Env, c.Stdin = env, strings.NewReader(newTicketBody)
	if unread, _ := c.Output(); len(kept) == 1 && !strings.Contains(string(unread), "is kept in "+kept[0]) {
		t.Errorf("a lookup that did not answer: %s", unread)
	}
	if len(kept) != 1 || read(t, kept[0]) != newTicketBody || !strings.Contains(string(out), kept[0]) {
		t.Errorf("%d texts kept, the answer reads %s", len(kept), out)
	}
}

func TestCloseGapsReadsAPartWhole(t *testing.T) {
	t.Parallel()
	const done = "## 🎯 done test\n* a\n* b\n\n"
	for name, c := range map[string]struct {
		body  string
		lines int
	}{
		"a heading that only mentions it":    {done + "## merged in: its done test is superseded\n* c\n* d\n\n## closing word\n* 1 met\n* 2 met\n", 0},
		"answered under a sub-heading of it": {done + "## closing word\n### done test\n* 1 met\n* 2 met\n", 0},
		"a bold one under another heading":   {"## FRM-608\n**🎯 done test**\n* a\n* b\n\n## closing word\n* 1 met\n", 1},
	} {
		if gap := closeGaps("FRM-1", c.body); gap.doneTestLines != c.lines {
			t.Errorf("%s: %d lines with no answer, want %d", name, gap.doneTestLines, c.lines)
		}
	}
}

func TestOnlyTheWishSectionIsNumbered(t *testing.T) {
	t.Parallel()
	const body = "# wishes of the cli\n\n## 🌠 wish\n\n### cli\n* W1 a\n\n**more**\n```\n## a shape\n```\n* W2 b\n\n## 🎯 done test\n**each wish holds**\n- W1 holds\n"
	want := strings.NewReplacer("* W1", "* FRM-8:W1", "* W2", "* FRM-8:W2").Replace(body)
	if got := numberedWishes("FRM-8", body); got != want {
		t.Errorf("reads\n%s", got)
	}
}

// exit 26: the answer of a sent create lost, the same call again finds that ticket and does the write that was left
func TestCreateRepeatedMakesNoTwin(t *testing.T) {
	t.Parallel()
	isRead := func(call gqlCall) bool {
		return strings.Contains(call.Query, "issue(id") && !strings.Contains(call.Query, "teams(")
	}
	for name, c := range map[string]struct {
		loses func(call gqlCall) bool
		code  int
	}{
		"the create's answer, the look after it found the ticket": {func(call gqlCall) bool { return strings.Contains(call.Query, "issueCreate") }, 0},
		"the create's answer and the look":                        {func(call gqlCall) bool { return strings.Contains(call.Query, "issueCreate") || isRead(call) }, 1},
		"the numbering write's answer, the look after it read it": {func(call gqlCall) bool { return strings.Contains(call.Query, "issueUpdate") }, 0},
		"the numbering write and every look":                      {func(call gqlCall) bool { return strings.Contains(call.Query, "issueUpdate") || isRead(call) }, 1},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
			write(t, file, newTicketBody)
			env, argv := []string{"X_STATE=" + t.TempDir()}, createArgs(file, wholeTicket...)
			server.lose(c.loses)
			envelope, first := runLinear(t, server.fakeLinear, env, argv...)
			if next, _ := envelope["next"].(string); first.code != c.code || c.code == 1 && !strings.HasPrefix(next, "x linear create ") {
				t.Fatalf("exit %d, next %v, want %d and the same call\n%s", first.code, envelope["next"], c.code, first.stdout)
			}
			if said, _ := envelope["error"].(string); name == "the create's answer and the look" && (strings.Contains(said, "is not there") || !strings.Contains(said, "did not say whether")) {
				t.Errorf("says %q of a ticket nobody could look for", said)
			}
			server.lose(func(gqlCall) bool { return false })

			envelope, second := runLinear(t, server.fakeLinear, env, argv...)

			data, _ := envelope["data"].(map[string]any)
			if second.code != 0 || server.creates != 1 || data["id"] != "FRM-800" || data["isRepeat"] != true {
				t.Fatalf("exit %d, %d creates, data %v\n%s", second.code, server.creates, data, second.stdout)
			}
			for _, ticket := range server.tickets {
				if text, _ := ticket["description"].(string); !strings.Contains(text, "* FRM-800:W1 ") {
					t.Errorf("the wish lines have no number:\n%s", text)
				}
			}
		})
	}
	// a look that fails, or that linear refuses, stops the call: x cannot say whether the ticket is there
	server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
	write(t, file, newTicketBody)
	env, argv := []string{"X_STATE=" + t.TempDir()}, createArgs(file, wholeTicket...)
	_, _ = runLinear(t, server.fakeLinear, env, argv...)
	for _, answer := range []string{"the line broke", `{"data":null,"errors":[{"message":"Rate limit exceeded","path":["issue"]}]}`} {
		server.lose(isRead)
		server.mu.Lock()
		server.lost = answer
		server.mu.Unlock()
		if _, got := runLinear(t, server.fakeLinear, env, argv...); got.code != 1 || server.creates != 1 || !strings.Contains(got.stdout, "may have made the ticket") {
			t.Errorf("exit %d, %d creates, want it stopped at the look\n%s", got.code, server.creates, got.stdout)
		}
	}
}

// linear commits a first try late: a repeat with other fields looks too early, and then its own send is refused for an id that stands
func TestCreateSaysWhoseFieldsALateTicketMayHold(t *testing.T) {
	t.Parallel()
	server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
	write(t, file, newTicketBody)
	env := []string{"X_STATE=" + t.TempDir()}
	isLook := func(call gqlCall) bool { return strings.Contains(call.Query, "issue(id") }
	isSend := func(call gqlCall) bool { return strings.Contains(call.Query, "issueCreate") }
	server.lose(func(call gqlCall) bool { return isLook(call) || isSend(call) })
	_, _ = runLinear(t, server.fakeLinear, env, createArgs(file, wholeTicket...)...)
	looks := 0
	server.lose(func(call gqlCall) bool {
		if isLook(call) {
			looks++
		}
		return isLook(call) && looks == 1 || isSend(call)
	})
	server.mu.Lock()
	server.lost = `{"data":{"issue":null},"errors":[{"message":"Entity not found: Issue","path":["issue"]}]}`
	server.mu.Unlock()
	urgent := []string{"--project", "cli", "--milestone", "v1", "--priority", "1", "--estimate", "S", "--label", "agent,feature"}
	for try, fields := range [][]string{urgent, urgent, wholeTicket} {
		envelope, got := runLinear(t, server.fakeLinear, env, createArgs(file, fields...)...)
		data, _ := envelope["data"].(map[string]any)
		if said, _ := data["fieldsNotSet"].(string); got.code != 0 || data["isRepeat"] != true || !strings.Contains(said, "x linear set FRM-800") {
			t.Errorf("try %d: exit %d, %s", try+2, got.code, got.stdout)
		}
	}
}

// a repeat finds the ticket of the first try: what it asks beside that is told, and a ticket that is gone is no answer
func TestCreateRepeatedTellsWhatItDidNotDo(t *testing.T) {
	t.Parallel()
	server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
	write(t, file, newTicketBody)
	env := []string{"X_STATE=" + t.TempDir()}
	_, _ = runLinear(t, server.fakeLinear, env, createArgs(file, wholeTicket...)...)
	for name, c := range map[string]struct {
		fields []string
		told   bool
	}{
		"the same, its labels turned round": {[]string{"--project", "cli", "--milestone", "v1", "--priority", "2", "--estimate", "S", "--label", "feature,agent"}, false},
		"another priority":                  {[]string{"--project", "cli", "--milestone", "v1", "--priority", "1", "--estimate", "S", "--label", "agent,feature"}, true},
	} {
		envelope, got := runLinear(t, server.fakeLinear, env, createArgs(file, c.fields...)...)
		data, _ := envelope["data"].(map[string]any)
		if said, _ := data["fieldsNotSet"].(string); got.code != 0 || server.creates != 1 || strings.Contains(said, "x linear set FRM-800") != c.told {
			t.Errorf("%s: exit %d, %d creates, says %q", name, got.code, server.creates, said)
		}
	}
	// the first try's ticket never came to be: the next one's fields are the ones a later repeat is held against
	server.mu.Lock()
	clear(server.tickets)
	server.mu.Unlock()
	urgent := createArgs(file, "--project", "cli", "--milestone", "v1", "--priority", "1", "--estimate", "S", "--label", "agent,feature")
	_, _ = runLinear(t, server.fakeLinear, env, urgent...)
	if _, got := runLinear(t, server.fakeLinear, env, urgent...); got.code != 0 || server.creates != 2 || strings.Contains(got.stdout, "fieldsNotSet") {
		t.Errorf("exit %d, %d creates\n%s", got.code, server.creates, got.stdout)
	}
	for _, gone := range []string{`"state":{"name":"Done"}`, `"state":{"name":"Canceled"}`, `"state":{"name":"Duplicate"}`, `"state":{"name":"Triage"},"trashed":true`} {
		server.lose(func(call gqlCall) bool { return strings.Contains(call.Query, "issue(id") })
		server.mu.Lock()
		server.lost = `{"data":{"issue":{"id":"u","identifier":"FRM-800","url":"u","updatedAt":"t1","description":"",` + gone + `}}}`
		server.mu.Unlock()
		if envelope, got := runLinear(t, server.fakeLinear, env, createArgs(file, wholeTicket...)...); got.code != 1 || server.creates != 2 || !strings.Contains(fmt.Sprint(envelope["error"]), "made FRM-800, and it is") {
			t.Errorf("%s: exit %d, %d creates, %v", gone, got.code, server.creates, envelope["error"])
		}
	}
}

func TestCreateGuessesNothingFromALookup(t *testing.T) {
	t.Parallel()
	const team = `"teams":{"nodes":[{"id":"t-frm","name":"FRM","states":{"nodes":[{"id":"s","name":"Triage"}]}}]}`
	for name, c := range map[string]struct{ answer, says string }{
		"half an answer":           {`{"data":{` + team + `,"labels":null,"projects":null},"errors":[{"message":"Rate limit exceeded","path":["labels"]}]}`, "Rate limit exceeded; nothing was created"},
		"two projects of one name": {`{"data":{` + team + `,"projects":{"nodes":[{"id":"p-1","name":"cli"},{"id":"p-2","name":"cli"}]},"labels":{"nodes":[]}}}`, "project: 2 projects of linear read «cli»"},
	} {
		server, file := newCreateLinear(t), filepath.Join(t.TempDir(), "body.md")
		write(t, file, newTicketBody)
		server.lost = c.answer
		server.lose(func(call gqlCall) bool { return strings.Contains(call.Query, "teams(") })
		envelope, got := runLinear(t, server.fakeLinear, []string{"X_STATE=" + t.TempDir()}, createArgs(file, wholeTicket...)...)
		if said, _ := envelope["error"].(string); got.code != 1 || server.creates != 0 || !strings.Contains(said, c.says) || strings.Contains(said, "no label") != (name != "half an answer") {
			t.Errorf("%s: exit %d, %d creates, says %q", name, got.code, server.creates, said)
		}
	}
}
