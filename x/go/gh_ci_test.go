package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
)

// a real red job, its other steps cut
func TestARedJobsLinesAreItsFailedStepsAlone(t *testing.T) {
	t.Parallel()
	log := read(t, "testdata/ci-logs/test-x-red.log")
	lines := failedStepLines(log, "")
	said := strings.Join(redCheck{lines: lines}.why(), "\n")
	for _, want := range []string{"--- FAIL: TestALandingNamesATreeThatStayed", "lane_tree_process_test.go:157: exit 0", "Process completed with exit code 1."} {
		if !strings.Contains(said, want) {
			t.Errorf("lacks %q:\n%s", want, said)
		}
	}
	for _, other := range []string{"PNPM_HOME", "Post job cleanup", "2026-12-24T", "##[", "\x1b", "go: downloading"} {
		if strings.Contains(said, other) {
			t.Errorf("holds %q, which says nothing of the red:\n%s", other, said)
		}
	}
	// a step that may fail bears a mark, the failed one bears two, and one that always runs fails after it
	step := func(second, name string, lines ...string) string {
		stamp := "2026-12-24T04:07:" + second + ".1Z "
		return stamp + "##[group]Run " + name + "\n" + stamp + "env\n" + stamp + "##[endgroup]\n" + stamp + strings.Join(lines, "\n"+stamp) + "\n"
	}
	three := step("10", "a", "##[error]no OIDC token") + step("20", "b", "checking", "##[error]a.ts: TS1", "##[error]b.ts: TS2") + step("40", "c", "##[error]no report to send")
	for started, want := range map[string][]string{
		"2026-12-24T04:07:20": {"checking", "error: a.ts: TS1", "error: b.ts: TS2"},
		"2026-12-24T04:07:19": {"checking", "error: a.ts: TS1", "error: b.ts: TS2"},
		"2026-12-24T04:07:10": {"error: no OIDC token"},
		"":                    {"error: no report to send"},
	} {
		if got := failedStepLines(three, started); !slices.Equal(got, want) {
			t.Errorf("a failed step that started at %q reads %q, want %q", started, got, want)
		}
	}
	// a soft failure under a second before it, and one right behind it
	near := step("10", "a", "##[error]soft") + step("10", "b", "##[error]the red") + step("11", "c", "##[error]a follow-on")
	if got := failedStepLines(near, "2026-12-24T04:07:10"); !slices.Equal(got, []string{"error: the red"}) {
		t.Errorf("steps a second apart read %q, want the failed one's", got)
	}
	if whole := failedStepLines("2026-12-24T04:07:57.4Z a log with no mark\n", ""); !slices.Contains(whole, "a log with no mark") {
		t.Errorf("a log with no mark reads %q", whole)
	}
}

// ciGithub is a pr whose head has a red actions job, a red deploy status and another app's red check, and the runs behind them
func ciGithub(t *testing.T, runs string, log string) (env []string, posts func() []string) {
	t.Helper()
	pages := prPages()
	pages[repoPath+"/commits/"+headSha+"/check-runs"] = `{"check_runs":[
		{"id":12,"app":{"slug":"github-actions"},"name":"Test x","status":"completed","conclusion":"failure","html_url":"https://ci/12"},
		{"id":13,"app":{"slug":"github-actions"},"name":"lint","status":"completed","conclusion":"success"},
		{"id":14,"app":{"slug":"another-app"},"name":"scan","status":"completed","conclusion":"failure"}]}`
	pages[repoPath+"/commits/"+headSha+"/statuses"] = `[{"context":"Vercel","state":"failure","target_url":"https://v/2","description":"the build failed"}]`
	pages[repoPath+"/actions/jobs/12"] = `{"id":12,"name":"Test x","conclusion":"failure","steps":[{"name":"setup","conclusion":"success"},{"name":"Test it","conclusion":"failure","started_at":"2026-12-24T04:07:57Z"}]}`
	if log != "" {
		pages[repoPath+"/actions/jobs/12/logs"] = log
	}
	pages[repoPath+"/actions/runs"] = `{"workflow_runs":[` + runs + `]}`
	pages[repoPath+"/actions/runs/5/jobs"] = `{"jobs":[{"name":"lint","conclusion":"success"},{"id":12,"name":"Test x","conclusion":"failure"}]}`
	reads, _ := fakeGithub(t, pages)
	var mu sync.Mutex
	var posted []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			mu.Lock()
			defer mu.Unlock()
			posted = append(posted, r.URL.Path+" "+r.Header.Get("Authorization"))
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte("{}"))
			return
		}
		reads.Config.Handler.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	bin := t.TempDir()
	write(t, filepath.Join(bin, "gh"), "#!/bin/sh\necho gho_dima\n")
	if err := os.Chmod(filepath.Join(bin, "gh"), 0o755); err != nil {
		t.Fatal(err)
	}
	keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})
	return []string{"X_GITHUB_URL=" + server.URL, "X_KEYS=" + keys, "PATH=" + bin + ":" + os.Getenv("PATH")}, func() []string { mu.Lock(); defer mu.Unlock(); return posted }
}

