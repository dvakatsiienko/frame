package main

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
)

type ciAnswer struct {
	Data  ciRead `json:"data"`
	Error string `json:"error"`
}

func runGhCi(t *testing.T, pages map[string]string, argv ...string) (int, ciAnswer) {
	t.Helper()
	server, _ := fakeGithub(t, pages)
	keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})
	got := runAs(t, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL}, append([]string{"gh", "ci"}, argv...)...)
	var answer ciAnswer
	if err := json.Unmarshal([]byte(got.stdout), &answer); err != nil {
		t.Fatalf("exit %d, %v\n%s%s", got.code, err, got.stdout, got.stderr)
	}
	return got.code, answer
}

// ciPages is one commit with its actions runs, their jobs and its statuses; run n's suite is 100+n
func ciPages(runs, jobs, statuses string) map[string]string {
	commit := `{"sha":"` + headSha + `","commit":{"message":"🔧 x: a build\n\na body"}}`
	return map[string]string{
		repoPath + "/commits/main":                       commit,
		repoPath + "/commits/codie/a-b":                  commit,
		repoPath + "/commits/" + headSha:                 commit,
		repoPath + "/commits/" + short(headSha):          commit,
		repoPath + "/actions/runs/52568661788":           `{"id":52568661788,"head_sha":"` + headSha + `"}`,
		repoPath + "/actions/runs":                       `{"workflow_runs":[` + runs + `]}`,
		repoPath + "/commits/" + headSha + "/check-runs": `{"check_runs":[` + jobs + `]}`,
		repoPath + "/commits/" + headSha + "/statuses":   `[` + statuses + `]`,
		repoPath + "/actions/jobs/12":                    `{"id":12,"name":"Test x","conclusion":"failure","steps":[{"name":"Test it","conclusion":"failure","started_at":"2026-12-24T04:07:57Z"}]}`,
		repoPath + "/actions/jobs/12/logs":               "2026-12-24T04:07:57.1Z ##[group]Run go test\n2026-12-24T04:07:57.1Z ##[endgroup]\n2026-12-24T04:07:57.1Z --- FAIL: TestIt\n2026-12-24T04:07:57.1Z ##[error]exit 1\n",
	}
}

func ciRunOf(id int, workflow, event, state string) string {
	return ciRunOn("main", id, workflow, event, state)
}

func ciRunOn(branch string, id int, workflow, event, state string) string {
	status, conclusion := "completed", state
	if !isFinished(state) {
		status, conclusion = state, ""
	}
	return fmt.Sprintf(`{"id":%d,"name":%q,"check_suite_id":%d,"head_branch":%q,"head_sha":%q,"event":%q,"status":%q,"conclusion":%q}`, id, workflow, 100+id, branch, headSha, event, status, conclusion)
}

func ciJobOf(id, run int, name, state string) string {
	status, conclusion := "completed", state
	if !isFinished(state) {
		status, conclusion = state, ""
	}
	return fmt.Sprintf(`{"id":%d,"app":{"slug":"github-actions"},"check_suite":{"id":%d},"name":%q,"status":%q,"conclusion":%q}`, id, 100+run, name, status, conclusion)
}

func TestGhCiNamesTheCommitAWordStandsFor(t *testing.T) {
	t.Parallel()
	for _, asked := range []string{"main", "codie/a-b", short(headSha), headSha, "52568661788"} {
		t.Run(asked, func(t *testing.T) {
			t.Parallel()
			branch := "main"
			if strings.Contains(asked, "/") {
				branch = asked
			}
			pages := ciPages(ciRunOn(branch, 5, "CI", "push", "failure"), ciJobOf(12, 5, "Test x", "failure"), "")
			code, got := runGhCi(t, pages, asked, "--repo", "o/r")
			if code != 1 || got.Data.Commit != headSha || got.Data.Subject != "🔧 x: a build" || len(got.Data.Red) != 1 {
				t.Fatalf("exit %d, %+v", code, got)
			}
			if red := got.Data.Red[0]; red.Step != "Test it" || !slices.Contains(red.Lines, "--- FAIL: TestIt") {
				t.Errorf("the red job reads %+v", red)
			}
		})
	}
}

