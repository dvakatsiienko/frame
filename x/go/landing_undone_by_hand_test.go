package main

import (
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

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

func (w landWorld) commitsAs(t *testing.T, message string) string {
	t.Helper()
	return w.onMain(t, "commit", "-q", "--amend", "-m", message)
}

// each way a person takes a landing back: the branch is refused by the revert's name, its tree and branch stay, and x's `next` lands it whole
func TestALandingRevertedByHandIsNotLanded(t *testing.T) {
	t.Parallel()
	for name, undo := range map[string]func(w landWorld, a, b string) []string{
		"both commits": func(w landWorld, a, b string) []string {
			first := w.onMain(t, "revert", "--no-edit", b)
			return []string{w.onMain(t, "revert", "--no-edit", a), first}
		},
		"the first alone": func(w landWorld, a, _ string) []string { return []string{w.onMain(t, "revert", "--no-edit", a)} },
		"reworded, a short sha in its body": func(w landWorld, a, _ string) []string {
			gitT(t, w.main, "revert", "--no-edit", a)
			return []string{w.commitsAs(t, "🐞 chat: a goes, it broke the box\n\nThis reverts commit "+a[:8]+". he could not type")}
		},
		"in a person's words": func(w landWorld, a, _ string) []string {
			gitT(t, w.main, "revert", "--no-edit", a)
			return []string{w.commitsAs(t, "🐞 chat: revert the pass ("+a[:8]+") off main")}
		},
		"its subject alone": func(w landWorld, a, _ string) []string {
			gitT(t, w.main, "revert", "--no-edit", a)
			return []string{w.commitsAs(t, `Revert "`+gitT(t, w.main, "log", "-1", "--format=%s", a)+`"`)}
		},
		"by revert.reference": func(w landWorld, a, _ string) []string {
			return []string{w.onMain(t, "-c", "revert.reference=true", "revert", "--no-edit", a)}
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			a, b := w.landsTwo(t)
			by := undo(w, a, b)
			got := w.land(t, "--apply")
			for _, revert := range by {
				if got.code != 1 || !strings.Contains(got.stdout, short(revert)) {
					t.Fatalf("exit %d, unnamed %s: %s", got.code, short(revert), got.stdout)
				}
			}
			if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, "took its landing back") {
				t.Errorf("its tree: %q", stay)
			}
			if stay := w.branchStay(); !strings.Contains(stay, "took its landing back") {
				t.Errorf("its branch: %q", stay)
			}
			if name == "in a person's words" {
				// such a revert may hold more, so the way back is a person's to take
				if !strings.HasPrefix(got.next, "git -C ") || !strings.Contains(got.next, " show --stat "+short(by[0])) {
					t.Errorf("next: %s", got.next)
				}
				got.next = "cd " + quote(w.tree) + " && git merge main && git revert --no-edit " + by[0]
			}
			w.followsNext(t, got.next)
			if got = w.land(t, "--apply"); got.code != 0 || !exists(filepath.Join(w.main, "a.txt")) || !exists(filepath.Join(w.main, "b.txt")) {
				t.Errorf("exit %d, main lacks a piece: %s", got.code, got.stdout)
			}
			if by := takenBackBy(w.main, landed, landed); by != nil {
				t.Errorf("whole on main, still taken back by %v", by)
			}
		})
	}
}

// the undo line by itself, reworded: the commit it reverted still says whose landing it was
func TestARewordedUndoLineStillNamesItsLanding(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	line, _, _ := strings.Cut(w.lands(t), " && x lane push")
	c := exec.Command("sh", "-c", line)
	c.Env = cleanEnv()
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v %s", line, err, out)
	}
	body := gitT(t, w.main, "log", "-1", "--format=%b")
	by := w.commitsAs(t, "🐞 main: the landing goes\n\n"+body)
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}

