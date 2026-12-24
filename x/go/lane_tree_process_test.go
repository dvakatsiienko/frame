package main

import (
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// FRM-785 A9: a dev server or a test run would lose its folder with the tree
func TestATreeWithAProcessInItStays(t *testing.T) {
	t.Parallel()
	const works = "a process works in it: sleep (pid "
	t.Run("decamp by its path", func(t *testing.T) {
		t.Parallel()
		w := newMergeWorld(t, "script/foo.ts")
		w.withPackageManager(t, "exit 0")
		tree := w.laneTree(t)
		processIn(t, tree)

		got := xIn(t, w.clone, w.env, "lane", "decamp", tree, "--apply")

		if got.code == 0 || !exists(tree) || strings.Count(got.stdout, works) != 1 {
			t.Errorf("exit %d, tree %v: want it kept, its process named once\n%s", got.code, exists(tree), got.stdout)
		}
	})
	t.Run("merge-auto", func(t *testing.T) {
		t.Parallel()
		w := newMergeWorld(t, "script/foo.ts")
		w.withPackageManager(t, "exit 0")
		tree := w.laneTree(t)
		processIn(t, tree)

		got := w.run(t, "7", "--apply")

		if got.code != 0 || !exists(tree) || !strings.Contains(got.stdout, works) {
			t.Errorf("exit %d, tree %v: want the merge done and the tree kept\n%s", got.code, exists(tree), got.stdout)
		}
	})
	t.Run("the caller's own shell aside", func(t *testing.T) {
		t.Parallel()
		w := newMergeWorld(t, "script/foo.ts")
		w.withPackageManager(t, "exit 0")
		tree := w.laneTree(t)

		// two shells stand in the tree, a script and the one that ran it; each echo keeps its shell from handing its process over
		c := exec.Command("sh", "-c", "sh -c '"+xbin+" lane decamp "+tree+" --apply; echo done'; echo out")
		c.Dir = tree
		c.Env = append(append(cleanEnv(), "X_TEST=1"), w.env...)
		out, _ := c.CombinedOutput()

		if exists(tree) || !strings.Contains(string(out), "done") {
			t.Errorf("tree %v: want it gone\n%s", exists(tree), out)
		}
	})
}

// FRM-785 A9 and A13: what was taken up since the plan stays as a chore, and the landing goes on to its end
func TestALandingGoesOnPastATreeOrBranchTakenUpSinceItsPlan(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	one, two := filepath.Join(w.clone, ".claude/worktrees/one"), filepath.Join(w.clone, ".claude/worktrees/two")
	// this script runs as the first tree is gone, ahead of the second
	w.withPackageManager(t, "cd "+w.clone+"; echo kept > readme.txt && git stash store -m 'On codie/x: mine' $(git stash create) && git checkout -q -- readme.txt; [ -d "+two+" ] && cd "+two+" && { sleep 20 >/dev/null 2>&1 & }; true")
	gitT(t, w.clone, "fetch", "-q", "origin", "codie/x:codie/x")
	gitT(t, w.clone, "worktree", "add", "-q", one, "-b", "codie/FRM-1-one", "origin/main")
	gitT(t, w.clone, "worktree", "add", "-q", two, "-b", "codie/FRM-1-two", "origin/main")

	got := w.landedAfterMerge(t, "--apply")

	if exists(one) || !exists(two) || !strings.Contains(got.stdout, "a process works in it: sleep") {
		t.Errorf("exit %d, one %v, two %v: want the first gone, the second kept and named\n%s", got.code, exists(one), exists(two), got.stdout)
	}
	if !w.onClone(t, "codie/x") || !strings.Contains(got.stdout, "codie/x stands: a stash names its branch") {
		t.Errorf("exit %d, branch %v: want the lane's own branch kept for its stash\n%s", got.code, w.onClone(t, "codie/x"), got.stdout)
	}
}