func TestGhCiIsGreenForAShortListAlone(t *testing.T) {
	t.Parallel()
	deployed := `{"context":"Vercel","state":"success"},{"context":"Vercel","state":"pending"}`
	for _, c := range []struct{ name, runs, jobs, statuses, word, red, running string }{
		{"a pass", ciRunOf(5, "CI", "push", "success"), ciJobOf(1, 5, "lint", "success") + "," + ciJobOf(2, 5, "badge", "skipped"), deployed, "green", "", ""},
		{"a red", ciRunOf(5, "CI", "push", "failure"), ciJobOf(12, 5, "Test x", "failure"), "", "red", "Test x", ""},
		{"one still running", ciRunOf(5, "CI", "push", "in_progress"), ciJobOf(1, 5, "lint", "success") + "," + ciJobOf(2, 5, "test", "queued"), "", "running", "", "test"},
		{"a run with no job yet", ciRunOf(5, "CI", "push", "queued"), "", "", "running", "", "CI"},
		{"a cancelled one", ciRunOf(5, "CI", "push", "cancelled"), ciJobOf(1, 5, "lint", "cancelled"), "", "cancelled", "", ""},
		{"no run at all", "", "", "", "no run", "", ""},
		{"a deploy's green before any run", "", "", deployed, "no run", "", ""},
		{"all skipped", ciRunOf(5, "CI", "push", "skipped"), ciJobOf(1, 5, "lint", "skipped"), "", "skipped", "", ""},
		{"a red beside a running one", ciRunOf(5, "CI", "push", "failure") + "," + ciRunOf(6, "deploy", "push", "in_progress"), ciJobOf(12, 5, "Test x", "failure") + "," + ciJobOf(3, 6, "ship", "in_progress"), "", "mixed", "Test x", "ship"},
		{"a red job of a run still going", ciRunOf(5, "CI", "push", "in_progress"), ciJobOf(12, 5, "Test x", "failure") + "," + ciJobOf(2, 5, "test", "in_progress"), "", "mixed", "Test x", "test"},
		{"a red whose newer run passed", ciRunOf(5, "CI", "push", "failure") + "," + ciRunOf(6, "CI", "push", "success"), ciJobOf(12, 5, "Test x", "failure") + "," + ciJobOf(3, 6, "Test x", "success"), "", "green", "", ""},
		{"a red whose newer run its rule skipped", ciRunOf(5, "CI", "push", "failure") + "," + ciRunOf(6, "CI", "push", "skipped"), ciJobOf(12, 5, "Test x", "failure"), "", "red", "Test x", ""},
		{"a red whose newer run by hand passed", ciRunOf(5, "CI", "push", "failure") + "," + ciRunOf(6, "CI", "workflow_dispatch", "success"), ciJobOf(12, 5, "Test x", "failure"), "", "green", "", ""},
		{"a red whose newer run by hand was cancelled", ciRunOf(5, "CI", "push", "failure") + "," + ciRunOf(6, "CI", "workflow_dispatch", "cancelled"), ciJobOf(12, 5, "Test x", "failure"), "", "red", "Test x", ""},
		{"a run by hand of the lane that landed", ciRunOn("codie/a-b", 5, "CI", "workflow_dispatch", "success"), ciJobOf(1, 5, "lint", "success"), "", "no run", "", ""},
		{"a run by the clock alone", ciRunOf(5, "renovate", "schedule", "success"), ciJobOf(1, 5, "renovate", "success"), "", "no run", "", ""},
		{"a deploy after the build that failed", ciRunOf(5, "CI", "push", "success") + "," + ciRunOf(6, "deploy", "workflow_run", "failure"), ciJobOf(12, 6, "ship", "failure"), "", "red", "ship", ""},
		{"a deploy after the build still going", ciRunOf(5, "CI", "push", "success") + "," + ciRunOf(6, "deploy", "workflow_run", "in_progress"), ciJobOf(3, 6, "ship", "in_progress"), "", "running", "", "ship"},
		{"a deploy its rule skipped", ciRunOf(5, "CI", "push", "success") + "," + ciRunOf(6, "deploy", "workflow_run", "skipped"), "", "", "green", "", ""},
		{"a deploy with no build", ciRunOf(6, "deploy", "workflow_run", "success"), ciJobOf(3, 6, "ship", "success"), "", "no run", "", ""},
		{"a red one another service asked for", ciRunOf(5, "CI", "push", "success") + "," + ciRunOf(6, "smoke", "repository_dispatch", "failure"), "", "", "red", "smoke", ""},
		{"a job that may fail", ciRunOf(5, "CI", "push", "success"), ciJobOf(12, 5, "trial", "failure"), "", "green", "", ""},
		{"a workflow file github can't read", ciRunOf(5, "CI", "push", "startup_failure"), "", "", "red", "CI", ""},
		{"a red deploy", ciRunOf(5, "CI", "push", "success"), "", `{"context":"Vercel","state":"error"}`, "red", "Vercel", ""},
		{"a word github never said before", ciRunOf(5, "CI", "push", "stale"), "", "", "red", "CI", ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			code, got := runGhCi(t, ciPages(c.runs, c.jobs, c.statuses), "main", "--repo", "o/r")
			var red []string
			for _, check := range got.Data.Red {
				red = append(red, check.Name)
			}
			if got.Data.Word != c.word || (code == 0) != (c.word == "green") || strings.Join(red, ",") != c.red || strings.Join(got.Data.Running, ",") != c.running {
				t.Errorf("exit %d, %q, red %v, running %v; want %q, %q, %q", code, got.Data.Word, red, got.Data.Running, c.word, c.red, c.running)
			}
		})
	}
}

