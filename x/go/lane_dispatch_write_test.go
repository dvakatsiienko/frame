package main

import (
	"slices"
	"strings"
	"sync"
	"testing"
)

// two tickets of one lane that keep what is written to them; typed lands on the second one at the given moment
func twoTicketServer(t *testing.T, s dispatchState, typed string, isMoment func(written []string) bool) (*fakeLinear, func(id string) string) {
	t.Helper()
	var mu sync.Mutex
	bodies, written := map[string]string{"FRM-1": s.body, "FRM-2": s.body}, []string{}
	server := newFakeLinear(t, func(call gqlCall) string {
		mu.Lock()
		defer mu.Unlock()
		asked, _ := call.Variables["id"].(string)
		id := strings.Replace(asked, "uuid-", "FRM-", 1)
		isPlan := strings.Contains(call.Query, "labels") && !strings.Contains(call.Query, "mutation")
		if !isPlan && typed != "" && isMoment(written) {
			bodies["FRM-2"], typed = bodies["FRM-2"]+typed, ""
		}
		if strings.Contains(call.Query, "mutation") {
			input := call.Variables["input"].(map[string]any)
			bodies[id], written = input["description"].(string), append(written, id)
			return `{"data":{"issueUpdate":{"success":true}}}`
		}
		now := s
		now.body = bodies[id]
		if slices.Contains(written, id) {
			now.state, now.delegate, now.labels = "In Progress", "codie", nil
		}
		return `{"data":` + strings.NewReplacer(`"uuid-1"`, `"`+strings.Replace(id, "FRM-", "uuid-", 1)+`"`, `"identifier":"FRM-1"`, `"identifier":"`+id+`"`).Replace(now.lookup()) + `}`
	})
	dispatchBodies.Store(server.URL, s.body)
	return server, func(id string) string {
		mu.Lock()
		defer mu.Unlock()
		return bodies[id]
	}
}

// FRM-785 exit 44: a line typed into a ticket between the plan's read and its write stands, and the same call goes on from there
func TestDispatchNeverWritesOverALineTypedSinceItsPlan(t *testing.T) {
	t.Parallel()
	const typed = "\nmy own line, typed meanwhile"
	for _, c := range []struct {
		name     string
		isMoment func(written []string) bool
		written  string
	}{
		{"before the first write", func([]string) bool { return true }, ""},
		{"between the two writes", func(written []string) bool { return len(written) == 1 }, "FRM-1"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			server, body := twoTicketServer(t, undispatched, typed, c.isMoment)
			frame := t.TempDir()
			call := []string{"FRM-1", "FRM-2", "--session", "s1", "--area", "cli", "--lane", "cli-3", "--apply"}

			_, got := runDispatchIn(t, server, frame, call...)

			if got.code != 1 || !strings.Contains(got.stdout, "FRM-2 changed since the plan") || strings.Contains(got.stdout, "written already: FRM-1") != (c.written != "") {
				t.Errorf("exit %d, want a refusal naming FRM-2 and what is written\n%s", got.code, got.stdout)
			}
			if n := len(mutations(server)); n != len(strings.Fields(c.written)) || !strings.HasSuffix(body("FRM-2"), typed) || strings.Contains(body("FRM-2"), "🚀") {
				t.Errorf("%d writes, FRM-2 holds\n%s", n, body("FRM-2"))
			}

			_, again := runDispatchIn(t, server, frame, call...)

			if n := len(mutations(server)); again.code != 0 || n != 2 {
				t.Errorf("again: exit %d, %d writes in all, want each ticket written once\n%s", again.code, n, again.stdout)
			}
			for _, id := range []string{"FRM-1", "FRM-2"} {
				if strings.Count(body(id), "🚀 dispatched") != 1 || strings.Contains(body(id), strings.TrimSpace(typed)) != (id == "FRM-2") {
					t.Errorf("%s holds\n%s", id, body(id))
				}
			}
		})
	}
}

func TestDispatchOfATicketNamedTwiceIsOneDispatch(t *testing.T) {
	t.Parallel()
	server, body := twoTicketServer(t, undispatched, "", func([]string) bool { return false })
	_, got := runDispatchIn(t, server, t.TempDir(), "FRM-1", "FRM-1", "--session", "s1", "--area", "cli", "--lane", "cli-3", "--apply")
	if rockets := strings.Count(body("FRM-1"), "🚀 dispatched"); got.code != 0 || len(mutations(server)) != 1 || rockets != 1 {
		t.Errorf("exit %d, %d writes, %d rocket lines, want one of each:\n%s", got.code, len(mutations(server)), rockets, got.stdout)
	}
}
