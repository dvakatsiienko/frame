package main

import (
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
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

// onMain runs git in the main checkout and pushes what it left
func (w landWorld) onMain(t *testing.T, args ...string) string {
	t.Helper()
	gitT(t, w.main, args...)
	gitT(t, w.main, "push", "-q", "origin", "main")
	return gitT(t, w.main, "rev-parse", "HEAD")
}

// a lane's branch of two plain commits, landed
func (w landWorld) landsTwo(t *testing.T) (a, b string) {
	t.Helper()
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.tree, "b.txt", "b\n")
	w.lands(t)
	return gitT(t, w.tree, "rev-parse", "HEAD~1"), gitT(t, w.tree, "rev-parse", "HEAD")
}

// followsNext does what a refusal's `next` says before the landing, and gives the branch it goes on under
func (w landWorld) followsNext(t *testing.T, next string) string {
	t.Helper()
	line, _, _ := strings.Cut(next, ", then ")
	c := exec.Command("sh", "-c", line)
	c.Env = cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	return gitT(t, w.tree, "rev-parse", "--abbrev-ref", "HEAD")
}

func (w landWorld) branchStay() string {
	why, _ := newLaneReads(w.main).finishedBranchStay(asDima, landed, func(string) bool { return true }, originNow(w.main))
	return why
}

// undosOf names the undos that hold a landing, nil when it stands
func undosOf(repo, ref, branch string) []string {
	if back := landingTakenBack(repo, ref, branch); back != nil {
		return back.by
	}
	return nil
}

// each way git or x says a landing is gone, on origin's main or on this mac's alone: its tree and its branch stay, the landing refuses,
// and the way on it gives lands the whole again
func TestALandingIsTakenBackByEitherLine(t *testing.T) {
	t.Parallel()
	merged := func(w landWorld) { gitT(t, w.main, "merge", "-q", "--no-ff", "--no-edit", landed) }
	for name, c := range map[string]struct {
		lands, undoes func(w landWorld)
		isMacsAlone   bool
	}{
		"git's revert of its tip":         {undoes: func(w landWorld) { gitT(t, w.main, "revert", "--no-edit", landed) }},
		"git's revert of an older commit": {undoes: func(w landWorld) { gitT(t, w.main, "revert", "--no-edit", landed+"~1") }},
		"both by one commit, in own words": {undoes: func(w landWorld) {
			gitT(t, w.main, "revert", "-n", landed)
			gitT(t, w.main, "revert", "-n", landed+"~1")
			gitT(t, w.main, "commit", "-q", "-m", "both go\n\nThis reverts commit "+gitT(t, w.main, "rev-parse", landed)+".\nThis reverts commit "+gitT(t, w.main, "rev-parse", landed+"~1")+".")
		}},
		"this mac's main alone": {undoes: func(w landWorld) { gitT(t, w.main, "revert", "--no-edit", landed) }, isMacsAlone: true},
		"git's line as the subject": {undoes: func(w landWorld) {
			gitT(t, w.main, "revert", "-n", landed)
			gitT(t, w.main, "commit", "-q", "-m", "This reverts commit "+gitT(t, w.main, "rev-parse", landed)+".")
		}},
		"x's line, this mac alone": {isMacsAlone: true, undoes: func(w landWorld) {
			gitT(t, w.main, "revert", "--no-edit", gitT(t, w.main, "commit-tree", "-p", "main~2", "-m", landed+" at "+gitT(t, w.main, "rev-parse", "--short", "main")+", past "+gitT(t, w.main, "rev-parse", "--short", "main~2"), "main^{tree}"))
		}},
		"its merge reverted":    {lands: merged, undoes: func(w landWorld) { gitT(t, w.main, "revert", "--no-edit", "-m", "1", "HEAD") }},
		"a commit of its merge": {lands: merged, undoes: func(w landWorld) { gitT(t, w.main, "revert", "--no-edit", landed+"~1") }},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			w.commits(t, w.tree, "a.txt", "a\n")
			w.commits(t, w.tree, "b.txt", "b\n")
			if c.lands == nil {
				w.lands(t)
			} else {
				c.lands(w)
				gitT(t, w.main, "push", "-q", "origin", "main")
			}
			if stay := unmergedStay(w.tree, landed, w.main); stay != "" {
				t.Fatalf("it stands, and its tree stays: %s", stay)
			}
			c.undoes(w)
			by := gitT(t, w.main, "rev-parse", "HEAD")
			if !c.isMacsAlone {
				gitT(t, w.main, "push", "-q", "origin", "main")
			}
			if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, short(by)) {
				t.Errorf("its tree: %q", stay)
			}
			if stay := w.branchStay(); !strings.Contains(stay, short(by)) {
				t.Errorf("its branch: %q", stay)
			}
			got := w.land(t)
			if got.code != 1 || !strings.Contains(got.stdout, short(by)) || !strings.Contains(got.next, "git revert --no-edit "+short(by)) {
				t.Fatalf("exit %d: %s", got.code, got.stdout)
			}
			w.followsNext(t, got.next)
			if got = w.land(t, "--apply"); got.code != 0 || !exists(filepath.Join(w.main, "a.txt")) || !exists(filepath.Join(w.main, "b.txt")) {
				t.Errorf("exit %d, main lacks a piece: %s", got.code, got.stdout)
			}
			if by := undosOf(w.main, landed, landed); by != nil {
				t.Errorf("whole on main, still taken back by %v", by)
			}
		})
	}
}

