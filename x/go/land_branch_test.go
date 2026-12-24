package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

const landed = "codie/FRM-1-x"

type landWorld struct {
	main, tree, origin, old, tip string
	env                          []string
}

// newLandWorld is a main checkout on github's o/r, and a lane's tree whose branch holds two commits and one merge of main
func newLandWorld(t *testing.T, pulls string) landWorld {
	t.Helper()
	root := seeded(t, "land", func(root string) {
		main, origin, tree := filepath.Join(root, "main"), filepath.Join(root, "origin.git"), filepath.Join(root, "main/.claude/worktrees/lane")
		copyFixture(t, seedRepo(t), main)
		gitT(t, root, "init", "-q", "--bare", "-b", "main", origin)
		gitT(t, main, "config", "remote.origin.url", "https://github.com/o/r.git")
		gitT(t, main, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*")
		gitT(t, main, "config", "url."+origin+".insteadOf", "https://github.com/o/r.git")
		gitT(t, main, "config", "url."+origin+".pushInsteadOf", "https://github.com/o/r.git")
		write(t, filepath.Join(main, ".gitignore"), ".claude/\n*.log\n")
		write(t, filepath.Join(main, "shared.txt"), "as it was\n")
		gitT(t, main, "add", ".")
		gitT(t, main, "commit", "-q", "-m", "seed")
		gitT(t, main, "worktree", "add", "-q", tree, "-b", landed)
		write(t, filepath.Join(tree, "one.txt"), "one\n")
		write(t, filepath.Join(tree, "shared.txt"), "the lane's words\n")
		gitT(t, tree, "add", ".")
		gitT(t, tree, "commit", "-q", "-m", "the lane's first")
		write(t, filepath.Join(main, "peer.txt"), "a peer's\n")
		gitT(t, main, "add", "peer.txt")
		gitT(t, main, "commit", "-q", "-m", "a peer's landed one")
		gitT(t, main, "push", "-q", "origin", "main")
		gitT(t, tree, "merge", "-q", "--no-edit", "main")
		write(t, filepath.Join(tree, "x/go/risky.json"), "{}\n")
		write(t, filepath.Join(tree, "shared.txt"), "the lane's better words\n")
		gitT(t, tree, "add", ".")
		gitT(t, tree, "commit", "-q", "-m", "the lane's second")
	})
	w := landWorld{main: filepath.Join(root, "main"), origin: filepath.Join(root, "origin.git"), env: ciAnswers(t, pulls, "")}
	w.tree = filepath.Join(w.main, ".claude/worktrees/lane")
	// the copy's links between the two still name the seed's folder
	gitT(t, w.main, "worktree", "repair", w.tree)
	w.old, w.tip = gitT(t, w.main, "rev-parse", "main"), gitT(t, w.tree, "rev-parse", "HEAD")
	return w
}

func (w landWorld) land(t *testing.T, flags ...string) ran {
	t.Helper()
	return xIn(t, w.tree, w.env, append([]string{"lane", "land-on-main", landed}, flags...)...)
}

// a commit of a peer's in the main checkout, on local main alone
func (w landWorld) peerCommits(t *testing.T) string {
	t.Helper()
	gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", "a peer's waiting one")
	return gitT(t, w.main, "rev-parse", "HEAD")
}

// github with one ci run on origin's main, and no open pull request
func (w landWorld) ciOnMain(t *testing.T, run string) []string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/pulls"):
			fmt.Fprint(rw, `[]`)
		case strings.HasSuffix(r.URL.Path, "/runs"):
			fmt.Fprintf(rw, `{"workflow_runs":[{"id":7,"head_sha":%q,"html_url":"https://ci/7",%s}]}`, originHolds(t, w.origin, "main"), run)
		default:
			fmt.Fprint(rw, `{"jobs":[]}`)
		}
	}))
	t.Cleanup(server.Close)
	return append(w.env, "X_GITHUB_URL="+server.URL)
}

