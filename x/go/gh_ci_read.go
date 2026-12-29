package main

import (
	"cmp"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

// github's run ids have ten digits and more; a commit id of ten digits and no letter is one in a hundred, and nobody types that many
var runID = regexp.MustCompile(`^\d{10,19}$`)

// a run by the clock or by a comment builds nothing of the commit it stands on
var buildEvents = []string{"push", "pull_request", "pull_request_target", "merge_group", "workflow_dispatch"}

// what follows a build, a deploy say: its red and its wait count, its pass alone builds nothing
var followEvents = []string{"workflow_run", "repository_dispatch"}

type ciRunRow struct {
	Name  string `json:"name"`
	State string `json:"state"`
	URL   string `json:"url,omitempty"`
}

type ciRead struct {
	Repo    string     `json:"repo"`
	Commit  string     `json:"commit"`
	Subject string     `json:"subject"`
	Word    string     `json:"word"`
	Runs    []ciRunRow `json:"runs"`
	Red     []prCheck  `json:"red"`
	Running []string   `json:"running"`
}

func ghCi(r *Run, args []string, flags Flags) (any, error) {
	usage := "x gh ci main"
	repo, err := repoOf(flags, usage+" --repo <owner/name>")
	if err != nil {
		return nil, err
	}
	asked := ""
	if len(args) > 0 {
		asked = args[0]
	} else if asked, err = branchToRead(flags, usage); err != nil {
		return nil, err
	}
	var read ciRead
	r.Wait("reading the build of "+asked+" in "+repo, func() { read, err = readCI(repo, asked) })
	if err != nil {
		return nil, err
	}
	on := short(read.Commit) + " «" + read.Subject + "»"
	if read.Word == "green" {
		if r.human {
			r.Open(repo)
			r.Done("green on "+on, "")
		}
		return read, nil
	}
	fail := &Fail{Refused: true, Msg: read.Word + " on " + on, Next: "x gh ci " + quote(asked) + " --repo " + repo, Data: read}
	var named []string
	for _, red := range read.Red {
		named = append(named, red.Name)
	}
	if len(named) > 0 {
		fail.Msg += ", red: " + strings.Join(named, ", ")
	}
	if len(read.Running) > 0 {
		fail.Msg += ", still running: " + strings.Join(read.Running, ", ")
	}
	if r.human {
		for _, red := range read.Red {
			fail.Msg += "\n" + strings.Join(append([]string{"✗ " + strings.TrimSuffix(red.Name+" › "+red.Step, " › ")}, red.Lines...), "\n")
		}
	}
	return nil, fail
}

// branchToRead is the branch of the folder a wordless call stands in, or of the clone --repo names
func branchToRead(flags Flags, usage string) (string, error) {
	dir, _ := flags["repo"].(string)
	if repoSlug.MatchString(dir) && !strings.ContainsRune("/.~", rune(dir[0])) {
		return "", usageFail("owner/name has no folder to read a branch from, so name one", usage+" --repo "+dir)
	}
	got, _ := gitIn(expandHome(dir), "branch", "--show-current")
	if branch := strings.TrimSpace(got.out); got.ok && branch != "" {
		return branch, nil
	}
	return "", usageFail("no branch is checked out here, so name one", usage)
}

func readCI(repo, asked string) (ciRead, error) {
	read := ciRead{Repo: repo, Runs: []ciRunRow{}, Red: []prCheck{}, Running: []string{}}
	api := githubBase() + "/repos/" + repo
	ref := asked
	if runID.MatchString(asked) {
		var run headRun
		if status, _, err := ghGet(asCodie, api+"/actions/runs/"+asked, &run); status == http.StatusNotFound {
			return read, notOnGithub("run "+asked, repo, "gh run list --repo "+repo)
		} else if err != nil {
			return read, err
		}
		ref = run.Sha
	}
	var commit struct {
		Sha    string `json:"sha"`
		Commit struct {
			Message string `json:"message"`
		} `json:"commit"`
	}
	// the answer pages the commit's files, and none of them is read
	status, _, err := ghGet(asCodie, api+"/commits/"+url.PathEscape(ref)+"?per_page=1", &commit)
	if status == http.StatusNotFound || status == http.StatusUnprocessableEntity {
		return read, notOnGithub("branch or commit "+asked, repo, "gh api repos/"+repo+"/branches")
	}
	if err != nil {
		return read, err
	}
	read.Commit = commit.Sha
	read.Subject, _, _ = strings.Cut(commit.Commit.Message, "\n")
	// the runs come second, so a run that starts between the two reads is seen as running
	checks, err := checksOf(asCodie, api, read.Commit)
	if err != nil {
		return read, err
	}
	runs, err := ghPages[headRun](asCodie, api+"/actions/runs?head_sha="+read.Commit, "workflow_runs")
	if err != nil {
		return read, err
	}
	// a branch's word is its own runs': a lane's run by hand stands on the same commit once the lane landed, before main has built it
	isBranch := !runID.MatchString(asked) && !strings.HasPrefix(read.Commit, strings.ToLower(asked))
	runs = slices.DeleteFunc(runs, func(run headRun) bool {
		return !slices.Contains(buildEvents, run.Event) && !slices.Contains(followEvents, run.Event) || isBranch && run.Branch != asked
	})
	read.judge(runs, checks)
	nameReds(asCodie, api, read.Red)
	return read, nil
}

func notOnGithub(what, repo, next string) *Fail {
	return &Fail{Msg: "github holds no " + what + " in " + repo + ": not pushed, or the codie app is not installed there", Next: next}
}

// judge gives the commit its word. a finished run speaks for its own jobs, since one of them may fail by its leave; a run still going
// speaks through the jobs that ended already
func (read *ciRead) judge(runs []headRun, checks []prCheck) {
	newest := standingRuns(newestRuns(runs))
	var states []string
	for _, check := range checks {
		if check.job != 0 {
			at := slices.IndexFunc(newest, func(run headRun) bool { return run.Suite == check.suite })
			if at < 0 || newest[at].Status == "completed" && !isRedConclusion(newest[at].Conclusion) {
				continue
			}
		}
		states = append(states, check.State)
		switch {
		case !isFinished(check.State):
			read.Running = append(read.Running, check.Name)
		case isRedConclusion(check.State):
			read.Red = append(read.Red, check)
		}
	}
	for _, run := range newest {
		state := run.Conclusion
		if run.Status != "completed" {
			state = run.Status
		}
		states = append(states, state)
		read.Runs = append(read.Runs, ciRunRow{Name: run.Name, State: state, URL: run.URL})
		hasRow := func(isIt func(state string) bool) bool {
			return slices.ContainsFunc(checks, func(check prCheck) bool { return check.job != 0 && check.suite == run.Suite && isIt(check.State) })
		}
		// a workflow file github can't read is a red with no job, and a queued run may have none yet
		if !isFinished(state) && !hasRow(func(state string) bool { return !isFinished(state) }) {
			read.Running = append(read.Running, run.Name)
		} else if isFinished(state) && isRedConclusion(state) && !hasRow(isRedConclusion) {
			read.Red = append(read.Red, prCheck{Name: run.Name, State: state, URL: run.URL})
		}
	}
	hasBuild := func(runs []headRun) bool {
		return slices.ContainsFunc(runs, func(run headRun) bool { return slices.Contains(buildEvents, run.Event) })
	}
	read.Word = ciWord(states, hasBuild(runs), hasBuild(newest))
}

// standingRuns drops a finished run whose workflow said green or red again later on the same branch, by hand too: its red is past
func standingRuns(newest []headRun) []headRun {
	return slices.DeleteFunc(slices.Clone(newest), func(run headRun) bool {
		return run.Status == "completed" && slices.ContainsFunc(newest, func(later headRun) bool {
			return later.ID > run.ID && later.Workflow == run.Workflow && later.Name == run.Name && later.Branch == run.Branch &&
				later.Status == "completed" && later.Conclusion != "cancelled"
		})
	})
}

// ciWord is green for a short list alone: a deploy's own green says nothing while no run of ours has started
func ciWord(states []string, ran, spoke bool) string {
	has := func(isIt func(state string) bool) bool { return slices.ContainsFunc(states, isIt) }
	isRed := has(func(state string) bool { return isFinished(state) && isRedConclusion(state) })
	isRunning := has(func(state string) bool { return !isFinished(state) })
	switch {
	case isRed && isRunning:
		return "mixed"
	case isRed:
		return "red"
	case isRunning:
		return "running"
	case !ran:
		return "no run"
	case !spoke:
		return "skipped"
	case !has(func(state string) bool { return !slices.Contains([]string{"success", "skipped", "neutral"}, state) }):
		return "green"
	}
	return "cancelled"
}

// newestRuns keeps the newest run of each workflow on a branch, its word: a head reopened or run by hand holds two, and the older one's red is past.
// one its own rule skipped says nothing of either
func newestRuns(runs []headRun) []headRun {
	runs = slices.DeleteFunc(slices.Clone(runs), func(run headRun) bool { return run.Conclusion == "skipped" })
	slices.SortFunc(runs, func(a, b headRun) int { return cmp.Compare(b.ID, a.ID) })
	seen := map[string]bool{}
	return slices.DeleteFunc(runs, func(run headRun) bool {
		workflow := fmt.Sprintln(run.Workflow, run.Name, run.Branch)
		of := workflow + run.Event
		defer func() { seen[workflow], seen[of] = true, true }()
		// a run started by hand stands in for the workflow until any later one ran
		isByHand := run.Event != "push" && !strings.HasPrefix(run.Event, "pull_request")
		return seen[of] || isByHand && seen[workflow]
	})
}