// the last word counts, and origin's main has one of its own
func TestAnUndoUndoneInTurnTakesNothingBack(t *testing.T) {
	t.Parallel()
	for name, undo := range map[string]func(w landWorld, line string) string{
		"git's": func(w landWorld, _ string) string { return w.onMain(t, "revert", "--no-edit", landed) },
		"x's":   func(w landWorld, line string) string { return w.takesBack(t, line) },
	} {
		w := newLandWorld(t, `[]`)
		w.commits(t, w.tree, "a.txt", "a\n")
		first := undo(w, w.lands(t))
		gitT(t, w.main, "revert", "--no-edit", first)
		if by := undosOf(w.main, landed, landed); !slices.Equal(by, []string{first}) {
			t.Errorf("%s: given back on this mac alone: %v", name, by)
		}
		again := w.onMain(t, "rev-parse", "HEAD")
		if by := undosOf(w.main, landed, landed); by != nil {
			t.Errorf("%s: given back, still taken by %v", name, by)
		}
		last := w.onMain(t, "revert", "--no-edit", again)
		if by := undosOf(w.main, landed, landed); !slices.Equal(by, []string{last}) {
			t.Errorf("%s: undone a third time: %v, want %s", name, by, last)
		}
	}
}

// a branch that brings its work back lands, one that takes it away once more on its way does not
func TestABranchIsReadAsMainWillStandWithIt(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	by := w.takesBack(t, w.lands(t))
	gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main")
	for i, isBack := range []bool{true, false, true} {
		undone := "HEAD"
		if i == 0 {
			undone = by
		}
		gitT(t, w.tree, "revert", "--no-edit", undone)
		if back := landingTakenBack(w.main, landed, landed); (back == nil) != isBack {
			t.Errorf("revert %d on the branch: %+v", i+1, back)
		}
	}
	if unmergedStay(w.tree, landed, w.main) == "" {
		t.Error("main holds none of it yet, and its tree goes")
	}
}

// words, a merge, a peer's own commit undone: none of it is a landing taken back
func TestOnlyTheTwoLinesTakeALandingBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.main, "peers.txt", "a peer's\n")
	peer := w.onMain(t, "rev-parse", "HEAD")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	// the lane takes back a commit of its own on its way
	w.commits(t, w.tree, "gone.txt", "gone\n")
	gitT(t, w.tree, "revert", "--no-edit", "HEAD")
	a, b := w.landsTwo(t)
	for name, says := range map[string]func(){
		"names its sha": func() {
			gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", "a better a, on top of "+a[:8]+"\n\nreverts nothing of "+a)
		},
		"quotes its subject": func() {
			gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", `Revert "`+gitT(t, w.main, "log", "-1", "--format=%s", a)+`"`)
		},
		"titled revert": func() {
			gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", "🐞 chat: revert the pass ("+a[:8]+") off main")
		},
		"git's line inside another": func() {
			gitT(t, w.main, "commit", "-q", "--allow-empty", "-m", "docs\n\ngit says: This reverts commit "+a+".")
		},
		"merges it": func() {
			gitT(t, w.main, "merge", "-q", "--no-ff", "-m", "back out "+b[:8], gitT(t, w.main, "commit-tree", "-p", b, "-m", "side", "HEAD^{tree}"))
		},
		"a peer's commit undone": func() { gitT(t, w.main, "revert", "--no-edit", peer) },
	} {
		says()
		gitT(t, w.main, "push", "-q", "origin", "main")
		if by := undosOf(w.main, landed, landed); by != nil {
			t.Errorf("%s: taken back by %v", name, by)
		}
		if stay := unmergedStay(w.tree, landed, w.main); stay != "" {
			t.Errorf("%s: its tree stays, %s", name, stay)
		}
	}
	gitT(t, w.main, "branch", "codie/FRM-2-y", b)
	w.onMain(t, "revert", "--no-edit", b)
	if by := undosOf(w.main, w.old, ""); by != nil {
		t.Errorf("what main held before it: %v", by)
	}
}

