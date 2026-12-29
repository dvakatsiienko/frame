package main

import (
	"cmp"
	"fmt"
	"net/http"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

const (
	ciWait = 15 * time.Minute
	ciPoll = 20 * time.Second
)

type ciRun struct {
	ID         int64  `json:"id"`
	HeadSha    string `json:"head_sha"`
	Status     string `json:"status"`
	Conclusion string `json:"conclusion"`
	URL        string `json:"html_url"`
}

// the push stands and github starts no run for it
type noCIRun struct{ *Fail }

func (n noCIRun) Unwrap() error { return n.Fail }

// waitForCI waits for github's first answer on a run that holds the sha, never for the sha's own run: main finishes a running check and
// keeps only the newest waiting one, so a sha between two pushes is answered by a later head's run (FRM-780). green, red with its
// failed jobs named, or no answer by the deadline: three exits
func waitForCI(from, branch, sha, again string) (string, *ciRun, error) {
	slug := originSlugIn(from)
	if slug == "" {
		return "", nil, noCIRun{&Fail{Msg: "origin names no github repo, so there is no ci to wait for", Next: "git remote get-url origin"}}
	}
	api := githubBase() + "/repos/" + slug
	if fires, err := branchFiresCI(api, slug, branch); err == nil && !fires {
		return "", nil, noCIRun{&Fail{Msg: branch + " is pushed, and no open pull request holds it, so github starts no ci run", Next: "x lane pr-open <title> <body-file>"}}
	}
	started := time.Now()
	deadline := started.Add(durationEnv("X_CI_WAIT", ciWait))
	seen := ""
	for {
		var answer struct {
			Runs []ciRun `json:"workflow_runs"`
		}
		status, _, err := ghGet(asCodie, api+"/actions/workflows/ci.yml/runs?branch="+url.QueryEscape(branch)+"&per_page=20", &answer)
		if status == http.StatusNotFound && lacksCI(from, branch, sha) {
			return "", nil, noCIRun{&Fail{Msg: branch + " is pushed, and " + slug + " has no ci.yml, so github starts no ci run", Next: "git ls-tree --name-only " + short(sha) + " .github/workflows/"}}
		}
		if err != nil {
			// github drops a read now and then; the deadline bounds it
			seen = "github did not answer: " + err.Error()
		} else {
			run, holding := firstAnswer(from, branch, sha, answer.Runs)
			if run != nil {
				return ciVerdict(api, sha, run, time.Since(started))
			}
			seen = plural(holding, "run") + " with it still waiting, running or cancelled"
		}
		if left := time.Until(deadline); left > 0 {
			time.Sleep(min(left, durationEnv("X_CI_POLL", ciPoll)))
			continue
		}
		return "", nil, &Fail{IsLate: true, Msg: fmt.Sprintf("no finished ci run holds %s after %s, neither green nor red: %s", short(sha), durationEnv("X_CI_WAIT", ciWait), seen), Next: again}
	}
}

// lacksCI: github's 404 is said of a repo codie's app may not read too, so the commit itself says whether there is a ci.yml
func lacksCI(from, branch, sha string) bool {
	holds := func(what string) bool { return ok(gitIn(from, "cat-file", "-e", what)) }
	if !holds(sha + "^{commit}") {
		_, _ = gitIn(from, "fetch", "-q", "origin", branch)
	}
	return holds(sha+"^{commit}") && !holds(sha+":.github/workflows/ci.yml")
}

// a push to main or a renovate branch starts ci.yml by itself; any other branch only through its open pull request
func branchFiresCI(api, slug, branch string) (bool, error) {
	if branch == "main" || strings.HasPrefix(branch, "renovate/") {
		return true, nil
	}
	number, err := openPullOf(api, slug, branch)
	return number != 0, err
}

// openPullOf is the open pull request whose head the branch is, 0 when none
func openPullOf(api, slug, branch string) (int, error) {
	owner, _, _ := strings.Cut(slug, "/")
	var open []struct {
		Number int `json:"number"`
	}
	_, err := ghFetch(asCodie, api+"/pulls?state=open&head="+url.QueryEscape(owner+":"+branch), &open)
	if err != nil || len(open) == 0 {
		return 0, err
	}
	return open[0].Number, nil
}

// firstAnswer is the oldest finished run whose head holds the sha, off github's list, newest first; a cancelled one answers nothing
func firstAnswer(from, branch, sha string, runs []ciRun) (*ciRun, int) {
	holding := 0
	for _, run := range slices.Backward(runs) {
		if !holdsCommit(from, branch, run.HeadSha, sha) {
			continue
		}
		holding++
		if run.Status == "completed" && !slices.Contains([]string{"cancelled", "skipped"}, run.Conclusion) {
			return &run, holding
		}
	}
	return nil, holding
}

func holdsCommit(from, branch, head, sha string) bool {
	if head == sha {
		return true
	}
	// a peer's later push is not here yet
	if known, _ := gitIn(from, "cat-file", "-e", head+"^{commit}"); !known.ok {
		_, _ = gitIn(from, "fetch", "-q", "origin", branch)
	}
	held, _ := gitIn(from, "merge-base", "--is-ancestor", sha, head)
	return held.ok
}

func ciVerdict(api, sha string, run *ciRun, took time.Duration) (string, *ciRun, error) {
	on := "the run on " + short(run.HeadSha)
	if run.HeadSha != sha {
		on += ", which holds " + short(sha)
	}
	if run.Conclusion == "success" {
		return fmt.Sprintf("green after %s, %s", took.Round(time.Second), on), run, nil
	}
	jobs, err := ghPages[runJob](asCodie, fmt.Sprintf("%s/actions/runs/%d/jobs", api, run.ID), "jobs")
	var failed, said []string
	for _, job := range jobs {
		if !isRedConclusion(job.Conclusion) {
			continue
		}
		failed = append(failed, job.Name)
		lines, logErr := failedJobLines(asCodie, api, job)
		if logErr != nil {
			lines = []string{"its log did not read: " + oneLine(logErr.Error())}
		}
		step, _ := job.failedStep()
		said = append(said, "✗ "+strings.TrimSuffix(job.Name+" › "+step, " › "))
		for _, line := range lines {
			said = append(said, "  "+line)
		}
	}
	named := strings.Join(failed, ", ")
	if err != nil {
		named = "its jobs did not read: " + err.Error()
	}
	return "", run, &Fail{Msg: fmt.Sprintf("ci is red (%s) on %s: %s", run.Conclusion, on, cmp.Or(named, "no job says why")),
		Next: fmt.Sprintf("gh run view %d --repo %s --log-failed", run.ID, strings.TrimPrefix(api, githubBase()+"/repos/")), Log: said}
}

// a green head proves every owed commit it holds, whichever lane waited: a session that ended for good never comes back to clear its own
func clearOwed(from, head string) string {
	const recorder = "script/commit-ledger-record.ts"
	if !exists(filepath.Join(from, recorder)) {
		return ""
	}
	cleared, _ := run(from, nil, "", "bun", recorder, "green", head)
	if !cleared.ok {
		return "the owed commits it holds were not cleared"
	}
	return strings.TrimSpace(cleared.out)
}
