package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// the bytes review lane: the label starts a round, a review.yml run whose reviewer job finished on the branch is one round,
// one round per pr at «final», and a second only when dima applies the label himself (bytes .github/workflows)
const (
	reviewLabel = "🤖 review:requested"
	reviewCap   = 1
	// the ci reviewer's github app, the login its posts carry
	reviewerLogin = "x-reviewer-cc[bot]"
)

var prNumber = regexp.MustCompile(`^\d+$`)

type prHead struct {
	Title       string  `json:"title"`
	State       string  `json:"state"`
	CreatedAt   string  `json:"createdAt"`
	HeadRefName string  `json:"headRefName"`
	HeadRefOid  string  `json:"headRefOid"`
	BaseRefName string  `json:"baseRefName"`
	Labels      []label `json:"labels"`
}

type label struct {
	Name string `json:"name"`
}

type reviewRun struct {
	ID         int64  `json:"id"`
	RunNumber  int    `json:"run_number"`
	HeadBranch string `json:"head_branch"`
	HeadSha    string `json:"head_sha"`
	CreatedAt  string `json:"created_at"`
	Status     string `json:"status"`
	Conclusion string `json:"conclusion"`
}

// the reading of a pr's review state, the plan's fields in this order; review «due» is a request waiting on --apply
type reviewReading struct {
	PR     string `json:"pr"`
	Branch string `json:"branch"`
	Head   string `json:"head"`
	Judged string `json:"judged"`
	Rounds int    `json:"rounds"`
	Cap    int    `json:"cap"`
	Review string `json:"review"`
	labels []label
}

// a reading with nothing to request is the answer itself, so it needs no --apply
func reviewNotDue(plan any) bool { return plan.(reviewReading).Review != "due" }

func askReview(plan any) string {
	reading := plan.(reviewReading)
	return fmt.Sprintf("request a review of #%s at %s?", reading.PR, short(reading.Head))
}

/* Verbs */
func reviewPlan(r *Run, args []string, _ Flags) (any, error) {
	n := args[0]
	if !prNumber.MatchString(n) {
		return nil, usageFail(n+" is not a pr number", "x lane review <pr number>")
	}
	r.Open("#" + n)
	var pr prHead
	if err := r.Step("pr", "reading the pr head", func() (string, error) {
		var err error
		pr, err = readPR(n)
		if err == nil && (pr.State == "MERGED" || pr.State == "CLOSED") {
			return "", &Fail{Refused: true, Msg: "#" + n + " is " + strings.ToLower(pr.State) + ": a round judges an open pr", Next: "x gh pr " + n}
		}
		return pr.HeadRefName + " at " + short(pr.HeadRefOid), err
	}); err != nil {
		return nil, err
	}
	head := pr.HeadRefOid

	var rounds []reviewRun
	running, hasLane := false, true
	if err := r.Step("rounds", "counting the review rounds", func() (string, error) {
		all, found, err := reviewRuns(pr.HeadRefName)
		if err != nil || !found {
			hasLane = false
			return "no review.yml in this repo", err
		}
		for _, run := range all {
			switch {
			case !runOfPR(run.CreatedAt, pr.CreatedAt):
				continue
			// a new label cancels a round in flight, whichever commit it reviews
			case run.Status != "completed":
				running = true
			case run.Conclusion == "success":
				finished, err := reviewerFinishedIn(run.ID)
				if err != nil {
					return "", err
				}
				if !finished {
					continue
				}
				posted, err := reviewPosted(n, run.CreatedAt)
				if err != nil {
					return "", err
				}
				if posted {
					rounds = append(rounds, run)
				}
			}
		}
		slices.SortFunc(rounds, func(a, b reviewRun) int { return a.RunNumber - b.RunNumber })
		detail := fmt.Sprintf("%d of %d", len(rounds), reviewCap)
		if len(rounds) > 0 {
			detail += ", the last judged " + short(rounds[len(rounds)-1].HeadSha)
		}
		return detail, nil
	}); err != nil {
		return nil, err
	}

	judged := ""
	if len(rounds) > 0 {
		judged = rounds[len(rounds)-1].HeadSha
	}
	data := func(review string) reviewReading {
		return reviewReading{PR: n, Branch: pr.HeadRefName, Head: head, Judged: judged,
			Rounds: len(rounds), Cap: reviewCap, Review: review, labels: pr.Labels}
	}
	switch {
	case !hasLane:
		r.skip("request")
		r.Done("no review lane here, nothing to judge", "")
		return data("no lane"), nil
	case running:
		r.skip("request")
		r.Done("a round is running on "+pr.HeadRefName, "")
		return data("running"), nil
	case judged == head:
		r.skip("request")
		r.Done("ok: the verdict judged the head "+short(head), "")
		return data("current"), nil
	}
	if len(rounds) >= reviewCap && roundOnHistory(judged, head, pr.BaseRefName, pr.HeadRefName) {
		r.skip("request")
		r.Done("ok: the round judged "+short(judged)+", which reaches the head; sixth sense's clean covers the commits after it", "")
		return data("on history"), nil
	}
	if len(rounds) >= reviewCap {
		return nil, &Fail{Refused: true,
			Msg: fmt.Sprintf("%d review round ran on %s, the last judged %s, the head is %s — another round on #%s runs only when dima applies the label himself",
				len(rounds), pr.HeadRefName, short(judged), short(head), n),
			Next: "ask clio for dima's word on a second round of #" + n}
	}
	return data("due"), nil
}

