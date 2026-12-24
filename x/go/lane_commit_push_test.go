package main

import (
	"cmp"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// pushWorld is a repo on the branch with one edit to commit, its origin a bare repo that answers under a github name
func pushWorld(t *testing.T, branch string, linked bool) (cwd, origin string) {
	t.Helper()
	cwd, origin = pushTree(t, branch, linked)
	gitT(t, cwd, "push", "-q", "origin", "HEAD:"+branch)
	gitT(t, cwd, "config", "remote.origin.url", "https://github.com/o/r.git")
	gitT(t, cwd, "config", "url."+origin+".insteadOf", "https://github.com/o/r.git")
	gitT(t, cwd, "config", "url."+origin+".pushInsteadOf", "https://github.com/o/r.git")
	write(t, filepath.Join(cwd, "readme.txt"), "the lane's second edit\n")
	return cwd, origin
}

// ciAnswers is github holding these pull requests and runs
func ciAnswers(t *testing.T, pulls, runs string) []string {
	t.Helper()
	server, _ := fakeGithub(t, map[string]string{
		repoPath + "/pulls":                         pulls,
		repoPath + "/issues":                        `[]`,
		repoPath + "/actions/workflows/ci.yml/runs": `{"workflow_runs":[` + runs + `]}`,
		repoPath + "/actions/runs/7/jobs":           `{"jobs":[{"id":12,"name":"Test x","conclusion":"failure","steps":[{"name":"Test x","conclusion":"failure"}]}]}`,
	})
	return []string{"X_GITHUB_URL=" + server.URL, "X_KEYS=" + keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"}), "X_CI_WAIT=50ms", "X_CI_POLL=10ms"}
}

// the queue's stand-in commits as a peer the moment the commit's turn comes back, so HEAD is the peer's before the push
func TestCommitPushSendsTheShaItMadeOnceItsTurnIsBack(t *testing.T) {
	t.Parallel()
	cwd, origin := pushWorld(t, "side", false)
	gitT(t, cwd, "commit", "-q", "--allow-empty", "-m", "a peer's older one")
	root, events := t.TempDir(), filepath.Join(t.TempDir(), "events")
	write(t, filepath.Join(root, gateQueueScript), "#!/bin/sh\necho "+gateQueueReady+"\nread code\n[ -e "+events+" ] || git -C "+cwd+" -c user.name=peer -c user.email=p@example.com commit -q --allow-empty --no-verify -m 'a peer right after' >&2\necho left >> "+events+"\n")
	write(t, filepath.Join(cwd, ".git/hooks/pre-push"), "#!/bin/sh\necho pushing >> "+events+"\n")
	env := append(ciAnswers(t, `[]`, ""), "X_FRAME_ROOT="+root, "X_GATE_TURN=1", "GATE_QUEUE_HELD=", "X_STATE="+t.TempDir())

	got := xIn(t, cwd, env, "lane", "commit", "--push", message(t), "--", "readme.txt")

	if got.code != 0 {
		t.Fatalf("exit %d:\n%s%s", got.code, got.stdout, got.stderr)
	}
	sha, below := got.data["sha"], fmt.Sprint(got.data["below"])
	if holds := originHolds(t, origin, "side"); holds != sha || gitT(t, cwd, "log", "-1", "--format=%s") != "a peer right after" || gitT(t, cwd, "rev-parse", "HEAD~1") != holds {
		t.Errorf("origin holds %s, the commit made %s:\n%s", holds, sha, got.stdout)
	}
	if strings.Contains(below, "edit") || !strings.Contains(below, "a peer's older one") || strings.Contains(below, "right after") {
		t.Errorf("names below it: %s", below)
	}
	if saw := read(t, events); saw != "left\npushing\nleft\n" {
		t.Errorf("the commit's turn and the push went %q", saw)
	}
	if !strings.Contains(got.stdout, "no open pull request holds it, so github starts no ci run") {
		t.Errorf("does not say why no ci ran:\n%s", got.stdout)
	}
}

// a peer's commit the moment git made ours: HEAD is the peer's before x reads it
func TestTheCommitMadeIsTheOneGitNames(t *testing.T) {
	// serial: t.Chdir
	cwd := t.TempDir()
	copyFixture(t, seedRepo(t), cwd)
	t.Chdir(cwd)
	gitT(t, cwd, "commit", "--allow-empty", "-q", "-m", "older")
	said := gitT(t, cwd, "commit", "--allow-empty", "-m", "[main 1234567] ours")
	ours := gitT(t, cwd, "rev-parse", "HEAD")
	gitT(t, cwd, "commit", "--allow-empty", "-q", "-m", "a peer's")
	gitT(t, cwd, "config", "core.abbrev", "5")
	brief := gitT(t, cwd, "log", "-1", "--format=[main %h] ours", ours)
	for _, out := range []string{said, "a hook's words\n" + said, brief} {
		if made, err := madeCommit(out); err != nil || made != ours {
			t.Errorf("%q: %s (%v), want %s", out, made, err, ours)
		}
	}
	if made, _ := madeCommit("words alone"); made != gitT(t, cwd, "rev-parse", "HEAD") {
		t.Errorf("with no line of git's: %s", made)
	}
}

func TestCommitPushThatFailsNeverAsksForTheCommitAgain(t *testing.T) {
	t.Parallel()
	const push = "x lane push --wait-ci --apply"
	for _, c := range []struct {
		name, hook, run   string
		code              int
		opens, says, next string
	}{
		{"a hook says no", "echo no such push; exit 1", "", 1, "committed %s, not pushed to github: ", "push failed", push},
		{"ci is red", "", `"status":"completed","conclusion":"failure"`, 1, "committed %s and pushed: ", "ci is red", "gh run view 7 --repo o/r --log-failed"},
		{"ci never answers", "", `"status":"in_progress","conclusion":""`, 3, "committed %s and pushed: ", "neither green nor red", push},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			cwd, origin := pushWorld(t, "side", false)
			before := originHolds(t, origin, "side")
			write(t, filepath.Join(cwd, ".git/hooks/pre-push"), "#!/bin/sh\n"+c.hook+"\n")
			// the run's head is read from origin once the push stands
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch {
				case strings.HasSuffix(r.URL.Path, "/pulls"):
					fmt.Fprint(w, `[{"number":4}]`)
				case strings.HasSuffix(r.URL.Path, "/runs"):
					fmt.Fprintf(w, `{"workflow_runs":[{"id":7,"head_sha":%q,%s}]}`, originHolds(t, origin, "side"), c.run)
				default:
					fmt.Fprint(w, `{"jobs":[]}`)
				}
			}))
			t.Cleanup(server.Close)
			env := append(ciAnswers(t, "[]", ""), "X_GITHUB_URL="+server.URL)

			got := xIn(t, cwd, env, "lane", "commit", "--push", message(t), "--", "readme.txt")

			sha := gitT(t, cwd, "rev-parse", "HEAD")
			if got.code != c.code || !strings.Contains(got.stdout, `"error":"`+fmt.Sprintf(c.opens, short(sha))) || !strings.Contains(got.stdout, c.says) || !strings.HasSuffix(got.next, c.next) || got.data["sha"] != sha {
				t.Errorf("exit %d, want %d; next %q:\n%s", got.code, c.code, got.next, got.stdout)
			}
			if isPushed := originHolds(t, origin, "side") != before; isPushed != (c.hook == "") {
				t.Errorf("pushed: %v", isPushed)
			}
		})
	}
}