func TestLandABranchAndUndoIt(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.env = w.ciOnMain(t, `"status":"completed","conclusion":"success"`)

	plan := w.land(t)
	if commits := fmt.Sprint(plan.data["commits"]); plan.code != 4 && commits == "" || gitT(t, w.main, "rev-parse", "main") != w.old {
		t.Fatalf("the plan: exit %d, main moved or no commits:\n%s", plan.code, plan.stdout)
	}
	if !strings.Contains(plan.stdout, "the lane's first") || strings.Contains(plan.stdout, "a peer's landed one") || !strings.Contains(plan.stdout, `"risky":["x/go/risky.json"]`) {
		t.Errorf("the plan names not what lands:\n%s", plan.stdout)
	}

	got := w.land(t, "--apply", "--wait-ci")

	if got.code != 0 || gitT(t, w.main, "rev-parse", "main") != w.tip || originHolds(t, w.origin, "main") != w.tip || gitT(t, w.main, "status", "--porcelain") != "" {
		t.Fatalf("exit %d, main and origin must hold the tip:\n%s%s", got.code, got.stdout, got.stderr)
	}
	if got.next != "x lane landed FRM-1" || !strings.Contains(got.stdout, `"conclusion":"success"`) {
		t.Errorf("next %q, ci's verdict missing:\n%s", got.next, got.stdout)
	}
	undo, _ := got.data["undo"].(string)
	revert, _, _ := strings.Cut(strings.TrimPrefix(undo, "git "), ", then ")
	clone := filepath.Join(t.TempDir(), "clone")
	gitT(t, w.main, "clone", "-q", w.origin, clone)
	gitT(t, clone, strings.Fields(revert)...)
	if gitT(t, clone, "rev-parse", "HEAD^{tree}") != gitT(t, clone, "rev-parse", w.old+"^{tree}") || !strings.Contains(undo, "a merge commit") {
		t.Errorf("the undo line does not bring the old tree back: %s", undo)
	}
	if again := w.land(t); again.code != 0 || again.data["decision"] != landedAlready {
		t.Errorf("a landed branch: exit %d\n%s", again.code, again.stdout)
	}
}

