package main

import (
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// takesBack pastes a printed undo, all but its push, and gives the revert main stands at
func (w landWorld) takesBack(t *testing.T, undo string) string {
	t.Helper()
	line, _, _ := strings.Cut(undo, " && x lane push")
	c := exec.Command("sh", "-c", line)
	c.Env = cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	gitT(t, w.main, "push", "-q", "origin", "main")
	return gitT(t, w.main, "rev-parse", "HEAD")
}

// lands moves main to the branch as a landing does, in this process, and gives the undo it prints
func (w landWorld) lands(t *testing.T) string {
	t.Helper()
	l := &branchLanding{home: w.main, Branch: landed, Sha: gitT(t, w.tree, "rev-parse", "HEAD"), Main: gitT(t, w.main, "rev-parse", "main")}
	c := exec.Command("git", "-C", w.main, "merge", "-q", "--ff-only", l.Sha)
	c.Env = append(cleanEnv(), "GIT_REFLOG_ACTION="+l.reflogAction())
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	undo := l.undo()
	gitT(t, w.main, "push", "-q", "origin", "main")
	return undo
}

// aMinuteLater runs git after all that happened: a reflog counts whole seconds
func aMinuteLater(t *testing.T, dir string, args ...string) {
	t.Helper()
	c := exec.Command("git", append([]string{"-C", dir}, args...)...)
	c.Env = append(cleanEnv(), "GIT_COMMITTER_DATE="+time.Now().Add(time.Minute).Format(time.RFC3339))
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
}

// takenBackBy names the commits that raise the doubt on a landing, nil when it stands
func takenBackBy(repo, ref, branch string) []string {
	if doubt := doubtOf(repo, ref, branch); doubt != nil {
		return doubt.by
	}
	return nil
}

// stillTakenBackBy asks it of a branch that is to land its rest
func stillTakenBackBy(repo, ref, branch string) []string {
	if doubt := doubtOnceLanded(repo, ref, branch, true); doubt != nil {
		return doubt.by
	}
	return nil
}

func (w landWorld) branchStay() string {
	why, _ := finishedBranchStay(asDima, w.main, landed, func(string) bool { return true }, originNow(w.main))
	return why
}

// the branch went on after its undo: no landing brings main less than the branch says it holds
func TestAnUndoneBranchThatWentOnLandsWhole(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	by := w.takesBack(t, w.lands(t))
	w.commits(t, w.tree, "fix.txt", "a fix\n")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "origin/main")

	got := w.land(t, "--apply")
	if got.code != 1 || !strings.Contains(got.stdout, short(by)) || !strings.Contains(got.stdout, "git switch -c "+landed+"-2") || originHolds(t, w.origin, "main") != by {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
	line, _, _ := strings.Cut(got.next, ", then ")
	c := exec.Command("sh", "-c", line)
	c.Env = cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	if got = w.land(t, "--apply"); got.code != 0 || !exists(filepath.Join(w.main, "one.txt")) || !exists(filepath.Join(w.main, "fix.txt")) {
		t.Errorf("exit %d, main lacks a piece: %s", got.code, got.stdout)
	}
	if by := takenBackBy(w.main, landed, landed); by != nil {
		t.Errorf("landed whole, still taken back by %v", by)
	}
}

func TestATwoPieceLandingComesBackByBothReverts(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	// a first try whose push failed, a peer's commit, then the rest
	l := &branchLanding{Branch: landed}
	c := exec.Command("git", "-C", w.main, "merge", "-q", "--ff-only", w.tip)
	c.Env = append(cleanEnv(), "GIT_REFLOG_ACTION="+l.reflogAction())
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	w.peerCommits(t)
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	w.commits(t, w.tree, "third.txt", "third\n")
	last := w.takesBack(t, w.lands(t))
	first := gitT(t, w.main, "rev-parse", "HEAD~1")

	by := stillTakenBackBy(w.main, landed, landed)
	if !slices.Equal(by, []string{last, first}) {
		t.Fatalf("taken back by %v, want %s and %s", by, last, first)
	}
	gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main")
	gitT(t, w.tree, "revert", "--no-edit", last)
	if by = stillTakenBackBy(w.main, landed, landed); !slices.Equal(by, []string{first}) {
		t.Errorf("one reverted: %v, want %s", by, first)
	}
	gitT(t, w.tree, "revert", "--no-edit", first)
	if by = stillTakenBackBy(w.main, landed, landed); by != nil || !exists(filepath.Join(w.tree, "one.txt")) || !exists(filepath.Join(w.tree, "third.txt")) {
		t.Errorf("both reverted: %v", by)
	}
	if by = takenBackBy(w.main, landed, landed); len(by) != 2 {
		t.Errorf("main holds none of it yet: %v", by)
	}

	// back on main, then somebody reverts the two that brought it back, the older one first
	w.commits(t, w.tree, "more.txt", "more\n")
	w.lands(t)
	gitT(t, w.main, "revert", "--no-edit", "HEAD~2")
	older := gitT(t, w.main, "rev-parse", "HEAD")
	gitT(t, w.main, "revert", "--no-edit", "HEAD~2")
	gitT(t, w.main, "push", "-q", "origin", "main")
	if by = takenBackBy(w.main, landed, landed); !slices.Equal(by, []string{gitT(t, w.main, "rev-parse", "HEAD"), older}) {
		t.Errorf("the newest first: %v", by)
	}
}

// an undo whose push did not go out, and the main it stands on merged into the branch as the landing asks
func TestAnUndoOnThisMacsMainAloneCounts(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	undo := w.lands(t)
	back := w.cutOff(t)
	line, _, _ := strings.Cut(undo, " && x lane push")
	c := exec.Command("sh", "-c", line)
	c.Env = cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	back()
	by := gitT(t, w.main, "rev-parse", "main")
	if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, short(by)) {
		t.Errorf("its tree: %q", stay)
	}
	w.commits(t, w.tree, "fix.txt", "a fix\n")
	for range 2 {
		got := w.land(t)
		if got.code != 1 || !strings.Contains(got.next, "git merge main && git revert --no-edit "+short(by)) {
			t.Errorf("exit %d: %s", got.code, got.stdout)
		}
		gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	}
}