func laneReview(r *Run, _ []string, _ Flags, plan any) (any, error) {
	reading := plan.(reviewReading)
	if reviewNotDue(plan) {
		return reading, nil
	}
	n, head, judged := reading.PR, reading.Head, reading.Judged
	look := "gh pr view " + n + " --json labels"
	if err := r.Step("request", "re-labelling "+reviewLabel, func() (string, error) {
		// a label already on the pr fires no event: only a fresh add starts a round
		removed := slices.Contains(reading.labels, label{reviewLabel})
		if removed {
			if err := ghCodieWrite(look, "pr", "edit", n, "--remove-label", reviewLabel); err != nil {
				return "", err
			}
		}
		if err := ghCodieWrite(look, "pr", "edit", n, "--add-label", reviewLabel); err != nil {
			if failed, ok := errors.AsType[*Fail](err); ok && removed {
				failed.Msg = "the label came off #" + n + " and did not go back on, so the pr holds no review label: " + failed.Msg
				failed.Msg += "\nwhen it did not: gh pr edit " + n + " --add-label '" + reviewLabel + "'"
			}
			return "", err
		}
		return fmt.Sprintf("round %d of %d on %s", reading.Rounds+1, reviewCap, short(head)), nil
	}); err != nil {
		return nil, err
	}
	verdict := "no verdict yet"
	if judged != "" {
		verdict = "the last verdict judged " + short(judged)
	}
	r.Done(fmt.Sprintf("review requested on %s; %s", short(head), verdict), "x lane review "+n)
	reading.Review = "requested"
	return reading, nil
}

func prBodyPlan(r *Run, args []string, _ Flags) (any, error) {
	n, file := args[0], args[1]
	if !prNumber.MatchString(n) {
		return nil, usageFail(n+" is not a pr number", "x lane pr-body <pr number> <body-file>")
	}
	body, err := os.ReadFile(file)
	if err != nil {
		return nil, usageFail("no body file at "+file, "x lane pr-body "+n+" <body-file>")
	}
	r.Open("#" + n)
	var pr prHead
	if err := r.Step("plan", "reading the pr the number names", func() (string, error) {
		var err error
		pr, err = readPR(n)
		return fmt.Sprintf("%s (%s) ← %s, %s", pr.Title, pr.HeadRefName, filepath.Base(file), plural(strings.Count(string(body), "\n"), "line")), err
	}); err != nil {
		return nil, err
	}
	abs, _ := filepath.Abs(file)
	return ordered{{"pr", n}, {"title", pr.Title}, {"branch", pr.HeadRefName}, {"file", abs}}, nil
}

