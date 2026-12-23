package main

import (
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// a tree whose git admin dir last changed 3 h ago, past landed's 2 h touch fence
func ageTree(t *testing.T, tree string) {
	t.Helper()
	pointer, err := os.ReadFile(filepath.Join(tree, ".git"))
	if err != nil {
		t.Fatal(err)
	}
	admin := strings.TrimPrefix(strings.TrimSpace(string(pointer)), "gitdir: ")
	old := time.Now().Add(-3 * time.Hour)
	if err := filepath.WalkDir(admin, func(path string, _ fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		return os.Chtimes(path, old, old)
	}); err != nil {
		t.Fatal(err)
	}
}

// FRM-729 F: the sweep removes a tree only when landed's own clean read passes it, and never reads a wing's home
func TestDecampSweepRemovesOnlyTreesLandedsCleanReadPasses(t *testing.T) {
	t.Parallel()
	main := repo(t)
	write(t, filepath.Join(main, ".gitignore"), "*.secret\n.claude/\n.scratch/\n")
	gitT(t, main, "add", ".gitignore")
	gitT(t, main, "commit", "-q", "-m", "ignore")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
	at := func(name string) string { return filepath.Join(main, ".claude/worktrees", name) }
	branch := func(name, ref string, isPushed bool) string {
		tree := at(name)
		gitT(t, main, "worktree", "add", "-q", tree, "-b", ref)
		write(t, filepath.Join(tree, name+".txt"), name+"\n")
		gitT(t, tree, "add", name+".txt")
		gitT(t, tree, "commit", "-q", "-m", name)
		if isPushed {
			gitT(t, tree, "update-ref", "refs/remotes/origin/"+ref, "HEAD")
		}
		return tree
	}
	detached := func(name string) string {
		tree := at(name)
		gitT(t, main, "worktree", "add", "-q", "--detach", tree, "origin/main")
		return tree
	}
	merged := branch("merged", "codie/FRM-1-merged", true)
	// a spent verify tree: named for the sha origin/main holds; one named for a pr is under review, another lane's
	verify := detached("verify-" + gitT(t, main, "rev-parse", "--short=8", "origin/main"))
	review := detached("verify-pr-9")
	dirty := detached("dirty")
	write(t, filepath.Join(dirty, "left.txt"), "uncommitted\n")
	local := branch("local", "codie/FRM-2-local", false)
	scratch := detached("scratch")
	write(t, filepath.Join(scratch, ".scratch/plan.md"), "a plan\n")
	ignored := detached("ignored")
	write(t, filepath.Join(ignored, "key.secret"), "his\n")
	live := detached("live")
	wing := branch("clio-wing-1", "clio-wing-1", true)
	// touched inside the 2 h fence: every other tree is aged past it
	fresh := detached("fresh")
	for _, tree := range []string{merged, verify, review, dirty, local, scratch, ignored, live, wing} {
		ageTree(t, tree)
	}
	// a live session whose working folder is the tree: a git that waits on its stdin until the test ends
	sleeper := exec.Command("git", "cat-file", "--batch")
	sleeper.Dir = live
	stdin, err := sleeper.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := sleeper.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stdin.Close(); _ = sleeper.Wait() })
	sessions := t.TempDir()
	write(t, filepath.Join(sessions, "1.json"), `{"pid":`+strconv.Itoa(sleeper.Process.Pid)+`,"name":"⚡ 🔧 probe","sessionId":"s-live"}`)
	env := []string{stubPackageManager(t), "X_SESSIONS=" + sessions}

	planned := xIn(t, main, env, "lane", "decamp", "--sweep")
	if !exists(merged) || !exists(verify) {
		t.Fatalf("--sweep with no --apply removed a tree, exit %d\n%s", planned.code, planned.stdout)
	}

	got := xIn(t, main, env, "lane", "decamp", "--sweep", "--apply")

	if exists(merged) || exists(verify) {
		t.Errorf("the merged tree gone: %v, the detached tree on origin/main gone: %v, exit %d\n%s", !exists(merged), !exists(verify), got.code, got.stdout)
	}
	for tree, why := range map[string]string{
		dirty:   "changes in left.txt",
		local:   "1 commit on no remote",
		scratch: "holds a file in .scratch/",
		ignored: "ignored files no build or seed makes: key.secret",
		live:    "a live session sits in it: ⚡ 🔧 probe",
		fresh:   "recently touched: its git dir changed",
		review:  "a verify tree still under review",
	} {
		if !exists(tree) || !strings.Contains(got.stdout, filepath.Base(tree)+" stays: "+why) {
			t.Errorf("%s must stay, named with «%s»:\n%s", filepath.Base(tree), why, got.stdout)
		}
	}
	for _, tree := range []string{wing} {
		if !exists(tree) || strings.Contains(got.stdout, filepath.Base(tree)) {
			t.Errorf("%s must stay unread and unnamed:\n%s", filepath.Base(tree), got.stdout)
		}
	}
}

