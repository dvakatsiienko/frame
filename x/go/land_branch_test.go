package main

import (
	"cmp"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const landed = "codie/FRM-1-x"

type landWorld struct {
	main, tree, origin, old, tip string
	branch                       string
	// #5 as github tells it: its head, "" for the branch's tip, and its state
	pullTip, state string
	env            []string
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
	w := landWorld{main: filepath.Join(root, "main"), origin: filepath.Join(root, "origin.git"), env: append(ciAnswers(t, pulls, ""), dimasLogin(t))}
	w.tree = filepath.Join(w.main, ".claude/worktrees/lane")
	// the copy's links between the two still name the seed's folder
	gitT(t, w.main, "worktree", "repair", w.tree)
	w.old, w.tip = gitT(t, w.main, "rev-parse", "main"), gitT(t, w.tree, "rev-parse", "HEAD")
	return w
}

// FRM-792 exit 11: a branch reads the same mail as a pull request
func TestABranchWaitsOnAnUnreadMessageOfItsLane(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.env = append(w.env, "CLAUDE_CODE_SESSION_ID=sid-lander", "X_EVENTS="+t.TempDir(), "X_THREADS="+filepath.Join(t.TempDir(), "threads.json"),
		"X_DELIVERY_LEDGER="+ledgerOf(t, "sid-lander", heldLine(time.Now().UnixMilli()-60_000)))
	if got := w.land(t); got.code != 1 || !strings.Contains(envelopeOf(got).Error, "[ask] from 🔧 codie at") || gitT(t, w.main, "rev-parse", "main") != w.old {
		t.Errorf("exit %d, want the ask named and nothing landed:\n%s", got.code, got.stdout)
	}
}

// dimasLogin puts a gh that gives a made-up token first on PATH, so no test sends his own to its server
func dimasLogin(t *testing.T) string {
	t.Helper()
	gh := filepath.Join(t.TempDir(), "gh")
	write(t, gh, "#!/bin/sh\necho gho_dima\n")
	if err := os.Chmod(gh, 0o755); err != nil {
		t.Fatal(err)
	}
	return "PATH=" + filepath.Dir(gh) + ":" + os.Getenv("PATH")
}

func (w landWorld) land(t *testing.T, flags ...string) ran {
	t.Helper()
	return xIn(t, w.tree, w.env, append([]string{"lane", "land-on-main", cmp.Or(w.branch, landed)}, flags...)...)
}

// a commit of a peer's in the main checkout, on local main alone
func (w landWorld) peerCommits(t *testing.T) string {
	t.Helper()
	gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", "a peer's waiting one")
	return gitT(t, w.main, "rev-parse", "HEAD")
}

// openPull is #5 on the lane's branch, TIP its commit
const openPull = `[{"number":5,"head":{"ref":"` + landed + `","sha":"TIP","repo":{"full_name":"o/r"}}}]`

// github's pull requests over the branch as it stands now, #5 readable by its number too
func (w landWorld) pullsAt(t *testing.T, pulls string) []string {
	t.Helper()
	atTip := func(text string) string {
		return strings.NewReplacer("TIP", cmp.Or(w.pullTip, gitT(t, w.tree, "rev-parse", "HEAD")), "OLD", w.old).Replace(text)
	}
	server, _ := fakeGithub(t, map[string]string{
		repoPath + "/pulls":   atTip(pulls),
		repoPath + "/pulls/5": atTip(strings.Replace(strings.Trim(openPull, "[]"), "{", `{"state":"`+cmp.Or(w.state, "open")+`",`, 1)),
		repoPath + "/issues":  `[]`,
	})
	return append(w.env, "X_GITHUB_URL="+server.URL)
}

// github with one ci run on origin's main, and no open pull request
func (w landWorld) ciOnMain(t *testing.T, run string) []string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/pulls"), strings.HasSuffix(r.URL.Path, "/issues"):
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
	if plan.code != 4 || gitT(t, w.main, "rev-parse", "main") != w.old {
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
	w.undone(t, undo, w.old)
	if !strings.HasPrefix(undo, "cd "+quote(realPath(t, w.main))+" && git revert ") || !strings.HasSuffix(undo, " && x lane push --apply") {
		t.Errorf("run from the lane's tree it must still revert main: %s", undo)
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
		{"an open pull request", openPull, nil, "#5 is open and is on " + landed, landDoor + " 5", nil},
		{"an open pull request main holds all of", strings.Replace(openPull, "TIP", "OLD", 1), nil, "#5 is open and is on " + landed, landDoor + " 5", nil},
		{"a pull request of another name on its work", openPull, func(t *testing.T, w *landWorld) {
			gitT(t, w.tree, "branch", "-m", "other")
			w.branch = "other"
		}, "#5 is open and holds work of other", landDoor + " 5", nil},
		{"a held pull request, closed", `[]`, func(t *testing.T, w *landWorld) {
			state := t.TempDir()
			write(t, filepath.Join(state, "merge-hold/o_r.json"), `{"prs":["5"]}`)
			w.env = append(w.env, "X_STATE="+state)
		}, "#5 is held", landDoor + " 5", nil},
		{"a revision in place of a name", openPull, func(_ *testing.T, w *landWorld) { w.branch = landed + "~0" }, "no branch " + landed + "~0", "git branch --list", nil},
		{"a held pull request on it, merged by hand", `[]`, func(t *testing.T, w *landWorld) {
			state := t.TempDir()
			write(t, filepath.Join(state, "merge-hold/o_r.json"), `{"prs":["5"]}`)
			w.env, w.state = append(w.env, "X_STATE="+state), "closed"
		}, "#5 is held", landDoor + " 5 --release-hold", nil},
		{"a pull request cut from what waits on main", openPull, func(t *testing.T, w *landWorld) {
			w.old = w.peerCommits(t)
			gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
			w.pullTip = w.old
		}, "which waits on local main", "x lane push --wait-ci --apply", nil},
		{"a pull request whose commit is on github alone", openPull, func(t *testing.T, w *landWorld) {
			other := filepath.Join(t.TempDir(), "other")
			gitT(t, w.main, "clone", "-q", "--no-local", "-b", landed, w.tree, other)
			gitT(t, other, "commit", "-q", "--allow-empty", "-m", "pushed from elsewhere")
			w.pullTip = gitT(t, other, "rev-parse", "HEAD")
			gitT(t, other, "push", "-q", w.origin, "HEAD:refs/pull/5/head")
			gitT(t, w.tree, "branch", "-m", "other")
			w.branch = "other"
		}, "#5 is open and holds work of other", landDoor + " 5", nil},
		{"a pull request pushed over while it is read", openPull, func(t *testing.T, w *landWorld) {
			gitT(t, w.tree, "push", "-q", "origin", "HEAD:refs/pull/5/head")
			w.pullTip = strings.Repeat("1", 40)
		}, "#5 moved while it was read", landDoor, nil},
		{"a rebase over it that has yet to move it", `[]`, func(t *testing.T, w *landWorld) {
			gitT(t, w.tree, "switch", "-q", "--detach")
			at := gitT(t, w.tree, "rev-parse", "--path-format=absolute", "--git-path", "rebase-merge/head-name")
			write(t, at, "refs/heads/top\n")
			write(t, filepath.Join(filepath.Dir(at), "update-refs"), "refs/heads/"+landed+"\n"+strings.Repeat("0", 40)+"\n")
		}, "a rebase of " + landed, "status", nil},
		{"the merge brake on", `[]`, func(t *testing.T, w *landWorld) {
			state := t.TempDir()
			write(t, filepath.Join(state, "merge-brake/o_r.json"), `{"pr":"9","why":"a head its gate never read"}`)
			w.env = append(w.env, "X_STATE="+state)
		}, "the merge brake is on", "dima", nil},
		{"a rebase stopped in its tree", `[]`, func(t *testing.T, w *landWorld) {
			gitT(t, w.tree, "switch", "-q", "--detach")
			at := gitT(t, w.tree, "rev-parse", "--path-format=absolute", "--git-path", "rebase-merge/head-name")
			write(t, at, "refs/heads/"+landed+"\n")
		}, "a rebase of " + landed, "status", nil},
		{"an ignored file where a folder goes", `[]`, func(t *testing.T, w *landWorld) {
			write(t, filepath.Join(w.main, "run.log"), "a peer's\n")
			write(t, filepath.Join(w.tree, "run.log/a.txt"), "the lane's\n")
			gitT(t, w.tree, "add", "-f", "run.log/a.txt")
			gitT(t, w.tree, "commit", "-q", "-m", "a folder")
		}, "in what the landing writes: run.log", "", nil},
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
			w.env = w.pullsAt(t, c.pulls)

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
		{"a red ci", "", `"status":"completed","conclusion":"failure"`, false, 1, "on main here and pushed: ", "gh run view 7 --repo o/r"},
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
	peers := w.peerCommits(t)
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")

	got := w.land(t)

	if got.code != 4 || !strings.Contains(got.stdout, "a peer's waiting one") {
		t.Errorf("exit %d:\n%s", got.code, got.stdout)
	}
	w.undone(t, fmt.Sprint(w.land(t, "--apply").data["undo"]), peers)
}

func TestLandABranchSendsAForkToItsOwnDoor(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "branch", "worktree-fork-1")
	w.branch = "worktree-fork-1"
	if got := w.land(t, "--apply"); got.code != 1 || got.next != "tree-sync.sh land" || gitT(t, w.main, "rev-parse", "main") != w.old {
		t.Errorf("exit %d, next %q: %s", got.code, got.next, got.stdout)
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

// what the lane does to its branch while the landing waits for its turn: nothing of it lands, and the refusal names it
func TestLandABranchReadsItsOwnTipAgainInItsTurn(t *testing.T) {
	t.Parallel()
	seed := newLandWorld(t, `[]`)
	for says, does := range map[string]string{
		"holds work that is not committed: one.txt": "echo half > one.txt",
		"moved while it waited":                     "git -c user.name=l -c user.email=l@example.com commit -q --amend --no-verify -m amended",
		"stands unfinished":                         "GIT_SEQUENCE_EDITOR='sed -i.bak s/^pick/edit/' git -c user.name=l -c user.email=l@example.com rebase -q -i HEAD~1",
	} {
		t.Run(says, func(t *testing.T) {
			w, root := newLandWorld(t, `[]`), t.TempDir()
			write(t, filepath.Join(root, gateQueueScript), "#!/bin/sh\n(cd "+w.tree+" && "+does+") >&2\necho "+gateQueueReady+"\nread code\n")
			w.env = append(w.env, "X_FRAME_ROOT="+root, "X_GATE_TURN=1", "GATE_QUEUE_HELD=", "X_STATE="+t.TempDir())

			got := w.land(t, "--apply")

			if got.code != 1 || !strings.Contains(got.stdout, says) || gitT(t, w.main, "rev-parse", "main") != seed.old || originHolds(t, w.origin, "main") != seed.old {
				t.Errorf("exit %d:\n%s", got.code, got.stdout)
			}
		})
	}
}

func TestALandedBranchWithWorkInItsTreeIsNoLandedOne(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "push", "-q", "origin", "HEAD:main")
	w.env = append(w.env, "X_STATE="+t.TempDir())
	write(t, filepath.Join(w.tree, "one.txt"), "half\n")

	got := w.land(t, "--apply", "--tell", "a plum for dima")
	told := xIn(t, w.main, w.env, "operator-updates")
	if got.code != 1 || !strings.Contains(got.stdout, "holds work that is not committed: one.txt") || strings.Contains(told.stdout, "plum") {
		t.Errorf("exit %d: %s\nhis list: %s", got.code, got.stdout, told.stdout)
	}

	gitT(t, w.tree, "checkout", "-q", "one.txt")
	if got := w.land(t, "--apply"); got.code != 0 || got.data["decision"] != landedAlready {
		t.Errorf("a clean tree: exit %d: %s", got.code, got.stdout)
	}
}

// FRM-786 exit 39: the printed undo, seen by the landing, the sweep's two readers and lane landed's
func TestALandingTakenBackIsNotLanded(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	got := w.land(t, "--apply")
	undo, _ := got.data["undo"].(string)
	readers := func() map[string]bool {
		return map[string]bool{
			"the sweep's tree":    unmergedStay(w.tree, landed, w.main) == "",
			"the sweep's branch":  mainCarries(w.main, landed)(w.tip),
			"an earlier commit":   mainCarries(w.main, "")(w.tip + "~1"),
			"what main held then": !mainCarries(w.main, "")(w.old),
		}
	}
	for reader, isLanded := range readers() {
		if isLanded != (reader != "what main held then") {
			t.Errorf("%s, landed: %v", reader, isLanded)
		}
	}
	by := w.takesBack(t, undo)
	for reader, isLanded := range readers() {
		if isLanded {
			t.Errorf("%s, taken back, reads as landed", reader)
		}
	}
	if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, short(by)) {
		t.Errorf("the stay names no revert: %q", stay)
	}
	var issue landedRead
	issue.Comments.Nodes = []landedComment{{Body: "verified: " + w.tip}}
	if commits, line := quickMerged(w.main, "FRM-1", w.old, issue); len(commits) != 0 || line.ok || !strings.Contains(line.detail+line.fix, short(by)) {
		t.Errorf("lane landed: %v %+v", commits, line)
	}
	got = w.land(t)
	if got.code != 1 || !strings.Contains(got.stdout, short(by)) || !strings.Contains(got.next, "git revert --no-edit "+short(by)) {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}

	// main's commits alone come in: the work is still undone, though the branch stands on main
	gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main")
	if got = w.land(t); got.code != 1 || unmergedStay(w.tree, landed, w.main) == "" {
		t.Errorf("at main's tip: exit %d: %s", got.code, got.stdout)
	}

	gitT(t, w.tree, "revert", "--no-edit", by)
	if got = w.land(t, "--apply"); got.code != 0 || got.data["decision"] != "land" {
		t.Fatalf("landing again: exit %d: %s", got.code, got.stdout)
	}
	for reader, isLanded := range readers() {
		if isLanded != (reader != "what main held then") {
			t.Errorf("back on main, %s, landed: %v", reader, isLanded)
		}
	}
	if got = w.land(t); got.code != 0 || got.data["decision"] != landedAlready {
		t.Errorf("landed again: exit %d: %s", got.code, got.stdout)
	}
}

// a new spelling of a name git holds, and a folder of tracked files that turns into a file, are the landing's own to move
func TestLandABranchMovesWhatGitHolds(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "mv", "peer.txt", "held")
	gitT(t, w.tree, "mv", "held", "Peer.txt")
	gitT(t, w.tree, "commit", "-q", "-m", "a new spelling")

	if got := w.land(t, "--apply"); got.code != 0 || originHolds(t, w.origin, "main") != gitT(t, w.tree, "rev-parse", "HEAD") {
		t.Errorf("exit %d:\n%s", got.code, got.stdout)
	}
}