// main lacks one commit of it: no word about its landing lets it go
func TestACommitMainLacksHoldsItsBranch(t *testing.T) {
	t.Parallel()
	for name, undo := range map[string]func(w landWorld, line string){
		"landed":                    func(landWorld, string) {},
		"taken back":                func(w landWorld, line string) { w.takesBack(t, line) },
		"taken back and given back": func(w landWorld, line string) { w.onMain(t, "revert", "--no-edit", w.takesBack(t, line)) },
	} {
		w := newLandWorld(t, `[]`)
		undo(w, w.lands(t))
		w.commits(t, w.tree, "more.txt", "more\n")
		if unmergedStay(w.tree, landed, w.main) == "" || w.branchStay() == "" {
			t.Errorf("%s: a commit main lacks goes with it", name)
		}
	}
}

// the branch changed after its undo: x's line knows it by its name, and one that holds none of what went lands under another
func TestAnUndoneBranchStaysHoweverItMoved(t *testing.T) {
	t.Parallel()
	for name, moved := range map[string]func(w landWorld){
		"amended": func(w landWorld) {
			write(t, filepath.Join(w.tree, "a.txt"), "a, better\n")
			gitT(t, w.tree, "commit", "-q", "-a", "--amend", "--no-edit")
		},
		"at main's tip":  func(w landWorld) { gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main") },
		"one commit on":  func(w landWorld) { w.commits(t, w.tree, "fix.txt", "a fix\n") },
		"at an old main": func(w landWorld) { gitT(t, w.tree, "reset", "-q", "--hard", w.old) },
	} {
		for line, undo := range map[string]func(w landWorld, line string) string{
			"git's": func(w landWorld, _ string) string { return w.onMain(t, "revert", "--no-edit", landed) },
			"x's":   func(w landWorld, line string) string { return w.takesBack(t, line) },
		} {
			w := newLandWorld(t, `[]`)
			gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
			w.commits(t, w.tree, "a.txt", "a\n")
			by := undo(w, w.lands(t))
			moved(w)
			if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, short(by)) {
				t.Errorf("%s, %s line, its tree: %q", name, line, stay)
			}
			if stay := w.branchStay(); !strings.Contains(stay, short(by)) {
				t.Errorf("%s, %s line, its branch: %q", name, line, stay)
			}
			if name != "amended" {
				continue
			}
			if w.branch = w.followsNext(t, w.land(t).next); w.branch != landed+"-2" {
				t.Errorf("it goes on as %s", w.branch)
			}
			w.followsNext(t, w.land(t, "--apply").next)
			if got := w.land(t, "--apply"); got.code != 0 || read(t, filepath.Join(w.main, "a.txt")) != "a, better\n" {
				t.Errorf("%s line, amended: exit %d: %s", line, got.code, got.stdout)
			}
		}
	}
}

// the picked twin of a commit goes: git cherry still finds the patch in main's history
func TestAPickedTwinTakenBackIsNotCarried(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.main, "peers.txt", "a peer's\n")
	w.onMain(t, "cherry-pick", landed)
	if !mainCarries(w.main, landed)(landed) {
		t.Fatal("picked, it is carried")
	}
	w.onMain(t, "revert", "--no-edit", "HEAD")
	if mainCarries(w.main, landed)(landed) {
		t.Error("its twin went, and it reads as carried")
	}
}

