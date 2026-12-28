package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"time"
)

const landDoor = "x lane land-on-main"

// a renamed verb answers as the verb it became, and says the new name on stderr alone, so its json stays whole
func init() {
	for _, verb := range verbs {
		if verb.RenamedTo == "" {
			continue
		}
		renamed := impls[verb.RenamedTo]
		plan := renamed.Plan
		renamed.Plan = func(r *Run, args []string, flags Flags) (any, error) {
			fmt.Fprintln(os.Stderr, "x "+verb.Name+" is now x "+verb.RenamedTo)
			return plan(r, args, flags)
		}
		impls[verb.Name] = renamed
	}
}

// landOnMain applies either plan: a branch by fast-forward, a pull request by github's merge
func landOnMain(r *Run, args []string, flags Flags, plan any) (any, error) {
	waits := flags["wait-ci"] == true
	if branch, isBranch := plan.(*branchLanding); isBranch {
		news := updateEvent{Ticket: laneTicket(branch.Branch), Source: "landing", Sha: branch.Sha}
		branch.record = func() {
			record := news
			record.Text, record.Branch, record.Home = branch.Branch, branch.Branch, branch.home
			recordLanding(flags, record)
		}
		landed, err := landBranch(r, branch, waits)
		// github's main holds it, whatever ci said after
		hasWords := flagString(flags, "tell") != "" || flags["needs-him"] == true
		if branch.Pushed != nil || err == nil && landsNothing(plan) && hasWords {
			tellOperator(flags, news, func() string { return cmp.Or(ticketTitle(news.Ticket), branch.Branch) })
		}
		return landed, err
	}
	landed, err := mergeAuto(r, args, flags, plan)
	d := plan.(*mergeDecision)
	if err != nil || d.Decision != "merge" {
		return landed, err
	}
	r.stands = "the pull request is merged"
	next := landedNext(d.headRef, d.PR)
	if d.Merged == "" {
		if flagString(flags, "tell") != "" || flags["needs-him"] == true {
			fmt.Fprintln(os.Stderr, "dima's list did not take the words: github still queues the merge. once it is merged: x operator-updates add '<line>'")
		}
		r.Done(r.result+"\nstill in github's merge queue, so there is no sha to wait on or to undo yet", next)
		return d, nil
	}
	d.Undo = undoOfMerge(d)
	news := updateEvent{Ticket: laneTicket(d.headRef), Source: "landing", Sha: d.Merged, Text: d.title}
	recordLanding(flags, news)
	tellOperator(flags, news, func() string { return d.title })
	if waits {
		if err := waitForLanded(r, d); err != nil {
			return nil, stoodFail(err, "landed #"+d.PR+" on "+d.base+" at "+short(d.Merged)+": ", d, "")
		}
	}
	r.Show(wrapped("undo: "+d.Undo, frameWidth()-6), 0)
	r.Done(r.result, next)
	return d, nil
}

func waitForLanded(r *Run, d *mergeDecision) error {
	from, err := top()
	if err != nil {
		return err
	}
	again := "gh run list --repo " + d.Repo + " --workflow ci.yml --branch " + d.base + " --limit 5"
	if err := r.Step("github", "waiting for "+d.base+"'s ci", func() (string, error) {
		said, run, err := waitForCI(from, d.base, d.Merged, again)
		if none, isNone := errors.AsType[noCIRun](err); isNone && d.base != "main" {
			return none.Msg, nil
		}
		if run != nil {
			d.CI = ordered{{"conclusion", run.Conclusion}, {"head", run.HeadSha}, {"url", run.URL}}
		}
		return said, err
	}); err != nil || !deployGated(d.Repo) || d.base != "main" {
		return err
	}
	return r.Step("live", "waiting for the deploy", func() (said string, err error) {
		d.Deploy, err = waitForDeploy(from, d.Repo, d.Merged)
		return d.Deploy, err
	})
}

