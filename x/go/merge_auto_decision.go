package main

import "strings"

type mergeCheck struct {
	Name   string `json:"name"`
	OK     bool   `json:"ok"`
	Detail string `json:"detail"`
	// the store has no clean for this pr at all, as against one on another head or a store that does not read
	noClean bool
	// passed with no clean, as renovate's own commits; the squash message records it
	renovateExempt bool
}

type mergeDecision struct {
	Repo     string       `json:"repo"`
	PR       string       `json:"pr"`
	Head     string       `json:"head"`
	Decision string       `json:"decision"`
	Wait     string       `json:"wait,omitempty"`
	Checks   []mergeCheck `json:"checks"`
	Risky    []string     `json:"risky"`
	Tier     string       `json:"tier,omitempty"`
	Asks     []string     `json:"asks,omitempty"`
	Merged   string       `json:"merged,omitempty"`
	Sign     string       `json:"sign,omitempty"`
	Brake    string       `json:"brake,omitempty"`
	// set while operator-override prs is on: every check below the hold but a risky path's security pass goes unread; the brake warns
	Override *overrideUsed `json:"override,omitempty"`
	// --override-off's scopes, and whether it clears only a shift's
	Cleared   []string `json:"cleared,omitempty"`
	shiftOnly bool
	title     string
	body      string
	layered   bool
	heads     map[string]string // a stack's every gated head, pr → sha
	signs     map[string]chunkSign
	dimaOK    bool // --dima-ok named this pr, taken as typed: nothing proves his word behind it
	landed    string
	headRef   string
	base      string // the branch it lands on: its own base, a stack's trunk
	holds     []string
	Trees     []string `json:"trees,omitempty"`
	Holds     string   `json:"holds,omitempty"`
	Undo      string   `json:"undo,omitempty"`
	CI        ordered  `json:"ci,omitempty"`
	Deploy    string   `json:"deploy,omitempty"`
}

type pullHead struct {
	Title     string `json:"title"`
	Body      string `json:"body"`
	CreatedAt string `json:"created_at"`
	State     string `json:"state"`
	Merged    bool   `json:"merged"`
	User      struct {
		Login string `json:"login"`
	} `json:"user"`
	Head struct {
		Sha string `json:"sha"`
		Ref string `json:"ref"`
	} `json:"head"`
	Base struct {
		Ref string `json:"ref"`
	} `json:"base"`
	// github's own read of whether it would merge: null while it computes, after a push
	Mergeable      *bool  `json:"mergeable"`
	MergeableState string `json:"mergeable_state"`
}

// the brake and a self-edit outrank every check
// the checks in the order their waits outrank each other: mergeable after ci, since a pending required check is what
// github's blocked means, so ci names it first
func decide(brake, selfWait string, checks ...mergeCheck) (decision, wait string) {
	switch {
	case brake != "":
		return "wait", "brake on, needs dima's word — " + brake
	case selfWait != "":
		return "wait", selfWait
	}
	for _, c := range checks {
		if !c.OK {
			return "wait", c.Detail
		}
	}
	return "merge", ""
}

// the branch the merge lands on: a stack's trunk once every layer under the pr passed, else the pr's own base
func gateLayers(r *Run, d *mergeDecision, read mergeRead) (trunk string, err error) {
	if read.layers == nil {
		r.skip("layers")
		d.base = read.pr.Base.Ref
		return d.base, nil
	}
	api := githubBase() + "/repos/" + d.Repo
	trunk, d.layered = read.layers.trunk, true
	d.base = trunk
	d.heads = map[string]string{d.PR: d.Head}
	if err := r.Step("layers", "gating every layer under the pr", func() (string, error) {
		for _, below := range read.layers.below {
			if stop := holdStop(d.Repo, below, read.held, read.holdErr); stop != "" && !d.dimaOK {
				return "", holdRefusal(d.PR, stop+" — a stack merges all of its layers at once")
			}
			readLayer := layerWait
			if d.Override != nil {
				readLayer = layerSecurityWait
			}
			wait, err := readLayer(d.Repo, api, trunk, below, d)
			if err != nil {
				return "", err
			}
			if wait != "" {
				return "", &Fail{Refused: true, Msg: "wait: " + wait + " — a stack merges all of its layers at once", Next: "x lane land-on-main " + d.PR}
			}
		}
		if d.Override != nil {
			return "under the override, a layer's security pass alone read", nil
		}
		if len(read.layers.below) == 0 {
			return "the bottom layer, onto " + trunk, nil
		}
		return "#" + strings.Join(read.layers.below, ", #") + " clean, green, threadless", nil
	}); err != nil {
		return "", err
	}
	return trunk, nil
}