// git's revert repeats the ticket's id with the subject, so it reads as the ticket's own commit; a revert the verified tip holds was read
func TestTheLandedCheckSeesARevertOfAnyOfItsCommits(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "a.txt", "a\n")
	a := gitT(t, w.tree, "rev-parse", "HEAD")
	w.commits(t, w.tree, "b.txt", "b\n")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "🔧 x: b (FRM-1)")
	w.lands(t)
	var issue landedRead
	issue.Comments.Nodes = []landedComment{{Body: "verified: " + gitT(t, w.tree, "rev-parse", "HEAD")}}
	asks := func(when, by string) {
		t.Helper()
		_, based := quickMerged(w.main, "FRM-1", w.old, issue)
		bare, err := mergedLine(w.main, &landedPlan{id: "FRM-1"}, landedRead{})
		if err != nil {
			t.Fatal(err)
		}
		for name, line := range map[string]landedLine{"with a base": based, "with none": bare.line} {
			if line.ok != (by == "") || !strings.Contains(line.detail, short(by)) {
				t.Errorf("%s, %s: %+v", when, name, line)
			}
		}
	}
	asks("landed", "")
	by := w.onMain(t, "revert", "--no-edit", "HEAD")
	asks("its own commit reverted", by)
	w.onMain(t, "revert", "--no-edit", by)
	asks("given back", "")
	by = w.onMain(t, "revert", "--no-edit", a)
	asks("one that came in with it reverted", by)
	// main is right as it is, by the closing line's own words
	issue.Comments.Nodes[0].Body = "verified: " + by
	if bare, _ := mergedLine(w.main, &landedPlan{id: "FRM-1"}, issue); !bare.line.ok {
		t.Errorf("said so: %+v", bare.line)
	}
}

// a git that does not answer is no «landed»
func TestAGitThatFailsHoldsTheLanding(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.lands(t)
	gitT(t, w.main, "update-ref", "-d", "refs/remotes/origin/main")
	if back := landingTakenBack(w.main, landed, landed); back == nil || len(back.by) != 0 {
		t.Errorf("%+v", back)
	}
}

// with no tree to work in, the way on makes one
func TestARefusalWithNoTreeMakesOne(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.takesBack(t, w.lands(t))
	gitT(t, w.main, "worktree", "remove", "--force", w.tree)
	got := xIn(t, w.main, w.env, "lane", "land-on-main", landed)
	line, _, _ := strings.Cut(got.next, ", then ")
	c := exec.Command("sh", "-c", line)
	c.Env = cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	if back := landingTakenBack(w.main, landed, landed); back != nil {
		t.Errorf("the reverts stand: %v", back.by)
	}
}

// a peer's commit that waited on this mac came in with the branch: the by-hand list leaves it out
func TestTheByHandListNamesTheBranchsOwnCommits(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "shared.txt", "the lane's\n")
	own := gitT(t, w.tree, "rev-parse", "HEAD")
	w.commits(t, w.main, "peers.txt", "a peer's\n")
	peer := gitT(t, w.main, "rev-parse", "HEAD")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	l := &branchLanding{home: w.main, Branch: landed, Sha: gitT(t, w.tree, "rev-parse", "HEAD"), Main: peer}
	gitT(t, w.main, "merge", "-q", "--ff-only", l.Sha)
	// somebody landed over the same file since
	w.commits(t, w.main, "shared.txt", "a third's\n")
	undo := l.undoByHand(l.pieces())
	if !strings.Contains(undo, short(own)) || strings.Contains(undo, short(peer)) {
		t.Errorf("own %s, the peer's %s: %s", short(own), short(peer), undo)
	}
}

// the list x prints when no one line undoes a landing, followed to the letter; the branch's tip is a merge then
func TestTheByHandListFollowedTakesTheLandingBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "commit", "-q", "--allow-empty", "-m", "a turn of its own")
	w.commits(t, w.tree, "own.txt", "own\n")
	w.commits(t, w.main, "peers.txt", "a peer's\n")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	l := &branchLanding{home: w.main, Branch: landed, Sha: gitT(t, w.tree, "rev-parse", "HEAD")}
	base := gitT(t, w.main, "rev-parse", "main")
	gitT(t, w.main, "merge", "-q", "--ff-only", l.Sha)
	l.Main = base
	list := strings.Fields(strings.TrimPrefix(l.undoByHand(l.pieces()), undoneByHand))
	gitT(t, w.main, append([]string{"revert", "--no-edit"}, list[:1]...)...)
	w.onMain(t, "rev-parse", "HEAD")
	got := w.land(t, "--apply")
	if got.code != 1 || strings.Contains(got.stdout, landedAlready) {
		t.Fatalf("%v: exit %d %s", list, got.code, got.stdout)
	}
	w.followsNext(t, got.next)
	if got = w.land(t, "--apply"); got.code != 0 || !exists(filepath.Join(w.main, "own.txt")) {
		t.Errorf("exit %d: %s", got.code, got.stdout)
	}
}