// each refusal leaves main where it was, with no merge standing, and its way out lands
func TestLandABranchIsRefusedBeforeMainMoves(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, pulls string
		before      func(t *testing.T, w *landWorld)
		says, next  string
		// what the caller does about it, nil when nothing of his helps
		after func(t *testing.T, w *landWorld)
	}{
		{"an open pull request", `[{"number":5}]`, nil, "#5 is open", landDoor + " 5", nil},
		{"github silent", `not json`, nil, "github was not read", landDoor, nil},
		{"a peer's commit on local main", `[]`, func(t *testing.T, w *landWorld) { w.old = w.peerCommits(t) }, "lacks commits", "git merge main, then", func(t *testing.T, w *landWorld) { gitT(t, w.tree, "merge", "-q", "--no-edit", "main") }},
		{"github's main is ahead", `[]`, func(t *testing.T, w *landWorld) {
			w.peerCommits(t)
			gitT(t, w.main, "push", "-q", "origin", "main")
			gitT(t, w.main, "reset", "-q", "--soft", w.old)
			gitT(t, w.main, "update-ref", "refs/remotes/origin/main", w.old)
		}, "lacks commits", "git merge origin/main, then", func(t *testing.T, w *landWorld) { gitT(t, w.tree, "merge", "-q", "--no-edit", "origin/main") }},
		{"a peer's edit in a file it changes", `[]`, func(t *testing.T, w *landWorld) { write(t, filepath.Join(w.main, "shared.txt"), "a peer's words\n") }, "in what the landing writes: shared.txt", "", func(t *testing.T, w *landWorld) { write(t, filepath.Join(w.main, "shared.txt"), "as it was\n") }},
		{"a peer's new file in its way", `[]`, func(t *testing.T, w *landWorld) { write(t, filepath.Join(w.main, "one.txt"), "a peer's\n") }, "in what the landing writes: one.txt", "", nil},
		{"an ignored file in its way", `[]`, func(t *testing.T, w *landWorld) {
			write(t, filepath.Join(w.main, "run.log"), "a peer's\n")
			write(t, filepath.Join(w.tree, "run.log"), "the lane's\n")
			gitT(t, w.tree, "add", "-f", "run.log")
			gitT(t, w.tree, "commit", "-q", "-m", "a log")
		}, "in what the landing writes: run.log", "", nil},
		{"an edit git was told to overlook", `[]`, func(t *testing.T, w *landWorld) {
			gitT(t, w.main, "update-index", "--assume-unchanged", "shared.txt")
			write(t, filepath.Join(w.main, "shared.txt"), "a peer's words\n")
		}, "in what the landing writes: shared.txt", "", nil},
		{"work not committed in the lane's tree", `[]`, func(t *testing.T, w *landWorld) { write(t, filepath.Join(w.tree, "new.txt"), "forgotten\n") }, "not committed: new.txt", "x lane commit", nil},
		{"the main checkout on another branch", `[]`, func(t *testing.T, w *landWorld) { gitT(t, w.main, "switch", "-q", "-c", "side") }, "is on side, not main", "switch main", func(t *testing.T, w *landWorld) { gitT(t, w.main, "switch", "-q", "main") }},
		{"a merge standing in the main checkout", `[]`, func(t *testing.T, w *landWorld) {
			gitT(t, w.main, "branch", "side")
			w.old = w.peerCommits(t)
			gitT(t, w.main, "switch", "-q", "side")
			gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", "side")
			gitT(t, w.main, "switch", "-q", "main")
			gitT(t, w.main, "merge", "-q", "--no-commit", "--no-ff", "side")
		}, "merge", "commit --no-edit", nil},
		{"a repo that deploys from main", `[]`, func(t *testing.T, w *landWorld) { w.env = append(w.env, "X_DEPLOY_REPO=o/r") }, "deploys from main", "x lane pr-open", nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, c.pulls)
			if c.before != nil {
				c.before(t, &w)
			}
			held := originHolds(t, w.origin, "main")

			got := w.land(t, "--apply")

			if got.code != 1 || !strings.Contains(got.stdout, c.says) || !strings.Contains(got.next, c.next) {
				t.Errorf("exit %d, next %q, want it to say %q:\n%s", got.code, got.next, c.says, got.stdout)
			}
			if gitT(t, w.main, "rev-parse", "main") != w.old || originHolds(t, w.origin, "main") != held {
				t.Error("main moved")
			}
			if standing := standingIn(w.main) != ""; standing != strings.HasPrefix(c.name, "a merge standing") {
				t.Errorf("a merge stands in the main checkout: %v", standing)
			}
			if c.after == nil {
				return
			}
			c.after(t, &w)
			if got := w.land(t, "--apply"); got.code != 0 || originHolds(t, w.origin, "main") != gitT(t, w.tree, "rev-parse", "HEAD") {
				t.Errorf("the same call after its next: exit %d\n%s%s", got.code, got.stdout, got.stderr)
			}
		})
	}
}