func askPRBody(plan any) string {
	fields := plan.(ordered)
	return fmt.Sprintf("write %s as the body of #%s «%s»?", filepath.Base(fields[3].value.(string)), fields[0].value, fields[1].value)
}

func prBody(r *Run, _ []string, _ Flags, plan any) (any, error) {
	fields := plan.(ordered)
	n, file := fields[0].value.(string), fields[3].value.(string)
	if err := r.Step("write", "gh pr edit as x-codie-cc", func() (string, error) {
		return "#" + n, ghCodieWrite("gh pr view "+n+" --json body", "pr", "edit", n, "--body-file", file)
	}); err != nil {
		return nil, err
	}
	if err := r.Step("verify", "reading the body back", func() (string, error) {
		want, err := os.ReadFile(file)
		if err != nil {
			return "", err
		}
		got, err := ghCodie("pr", "view", n, "--json", "body", "--jq", ".body")
		if err != nil {
			return "", err
		}
		if normalBody(got.out) != normalBody(string(want)) {
			return "", &Fail{Msg: "the body on #" + n + " differs from " + home(file), Next: "gh pr view " + n + " --json body"}
		}
		return "the body on #" + n + " matches " + filepath.Base(file), nil
	}); err != nil {
		return nil, err
	}
	r.Done("#"+n+" holds "+filepath.Base(file), "")
	return ordered{{"pr", n}, {"title", fields[1].value}, {"file", file}}, nil
}

/* Github */
func readPR(n string) (prHead, error) {
	got, err := ghCodie("pr", "view", n, "--json", "title,state,createdAt,headRefName,headRefOid,baseRefName,labels")
	if err != nil {
		return prHead{}, err
	}
	var pr prHead
	if json.Unmarshal([]byte(got.out), &pr) != nil || pr.HeadRefOid == "" {
		return prHead{}, &Fail{Msg: "gh pr view " + n + " answered no head", Next: "gh pr view " + n, Log: nonBlank(got.log)}
	}
	return pr, nil
}

// a run started before the pr opened belongs to an older pr on a reused branch (#222, #223): a run carries no pr number
// on a labeled event, so its start time is the only tie; a pr read with no time keeps every run
func runOfPR(runAt, prAt string) bool {
	return prAt == "" || runAt >= prAt
}

// every run of review.yml, filtered on the client: the server's ?branch= answered 0 over a success (#116);
// found is false when the repo has no review lane at all
func reviewRuns(branch string) ([]reviewRun, bool, error) {
	got, _ := ghRaw("api", "--paginate", "repos/{owner}/{repo}/actions/workflows/review.yml/runs?per_page=100", "--jq", ".workflow_runs[]")
	if !got.ok {
		if strings.Contains(got.log, "Not Found") || strings.Contains(got.log, "404") {
			return nil, false, nil
		}
		return nil, false, &Fail{Msg: "gh could not list the review runs — its output is above", Next: "gh run list --workflow review.yml", Log: nonBlank(got.log)}
	}
	var runs []reviewRun
	decoder := json.NewDecoder(strings.NewReader(got.out))
	for {
		var run reviewRun
		if err := decoder.Decode(&run); err == io.EOF {
			break
		} else if err != nil {
			return nil, true, &Fail{Msg: "gh answered runs x cannot read: " + err.Error(), Next: "gh run list --workflow review.yml"}
		}
		if run.HeadBranch == branch {
			runs = append(runs, run)
		}
	}
	return runs, true, nil
}

