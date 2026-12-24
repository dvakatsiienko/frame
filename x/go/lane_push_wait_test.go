package main

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"
)

// main's ci finishes a running check and keeps only the newest waiting one, so the sha is answered by the first finished run that holds it
func TestPushWaitsForTheFirstFinishedRunThatHoldsItsSha(t *testing.T) {
	t.Parallel()
	cwd, origin := pushTree(t, "side", false)
	before := gitT(t, cwd, "rev-parse", "HEAD~1")
	mine := gitT(t, cwd, "rev-parse", "HEAD")
	gitT(t, cwd, "commit", "-q", "--allow-empty", "-m", "a peer's later push")
	later := gitT(t, cwd, "rev-parse", "HEAD")
	gitT(t, cwd, "push", "-q", "origin", "HEAD:side")
	gitT(t, cwd, "reset", "-q", "--soft", mine)
	gitT(t, cwd, "config", "remote.origin.url", "https://github.com/o/r.git")
	gitT(t, cwd, "config", "url."+origin+".insteadOf", "https://github.com/o/r.git")
	gitT(t, cwd, "config", "url."+origin+".pushInsteadOf", "https://github.com/o/r.git")
	recorder := "script/commit-ledger-record.ts"
	write(t, filepath.Join(cwd, recorder), "console.log(process.argv.slice(2).join(' '))\n")

	row := func(head, status, conclusion string) string {
		return fmt.Sprintf(`{"id":7,"head_sha":%q,"status":%q,"conclusion":%q,"html_url":"u"}`, head, status, conclusion)
	}
	for _, c := range []struct {
		name string
		pr   string
		runs []string
		code int
		says string
	}{
		{"a later head's green answers, its own run cancelled", `[{"number":4}]`, []string{row(later, "completed", "success"), row(mine, "completed", "cancelled"), row(before, "completed", "failure")}, 0, "green " + later},
		{"a red names its job", `[{"number":4}]`, []string{row(mine, "completed", "failure")}, 1, "Test x"},
		{"an older head's green says nothing of it", `[{"number":4}]`, []string{row(mine, "in_progress", ""), row(before, "completed", "success")}, 3, "no finished ci run holds"},
		{"a branch with no open pr never waits", `[]`, nil, 1, "no open pull request"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			server, _ := fakeGithub(t, map[string]string{
				repoPath + "/pulls":                         c.pr,
				repoPath + "/actions/workflows/ci.yml/runs": `{"workflow_runs":[` + strings.Join(c.runs, ",") + `]}`,
				repoPath + "/actions/runs/7/jobs":           `{"jobs":[{"name":"check","conclusion":"success"},{"id":12,"name":"Test x","conclusion":"failure","steps":[{"name":"setup","conclusion":"success"},{"name":"Test x","conclusion":"failure"}]}]}`,
				repoPath + "/actions/jobs/12/logs":          read(t, "testdata/ci-logs/test-x-red.log"),
			})
			env := []string{"X_GITHUB_URL=" + server.URL, "X_KEYS=" + keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"}), "X_CI_WAIT=50ms", "X_CI_POLL=10ms"}

			got := xIn(t, cwd, env, "lane", "push", "--wait-ci", "--apply")

			if got.code != c.code || !strings.Contains(got.stdout, c.says) {
				t.Errorf("exit %d, want %d saying %q:\n%s", got.code, c.code, c.says, got.stdout)
			}
			if isRed := strings.Contains(got.stderr, "✗ Test x › Test x\n") && strings.Contains(got.stderr, "--- FAIL: TestALandingNamesATreeThatStayed"); isRed != (c.says == "Test x") {
				t.Errorf("prints the red job's own lines: %v\n%s", isRed, got.stderr)
			}
		})
	}
}