// the merge that brought it
func TestARevertedMergeOfTheBranchTakesItBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.tree, "b.txt", "b\n")
	w.onMain(t, "merge", "-q", "--no-ff", "--no-edit", landed)
	by := w.onMain(t, "revert", "--no-edit", "-m", "1", "HEAD")
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}

// what may take work back never gives it back, and a second revert stands on its own
func TestOnlyAnExactRevertGivesWorkBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	a, _ := w.landsTwo(t)
	by := w.onMain(t, "revert", "--no-edit", a)
	w.commits(t, w.main, "note.txt", "x\n")
	w.commitsAs(t, "📜 docs: follow-up to "+by[:8]+"\n\nreverts nothing of "+by[:8])
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("a mention: %v, want %s", got, by)
	}
	w.onMain(t, "revert", "--no-edit", by)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("given back: %v", got)
	}
	second := w.onMain(t, "revert", "--no-edit", a)
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != second {
		t.Errorf("reverted again: %v, want %s", got, second)
	}
	// each branch cut from main since holds that commit, and none of them made it
	aMinuteLater(t, w.main, "branch", "codie/FRM-2-y")
	if got := takenBackBy(w.main, "codie/FRM-2-y", "codie/FRM-2-y"); got != nil {
		t.Errorf("a branch cut later: %v", got)
	}
}

// the lane fixed its own commit in place, the usual way: the revert has nothing to give back, and another name lands the whole of it
func TestAnUndoneCommitThatWasAmendedLandsUnderAnotherName(t *testing.T) {
	t.Parallel()
	for name, undo := range map[string]func(w landWorld, undone string){
		"by the undo line": func(w landWorld, undone string) { w.takesBack(t, undone) },
		"by hand":          func(w landWorld, _ string) { w.onMain(t, "revert", "--no-edit", landed) },
	} {
		w := newLandWorld(t, `[]`)
		gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
		w.commits(t, w.tree, "a.txt", "a\n")
		undo(w, w.lands(t))
		write(t, filepath.Join(w.tree, "a.txt"), "a, better\n")
		gitT(t, w.tree, "commit", "-q", "-a", "--amend", "--no-edit")
		if stay := unmergedStay(w.tree, landed, w.main); stay == "" {
			t.Errorf("%s: the sweep takes the tree", name)
		}
		got := w.land(t, "--apply")
		if got.code != 1 {
			t.Fatalf("%s: exit %d %s", name, got.code, got.stdout)
		}
		next := w.followsNext(t, got.next)
		if next == landed {
			t.Fatalf("%s: goes on as %s: %s", name, next, got.next)
		}
		w.branch = next
		w.followsNext(t, w.land(t, "--apply").next)
		if got = w.land(t, "--apply"); got.code != 0 || read(t, filepath.Join(w.main, "a.txt")) != "a, better\n" {
			t.Errorf("%s: exit %d: %s", name, got.code, got.stdout)
		}
	}
}

// half amended: neither way brings the whole, so x gives no command that lands
func TestAHalfAmendedUndoneBranchIsAPersonsToSolve(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.tree, "b.txt", "b\n")
	w.takesBack(t, w.lands(t))
	write(t, filepath.Join(w.tree, "b.txt"), "b, better\n")
	gitT(t, w.tree, "commit", "-q", "-a", "--amend", "--no-edit")
	if got := w.land(t, "--apply"); got.code != 1 || !strings.Contains(got.next, " show --stat ") {
		t.Errorf("exit %d, next: %s", got.code, got.next)
	}
}