func TestAFolderThatDoesNotReadIsInTheWay(t *testing.T) {
	t.Parallel()
	if os.Geteuid() == 0 {
		t.Skip("root reads every folder")
	}
	root := t.TempDir()
	write(t, filepath.Join(root, "dir/shut/own.txt"), "x")
	if err := os.Chmod(filepath.Join(root, "dir/shut"), 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(filepath.Join(root, "dir/shut"), 0o755) })
	if got := strings.Join(untrackedAt(root, "dir", nil), " "); got == "" {
		t.Error("the folder goes unnamed")
	}
}

func TestUntrackedAt(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	for _, file := range []string{"dir/held.txt", "dir/own.txt", "plain", "Spelled.md"} {
		write(t, filepath.Join(root, file), "x")
	}
	tracked := map[string]bool{"dir/held.txt": true, "spelled.md": true}
	for file, want := range map[string]string{"dir": "dir/own.txt", "plain/a/b": "plain", "Spelled.md": "", "Spelled.md/a": "", "new/a": ""} {
		if got := strings.Join(untrackedAt(root, file, tracked), " "); got != want {
			t.Errorf("%s: %q, want %q", file, got, want)
		}
	}
}

// while a landing waits for its turn, a peer opens a pull request on its work, or puts the brake on
func TestLandABranchAsksGithubAgainInItsTurn(t *testing.T) {
	t.Parallel()
	for says, wait := range map[string]string{"#5 is open": "/pulls", "the merge brake is on": "/issues"} {
		t.Run(says, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			waited := filepath.Join(t.TempDir(), "waited")
			server := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
				if exists(waited) && strings.HasSuffix(r.URL.Path, wait) {
					fmt.Fprint(rw, strings.Replace(openPull, "TIP", w.tip, 1))
					return
				}
				fmt.Fprint(rw, `[]`)
			}))
			t.Cleanup(server.Close)
			root := t.TempDir()
			write(t, filepath.Join(root, gateQueueScript), "#!/bin/sh\ntouch "+waited+"\necho "+gateQueueReady+"\nread code\n")
			w.env = append(w.env, "X_GITHUB_URL="+server.URL, "X_FRAME_ROOT="+root, "X_GATE_TURN=1", "GATE_QUEUE_HELD=", "X_STATE="+t.TempDir())

			got := w.land(t, "--apply")

			if got.code != 1 || !strings.Contains(got.stdout, says) || gitT(t, w.main, "rev-parse", "main") != w.old {
				t.Errorf("exit %d:\n%s", got.code, got.stdout)
			}
		})
	}
}

// dima's own word lifts the brake for a branch as it does for a pull request, a shift's grant does not
func TestLandABranchUnderALiftedBrake(t *testing.T) {
	t.Parallel()
	for by, code := range map[string]int{"word": 0, "shift": 1} {
		t.Run(by, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			state, store := t.TempDir(), filepath.Join(t.TempDir(), "operator-override.json")
			write(t, filepath.Join(state, "merge-brake/o_r.json"), `{"pr":"9","why":"a head its gate never read"}`)
			write(t, store, `{"prs":{"by":"`+by+`","at":"2026-12-24T07:40:00Z"}}`)
			w.env = append(w.env, "X_STATE="+state, "X_OVERRIDE_STORE="+store)

			got := w.land(t, "--apply")

			if got.code != code || (got.data["brake"] != nil) != (code == 0) || exists(filepath.Join(filepath.Dir(store), "operator-override.log")) != (code == 0) {
				t.Errorf("exit %d, want %d:\n%s", got.code, code, got.stdout)
			}
		})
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