func TestGhPrPutsAJobsFailingLinesOnItsRow(t *testing.T) {
	t.Parallel()
	for name, log := range map[string]string{"a log": read(t, "testdata/ci-logs/test-x-red.log"), "no log": ""} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			env, _ := ciGithub(t, "", log)
			got := runAs(t, env, "gh", "pr", "7", "--repo", "o/r")
			var envelope struct {
				Data struct {
					Checks []prCheck `json:"checks"`
				} `json:"data"`
			}
			if err := json.Unmarshal([]byte(got.stdout), &envelope); err != nil || got.code != 0 {
				t.Fatalf("exit %d, %v\n%s%s", got.code, err, got.stdout, got.stderr)
			}
			for _, check := range envelope.Data.Checks {
				said := strings.Join(check.Lines, "\n")
				want := map[string]string{"a log": "--- FAIL: TestALandingNamesATreeThatStayed", "no log": "its log did not read"}[name]
				if isRed := check.Name == "Test x"; isRed != (check.Step == "Test it") || isRed != strings.Contains(said, want) || !isRed && len(check.Lines) > 0 || len(check.Lines) > ciLinesKept {
					t.Errorf("%s: step %q, lines\n%s", check.Name, check.Step, said)
				}
			}
		})
	}
}

func TestGhPrRerunStartsTheHeadsFailedJobsAlone(t *testing.T) {
	t.Parallel()
	run := func(id int, sha, branch, event, status, conclusion string) string {
		return fmt.Sprintf(`{"id":%d,"name":"CI","head_sha":%q,"head_branch":%q,"event":%q,"status":%q,"conclusion":%q}`, id, sha, branch, event, status, conclusion)
	}
	red := run(5, headSha, "codie/x", "pull_request", "completed", "failure")
	for _, c := range []struct{ name, runs, says, posted string }{
		{"a red run", red, `"started":["Test x"],"as":"dima's gh login"`, repoPath + "/actions/runs/5/rerun-failed-jobs Bearer gho_dima"},
		{"a green one", run(5, headSha, "codie/x", "pull_request", "completed", "success"), `"started":[],"why":"no actions job of`, ""},
		{"another still runs", red + "," + run(6, headSha, "codie/x", "pull_request", "in_progress", ""), `"started":[],"why":"CI still runs on`, ""},
		{"an older red run of a workflow whose newest is green", run(4, headSha, "codie/x", "pull_request", "completed", "failure") + "," + run(5, headSha, "codie/x", "pull_request", "completed", "success"), `"started":[],"why":"no actions job of`, ""},
		{"a red run behind a newer one its rule skipped", red + "," + run(6, headSha, "codie/x", "pull_request", "completed", "skipped"), `"started":["Test x"]`, repoPath + "/actions/runs/5/rerun-failed-jobs Bearer gho_dima"},
		{"an older head's red", run(5, strings.Repeat("a", 40), "codie/x", "pull_request", "completed", "failure"), `"started":[]`, ""},
		{"another branch's pr at the same commit", run(5, headSha, "codie/y", "pull_request", "completed", "failure"), `"started":[]`, ""},
		{"a push's red on another branch", run(5, headSha, "main", "push", "completed", "failure"), `"started":[]`, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			env, posts := ciGithub(t, c.runs, "")
			got := runAs(t, env, "gh", "pr", "7", "--repo", "o/r", "--rerun")
			if posted := strings.Join(posts(), "; "); got.code != 0 || posted != c.posted || !strings.Contains(got.stdout, c.says) {
				t.Errorf("exit %d, posted %q, want %q saying %s\n%s%s", got.code, posted, c.posted, c.says, got.stdout, got.stderr)
			}
		})
	}
}