// main was rebased onto a peer's push after the undo: the line names a sha no main holds any more, the work stands under another name
func TestAnUndoThatARebaseMovedStillCounts(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.tree, "b.txt", "b\n")
	gitT(t, w.main, "merge", "-q", "--ff-only", landed)
	gitT(t, w.main, "revert", "--no-edit", landed+"~1")
	w.rivalPushes(t, "rival.txt", "a rival's\n")
	gitT(t, w.main, "pull", "-q", "--rebase", "origin", "main")
	by := w.onMain(t, "rev-parse", "HEAD")
	if exists(filepath.Join(w.main, "a.txt")) || !exists(filepath.Join(w.main, "b.txt")) {
		t.Fatal("the undo did not come along")
	}
	if mainCarries(w.main, landed)(landed) || w.branchStay() == "" {
		t.Error("main lacks a commit of it, and it reads as carried")
	}
	w.onMain(t, "revert", "--no-edit", by)
	if !mainCarries(w.main, landed)(landed) {
		t.Error("given back, and it reads as gone")
	}
}

// undone, landed again and undone once more: the last undo alone is named, and reverting it brings the work back
func TestALandingUndoneAgainNamesTheLastUndo(t *testing.T) {
	t.Parallel()
	for name, undo := range map[string]func(w landWorld, line string) string{
		"git's": func(w landWorld, _ string) string { return w.onMain(t, "revert", "--no-edit", "HEAD") },
		"x's":   func(w landWorld, line string) string { return w.takesBack(t, line) },
	} {
		w := newLandWorld(t, `[]`)
		gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
		w.commits(t, w.tree, "a.txt", "a\n")
		gitT(t, w.tree, "commit", "-q", "--amend", "-m", "🔧 x: a (FRM-1)")
		first := undo(w, w.lands(t))
		gitT(t, w.tree, "merge", "-q", "--ff-only", "main")
		gitT(t, w.tree, "revert", "--no-edit", first)
		again := w.lands(t)
		var issue landedRead
		issue.Comments.Nodes = []landedComment{{Body: "verified: " + gitT(t, w.tree, "rev-parse", "HEAD")}}
		last := undo(w, again)
		if by := undosOf(w.main, landed, landed); !slices.Equal(by, []string{last}) {
			t.Errorf("%s: taken back by %v, want %s alone", name, by, last)
		}
		if bare, err := mergedLine(w.main, &landedPlan{id: "FRM-1"}, issue); err != nil || bare.line.ok || !strings.Contains(bare.line.detail, short(last)) {
			t.Errorf("%s: the landed check: %v %+v", name, err, bare.line)
		}
		w.followsNext(t, w.land(t).next)
		if got := w.land(t, "--apply"); got.code != 0 || !exists(filepath.Join(w.main, "a.txt")) {
			t.Errorf("%s: exit %d: %s", name, got.code, got.stdout)
		}
	}
}

// one undo is out, a second stands on this mac's main alone; and an undo origin has given back holds nothing here
func TestTheTwoMainsAreReadTogether(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	a, b := w.landsTwo(t)
	w.onMain(t, "revert", "--no-edit", b)
	gitT(t, w.main, "revert", "--no-edit", a)
	w.followsNext(t, w.land(t).next)
	if back := landingTakenBack(w.main, landed, landed); back != nil {
		t.Errorf("the way on brought not the whole back: %v", back.by)
	}

	w = newLandWorld(t, `[]`)
	first := w.takesBack(t, w.lands(t))
	w.onMain(t, "revert", "--no-edit", first)
	gitT(t, w.main, "reset", "-q", "--hard", first)
	w.commits(t, w.main, "waits.txt", "waits\n")
	if by := undosOf(w.main, landed, landed); by != nil {
		t.Errorf("origin holds it again: %v", by)
	}
}

// a landed lane goes on: a commit of its own it reverts there is no word of main's
func TestARevertOnTheBranchAloneTakesNothingBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	a, _ := w.landsTwo(t)
	gitT(t, w.tree, "revert", "--no-edit", a)

	if by := undosOf(w.main, landed, landed); by != nil {
		t.Errorf("taken back by %v", by)
	}
}

// main's log of steps is gone and the branch was reworded: only the name in x's line still ties them
func TestXsLineKnowsTheBranchByNameWithNoReflog(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	by := w.takesBack(t, w.lands(t))
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "said better")
	gitT(t, w.main, "reflog", "expire", "--expire=all", "--all")

	if got := undosOf(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}
