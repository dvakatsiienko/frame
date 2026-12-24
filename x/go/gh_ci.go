package main

import (
	"cmp"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

const ciLinesKept = 2 * redLinesKept

var ciStamp = regexp.MustCompile(`^\x{feff}?(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)[\d.]*Z ?`)

func isRedConclusion(conclusion string) bool {
	return !slices.Contains([]string{"success", "skipped", "cancelled", "neutral", ""}, conclusion)
}

// failedStep is the job's first red step and the second it started in, stamped as the job's log stamps its lines
func (job runJob) failedStep() (name, started string) {
	for _, step := range job.Steps {
		if isRedConclusion(step.Conclusion) {
			return step.Name, strings.TrimSuffix(step.Started, "Z")
		}
	}
	return "", ""
}

// failedJobLines are the lines a red job's log says its red in: its failed step's alone, github's own masking on them
func failedJobLines(as, api string, job runJob) ([]string, error) {
	var log string
	if _, err := ghFetch(as, fmt.Sprintf("%s/actions/jobs/%d/logs", api, job.ID), &log); err != nil {
		return nil, err
	}
	_, started := job.failedStep()
	lines := redCheck{lines: failedStepLines(log, started)}.why()
	return lines[:min(len(lines), ciLinesKept)], nil
}

// failedStepLines cuts a job's log to its failed step, up to the last line github marks with an error: each step opens with its own
// `Run` group, whose lines are the script and its env, never its print. a step that may fail bears marks too, so of the marked ones
// it is the last that opened by the second the failed step started, else the first after it; with no start known it is the last. a log
// with no mark is read whole
func failedStepLines(log, started string) []string {
	var all, step, failed []string
	isHeading, opened, failedOpened := false, "", ""
	for line := range strings.SplitSeq(ansiColor.ReplaceAllString(log, ""), "\n") {
		line = strings.TrimRight(line, "\r")
		stamp := ciStamp.FindStringSubmatch(line)
		line = ciStamp.ReplaceAllString(line, "")
		said, isMarked := strings.CutPrefix(line, "##[error]")
		switch {
		case strings.HasPrefix(line, "##[group]Run "), line == "Post job cleanup.":
			step, isHeading = nil, line != "Post job cleanup."
			if stamp != nil {
				opened = stamp[1]
			}
		case line == "##[endgroup]":
			isHeading = false
		case isMarked:
			step = append(step, "error: "+said)
			if started == "" || failed == nil || failedOpened < started || opened == failedOpened {
				failed, failedOpened = slices.Clone(step), opened
			}
		case !isHeading:
			step, all = append(step, line), append(all, line)
		}
	}
	if failed != nil {
		return failed
	}
	return all
}

// nameReds gives each red actions job of the list its failed step and that step's lines; a status, or another app's check, has no job
func nameReds(as, api string, checks []prCheck) {
	for i, check := range checks {
		if check.job == 0 || !isRedConclusion(check.State) || !isFinished(check.State) {
			continue
		}
		var job runJob
		_, unread := ghFetch(as, fmt.Sprintf("%s/actions/jobs/%d", api, check.job), &job)
		checks[i].Step, _ = job.failedStep()
		job.ID = check.job
		lines, err := failedJobLines(as, api, job)
		if err != nil {
			lines = []string{"its log did not read: " + oneLine(err.Error())}
		} else if unread != nil {
			lines = append([]string{"its steps did not read (" + oneLine(unread.Error()) + "), so these are the log's last red step's:"}, lines[:min(len(lines), ciLinesKept-1)]...)
		}
		checks[i].Lines = lines
	}
}

func isFinished(state string) bool {
	return !slices.Contains([]string{"queued", "in_progress", "waiting", "requested", "pending"}, state)
}

type headRun struct {
	ID         int64  `json:"id"`
	Workflow   int64  `json:"workflow_id"`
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
		return run.Sha != sha || run.Branch != branch || run.Conclusion == "skipped"
	})
	// a head reopened or run by hand holds two runs of one workflow: the newest is its word, and the older one's red is past;
	// one a label started and its own rule skipped says nothing of either
	slices.SortFunc(runs, func(a, b headRun) int { return cmp.Compare(b.ID, a.ID) })
	seen := map[string]bool{}
	runs = slices.DeleteFunc(runs, func(run headRun) bool {
		workflow := fmt.Sprint(run.Workflow, run.Name)
		of := workflow + run.Event
		defer func() { seen[workflow], seen[of] = true, true }()
		// a run started by hand stands in for the workflow until any later one ran
		isByHand := run.Event != "push" && !strings.HasPrefix(run.Event, "pull_request")
		return seen[of] || isByHand && seen[workflow]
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
	// a push may have landed while the runs were read, and the old head's rerun would say nothing of the new one
	var now struct {
		Head struct {
			Sha string `json:"sha"`
		} `json:"head"`
	}
	if _, err := ghFetch(asCodie, api+"/pulls/"+pr, &now); err != nil {
		return nil, err
	}
	if now.Head.Sha != sha {
		return nothing("a push moved the head from " + short(sha) + " to " + short(now.Head.Sha) + " meanwhile")
	}
	started := []string{}
	for _, run := range red {
		jobs, err := ghPages[runJob](asCodie, fmt.Sprintf("%s/actions/runs/%d/jobs", api, run.ID), "jobs")
		if err != nil {
			return nil, err
		}
		look := "x gh pr " + pr + " --repo " + strings.TrimPrefix(api, githubBase()+"/repos/")
		if _, err := ghWrite(asDima, http.MethodPost, fmt.Sprintf("%s/actions/runs/%d/rerun-failed-jobs", api, run.ID), nil, nil, look); err != nil {
			if fail, isFail := errors.AsType[*Fail](err); isFail && len(started) > 0 {
				fail.Msg += "; started before it: " + strings.Join(started, ", ")
			}
			return nil, err
		}
		for _, job := range jobs {
			if isRedConclusion(job.Conclusion) {
				started = append(started, job.Name)
			}
		}
	}
	return ordered{{"started", started}, {"as", "dima's gh login"}}, nil
}