// land-on-main's reader of a round: a green run with a skipped job is none
func reviewerFinishedIn(run int64) (bool, error) {
	got, err := ghCodie("api", fmt.Sprintf("repos/{owner}/{repo}/actions/runs/%d/jobs", run))
	if err != nil {
		return false, err
	}
	var jobs runJobs
	if err := json.Unmarshal([]byte(got.out), &jobs); err != nil {
		return false, &Fail{Msg: "gh answered jobs x cannot read: " + err.Error(), Next: "gh run view " + fmt.Sprint(run)}
	}
	return jobs.reviewerFinished(), nil
}

// a feed item of the pr, as github answers a review, an inline thread or an issue comment
type reviewItem struct {
	User struct {
		Login string `json:"login"`
	} `json:"user"`
	UpdatedAt   string `json:"updated_at"`
	SubmittedAt string `json:"submitted_at"`
	Body        string `json:"body"`
}

// one post that makes a round, read by this verb and by land-on-main's round check: the reviewer's own, written since the run started, and
// an issue comment (the action's sticky progress comment) only with no checklist box open
func reviewPost(item reviewItem, issueComment bool, since string) bool {
	return item.User.Login == reviewerLogin && cmp.Or(item.SubmittedAt, item.UpdatedAt) >= since &&
		!(issueComment && strings.Contains(item.Body, "- [ ]"))
}

// a round posted when the reviewer left, since its run started, a review, an inline thread, or a summary comment with no checklist box open:
// the action's progress comment alone is the stand-down a green run hides (frame #197: the checklist stopped at «review diff»)
func reviewPosted(n, since string) (bool, error) {
	for _, feed := range []string{"pulls/" + n + "/reviews", "pulls/" + n + "/comments", "issues/" + n + "/comments"} {
		got, err := ghCodie("api", "--paginate", "repos/{owner}/{repo}/"+feed, "--jq", ".[]")
		if err != nil {
			return false, err
		}
		decoder := json.NewDecoder(strings.NewReader(got.out))
		for {
			var item reviewItem
			if err := decoder.Decode(&item); err == io.EOF {
				break
			} else if err != nil {
				return false, &Fail{Msg: "gh answered " + feed + " x cannot read: " + err.Error(), Next: "gh api repos/{owner}/{repo}/" + feed}
			}
			if reviewPost(item, strings.HasPrefix(feed, "issues/"), since) {
				return true, nil
			}
		}
	}
	return false, nil
}

// land-on-main's rule, read from github first since this verb may run outside a clone. a failed read answers false:
// the caller then names the cap, the side that asks a person
func roundOnHistory(judged, head, base, ref string) bool {
	got, err := ghRaw("api", "repos/{owner}/{repo}/compare/"+judged+"..."+head, "--jq", ".status")
	if err == nil && got.ok && (got.out == "ahead" || got.out == "identical") {
		return true
	}
	return base != "" && roundReaches(judged, head, base, ref)
}

// ghCodie runs gh as the x-codie-cc app, the identity every lane write on github wears
func ghCodie(args ...string) (result, error) {
	got, err := ghRaw(args...)
	if err == nil && !got.ok {
		return got, &Fail{Msg: "gh " + strings.Join(args[:min(2, len(args))], " ") + " failed — its output is above", Next: "gh auth status", Log: nonBlank(got.log)}
	}
	return got, err
}

// ghCodieWrite is a write through gh, whose lost answer reads like a refusal, so its next is a look at what stands
func ghCodieWrite(look string, args ...string) error {
	got, err := ghRaw(args...)
	if err == nil && !got.ok {
		return &Fail{Msg: "gh " + strings.Join(args[:min(2, len(args))], " ") + " failed — its output is above; it may have landed all the same, so look before a second try",
			Next: look, Log: nonBlank(got.log)}
	}
	return err
}

// ghRaw leaves a failed gh in the result, for a caller that reads its words
func ghRaw(args ...string) (result, error) {
	token, err := tokenFor("codie", "gh")
	if err != nil {
		return result{}, tokenFail(asCodie, "gh", err)
	}
	got, _ := run("", []string{"GH_TOKEN=" + token}, "", "gh", args...)
	return got, nil
}

func normalBody(text string) string { return strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n")) }
