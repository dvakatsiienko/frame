package main

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

// x-mod-stash's glide card draws these steps, so its own parse of the plan goes
func TestLanePlanStepsReadsTheStepsTheCardDraws(t *testing.T) {
	t.Parallel()
	plan := strings.Join([]string{
		"# lane plan: cli lane 8",
		"- [x] 01 · FRM-560 measure the mods pair: copy, validate, test",
		"- [ ] 05 · the reviewer reply verb, FRM-414 riding",
		"- [X] 07 · FRM-570: rule 5, the merge holds\r",
		"- [ ] 08 · UTF-8 output, no ticket   ",
		"  - [ ] 19 · FRM-570 a nested line moves nothing",
		"- [ ] FRM-570 an unnumbered line moves nothing",
		"* [ ] 09 · FRM-570 another list mark moves nothing",
	}, "\n")
	file := filepath.Join(t.TempDir(), "lane-plan.md")
	write(t, file, plan)

	got := xIn(t, t.TempDir(), nil, "lane", "plan-steps", file)

	want := []any{
		map[string]any{"done": true, "text": "measure the mods pair: copy, validate, test", "ticket": "FRM-560"},
		map[string]any{"done": false, "text": "the reviewer reply verb, FRM-414 riding", "ticket": "FRM-414"},
		map[string]any{"done": true, "text": "rule 5, the merge holds", "ticket": "FRM-570"},
		map[string]any{"done": false, "text": "UTF-8 output, no ticket"},
	}
	if got.code != 0 || !reflect.DeepEqual(got.data["steps"], want) {
		t.Fatalf("exit %d, steps %v\nwant %v\n%s", got.code, got.data["steps"], want, got.stdout)
	}
}

// a step of a «## not greenlit» section is held: x-mod-stash moves no member onto it and counts no round on it. plans keep
// greenlit work in that section, so a 🟢 line or a ticked step in it frees it, and the next heading ends it
func TestLanePlanStepsHoldsTheStepsOfANotGreenlitSection(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name string
		plan []string
		held []bool
	}{
		{"its own steps alone, up to the next heading", []string{
			"- [x] 01 · FRM-588 the build", "## not greenlit (clio 19:12)", "- [ ] 02 · FRM-605 the replay",
			"### its parts", "- [ ] 03 · FRM-605 a part", "## notes", "- [ ] 04 · FRM-606 greenlit",
		}, []bool{false, true, true, false}},
		{"none once a step in it is ticked", []string{
			"## not greenlit", "- [ ] 01 · FRM-605 left open", "- [x] 02 · FRM-605 built", "- [ ] 03 · FRM-606 next",
		}, []bool{false, false, false}},
		{"none under a 🟢 line in it", []string{
			"## not greenlit", "- [ ] 01 · FRM-605 the replay", "🟢 greenlit by clio, 01 as written",
		}, []bool{false}},
		{"those of the second section, the first one worked", []string{
			"## not greenlit", "- [x] 01 · FRM-605 built", "## Not greenlit, 20 Dec", "- [ ] 02 · FRM-606 waits",
		}, []bool{false, true}},
		{"still, when the 🟢 stands above the section", []string{
			"🟢 greenlit: 01", "- [x] 01 · FRM-588 built", "## not greenlit", "- [ ] 02 · FRM-605 waits",
		}, []bool{false, true}},
	} {
		held := []bool{}
		for _, step := range planStepsOf(strings.Join(c.plan, "\n")) {
			held = append(held, step.Held)
		}
		if !reflect.DeepEqual(held, c.held) {
			t.Errorf("%s: held %v, want %v", c.name, held, c.held)
		}
	}
}

func TestLanePlanStepsNamesAPlanThatIsNotThere(t *testing.T) {
	t.Parallel()
	got := xIn(t, t.TempDir(), nil, "lane", "plan-steps", "/no/such/lane-plan.md")
	if got.code != 1 || !strings.Contains(got.stdout, "no lane plan at") {
		t.Fatalf("exit %d, want 1 naming the plan:\n%s", got.code, got.stdout)
	}
}

