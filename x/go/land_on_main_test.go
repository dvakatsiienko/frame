package main

import (
	"strings"
	"testing"
)

// after the merge main's runs read otherwise: the first read of each page is the gate's, the later ones the wait's
func (w *mergeWorld) runsAfterTheMerge(runs ...mainRunRow) {
	w.mainRuns(runs...)
	w.hub.mu.Lock()
	defer w.hub.mu.Unlock()
	w.hub.later = map[string]string{}
	for _, workflow := range []string{"ci.yml", "deploy.yml"} {
		page := repoPath + "/actions/workflows/" + workflow + "/runs"
		w.hub.later[page], w.hub.pages[page] = w.hub.pages[page], `{"workflow_runs":[]}`
	}
}

func TestLandAPullRequestWaitsForMainAndItsDeploy(t *testing.T) {
	t.Parallel()
	green, deployed := mainRun(9, "ci.yml", "completed", "success", mergedSha), mainRun(10, "deploy.yml", "completed", "success", mergedSha)
	for _, c := range []struct {
		name, status string
		deploys      bool
		runs         []mainRunRow
		code         int
		says         string
	}{
		{"frame, green", "", false, []mainRunRow{green}, 0, `"conclusion":"success"`},
		{"frame, red", "", false, []mainRunRow{mainRun(9, "ci.yml", "completed", "failure", mergedSha)}, 1, "ci is red"},
		{"frame, no answer", "", false, []mainRunRow{mainRun(9, "ci.yml", "in_progress", "", mergedSha)}, 3, "neither green nor red"},
		{"bytes, live", vercel("hq", "success", "Deployment has completed"), true, []mainRunRow{green, deployed}, 0, `"deploy":"live: hq"`},
		{"bytes, an older deploy that was skipped", vercel("hq", "success", "Deployment has completed"), true, []mainRunRow{green, deployed, mainRun(9, "deploy.yml", "completed", "skipped", mergedSha)}, 0, `"deploy":"live: hq"`},
		{"bytes, a build that failed", vercel("hq", "failure", "Deployment has failed"), true, []mainRunRow{green, deployed}, 1, "hq's deploy is failure"},
		{"bytes, still building", vercel("hq", "pending", "building"), true, []mainRunRow{green, deployed}, 3, "hq is still building"},
		{"bytes, deployed nothing", "", true, []mainRunRow{green, deployed}, 0, `"deploy":"deployed nothing"`},
		{"bytes, the older deploy says nothing of it", "", true, []mainRunRow{green, mainRun(8, "deploy.yml", "completed", "success", runSha(2))}, 3, "no deploy run holds it yet"},
		{"bytes, the deploy run red", "", true, []mainRunRow{green, mainRun(10, "deploy.yml", "completed", "failure", mergedSha)}, 1, "ended in failure"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			if c.deploys {
				w.mainHistory(vercel("cv", "success", "Deployment has completed"))
				w.hub.pages[repoPath+"/commits/"+mergedSha+"/check-runs"] = `{"check_runs":[]}`
				w.hub.pages[repoPath+"/commits/"+mergedSha+"/statuses"] = "[" + c.status + "]"
			}
			w.runsAfterTheMerge(c.runs...)
			w.env = append(w.env, "X_CI_WAIT=300ms", "X_CI_POLL=10ms", "X_KEYS="+keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"}))

			got := w.run(t, "7", "--apply", "--wait-ci")

			if got.code != c.code || !strings.Contains(got.stdout, c.says) || len(w.hub.sent("PUT ")) != 1 {
				t.Fatalf("exit %d, want %d saying %q:\n%s", got.code, c.code, c.says, got.stdout)
			}
			if c.code != 0 && !strings.Contains(got.stdout, `"error":"landed #7 on main at `+short(mergedSha)+": ") {
				t.Errorf("does not open with what landed:\n%s", got.stdout)
			}
			if c.code != 0 && strings.Contains(got.next, landDoor) {
				t.Errorf("sends the caller to land it again: %q", got.next)
			}
			undo := envelopeOf(got).Data.Undo
			if !strings.HasPrefix(undo, "cd "+quote(realPath(t, w.clone))+" && ") {
				t.Errorf("run from any tree it must revert main: %q", undo)
			}
			if !strings.Contains(undo, "git pull --ff-only origin main && git revert --no-edit "+short(mergedSha)+",") || !strings.Contains(undo, "until dima lifts it") {
				t.Errorf("undo %q", undo)
			}
		})
	}
}

// a pull request onto another branch lands there, and nothing of it is said or awaited on main
func TestLandingAPullRequestOnAnotherBase(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	pull := repoPath + "/pulls/7"
	w.mainHistory(vercel("cv", "success", "Deployment has completed"))
	w.runsAfterTheMerge(mainRun(9, "ci.yml", "completed", "success", runSha(3)))
	w.hub.pages[pull] = strings.Replace(w.hub.pages[pull], `"base":{"ref":"main"}`, `"base":{"ref":"release"}`, 1)
	w.hub.pages[repoPath+"/branches/release/protection/required_status_checks"] = `{"contexts":["test","build"]}`
	gitT(t, w.origin, "branch", "release", "main")
	w.env = append(w.env, "X_DEPLOY_REPO=o/r", "X_CI_WAIT=300ms", "X_CI_POLL=10ms", "X_KEYS="+keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"}))

	got := w.run(t, "7", "--apply", "--wait-ci")

	if undo := envelopeOf(got).Data.Undo; got.code != 0 || !strings.HasPrefix(undo, "in a tree of release: git pull --ff-only origin release && ") || strings.Contains(got.stdout, `"deploy":"`) {
		t.Errorf("exit %d, undo %q\n%s", got.code, undo, got.stdout)
	}
}

// one release long, for the installed x-mod-guard that still calls the old name
func TestTheOldNameAnswersTheSame(t *testing.T) {
	t.Parallel()
	for _, args := range [][]string{{"--brake-check", "--json"}, {"7"}, {"7", "--apply"}, {"7", "--dima-ok", "8"}, {}} {
		t.Run(strings.Join(args, " "), func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			was := newMergeWorld(t, "script/foo.ts")
			got, old := w.run(t, args...), xIn(t, was.clone, was.env, append([]string{"lane", "merge-auto"}, args...)...)

			same := strings.NewReplacer("lane merge-auto", "lane land-on-main", was.clone, w.clone, was.state, w.state)
			if old.code != got.code || same.Replace(old.stdout) != got.stdout {
				t.Errorf("exit %d and %d:\n%s\n%s", old.code, got.code, old.stdout, got.stdout)
			}
			if !strings.Contains(old.stderr, "is now x lane land-on-main") || strings.Contains(got.stderr, "is now") {
				t.Errorf("stderr: %q, the new name's %q", old.stderr, got.stderr)
			}
		})
	}
}