func TestLandABranchThatDoesNotReachGithub(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, hook, run string
		isLost          bool
		code            int
		says, next      string
	}{
		{"a hook's red", "echo the hook said no; exit 1", "", false, 1, "on main here, not pushed to github: ", "fix what it names on " + landed + ", then " + landDoor},
		{"a lost connection", "", "", true, 1, "on main here, not pushed to github: ", " && x lane push --wait-ci --apply"},
		{"a red ci", "", `"status":"completed","conclusion":"failure"`, false, 1, "on main here and pushed: ", "gh run view 7"},
		{"a silent ci", "", `"status":"queued","conclusion":""`, false, 3, "on main here and pushed: ", " && x lane push --wait-ci --apply"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			w.env = w.ciOnMain(t, c.run)
			write(t, filepath.Join(w.main, ".git/hooks/pre-push"), "#!/bin/sh\n"+c.hook+"\n")
			if c.isLost {
				gitT(t, w.main, "config", "--unset-all", "url."+w.origin+".pushInsteadOf")
				gitT(t, w.main, "config", "url."+w.origin+"-gone.pushInsteadOf", "https://github.com/o/r.git")
			}

			got := w.land(t, "--apply", "--wait-ci")

			if got.code != c.code || !strings.Contains(got.stdout, `"error":"landed `+short(w.tip)+" "+c.says) || !strings.Contains(got.next, c.next) || !strings.Contains(fmt.Sprint(got.data["undo"]), "git revert") {
				t.Errorf("exit %d, want %d, next %q:\n%s", got.code, c.code, got.next, got.stdout)
			}
			if gitT(t, w.main, "rev-parse", "main") != w.tip {
				t.Error("main does not hold the branch")
			}
			if !c.isLost {
				return
			}
			gitT(t, w.main, "config", "url."+w.origin+".pushInsteadOf", "https://github.com/o/r.git")
			gitT(t, w.main, "config", "--unset-all", "url."+w.origin+"-gone.pushInsteadOf")
			dir, _, _ := strings.Cut(strings.TrimPrefix(got.next, "cd "), " && ")
			if again := xIn(t, dir, w.env, "lane", "push", "--apply"); again.code != 0 || originHolds(t, w.origin, "main") != w.tip {
				t.Errorf("its next: exit %d\n%s", again.code, again.stdout)
			}
		})
	}
}

// main's own waiting commits go out with the landing, so the plan names them
func TestLandABranchNamesWhatWaitedOnMain(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.peerCommits(t)
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")

	got := w.land(t)

	if waiting := fmt.Sprint(got.data["waiting"]); got.code != 4 && waiting == "" || !strings.Contains(got.stdout, "a peer's waiting one") {
		t.Errorf("exit %d:\n%s", got.code, got.stdout)
	}
}

func TestLandABranchTakesNoPullRequestFlag(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	for _, flag := range [][]string{{"--dima-ok", "5"}, {"--hold"}, {"--release-brake"}} {
		if got := w.land(t, append(flag, "--apply")...); got.code != 2 || gitT(t, w.main, "rev-parse", "main") != w.old {
			t.Errorf("%v: exit %d\n%s", flag, got.code, got.stdout)
		}
	}
}

func TestLandABranchReadsMainAgainOnceItsTurnComes(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	root := t.TempDir()
	write(t, filepath.Join(root, gateQueueScript), "#!/bin/sh\ngit -C "+w.main+" -c user.name=peer -c user.email=p@example.com commit -q --allow-empty --no-verify -m 'a peer in the wait' >&2\necho "+gateQueueReady+"\nread code\n")
	w.env = append(w.env, "X_FRAME_ROOT="+root, "X_GATE_TURN=1", "GATE_QUEUE_HELD=", "X_STATE="+t.TempDir())

	got := w.land(t, "--apply")

	if got.code != 1 || !strings.Contains(got.next, "git merge main, then") || originHolds(t, w.origin, "main") != w.old {
		t.Errorf("exit %d, next %q:\n%s", got.code, got.next, got.stdout)
	}
}

func TestLandABranchHoldsUnderAPeersLaterPush(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	write(t, filepath.Join(w.origin, "hooks/post-receive"), "#!/bin/sh\nexport GIT_AUTHOR_NAME=p GIT_AUTHOR_EMAIL=p@example.com GIT_COMMITTER_NAME=p GIT_COMMITTER_EMAIL=p@example.com\ngit update-ref refs/heads/main $(git commit-tree -p main -m 'a peer right after' 'main^{tree}')\n")

	got := w.land(t, "--apply")

	if got.code != 0 || originHolds(t, w.origin, "main") == w.tip {
		t.Errorf("exit %d, the peer's push must stand on it:\n%s", got.code, got.stdout)
	}
}