func TestGhCiKeepsTheRedOfEachBranchOnACommit(t *testing.T) {
	t.Parallel()
	pages := ciPages(ciRunOn("main", 5, "CI", "push", "failure")+","+ciRunOn("codie/a-b", 6, "CI", "push", "success"), ciJobOf(12, 5, "Test x", "failure"), "")
	for asked, word := range map[string]string{headSha: "red", "main": "red", "codie/a-b": "green"} {
		if _, got := runGhCi(t, pages, asked, "--repo", "o/r"); got.Data.Word != word {
			t.Errorf("%s reads %q, want %q", asked, got.Data.Word, word)
		}
	}
}

func TestGhCiRefusesAWordGithubDoesNotHold(t *testing.T) {
	t.Parallel()
	for _, asked := range []string{"never-pushed", "99999999999"} {
		if code, got := runGhCi(t, ciPages("", "", ""), asked, "--repo", "o/r"); code != 1 || !strings.Contains(got.Error, asked+" in o/r: not pushed") {
			t.Errorf("%s: exit %d, %q", asked, code, got.Error)
		}
	}
	if code, got := runGhCi(t, nil, "--repo", "o/r"); code != 2 {
		t.Errorf("a slug with no word: exit %d, %q", code, got.Error)
	}
}

func TestGhCiReadsTheBranchOfAFolderWhenNoWordIsGiven(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	gitT(t, dir, "init", "-q", "-b", "codie/a-b")
	gitT(t, dir, "remote", "add", "origin", "https://github.com/o/r.git")
	pages := ciPages(ciRunOn("codie/a-b", 5, "CI", "push", "success")+","+ciRunOf(6, "CI", "push", "failure"), "", "")
	if code, got := runGhCi(t, pages, "--repo", dir); code != 0 || got.Data.Commit != headSha || len(got.Data.Runs) != 1 {
		t.Errorf("exit %d, %+v, %s", code, got.Data, got.Error)
	}
}