func TestLandedApplySweepsATreeOfAnotherLane(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	gitT(t, w.repo, "remote", "add", "origin", "https://github.com/o/r.git")
	squashed := w.laneTree(t, "squashed")
	write(t, filepath.Join(squashed, "y.txt"), "the pr\n")
	gitT(t, squashed, "add", "y.txt")
	gitT(t, squashed, "commit", "-q", "-m", "the pr")
	merged := gitT(t, squashed, "rev-parse", "HEAD")
	// another lane's tree, long done: it sits at origin/main with nothing of its own
	other := filepath.Join(w.repo, ".claude/worktrees/other-lane")
	gitT(t, w.repo, "worktree", "add", "-q", "--detach", other, "origin/main")
	ageTree(t, other)
	server, _ := fakeGithub(t, map[string]string{repoPath + "/pulls/7": `{"merged":true,"head":{"ref":"codie/FRM-1-squashed","sha":"` + merged + `"}}`})
	keys := keysFixture(t, map[string]string{
		"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder",
		"keychain:x-token-linear-codie:x":  farFuture + ":tok-codie",
		"keychain:x-token-linear-clio:x":   farFuture + ":tok-clio",
	})

	got := runAs(t, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL, "X_LINEAR_URL=" + w.server.URL, "X_STATE=" + w.state, "X_FRAME_ROOT=" + w.repo, stubPackageManager(t)},
		"lane", "landed", "FRM-1", "--repo", w.repo, "--pr", "7", "--apply")

	if exists(squashed) || exists(other) {
		t.Errorf("the lane's tree gone: %v, another lane's clean tree gone: %v\n%s", !exists(squashed), !exists(other), got.stdout)
	}
}