// no branch is known there: the lane's commits go by the verified tip and their step lines
func TestTheLandedCheckSeesARevertOfAnyOfItsCommits(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "a.txt", "a\n")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "🔧 x: a\n\nstep 1 of FRM-1")
	a := gitT(t, w.tree, "rev-parse", "HEAD")
	w.commits(t, w.tree, "b.txt", "b\n")
	w.lands(t)
	var issue landedRead
	issue.Comments.Nodes = []landedComment{{Body: "verified: " + gitT(t, w.tree, "rev-parse", "HEAD")}}
	if commits, line := quickMerged(w.main, "FRM-1", w.old, issue); len(commits) == 0 || !line.ok {
		t.Fatalf("it landed: %v %+v", commits, line)
	}
	by := w.onMain(t, "revert", "--no-edit", a)
	if _, line := quickMerged(w.main, "FRM-1", w.old, issue); line.ok || !strings.Contains(line.detail, short(by)) {
		t.Errorf("one of them reverted: %+v", line)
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
	l := &branchLanding{home: w.main, Branch: landed, Sha: gitT(t, w.tree, "rev-parse", "HEAD"), Main: w.old}
	gitT(t, w.main, "merge", "-q", "--ff-only", l.Sha)
	// somebody landed over the same file since
	w.commits(t, w.main, "shared.txt", "a third's\n")
	l.Main = w.old
	undo := l.undoByHand(w.old)
	if !strings.Contains(undo, short(own)) || strings.Contains(undo, short(peer)) {
		t.Errorf("own %s, the peer's %s: %s", short(own), short(peer), undo)
	}
}

// a reflog that starts late tells nobody's commits apart, so what the branch holds may be its own
func TestABranchWithNoStartOfItsReflogIsRefused(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	a, _ := w.landsTwo(t)
	by := w.onMain(t, "revert", "--no-edit", a)
	gitT(t, w.main, "reflog", "expire", "--expire=now", "--all")
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}

// a branch rebased before it landed: the commit main lost stands in no line of the branch's reflog but the rebase's
func TestARebasedCommitIsTheBranchsOwn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", w.old)
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.tree, "b.txt", "b\n")
	w.commits(t, w.main, "peers.txt", "a peer's\n")
	peer := w.onMain(t, "rev-parse", "HEAD")
	gitT(t, w.tree, "rebase", "-q", "main")
	a := gitT(t, w.tree, "rev-parse", "HEAD~1")
	w.lands(t)
	w.onMain(t, "revert", "--no-edit", peer)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("the peer's commit is not its own: %v", got)
	}
	by := w.onMain(t, "revert", "--no-edit", a)
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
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
	if by := stillTakenBackBy(w.main, landed, landed); by != nil {
		t.Errorf("the reverts stand: %v", by)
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
	list := strings.Fields(strings.TrimPrefix(l.undoByHand(base), undoneByHand))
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

// however the work got into the branch, it is the branch's own while main lacked it
func TestWorkIsTheBranchsOwnHoweverItCame(t *testing.T) {
	t.Parallel()
	for name, came := range map[string]func(w landWorld){
		"by a pull that rebased it": func(w landWorld) {
			w.commits(t, w.tree, "a.txt", "a\n")
			w.commits(t, w.main, "peers.txt", "a peer's\n")
			gitT(t, w.main, "push", "-q", "origin", "main")
			gitT(t, w.tree, "pull", "-q", "--rebase", "origin", "main")
		},
		"by a branch it took in": func(w landWorld) {
			gitT(t, w.tree, "switch", "-q", "-c", "sub")
			w.commits(t, w.tree, "a.txt", "a\n")
			gitT(t, w.tree, "switch", "-q", landed)
			gitT(t, w.tree, "merge", "-q", "--ff-only", "sub")
		},
		"by a reset": func(w landWorld) {
			gitT(t, w.tree, "switch", "-q", "--detach")
			w.commits(t, w.tree, "a.txt", "a\n")
			sha := gitT(t, w.tree, "rev-parse", "HEAD")
			gitT(t, w.tree, "switch", "-q", landed)
			gitT(t, w.tree, "reset", "-q", "--hard", sha)
		},
		"by its copy on origin": func(w landWorld) {
			w.commits(t, w.tree, "a.txt", "a\n")
			gitT(t, w.tree, "push", "-q", "-f", "origin", landed)
			gitT(t, w.tree, "switch", "-q", "--detach")
			gitT(t, w.tree, "branch", "-q", "-D", landed)
			gitT(t, w.tree, "switch", "-q", "-c", landed, "origin/"+landed)
		},
		"by the name x gave it": func(w landWorld) {
			gitT(t, w.tree, "switch", "-q", "--detach")
			w.commits(t, w.tree, "a.txt", "a\n")
			gitT(t, w.tree, "branch", "-q", "-D", landed)
			gitT(t, w.tree, "switch", "-q", "-c", landed)
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
			came(w)
			w.lands(t)
			by := w.onMain(t, "revert", "--no-edit", "HEAD")
			if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
				t.Errorf("taken back by %v, want %s", got, by)
			}
		})
	}
}

