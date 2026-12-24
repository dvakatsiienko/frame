package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

const ciLinesKept = 2 * redLinesKept

var ciStamp = regexp.MustCompile(`^\x{feff}?\d{4}-\d\d-\d\dT[\d:.]+Z ?`)

func isRedConclusion(conclusion string) bool {
	return !slices.Contains([]string{"success", "skipped", "cancelled", "neutral", ""}, conclusion)
}

func (job runJob) failedStep() string {
	for _, step := range job.Steps {
		if isRedConclusion(step.Conclusion) {
			return step.Name
		}
	}
	return ""
}

// failedJobLines are the lines a red job's log says its red in: its failed step's alone, github's own masking on them
func failedJobLines(as, api string, id int64) ([]string, error) {
	var log string
	if _, err := ghFetch(as, fmt.Sprintf("%s/actions/jobs/%d/logs", api, id), &log); err != nil {
		return nil, err
	}
	lines := redCheck{lines: failedStepLines(log)}.why()
	return lines[:min(len(lines), ciLinesKept)], nil
}

// failedStepLines cuts a job's log to the first step github marks with an error: each step opens with its own `Run` group, whose
// lines are the script and its env, never its print. a log with no such mark is read whole
func failedStepLines(log string) []string {
	var step []string
	isHeading := false
	for line := range strings.SplitSeq(ansiColor.ReplaceAllString(log, ""), "\n") {
		line = ciStamp.ReplaceAllString(strings.TrimRight(line, "\r"), "")
		switch {
		case strings.HasPrefix(line, "##[group]Run "):
			step, isHeading = nil, true
		case line == "##[endgroup]":
			isHeading = false
		case strings.HasPrefix(line, "##[error]"):
			return append(step, strings.TrimPrefix(line, "##[error]"))
		case !isHeading:
			step = append(step, line)
		}
	}
	return step
}

// nameReds gives each red actions job of the list its failed step and that step's lines; a status, or another app's check, has no job
func nameReds(as, api string, checks []prCheck) {
	for i, check := range checks {
		if check.job == 0 || !isRedConclusion(check.State) || !isFinished(check.State) {
			continue
		}
		var job runJob
		if _, err := ghFetch(as, fmt.Sprintf("%s/actions/jobs/%d", api, check.job), &job); err == nil {
			checks[i].Step = job.failedStep()
		}
		lines, err := failedJobLines(as, api, check.job)
		if err != nil {
			lines = []string{"its log did not read: " + oneLine(err.Error())}
		}
		checks[i].Lines = lines
	}
}

func isFinished(state string) bool {
	return !slices.Contains([]string{"queued", "in_progress", "waiting", "requested", "pending"}, state)
}

type headRun struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Event      string `json:"event"`
	Branch     string `json:"head_branch"`
	Sha        string `json:"head_sha"`
	Status     string `json:"status"`
	Conclusion string `json:"conclusion"`
}

// rerunFailed starts the failed jobs of the pr head's own runs again, and says which. codie's app may not (403, 24 Dec), so the start goes
// as dima's gh login; a head with a run still going, or none red, starts nothing
func rerunFailed(api, pr, branch, sha string) (ordered, error) {
	runs, err := ghPages[headRun](asCodie, api+"/actions/runs?head_sha="+url.QueryEscape(sha), "workflow_runs")
	if err != nil {
		return nil, err
	}
	runs = slices.DeleteFunc(runs, func(run headRun) bool {
		return run.Sha != sha || run.Branch != branch || !strings.HasPrefix(run.Event, "pull_request")
	})
	nothing := func(why string) (ordered, error) { return ordered{{"started", []string{}}, {"why", why}}, nil }
	red := []headRun{}
	for _, run := range runs {
		switch {
		case run.Status != "completed":
			return nothing(run.Name + " still runs on " + short(sha) + ", and github reruns only a finished run")
		case isRedConclusion(run.Conclusion):
			red = append(red, run)
		}
	}
	if len(red) == 0 {
		return nothing("no actions job of " + short(sha) + " failed")
	}
	started := []string{}
	for _, run := range red {
		var answer runJobs
		if _, err := ghFetch(asCodie, fmt.Sprintf("%s/actions/runs/%d/jobs?per_page=100", api, run.ID), &answer); err != nil {
			return nil, err
		}
		look := "x gh pr " + pr + " --repo " + strings.TrimPrefix(api, githubBase()+"/repos/")
		if _, err := ghWrite(asDima, http.MethodPost, fmt.Sprintf("%s/actions/runs/%d/rerun-failed-jobs", api, run.ID), nil, nil, look); err != nil {
			if fail, isFail := errors.AsType[*Fail](err); isFail && len(started) > 0 {
				fail.Msg += "; started before it: " + strings.Join(started, ", ")
			}
			return nil, err
		}
		for _, job := range answer.Jobs {
			if isRedConclusion(job.Conclusion) {
				started = append(started, job.Name)
			}
		}
	}
	return ordered{{"started", started}, {"as", "dima's gh login"}}, nil
}