// a squash merge whose branch github deleted leaves the tree's commits on no remote: only the merged pr github names vouches
func TestDecampSweepTakesASquashMergedTreeOnlyWhenItsPrIsMerged(t *testing.T) {
	t.Parallel()
	for _, isMerged := range []bool{true, false} {
		t.Run("merged pr "+strconv.FormatBool(isMerged), func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			w.withPackageManager(t, "exit 0")
			tip := w.sideBranch(t, "codie/FRM-1-old", "first line", "second line")
			w.squashOntoMain(t, "codie/FRM-1-old")
			gitT(t, w.seed, "push", "-q", "origin", "--delete", "codie/FRM-1-old")
			gitT(t, w.clone, "fetch", "-q", "--prune", "origin")
			if isMerged {
				w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"codie/FRM-1-old","sha":"` + tip + `"}}]`
			}
			tree := filepath.Join(w.clone, ".claude/worktrees/old")
			gitT(t, w.clone, "worktree", "add", "-q", tree, "codie/FRM-1-old")
			// what bytes' seed leaves: an env file with its values blanked, a folder copied from the main checkout (FRM-788)
			write(t, filepath.Join(w.clone, ".git/info/exclude"), ".env.local\n.runtime/\n")
			write(t, filepath.Join(w.clone, "app/.env.local"), "# prod\nKV_URL=\"redis://secret\"\nTOKEN=abc\n")
			write(t, filepath.Join(tree, "app/.env.local"), "# prod\nKV_URL=\nTOKEN=\nDROPPED_SINCE=\n")
			for _, at := range []string{w.clone, tree} {
				write(t, filepath.Join(at, "app/.runtime/dc-runtime.js"), "the canvas\n")
			}
			ageTree(t, tree)

			got := xIn(t, w.clone, w.env, "lane", "decamp", "--sweep", "--apply")

			if exists(tree) == isMerged || (!isMerged && !strings.Contains(got.stdout, "old stays: 2 commits on no remote")) {
				t.Fatalf("merged pr %v: tree kept %v, exit %d\n%s", isMerged, exists(tree), got.code, got.stdout)
			}
		})
	}
}

// a done tree under main's .claude/worktrees/, aged past the touch fence, in a repo whose origin/main is its head
func sweepWorld(t *testing.T) (main, tree string) {
	t.Helper()
	main = repo(t)
	write(t, filepath.Join(main, ".gitignore"), ".claude/\n.scratch/\n")
	gitT(t, main, "add", ".gitignore")
	gitT(t, main, "commit", "-q", "-m", "ignore")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
	tree = filepath.Join(main, ".claude/worktrees/done")
	gitT(t, main, "worktree", "add", "-q", "--detach", tree, "origin/main")
	ageTree(t, tree)
	return main, tree
}

// FRM-729 F: decamp's yes can come long after its plan; a tree written to in between is read again and stays
func TestSweepRemoveKeepsATreeWrittenToAfterThePlan(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, why string
		write     func(t *testing.T, tree string)
	}{
		{"a scratch file", "holds a file in .scratch/", func(t *testing.T, tree string) { write(t, filepath.Join(tree, ".scratch/plan.md"), "a plan\n") }},
		{"a detached commit", "1 commit on no remote", func(t *testing.T, tree string) {
			write(t, filepath.Join(tree, "work.txt"), "work\n")
			gitT(t, tree, "add", "work.txt")
			gitT(t, tree, "commit", "-q", "-m", "work")
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := sweepWorld(t)
			planned, _, err := sweepTrees(main)
			if err != nil || !slices.Contains(planned, tree) {
				t.Fatalf("the plan must pass the done tree: %v, %v", planned, err)
			}
			c.write(t, tree)

			removed, held, err := sweepRemove(main, planned)

			if !exists(tree) || len(removed) > 0 || len(held) != 1 || !strings.Contains(held[0].reason, c.why) {
				t.Errorf("the tree must stay, named «%s»: kept %v, removed %v, held %v, err %v", c.why, exists(tree), removed, held, err)
			}
		})
	}
}

// FRM-729 F: a session registry that does not read says nothing of who sits in a tree, so the tree stays
func TestDecampSweepKeepsTreesWhenTheSessionRegistryDoesNotRead(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, why string
		sessions  func(t *testing.T) string
	}{
		{"no registry known", "no session registry is known", func(t *testing.T) string { return "" }},
		{"a missing registry", "the session registry did not read", func(t *testing.T) string { return filepath.Join(t.TempDir(), "gone") }},
		{"a row that does not parse", "the session file 2.json did not read", func(t *testing.T) string {
			dir := t.TempDir()
			write(t, filepath.Join(dir, "2.json"), `{"pid":`)
			return dir
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := sweepWorld(t)

			got := xIn(t, main, []string{stubPackageManager(t), "X_SESSIONS=" + c.sessions(t)}, "lane", "decamp", "--sweep", "--apply")

			if !exists(tree) || !strings.Contains(got.stdout, "done stays: "+c.why) {
				t.Errorf("the tree must stay, named «%s»: kept %v, exit %d\n%s", c.why, exists(tree), got.code, got.stdout)
			}
		})
	}
}

// cc names each registry row <pid>.json; a row with no pid field is read by its file name
func TestDecampSweepReadsASessionRowsPidFromItsFileName(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	sleeper := exec.Command("git", "cat-file", "--batch")
	sleeper.Dir = tree
	stdin, err := sleeper.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := sleeper.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stdin.Close(); _ = sleeper.Wait() })
	sessions := t.TempDir()
	write(t, filepath.Join(sessions, strconv.Itoa(sleeper.Process.Pid)+".json"), `{"name":"⚡ 🔧 probe","sessionId":"s-live"}`)

	got := xIn(t, main, []string{stubPackageManager(t), "X_SESSIONS=" + sessions}, "lane", "decamp", "--sweep", "--apply")

	if !exists(tree) || !strings.Contains(got.stdout, "done stays: a live session sits in it: ⚡ 🔧 probe") {
		t.Errorf("the tree must stay, its session named: kept %v, exit %d\n%s", exists(tree), got.code, got.stdout)
	}
}
