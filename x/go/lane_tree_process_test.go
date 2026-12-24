package main

import (
	"os/exec"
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

		// the shell stands in the tree; the echo keeps it from handing its process over to x
		c := exec.Command("sh", "-c", xbin+" lane decamp "+tree+" --apply; echo done")
		c.Dir = tree
		c.Env = append(cleanEnv(), w.env...)
		out, _ := c.CombinedOutput()

		if exists(tree) || !strings.Contains(string(out), "done") {
			t.Errorf("tree %v: want it gone\n%s", exists(tree), out)
		}
	})
}