func TestLanePlanStepsTakesATicket(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plan := func(lane string, ago time.Duration, lines string) string {
		path := filepath.Join(state, "lanes", lane, "lane-plan.md")
		write(t, path, lines)
		at := time.Now().Add(-ago)
		if err := os.Chtimes(path, at, at); err != nil {
			t.Fatal(err)
		}
		return path
	}
	plan("older", time.Hour, "- [x] 01 · FRM-7 the first round\n")
	newer := plan("newer", time.Minute, "- [ ] 01 · FRM-7 the second round\n- [ ] 02 · FRM-78 another\n")

	got := xIn(t, t.TempDir(), []string{"X_STATE=" + state}, "lane", "plan-steps", "FRM-7")
	missing := xIn(t, t.TempDir(), []string{"X_STATE=" + state}, "lane", "plan-steps", "FRM-8")

	if steps, _ := got.data["steps"].([]any); got.code != 0 || got.data["plan"] != newer || len(steps) != 2 {
		t.Errorf("exit %d, want the last written plan of FRM-7:\n%s", got.code, got.stdout)
	}
	plan("mods-frm-9-fixes", 3*time.Hour, "# lane plan\n- [ ] 01 · the first fix\n")
	plan("titled", 3*time.Hour, "# lane plan: FRM-10 the round\n- [ ] 01 · a step\n")
	plan("tailed", 3*time.Hour, "# lane plan\n- [ ] 01 · quiet reads · FRM-11:W1\n")
	plan("passing", 2*time.Hour, "# a lane (codie «mods | FRM-9»)\n- [ ] 01 · after FRM-9 lands\n- [ ] 02 · after FRM-10 lands\n- [ ] 03 · after FRM-11 lands\n- [ ] 04 · after FRM-12 lands\n")
	for id, lane := range map[string]string{"FRM-9": "mods-frm-9-fixes", "FRM-10": "titled", "FRM-11": "tailed", "FRM-12": "passing"} {
		own := xIn(t, t.TempDir(), []string{"X_STATE=" + state}, "lane", "plan-steps", id)
		if path, _ := own.data["plan"].(string); filepath.Base(filepath.Dir(path)) != lane {
			t.Errorf("%s reads %q, want %s's plan", id, path, lane)
		}
	}
	if missing.code != 1 || missing.next != "x lane plan-steps "+quote(newer) || !strings.Contains(missing.stdout, "older/lane-plan.md") {
		t.Errorf("exit %d, next %q, want both plans named:\n%s", missing.code, missing.next, missing.stdout)
	}
}

// the card draws a leading id as its link, so the text drops it and one separator; any other shape stays as written
func TestLanePlanStepsDropsALeadingTicketOnce(t *testing.T) {
	t.Parallel()
	rows := []struct{ line, text, ticket string }{
		{"FRM-501 quiet reads", "quiet reads", "FRM-501"},
		{"FRM-501: quiet reads", "quiet reads", "FRM-501"},
		{"FRM-501 · quiet reads", "quiet reads", "FRM-501"},
		{"FRM-501 — quiet reads", "quiet reads", "FRM-501"},
		{"FRM-501 – quiet reads", "quiet reads", "FRM-501"},
		{"FRM-501 - quiet reads", "quiet reads", "FRM-501"},
		{"FRM-501-b quiet reads", "FRM-501-b quiet reads", "FRM-501"},
		{"quiet reads FRM-501 whole", "quiet reads FRM-501 whole", "FRM-501"},
		{"quiet reads the prompt", "quiet reads the prompt", ""},
		{"FRM-501", "FRM-501", "FRM-501"},
	}
	lines := make([]string, len(rows))
	want := make([]any, len(rows))
	for i, r := range rows {
		lines[i] = "- [ ] 01 · " + r.line
		step := map[string]any{"done": false, "text": r.text}
		if r.ticket != "" {
			step["ticket"] = r.ticket
		}
		want[i] = step
	}
	file := filepath.Join(t.TempDir(), "lane-plan.md")
	write(t, file, strings.Join(lines, "\n"))

	got := xIn(t, t.TempDir(), nil, "lane", "plan-steps", file)

	if got.code != 0 || !reflect.DeepEqual(got.data["steps"], want) {
		t.Fatalf("exit %d, steps %v\nwant %v\n%s", got.code, got.data["steps"], want, got.stdout)
	}
}