// main had it first, though the branch got it in the very second of the fetch
func TestWhatAFetchBroughtIsNoBranchsOwn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	rivals := w.rivalPushes(t, "rival.txt", "a rival's\n")
	aMinuteLater(t, w.main, "pull", "-q", "--ff-only", "origin", "main")
	aMinuteLater(t, w.tree, "merge", "-q", "--no-edit", "origin/main")
	w.lands(t)
	w.onMain(t, "revert", "--no-edit", rivals)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("taken back by %v", got)
	}
}

// any word for undoing beside a commit's name, wherever it stands, counts where the revert does undo some of that commit, and only there
func TestAPersonsWordsCountByWhatTheyUndo(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	peer := gitT(t, w.main, "rev-parse", "HEAD")
	w.commits(t, w.tree, "a.txt", "a\n")
	write(t, filepath.Join(w.tree, "pic.bin"), "\x00\x01")
	gitT(t, w.tree, "add", "pic.bin")
	gitT(t, w.tree, "commit", "-q", "--amend", "--no-edit")
	a := gitT(t, w.tree, "rev-parse", "HEAD")
	w.lands(t)
	for _, words := range []string{
		"the pass goes\n\nReverts:\n- SHA",
		"the pass goes\n\nthis takes back the landing of\nSHA",
		"SHA reverted, it broke the box",
		"undo SHA",
		"rolled back to before SHA",
		"the pass goes\n\nThis reverts commit " + peer + ".\nAlso SHA",
	} {
		said := strings.ReplaceAll(words, "SHA", a[:8])
		for undoes, change := range map[bool]func(){
			true:  func() { gitT(t, w.main, "revert", "--no-edit", a) },
			false: func() { w.commits(t, w.main, "door.txt", "a peer's door\n") },
		} {
			change()
			gitT(t, w.main, "commit", "-q", "--amend", "-m", said)
			if got := takenBackBy(w.main, landed, landed); (got != nil) != undoes {
				t.Errorf("%q, undoing it: %v, taken back by %v", said, undoes, got)
			}
			gitT(t, w.main, "reset", "-q", "--hard", a)
		}
	}
	// nothing in it to read line by line
	gitT(t, w.main, "rm", "-q", "pic.bin")
	gitT(t, w.main, "commit", "-q", "-m", "takes back the picture of "+a[:8])
	if takenBackBy(w.main, landed, landed) == nil {
		t.Error("a picture taken away by hand goes unseen")
	}
}

// the work is what counts: put back by another commit, it stands
func TestWorkPutBackByACherryPickStands(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	a, _ := w.landsTwo(t)
	w.onMain(t, "revert", "--no-edit", a)
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	if stillTakenBackBy(w.main, landed, landed) == nil {
		t.Error("the branch holds the revert, and lands without the work")
	}
	gitT(t, w.tree, "cherry-pick", a)
	if by := stillTakenBackBy(w.main, landed, landed); by != nil {
		t.Errorf("the branch brings it back, still %v", by)
	}
	// on this mac's main alone it is not back yet
	gitT(t, w.main, "cherry-pick", a)
	if takenBackBy(w.main, landed, landed) == nil {
		t.Error("origin's main lacks it, and nothing says so")
	}
	w.onMain(t, "rev-parse", "HEAD")
	if by := takenBackBy(w.main, landed, landed); by != nil {
		t.Errorf("back on main, still %v", by)
	}
}