// all the override leaves of a layer's gate: the security pass its own risky paths ask
func layerSecurityWait(repo, api, _, n string, d *mergeDecision) (string, error) {
	var pr pullHead
	paths, err := headAndPaths(api, n, &pr)
	if err != nil {
		return "", err
	}
	d.heads[n] = pr.Head.Sha
	risky, _ := riskyOf(paths)
	for _, path := range risky {
		d.Risky = append(d.Risky, "#"+n+" "+path)
	}
	if !tierOf(paths).asks("security") {
		return "", nil
	}
	if security := securityCheck(repo, n, pr.Head.Sha, pr.Base.Ref, pr.Head.Ref); !security.OK {
		return "#" + n + " (" + pr.Head.Ref + ") — security: " + security.Detail, nil
	}
	return "", nil
}

// why a layer under the merged pr holds the merge, as the same gate reads it; "" when it passes
func layerWait(repo, api, trunk, n string, d *mergeDecision) (string, error) {
	var pr pullHead
	paths, err := headAndPaths(api, n, &pr)
	if err != nil {
		return "", err
	}
	d.heads[n] = pr.Head.Sha
	sixthSense := d.sixthSenseOf(api, repo, n, pr, paths)
	ci, err := ciCheck(api, trunk, pr.Head.Sha)
	if err != nil {
		return "", err
	}
	round, err := roundCheck(api, repo, n, pr.Base.Ref, pr.Head.Ref, pr.Head.Sha, pr.User.Login, pr.CreatedAt, d.dimaOK)
	if err != nil {
		return "", err
	}
	threads, err := threadsCheck(repo, n)
	if err != nil {
		return "", err
	}
	// a layer's conflict is fixed by restacking the stack onto main, never by merging main into one layer, so no trunk
	mergeable, err := mergeableCheck(api, n, pr, "", newWaitClock())
	if err != nil {
		return "", err
	}
	risky, ownSelf := riskyOf(paths)
	for _, path := range risky {
		d.Risky = append(d.Risky, "#"+n+" "+path)
	}
	selfWait, err := d.selfWait(pr, ownSelf)
	if err != nil {
		return "", err
	}
	// a layer lands with the stack, so its own paths ask their checks; its sixth sense stays, as a layer's always did
	tier := tierOf(paths)
	// main's deploy and runs are the merged pr's own checks, read once for the whole stack
	checks := mergeChecks{sixthSense: sixthSense, ci: ci, round: round, threads: threads, mergeable: mergeable,
		security: mergeCheck{Name: "security", OK: true}, wishkeeper: mergeCheck{Name: "wishkeeper", OK: true},
		deploy: mergeCheck{Name: "deploy", OK: true}, mainCI: mergeCheck{Name: "main-ci", OK: true}}
	if tier.asks("security") {
		checks.security = securityCheck(repo, n, pr.Head.Sha, pr.Base.Ref, pr.Head.Ref)
	}
	if tier.asks("wishkeeper") {
		if checks.wishkeeper, err = wishkeeperCheck(api, n, pr.Head.Sha, pr.Base.Ref, pr.Head.Ref, paths); err != nil {
			return "", err
		}
	}
	layer := "#" + n + " (" + pr.Head.Ref + ")"
	decision, wait := decide("", selfWait, checks.inWaitOrder()...)
	if decision == "merge" {
		return "", nil
	}
	for _, c := range checks.inWaitOrder() {
		if !c.OK && c.Detail == wait {
			wait = c.Name + ": " + wait
		}
	}
	return layer + " — " + wait, nil
}

func (c mergeCheck) shown() (string, error) {
	if c.OK {
		return c.Detail, nil
	}
	return "", notHeld(c.Detail)
}

func (d *mergeDecision) summary() string {
	var lines []string
	for _, c := range d.Checks {
		mark := "✓"
		if !c.OK {
			mark = "✗"
		}
		lines = append(lines, mark+" "+c.Name+": "+c.Detail)
	}
	if len(d.Risky) > 0 {
		lines = append(lines, "risky: "+printable(strings.Join(d.Risky, ", ")))
	}
	if d.Brake != "" {
		lines = append(lines, brakeWarning(d.Override.Scope, d.Brake))
	}
	return strings.Join(lines, "\n")
}
