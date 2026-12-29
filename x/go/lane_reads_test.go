package main

import (
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func pathsOf(trees []laneTree) (paths []string) {
	for _, tree := range trees {
		paths = append(paths, tree.path)
	}
	return paths
}

// beside TestDecampSweepTakesOnlyFinishedTreesAndNamesWhyEachOtherStays, which plants no session or process in the test's own reads
func TestALandingsPlanLeavesATreeSomebodySitsIn(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	at := resolved(tree)
	none := func(worktreeEntry) bool { return false }
	for _, c := range []struct {
		name  string
		plant func(reads *laneReads)
		goes  bool
	}{
		{"nobody", func(*laneReads) {}, true},
		{"a process", func(reads *laneReads) {
			reads.sitting = func() sittingRead { return sittingRead{rows: []sittingRow{{7, "node", at}}} }
			reads.sessions = func() sessionsRead { return sessionsRead{} }
		}, false},
		{"the processes unread", func(reads *laneReads) {
			reads.sitting = func() sittingRead { return sittingRead{unread: true} }
			reads.sessions = func() sessionsRead { return sessionsRead{} }
		}, false},
		{"a session", func(reads *laneReads) {
			reads.sessions = func() sessionsRead { return sessionsRead{rows: []sessionRow{{"codie (pid 7)", []string{"/", at}}}} }
		}, false},
		{"a session unread", func(reads *laneReads) {
			reads.sessions = func() sessionsRead { return sessionsRead{unread: "the session file 2.json did not read"} }
		}, false},
		{"two reasons, one of them work main lacks", func(reads *laneReads) {
			write(t, filepath.Join(tree, "more.txt"), "more\n")
			gitT(t, tree, "add", "more.txt")
			gitT(t, tree, "commit", "-q", "-m", "more")
			reads.sessions = func() sessionsRead { return sessionsRead{rows: []sessionRow{{"codie (pid 7)", []string{"/", at}}}} }
		}, false},
		{"that work alone", func(*laneReads) {
			// a ref holds the commit, and the tree is past every fence: main alone lacks it
			gitT(t, tree, "branch", "kept")
			workedInAt(t, tree, time.Now().Add(-72*time.Hour))
		}, false},
	} {
		reads := newLaneReads(main)
		c.plant(reads)
		if done, err := reads.doneTrees(none); err != nil || slices.Contains(pathsOf(done), tree) != c.goes {
			t.Errorf("%s: goes %v, want %v, err %v", c.name, pathsOf(done), c.goes, err)
		}
	}
}

// extends TestTakeSweepKeepsATreeWrittenToAfterThePlan: what the plan read once, the stashes, is read anew before the delete
func TestTakeSweepReadsNothingFromThePlan(t *testing.T) {
	t.Parallel()
	main, _ := sweepWorld(t)
	tree := filepath.Join(main, ".claude/worktrees/lane")
	gitT(t, main, "worktree", "add", "-q", tree, "-b", "codie/lane")
	write(t, filepath.Join(tree, "work.txt"), "work\n")
	gitT(t, tree, "add", "work.txt")
	gitT(t, tree, "commit", "-q", "-m", "work")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "codie/lane")
	workedInAt(t, tree, time.Now().Add(-3*time.Hour))
	planned, err := newLaneReads(main).doneTrees(func(e worktreeEntry) bool { return e.branch != "codie/lane" })
	if err != nil || len(planned) != 1 {
		t.Fatalf("the plan must take the lane's tree: %v, %v", planned, err)
	}
	write(t, filepath.Join(main, ".gitignore"), "kept\n")
	gitT(t, main, "stash", "store", "-m", "On codie/lane: mine", gitT(t, main, "stash", "create"))

	taken, err := takeSweep(main, sweepRows{trees: planned}, false)

	if !exists(tree) || len(taken.trees) != 1 || !strings.Contains(taken.trees[0].reason, "a stash names its branch") {
		t.Errorf("a stash made since the plan keeps the tree: there %v, %+v, %v", exists(tree), taken, err)
	}
}

// beside TestTakeSweepKeepsABranchPushedToAfterThePlan: the lease sees no tree, and update-ref would leave its session on a branch that is gone
func TestABranchATreeTookSinceTheReadStays(t *testing.T) {
	t.Parallel()
	main, _ := finishedBranches(t)
	_, tips := newLaneReads(main).finishedBranchStay(asDima, "codie/a", nil, originNow(main))
	gitT(t, main, "worktree", "add", "-q", filepath.Join(main, ".claude/worktrees/lane"), "codie/a")

	note, gone := branchDrop(main, "codie/a", tips)

	if gone || !strings.Contains(note, "a tree holds it") || !branchStands(main, "codie/a", originNow(main)) {
		t.Errorf("gone %v: %s", gone, note)
	}
}

// a read of main's undos that git answered in part, kept by the plan, is asked again before a delete
func TestADeleteReadsMainsUndosAnew(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.lands(t)
	by := w.onMain(t, "revert", "--no-edit", landed)
	at := gitSha(w.main, "origin/main")
	undosRead.Store(w.main+" "+at, []mainUndo(nil))

	if stay := w.branchStay(); !strings.Contains(stay, short(by)) {
		t.Errorf("main took its landing back by %s, and the delete reads what the plan remembered: %q", short(by), stay)
	}
}