// waitForDeploy reads the merged sha itself: main's last commit that deployed may be an older one, whose green says nothing of this. a
// later commit's run that holds the sha answers for it, as its ci does; «nothing» is said only once that run ended and no app shows
func waitForDeploy(from, repo, sha string) (string, error) {
	api := githubBase() + "/repos/" + repo
	deadline := time.Now().Add(durationEnv("X_CI_WAIT", ciWait))
	seen, isEmptyTwice := "no deploy run holds it yet", false
	for {
		var answer struct {
			Runs []struct {
				Title      string `json:"name"`
				Status     string `json:"status"`
				Conclusion string `json:"conclusion"`
				URL        string `json:"html_url"`
			} `json:"workflow_runs"`
		}
		if _, err := ghFetch(asDima, api+"/actions/workflows/deploy.yml/runs?branch=main&per_page=20", &answer); err != nil {
			seen = "github did not answer: " + err.Error()
		}
		for _, run := range slices.Backward(answer.Runs) {
			// the run is titled «deploy <sha>»: its own head_sha is main's tip when it started, maybe a later push
			at, isTitled := strings.CutPrefix(run.Title, "deploy ")
			if !isTitled || !holdsCommit(from, "main", at, sha) || run.Conclusion == "skipped" || run.Conclusion == "cancelled" {
				continue
			}
			if run.Status != "completed" {
				seen = "its deploy run is " + run.Status
				break
			}
			if run.Conclusion != "success" {
				return "", &Fail{Msg: "the deploy run of " + short(at) + " ended in " + run.Conclusion, Next: "open " + run.URL}
			}
			said, isDone, err := appsLive(api, at)
			if err != nil || isDone && said != "" {
				return said, err
			}
			// an app's first status comes a moment after the run that asked for it
			if isDone && isEmptyTwice {
				return "deployed nothing", nil
			}
			isEmptyTwice, seen = isDone, cmp.Or(said, "no app shows yet")
			break
		}
		if left := time.Until(deadline); left > 0 {
			time.Sleep(min(left, durationEnv("X_CI_POLL", ciPoll)))
			continue
		}
		return "", &Fail{IsLate: true, Msg: "its deploy did not end in time: " + seen, Next: "gh run list --repo " + repo + " --workflow deploy.yml --limit 5"}
	}
}

func appsLive(api, sha string) (said string, isDone bool, err error) {
	checks, err := checksOf(asDima, api, sha)
	if err != nil {
		return "", false, err
	}
	var live []string
	for _, check := range checks {
		app, isDeploy := strings.CutPrefix(check.Name, "Vercel – ")
		switch {
		case !isDeploy:
		case check.State == "success":
			live = append(live, app)
		case check.State == "pending":
			return app + " is still building", false, nil
		default:
			return "", false, &Fail{Msg: app + "'s deploy is " + check.State + " on " + short(sha), Next: "open " + check.URL}
		}
	}
	if len(live) == 0 {
		return "", true, nil
	}
	return "live: " + strings.Join(live, ", "), true, nil
}

func undoOfMerge(d *mergeDecision) string {
	what := short(d.Merged)
	if d.layered && len(d.heads) > 1 {
		what = fmt.Sprintf("%s~%d..%s", what, len(d.heads), what)
	}
	where := "in the main checkout of " + d.Repo + ": "
	if d.base != "main" {
		where = "in a tree of " + d.base + ": "
	} else if tree, err := top(); err == nil && strings.EqualFold(originSlugIn(mainCheckout(tree)), d.Repo) {
		where = "cd " + quote(mainCheckout(tree)) + " && "
	}
	return where + "git pull --ff-only origin " + d.base + " && git revert --no-edit " + what + ", then x lane push --apply; the revert puts the merge brake on, and every merge waits until dima lifts it"
}

func landedNext(branch, pr string) string {
	next := "x lane landed " + cmp.Or(ticketID.FindString(branch), "<ticket>")
	if pr != "" {
		next += " --pr " + pr
	}
	return next
}