func TestCommitPushIsRefusedBeforeTheCommit(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, branch, deploys string
		linked                bool
		flags                 []string
		code                  int
		says                  string
	}{
		{"beside --dry", "side", "", false, []string{"--dry"}, 2, "--dry commits nothing"},
		{"a fork's branch", "worktree-fork-a", "", true, nil, 1, "a fork's branch"},
		{"main of a repo that deploys", "main", "o/r", false, nil, 1, "deploys from main"},
		{"main of a repo x cannot name", "main", "", false, nil, 1, "names no github repo"},
		{"a lane branch of that repo", "side", "o/r", false, nil, 0, "no open pull request"},
		{"main of any other repo", "main", "o/other", false, nil, 3, "and pushed"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			cwd, origin := pushWorld(t, cmp.Or(strings.TrimPrefix(c.branch, "main"), "side"), c.linked)
			if c.branch == "main" {
				gitT(t, cwd, "checkout", "-q", "-B", "main")
			}
			if c.says == "names no github repo" {
				gitT(t, cwd, "config", "remote.origin.url", origin)
			}
			head, held := gitT(t, cwd, "rev-parse", "HEAD"), originHolds(t, origin, c.branch)
			args := append(append([]string{"lane", "commit", "--push"}, c.flags...), message(t), "--", "readme.txt")

			got := xIn(t, cwd, append(ciAnswers(t, `[]`, ""), "X_DEPLOY_REPO="+c.deploys), args...)

			isRefused := c.code == 1 || c.code == 2
			if got.code != c.code || !strings.Contains(got.stdout, c.says) || strings.Contains(got.next, "--push") {
				t.Errorf("exit %d, want %d saying %q, next %q:\n%s", got.code, c.code, c.says, got.next, got.stdout)
			}
			if stood := gitT(t, cwd, "rev-parse", "HEAD") == head && originHolds(t, origin, c.branch) == held; stood != isRefused {
				t.Errorf("nothing moved: %v", stood)
			}
		})
	}
}