// what main holds by another way reads as carried, whoever's landing was undone since
func TestAnUndoLeavesAnotherBranchCarried(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.main, "branch", "codie/FRM-2-y")
	pick := filepath.Join(w.main, ".claude/worktrees/pick")
	gitT(t, w.main, "worktree", "add", "-q", pick, "codie/FRM-2-y")
	w.commits(t, pick, "pick.txt", "picked\n")
	w.peerCommits(t)
	gitT(t, w.main, "cherry-pick", "codie/FRM-2-y")
	w.commits(t, w.main, "pick.txt", "picked, then changed\n")
	gitT(t, w.main, "push", "-q", "origin", "main")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	w.takesBack(t, w.lands(t))
	if stay := unmergedStay(pick, "codie/FRM-2-y", w.main); stay != "" {
		t.Error(stay)
	}
}

func TestALandingUndoneTwiceIsNotLanded(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	first := w.takesBack(t, w.lands(t))
	gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main")
	gitT(t, w.tree, "revert", "--no-edit", first)
	second := w.takesBack(t, w.lands(t))
	for _, sha := range []string{w.tip, landed} {
		if by := takenBackBy(w.main, sha, ""); !slices.Equal(by, []string{second}) {
			t.Errorf("%s: taken back by %v, want %s alone", sha, by, second)
		}
	}
	gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main")
	gitT(t, w.tree, "revert", "--no-edit", second)
	// and that one taken away again, on the branch alone
	gitT(t, w.tree, "revert", "--no-edit", "HEAD")
	if by := stillTakenBackBy(w.main, landed, landed); by == nil {
		t.Error("its own last commit reverts the work again, and nothing says so")
	}
	gitT(t, w.tree, "revert", "--no-edit", "HEAD")
	w.lands(t)
	if by := takenBackBy(w.main, w.tip, landed); by != nil || !exists(filepath.Join(w.main, "one.txt")) {
		t.Errorf("back on main: %v", by)
	}
}