// a merge has two sides, and git says which one its revert kept
func TestARevertedMergeTakesTheSideItNames(t *testing.T) {
	t.Parallel()
	for side, isTaken := range map[string]bool{"1": false, "2": true} {
		w := newLandWorld(t, `[]`)
		gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
		w.commits(t, w.tree, "a.txt", "a\n")
		w.commits(t, w.main, "peers.txt", "a peer's\n")
		gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
		w.lands(t)
		w.onMain(t, "revert", "--no-edit", "-m", side, "HEAD")
		if got := takenBackBy(w.main, landed, landed); (got != nil) != isTaken {
			t.Errorf("-m %s: taken back by %v", side, got)
		}
	}
}

// one commit took back both, and the lane has one of them amended: no line x gives brings the whole
func TestARevertOfTwoIsNotLandedByHalf(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	a, b := w.landsTwo(t)
	gitT(t, w.main, "revert", "-n", b)
	gitT(t, w.main, "revert", "-n", a)
	w.onMain(t, "commit", "-q", "-m", "both go\n\nThis reverts commit "+b+".\nThis reverts commit "+a+".")
	write(t, filepath.Join(w.tree, "b.txt"), "b, better\n")
	gitT(t, w.tree, "commit", "-q", "-a", "--amend", "--no-edit")
	if got := w.land(t, "--apply"); got.code != 1 || !strings.Contains(got.next, " show --stat ") {
		t.Errorf("exit %d, next: %s", got.code, got.next)
	}
}

// the sixth sense read the tip with these reverts in it: main's, that the lane went on past, and one of its own
func TestTheLandedCheckPassesARevertItsTipHolds(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	step := func(file, text string) string {
		w.commits(t, w.tree, file, text)
		gitT(t, w.tree, "commit", "-q", "--amend", "-m", "🔧 x: "+file+"\n\nstep 1 of FRM-1")
		return gitT(t, w.tree, "rev-parse", "HEAD")
	}
	a := step("a.txt", "a\n")
	w.lands(t)
	w.onMain(t, "revert", "--no-edit", a)
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	step("b.txt", "b\n")
	gitT(t, w.tree, "revert", "--no-edit", "HEAD")
	step("c.txt", "c\n")
	w.lands(t)
	var issue landedRead
	issue.Comments.Nodes = []landedComment{{Body: "verified: " + gitT(t, w.tree, "rev-parse", "HEAD")}}
	if _, line := quickMerged(w.main, "FRM-1", w.old, issue); !line.ok {
		t.Errorf("%+v", line)
	}
}

// reworded since, with no name to go by, the commit is known by its lines
func TestARewordedTwinOfARevertedCommitIsNotCarried(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.tree, "a.txt", "a\n")
	w.lands(t)
	w.onMain(t, "revert", "--no-edit", "HEAD")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "better said")
	if mainCarries(w.main, "")(landed) {
		t.Error("it reads as carried")
	}
}

// landed, reverted and merged into the next branch, all in one second: what main gave is not that branch's own
func TestAMergeOfMainInTheSameSecondBringsNothingOwn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.lands(t)
	gitT(t, w.tree, "switch", "-q", "-c", "codie/FRM-2-y", w.old)
	c := exec.Command("sh", "-c", "git commit -q --allow-empty -m own && git merge -q --no-edit main")
	at := gitT(t, w.main, "reflog", "show", "-1", "--date=unix", "--format=%gd", "main")
	c.Dir, c.Env = w.tree, append(cleanEnv(), "GIT_COMMITTER_DATE=@"+strings.TrimSuffix(strings.TrimPrefix(at, "main@{"), "}")+" +0000")
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	if made := commitsOfBranch(w.main, "codie/FRM-2-y").made; made[w.tip] {
		t.Errorf("the landed tip reads as its own: %v", made)
	}
}