// a peer switches the checkout while the commit waits for its turn, or while its hooks run
func TestACommitNeverFollowsAPeersSwitch(t *testing.T) {
	t.Parallel()
	const peer = "git -c user.name=p -c user.email=p@example.com commit -q --allow-empty --no-verify -m 'peer wip'"
	for _, c := range []struct{ name, turn, hook, says string }{
		{"in the wait", "git switch -q -c peer-wip; " + peer, "", "went from side to peer-wip while the commit waited"},
		{"in the wait, no --push", "git switch -q -c peer-wip; " + peer, "", "went from side to peer-wip while the commit waited"},
		{"in the ci jobs of main", "", "", "went from main to peer-wip while the commit waited"},
		{"in the hooks", "", "git branch peer-wip; git symbolic-ref HEAD refs/heads/peer-wip", "the checkout left side while the hooks ran"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			cwd, origin := pushWorld(t, "side", false)
			held, root, args := originHolds(t, origin, "side"), t.TempDir(), []string{"lane", "commit", "--push"}
			if strings.HasSuffix(c.name, "no --push") {
				args = args[:2]
			}
			paths := []string{"readme.txt"}
			if strings.HasSuffix(c.name, "of main") {
				gitT(t, cwd, "checkout", "-q", "-B", "main")
				write(t, filepath.Join(cwd, "mod/go.mod"), "module m\n\ngo 1.27\n")
				write(t, filepath.Join(cwd, "mod/m_test.go"), "package m\n\nimport (\n\t\"os/exec\"\n\t\"testing\"\n)\n\nfunc TestM(t *testing.T) {\n\tif out, err := exec.Command(\"git\", \"-C\", \""+cwd+"\", \"switch\", \"-q\", \"-c\", \"peer-wip\").CombinedOutput(); err != nil {\n\t\tt.Fatal(string(out))\n\t}\n}\n")
				paths = append(paths, "mod/go.mod", "mod/m_test.go")
			}
			write(t, filepath.Join(root, gateQueueScript), "#!/bin/sh\n[ -e "+root+"/once ] || { : > "+root+"/once; cd "+cwd+"; "+cmp.Or(c.turn, ":")+"; } >&2\necho "+gateQueueReady+"\nread code\n")
			write(t, filepath.Join(cwd, ".git/hooks/pre-commit"), "#!/bin/sh\n"+c.hook+"\n")
			env := append(ciAnswers(t, `[]`, ""), "X_FRAME_ROOT="+root, "X_GATE_TURN=1", "GATE_QUEUE_HELD=", "X_STATE="+t.TempDir())
			if c.turn+c.hook == "" {
				env = append(ciAnswers(t, `[]`, ""), "X_STATE="+t.TempDir())
			}

			got := xIn(t, cwd, env, slices.Concat(args, []string{message(t), "--"}, paths)...)

			if got.code != 1 || !strings.Contains(got.stdout, c.says) || originHolds(t, origin, "side") != held {
				t.Errorf("exit %d, side on origin stands: %v\n%s%s", got.code, originHolds(t, origin, "side") == held, got.stdout, got.stderr)
			}
		})
	}
}

// under --repo each next names that repo, never the folder the caller stands in; a repo with no ci.yml has no run to wait for
func TestCommitPushToAnotherRepo(t *testing.T) {
	t.Parallel()
	cwd, _ := pushWorld(t, "side", false)
	gitT(t, cwd, "checkout", "-q", "-B", "main")
	hooks := func(gate string) {
		write(t, filepath.Join(cwd, gateQueueScript), "#!/bin/sh\n"+gate+"\n")
		write(t, filepath.Join(cwd, "lefthook.yaml"), "pre-push:\n  commands:\n    link:\n      run: "+gateQueueScript+" --checkout true\n")
	}
	other := repo(t)
	commitIt := func(env []string) ran {
		return xIn(t, other, env, "lane", "commit", "--repo", cwd, "--push", message(t), "--", "readme.txt")
	}
	hooks("exit 1")
	if got := commitIt(ciAnswers(t, `[]`, "")); got.code != 1 || !strings.HasSuffix(got.next, "then cd "+quote(realPath(t, cwd))+" && x lane push --wait-ci --apply") {
		t.Errorf("a red gate: exit %d, next %q\n%s", got.code, got.next, got.stdout)
	}
	hooks("exit 0")
	write(t, filepath.Join(cwd, "readme.txt"), "third\n")
	server, _ := fakeGithub(t, map[string]string{repoPath + "/pulls": `[]`})
	if got := commitIt(append(ciAnswers(t, `[]`, ""), "X_GITHUB_URL="+server.URL)); got.code != 0 || !strings.Contains(got.stdout, "no ci.yml") {
		t.Errorf("no ci.yml: exit %d\n%s", got.code, got.stdout)
	}
}

// codie's app reads 404 for a repo it is not installed on too
func TestOnlyACommitThatIsHereCanLackCI(t *testing.T) {
	t.Parallel()
	cwd, origin := pushWorld(t, "side", false)
	head := gitT(t, cwd, "rev-parse", "HEAD")
	other := filepath.Join(t.TempDir(), "other")
	gitT(t, cwd, "clone", "-q", "-b", "side", origin, other)
	write(t, filepath.Join(other, ".github/workflows/ci.yml"), "on: push\n")
	commitAll(t, other)
	gitT(t, other, "push", "-q", origin, "HEAD:side")
	for sha, want := range map[string]bool{head: true, gitT(t, other, "rev-parse", "HEAD"): false, strings.Repeat("1", 40): false} {
		if got := lacksCI(cwd, "side", sha); got != want {
			t.Errorf("%s: %v, want %v", short(sha), got, want)
		}
	}
}