func TestAnUndoneBranchStaysHoweverItMoved(t *testing.T) {
	t.Parallel()
	for name, moved := range map[string]func(w landWorld){
		"only reworded":  func(w landWorld) { gitT(t, w.tree, "commit", "-q", "--amend", "-m", "better said") },
		"at main's tip":  func(w landWorld) { gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main") },
		"one commit on":  func(w landWorld) { w.commits(t, w.tree, "fix.txt", "a fix\n") },
		"at an old main": func(w landWorld) { gitT(t, w.tree, "reset", "-q", "--hard", w.old) },
	} {
		w := newLandWorld(t, `[]`)
		// one commit and no merge, which git cherry reads
		gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
		w.commits(t, w.tree, "one.txt", "one\n")
		by := w.takesBack(t, w.lands(t))
		moved(w)
		if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, short(by)) {
			t.Errorf("%s, its tree: %q", name, stay)
		}
		if stay := w.branchStay(); !strings.Contains(stay, short(by)) {
			t.Errorf("%s, its branch: %q", name, stay)
		}
		if name == "only reworded" && mainCarries(w.main, "")(landed) {
			t.Error("reworded, with no name to go by, it reads as carried")
		}
	}
}

// a branch that only stands where main stood lost nothing by the revert of that commit
func TestARevertOfMainsOwnCommitTakesNoBranchBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "own.txt", "own\n")
	tip := gitT(t, w.tree, "rev-parse", "HEAD")
	gitT(t, w.main, "merge", "-q", "--ff-only", tip)
	gitT(t, w.main, "revert", "--no-edit", tip)
	gitT(t, w.main, "push", "-q", "origin", "main")
	pick := filepath.Join(w.main, ".claude/worktrees/next")
	gitT(t, w.main, "worktree", "add", "-q", "-b", "codie/FRM-2-y", pick, tip)
	w.commits(t, pick, "next.txt", "next\n")
	if by := takenBackBy(w.main, "codie/FRM-2-y", "codie/FRM-2-y"); by != nil {
		t.Errorf("a branch cut there, with work of its own: %v", by)
	}
	if by := takenBackBy(w.main, tip, landed); len(by) != 1 {
		t.Errorf("the branch that made it: %v", by)
	}
	var issue landedRead
	issue.Comments.Nodes = []landedComment{{Body: "verified: " + tip}}
	if commits, line := quickMerged(w.main, "FRM-1", w.old, issue); len(commits) != 0 || line.ok {
		t.Errorf("the lane whose verified tip it is: %v %+v", commits, line)
	}
}

// the undo pasted on the branch by hand is the branch's next work: main took nothing back
func TestAnUndoOnTheBranchAloneHoldsNoLanding(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	_, line, _ := strings.Cut(w.lands(t), " && ")
	line, _, _ = strings.Cut(line, " && x lane push")
	c := exec.Command("sh", "-c", line)
	c.Dir, c.Env = w.tree, cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	if by := stillTakenBackBy(w.main, landed, landed); by != nil {
		t.Errorf("main took nothing back: %v", by)
	}
}

// one run sweeps, fetches and lands: a reflog is read again once it grew, by a step back to a commit it had been at too
func TestAMainsReflogIsReadOnceUntilItGrows(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	first, _ := reflogOf(w.main, localMain)
	again, _ := reflogOf(w.main, localMain)
	if len(first) == 0 || &first[0] != &again[0] {
		t.Fatalf("read twice: %d and %d steps", len(first), len(again))
	}
	at := gitT(t, w.main, "rev-parse", "main")
	w.lands(t)
	gitT(t, w.main, "reset", "-q", "--hard", at)
	if grown, _ := reflogOf(w.main, localMain); len(grown) != len(first)+2 {
		t.Errorf("%d steps, %d before the landing and the reset", len(grown), len(first))
	}
}
