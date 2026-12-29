package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// a lane plan's step line, read as the glide card reads it: its ticket is the first id in its text
var (
	planStepLine = regexp.MustCompile(`^- \[([ xX])\] \d+ · (.+?)[ \t\r]*$`)
	stepTicket   = regexp.MustCompile(`\b(?:FRM|BYT)-\d+\b`)
	notGreenlit  = regexp.MustCompile(`(?i)^## not greenlit\b`)
	planHeading  = regexp.MustCompile(`^##? `)
)

var stepTextPast = regexp.MustCompile(`^\s*[:·—–-]?\s+(\S.*)$`)

type planStep struct {
	Done bool `json:"done"`
	// a step of the plan's «## not greenlit» section: drawn, but no chunk a member is on yet
	Held   bool   `json:"held,omitempty"`
	Text   string `json:"text"`
	Ticket string `json:"ticket,omitempty"`
}

// a lane plan's steps as the glide card draws them: numbered column-0 lines only, the text past a leading id and its
// separator, since the card draws that id as its link
func planStepsOf(plan string) []planStep {
	steps := []planStep{}
	// the section ends at the next heading. plans keep greenlit work in it for days, so a 🟢 line or a ticked step in it
	// says the section is being worked, and none of its steps is held
	held, isWorked, from := false, false, 0
	closeSection := func() {
		if isWorked {
			for i := range steps[from:] {
				steps[from+i].Held = false
			}
		}
		held, isWorked, from = false, false, len(steps)
	}
	for line := range strings.Lines(plan) {
		if planHeading.MatchString(line) {
			closeSection()
			held = notGreenlit.MatchString(line)
		}
		isWorked = isWorked || strings.HasPrefix(line, "🟢")
		m := planStepLine.FindStringSubmatch(strings.TrimRight(line, "\n"))
		if m == nil {
			continue
		}
		step := planStep{Done: m[1] != " ", Held: held, Text: m[2], Ticket: stepTicket.FindString(m[2])}
		if rest, ok := strings.CutPrefix(m[2], step.Ticket); ok && step.Ticket != "" {
			if past := stepTextPast.FindStringSubmatch(rest); past != nil {
				step.Text = past[1]
			}
		}
		isWorked = isWorked || step.Done
		steps = append(steps, step)
	}
	closeSection()
	return steps
}

// x-mod-stash's one read of a lane plan, spawned only when the plan file moved: no network, so the card never waits
func lanePlanSteps(r *Run, args []string, _ Flags) (any, error) {
	path := args[0]
	if ticketShape.MatchString(path) {
		if path = lanePlanHolding(args[0]); path == "" {
			return nil, noLanePlan("no lane plan names " + args[0])
		}
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, noLanePlan("no lane plan at " + home(path))
	}
	r.Open(home(path))
	steps := planStepsOf(string(raw))
	r.Done(plural(len(steps), "step"), "")
	return map[string]any{"plan": path, "steps": steps}, nil
}

// every lane plan there is, the last written first
func lanePlans() []string {
	plans, _ := filepath.Glob(filepath.Join(stateDir(), "lanes", "*", "lane-plan.md"))
	written := map[string]time.Time{}
	for _, plan := range plans {
		if info, err := os.Stat(plan); err == nil {
			written[plan] = info.ModTime()
		}
	}
	slices.SortStableFunc(plans, func(a, b string) int { return written[b].Compare(written[a]) })
	return plans
}

// a member's name in a plan's title carries the ticket of its thread, not of the plan
var titleMember = regexp.MustCompile(`«[^»]*»`)

// the last written plan of a ticket: its folder or title names the id, or a step opens with it or holds it after a « · ». a plan that
// only mentions the id in passing answers when no plan is the ticket's own
func lanePlanHolding(id string) string {
	named := regexp.MustCompile(`(?i)\b` + id + `\b`)
	ownStep := regexp.MustCompile(`(?:^| · )` + id + `\b`)
	mentioned := ""
	for _, plan := range lanePlans() {
		raw, _ := os.ReadFile(plan)
		title, _, _ := strings.Cut(string(raw), "\n")
		if named.MatchString(filepath.Base(filepath.Dir(plan))) || strings.HasPrefix(title, "# ") && named.MatchString(titleMember.ReplaceAllString(title, "")) {
			return plan
		}
		for line := range strings.Lines(string(raw)) {
			_, text, ok := stepOf(strings.TrimRight(line, "\n"), id)
			if ok && ownStep.MatchString(text) {
				return plan
			}
			if ok && mentioned == "" {
				mentioned = plan
			}
		}
	}
	return mentioned
}

const plansShown = 10

func noLanePlan(said string) *Fail {
	plans := lanePlans()
	if len(plans) == 0 {
		return &Fail{Msg: said + ", and there is none under " + home(filepath.Join(stateDir(), "lanes")), Next: "x linear read <id>, whose lane writes one"}
	}
	var shown []string
	for _, plan := range plans[:min(len(plans), plansShown)] {
		shown = append(shown, home(plan))
	}
	if len(plans) > plansShown {
		shown = append(shown, fmt.Sprintf("and %d older", len(plans)-plansShown))
	}
	return &Fail{Msg: said + " — the plans, the last written first: " + strings.Join(shown, ", "), Next: "x lane plan-steps " + quote(plans[0])}
}

// the mark and text of a step belonging to id; a line of another ticket or no step at all answers false
func stepOf(line, id string) (mark, text string, ok bool) {
	m := planStepLine.FindStringSubmatch(line)
	if m == nil || stepTicket.FindString(m[2]) != id {
		return "", "", false
	}
	return m[1], m[2], true
}
