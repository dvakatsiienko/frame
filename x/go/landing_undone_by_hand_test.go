package main

import (
	"os/exec"
	"path/filepath"
	"slices"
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
			if name == "in a person's words" || name == "its subject alone" {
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
	if got := takenBackBy(w.main, landed, landed); !slices.Contains(got, by) {
		t.Errorf("a mention: %v, want %s", got, by)
	}
	w.onMain(t, "revert", "--no-edit", by)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("given back: %v", got)
	}
	second := w.onMain(t, "revert", "--no-edit", a)
	if got := takenBackBy(w.main, landed, landed); len(got) == 0 || got[0] != second {
		t.Errorf("reverted again: %v, want %s", got, second)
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
		// the first name x would give is taken
		gitT(t, w.main, "branch", landed+"-2", w.old)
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

// no branch is known there: what came in with the verified tip, or with the ticket's own commits, is the lane's, a step line or none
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
	reads := func() map[string]landedLine {
		_, based := quickMerged(w.main, "FRM-1", w.old, issue)
		bare, err := mergedLine(w.main, &landedPlan{id: "FRM-1"}, landedRead{})
		if err != nil {
			t.Fatal(err)
		}
		return map[string]landedLine{"with a base": based, "with none": bare.line}
	}
	for name, line := range reads() {
		if !line.ok {
			t.Fatalf("%s: it landed: %+v", name, line)
		}
	}
	by := w.onMain(t, "revert", "--no-edit", a)
	for name, line := range reads() {
		if line.ok || !strings.Contains(line.detail, short(by)) {
			t.Errorf("%s, one of them reverted: %+v", name, line)
		}
	}
	// main is right as it is, by the closing line's own words
	issue.Comments.Nodes[0].Body = "verified: " + by
	if bare, _ := mergedLine(w.main, &landedPlan{id: "FRM-1"}, issue); !bare.line.ok {
		t.Errorf("said so: %+v", bare.line)
	}
}

// git's revert repeats the ticket's id with the subject, so it reads as the ticket's own commit
func TestTheLandedCheckTakesNoRevertForTheTicketsWork(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "a.txt", "a\n")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "🔧 x: a (FRM-1)")
	a := gitT(t, w.tree, "rev-parse", "HEAD")
	w.commits(t, w.tree, "b.txt", "b\n")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "🔧 x: b (FRM-1)")
	w.lands(t)
	var verified landedRead
	verified.Comments.Nodes = []landedComment{{Body: "verified: " + gitT(t, w.tree, "rev-parse", "HEAD")}}
	asks := func(name, by string) {
		for _, issue := range []landedRead{{}, verified} {
			read, err := mergedLine(w.main, &landedPlan{id: "FRM-1"}, issue)
			if err != nil {
				t.Fatal(err)
			}
			if read.line.ok != (by == "") || !strings.Contains(read.line.detail, short(by)) {
				t.Errorf("%s, verified %q: %+v", name, issue.verified(), read.line)
			}
		}
	}
	by := w.onMain(t, "revert", "--no-edit", a)
	asks("git's own words", by)
	gitT(t, w.main, "commit", "-q", "--amend", "-m", "🐞 x: a goes (FRM-1)\n\nThis reverts commit "+a+".")
	by = w.onMain(t, "push", "-q", "-f", "origin", "main")
	asks("the subject reworded", by)
	w.onMain(t, "revert", "--no-edit", by)
	asks("taken back again, so it stands", "")
}

// tree-sync.sh takes a fork in by its full ref, so main's step names it so
func TestALandingByTheFullRefIsTheBranchesOwn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.tree, "a.txt", "a\n")
	w.commits(t, w.main, "peer.txt", "peer\n")
	w.onMain(t, "merge", "-q", "--no-edit", "refs/heads/"+landed)
	by := w.onMain(t, "revert", "--no-edit", "-m", "1", "HEAD")
	w.commits(t, w.tree, "b.txt", "b\n")
	doubt := doubtOf(w.main, landed, landed)
	if doubt == nil || !slices.Contains(doubt.by, by) {
		t.Errorf("undone and gone on: %+v", doubt)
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

// origin's main had it first, and this mac's main got it with the landing, in the very second of the fetch
func TestWhatAFetchBroughtIsNoBranchsOwn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	rivals := w.rivalPushes(t, "rival.txt", "a rival's\n")
	aMinuteLater(t, w.main, "fetch", "-q", "origin")
	aMinuteLater(t, w.tree, "merge", "-q", "--no-edit", "origin/main")
	aMinuteLater(t, w.main, "merge", "-q", "--ff-only", landed)
	aMinuteLater(t, w.main, "push", "-q", "origin", "main")
	w.onMain(t, "revert", "--no-edit", rivals)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("taken back by %v", got)
	}
}

// whatever the words, a later commit that names one of the landing's raises the doubt, and what the files hold answers it
func TestTheFilesSettleWhatAMentionDoubts(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	peer := gitT(t, w.main, "rev-parse", "HEAD")
	w.commits(t, w.tree, "a.txt", "a\n1\n2\n")
	write(t, filepath.Join(w.tree, "pic.bin"), "\x00\x01")
	gitT(t, w.tree, "add", "pic.bin")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "the pass")
	a := gitT(t, w.tree, "rev-parse", "HEAD")
	w.lands(t)
	for _, words := range []string{
		"the pass goes\n\nReverts:\n- SHA",
		"backout SHA",
		"drop it\n\n" + strings.ToUpper(a[:8]) + " broke the box",
		"Revert \"the pass\"\n\nmain is red since " + peer + ", it goes until we know why",
		"a better a, on top of SHA",
	} {
		said := strings.ReplaceAll(words, "SHA", a[:8])
		for i, change := range []func(){
			func() { gitT(t, w.main, "revert", "--no-edit", a) },
			func() { w.commits(t, w.main, "a.txt", "a\n2\n") },
			func() { w.commits(t, w.main, "door.txt", "a peer's door\n") },
		} {
			change()
			gitT(t, w.main, "commit", "-q", "--amend", "-m", said)
			if got := takenBackBy(w.main, landed, landed); (got != nil) != (i < 2) {
				t.Errorf("%q, change %d: taken back by %v", said, i, got)
			}
			gitT(t, w.main, "reset", "-q", "--hard", a)
		}
	}
	// a merge that brings the taking back
	gitT(t, w.main, "switch", "-q", "-c", "side")
	gitT(t, w.main, "rm", "-q", "a.txt", "pic.bin")
	gitT(t, w.main, "commit", "-q", "-m", "clean")
	gitT(t, w.main, "switch", "-q", "main")
	gitT(t, w.main, "merge", "-q", "--no-ff", "-m", "back out "+a[:8], "side")
	if takenBackBy(w.main, landed, landed) == nil {
		t.Error("a merge that backs it out goes unseen")
	}
	gitT(t, w.main, "reset", "-q", "--hard", a)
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
	a, b := w.landsTwo(t)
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
	// the other commit goes: its revert is named first
	gone := w.onMain(t, "revert", "--no-edit", b)
	if by := takenBackBy(w.main, landed, landed); len(by) == 0 || by[0] != gone {
		t.Errorf("taken back by %v, want %s first", by, gone)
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

// lines a commit took away are its work too
func TestARevertThatPutsLinesBackIsSeen(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	gitT(t, w.tree, "rm", "-q", "shared.txt")
	gitT(t, w.tree, "commit", "-q", "-m", "the old words go")
	w.lands(t)
	gitT(t, w.main, "revert", "--no-edit", "HEAD")
	by := w.commitsAs(t, "undo "+gitT(t, w.tree, "rev-parse", "--short", "HEAD"))
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}

// its reflog starts after main held it all: main's own says who landed what
func TestABranchMadeAgainAfterItsLandingIsKnownByIt(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.lands(t)
	gitT(t, w.tree, "switch", "-q", "--detach")
	gitT(t, w.tree, "branch", "-q", "-D", landed)
	aMinuteLater(t, w.tree, "switch", "-q", "-c", landed)
	by := w.onMain(t, "revert", "--no-edit", w.tip)
	if got := takenBackBy(w.main, landed, landed); len(got) != 1 || got[0] != by {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}

// the revert of the revert came in with the lane's next piece, and main took that away again
func TestTheLandedCheckSeesASecondTakingBack(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "b\n\nstep 1 of FRM-1")
	w.tip = gitT(t, w.tree, "rev-parse", "HEAD")
	w.lands(t)
	first := w.onMain(t, "revert", "--no-edit", w.tip)
	gitT(t, w.tree, "merge", "-q", "--ff-only", "main")
	gitT(t, w.tree, "revert", "--no-edit", first)
	again := gitT(t, w.tree, "rev-parse", "HEAD")
	w.commits(t, w.tree, "c.txt", "c\n")
	gitT(t, w.tree, "commit", "-q", "--amend", "-m", "c\n\nstep 1 of FRM-1")
	w.lands(t)
	var issue landedRead
	issue.Comments.Nodes = []landedComment{{Body: "verified: " + gitT(t, w.tree, "rev-parse", "HEAD")}}
	if _, line := quickMerged(w.main, "FRM-1", w.old, issue); !line.ok {
		t.Fatalf("it landed: %+v", line)
	}
	by := w.onMain(t, "revert", "--no-edit", again)
	if takenBackBy(w.main, landed, landed) == nil {
		t.Error("the branch reads as landed")
	}
	if _, line := quickMerged(w.main, "FRM-1", w.old, issue); line.ok || !strings.Contains(line.detail, short(by)) {
		t.Errorf("%+v", line)
	}
}

// a revert in words names one commit and took two: no line x gives lands the other alone
func TestARevertInWordsGivesNoWayOnByItself(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	a, b := w.landsTwo(t)
	gitT(t, w.main, "revert", "-n", b)
	gitT(t, w.main, "revert", "-n", a)
	w.onMain(t, "commit", "-q", "-m", "undo the pass, "+b[:8]+" broke the box")
	write(t, filepath.Join(w.tree, "b.txt"), "b, better\n")
	gitT(t, w.tree, "commit", "-q", "-a", "--amend", "--no-edit")
	if got := w.land(t); got.code != 1 || !strings.Contains(got.next, " show --stat ") {
		t.Errorf("exit %d, next: %s", got.code, got.next)
	}
}

// two commits on the same lines, picked back one by one; after x's own undo line too
func TestASeriesPutBackStands(t *testing.T) {
	t.Parallel()
	for name, undo := range map[string]func(w landWorld, line string){
		"by hand":          func(w landWorld, _ string) { w.onMain(t, "revert", "--no-edit", landed, landed+"~1") },
		"by the undo line": func(w landWorld, line string) { w.takesBack(t, line) },
	} {
		w := newLandWorld(t, `[]`)
		gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
		w.commits(t, w.tree, "a.txt", "a\n")
		w.commits(t, w.tree, "a.txt", "a, better\n")
		undo(w, w.lands(t))
		w.onMain(t, "cherry-pick", landed+"~1")
		if takenBackBy(w.main, landed, landed) == nil {
			t.Errorf("%s: half of it is back, and it reads as landed", name)
		}
		w.onMain(t, "cherry-pick", landed)
		if by := takenBackBy(w.main, landed, landed); by != nil {
			t.Errorf("%s: whole on main, still taken back by %v", name, by)
		}
	}
}

// a commit made on main by mistake and moved off, and one a person takes off again after its revert was reverted, in words
func TestALandingIsReadOffMainsOwnSteps(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.main, "a.txt", "a\n")
	gitT(t, w.tree, "merge", "-q", "--ff-only", "main")
	gitT(t, w.main, "switch", "-q", "--detach")
	gitT(t, w.main, "branch", "-q", "-f", "main", "origin/main")
	gitT(t, w.main, "switch", "-q", "main")
	undo := w.lands(t)
	first := w.takesBack(t, undo)
	if got := takenBackBy(w.main, landed, landed); !slices.Equal(got, []string{first}) {
		t.Errorf("moved off main by a branch -f: %v, want %s", got, first)
	}
	again := w.onMain(t, "revert", "--no-edit", first)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("its undo reverted: %v", got)
	}
	gitT(t, w.main, "revert", "--no-edit", again)
	last := w.commitsAs(t, "🐞 x: take the reapply ("+again[:8]+") back off main")
	if got := takenBackBy(w.main, landed, landed); len(got) == 0 || got[0] != last {
		t.Errorf("the reapply taken back in words: %v, want %s", got, last)
	}
}

// a revert finished by hand keeps git's words and may give back half: only what git makes by itself is taken at its word
func TestAHalfRevertOfAnUndoIsNoReturn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	first := w.takesBack(t, w.lands(t))
	gitT(t, w.main, "revert", "--no-edit", first)
	gitT(t, w.main, "rm", "-q", "one.txt")
	w.onMain(t, "commit", "-q", "--amend", "--no-edit")
	if takenBackBy(w.main, landed, landed) == nil {
		t.Error("half of it is back, and it reads as landed")
	}
}

// a commit a peer's main dropped for a moment is no later lane's, and its revert holds none of them
func TestADroppedCommitOfAPeerHoldsNoLane(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.commits(t, w.main, "peers.txt", "a peer's\n")
	peer := w.onMain(t, "rev-parse", "HEAD")
	gitT(t, w.main, "reset", "-q", "--hard", "HEAD~1")
	gitT(t, w.main, "reset", "-q", "--hard", peer)
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	w.commits(t, w.tree, "z.txt", "z\n")
	w.onMain(t, "revert", "--no-edit", peer)
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("taken back by %v", got)
	}
}

// main's reflog was cut: nobody knows what the landing brought, so nothing calls it landed and nothing takes it
func TestALandingMainsReflogForgotIsNotKnown(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.lands(t)
	gitT(t, w.main, "reflog", "expire", "--expire=now", "--all")
	if stay := unmergedStay(w.tree, landed, w.main); !strings.Contains(stay, "no longer says") {
		t.Errorf("its tree: %q", stay)
	}
	if got := w.land(t); got.code != 1 || !strings.Contains(got.stdout, "x lane decamp ") {
		t.Errorf("exit %d: %s", got.code, got.stdout)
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

// the usual repair: the undo reverted, and a fix on the very line it brings back
func TestAFixOnTheLineItBringsBackLands(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.tree, "a.txt", "a\n")
	a := gitT(t, w.tree, "rev-parse", "HEAD")
	w.lands(t)
	gitT(t, w.main, "revert", "--no-edit", a)
	by := w.commitsAs(t, "🐞 x: "+a[:8]+" goes, it broke the box")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	if stillTakenBackBy(w.main, landed, landed) == nil {
		t.Error("the branch holds the taking back alone")
	}
	gitT(t, w.tree, "revert", "--no-edit", by)
	w.commits(t, w.tree, "a.txt", "a, better\n")
	if got := w.land(t, "--apply"); got.code != 0 || read(t, filepath.Join(w.main, "a.txt")) != "a, better\n" {
		t.Errorf("exit %d: %s", got.code, got.stdout)
	}
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("landed whole, still taken back by %v", got)
	}
}

// each way a branch comes into main by a merge of its own: git's revert of that merge names it alone
func TestAMergeThatTookTheBranchInIsItsOwn(t *testing.T) {
	t.Parallel()
	for name, merges := range map[string]func(w landWorld){
		"by its copy on origin": func(w landWorld) {
			gitT(t, w.tree, "push", "-q", "-f", "origin", landed)
			gitT(t, w.main, "fetch", "-q", "origin")
			gitT(t, w.main, "merge", "-q", "--no-ff", "--no-edit", "origin/"+landed)
		},
		"finished by hand": func(w landWorld) {
			gitT(t, w.main, "merge", "-q", "--no-ff", "--no-commit", landed)
			gitT(t, w.main, "commit", "-q", "--no-edit")
		},
	} {
		w := newLandWorld(t, `[]`)
		merges(w)
		gitT(t, w.main, "push", "-q", "origin", "main")
		by := w.onMain(t, "revert", "--no-edit", "-m", "1", "HEAD")
		if got := takenBackBy(w.main, landed, landed); !slices.Equal(got, []string{by}) {
			t.Errorf("%s: taken back by %v, want %s", name, got, by)
		}
	}
}

// another mac's taking back came in with the lane's next piece, while this mac's main did not know of it yet
func TestATakingBackThatCameInWithTheBranchCounts(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
	w.commits(t, w.tree, "a.txt", "a\n")
	w.lands(t)
	stale := gitT(t, w.main, "rev-parse", "HEAD")
	by := w.onMain(t, "revert", "--no-edit", stale)
	gitT(t, w.main, "reset", "-q", "--hard", stale)
	gitT(t, w.tree, "merge", "-q", "--ff-only", "origin/main")
	w.commits(t, w.tree, "c.txt", "c\n")
	aMinuteLater(t, w.main, "merge", "-q", "--ff-only", landed)
	aMinuteLater(t, w.main, "push", "-q", "origin", "main")
	if got := takenBackBy(w.main, landed, landed); !slices.Equal(got, []string{by}) {
		t.Errorf("taken back by %v, want %s", got, by)
	}
}

// the undo line reverted on this mac alone gives origin's main nothing
func TestAReturnOnThisMacAloneIsNoReturn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	first := w.takesBack(t, w.lands(t))
	gitT(t, w.main, "revert", "--no-edit", first)
	if got := takenBackBy(w.main, landed, landed); !slices.Contains(got, first) {
		t.Errorf("origin's main lacks it: %v", got)
	}
	w.onMain(t, "rev-parse", "HEAD")
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("pushed, still %v", got)
	}
}

// how a message names a commit by git's own subjects, and what only looks like the place an undo came in on
func TestAMentionIsReadOffItsWords(t *testing.T) {
	t.Parallel()
	known := func(name string) (namedCommit, bool) { return namedCommit{sha: name}, name == "1a2b3c4" }
	for subject, want := range map[string]mention{
		`Reapply "old door"`:                        {quotes: []string{"old door", `Revert "old door"`}},
		`Revert "a door" (#45)`:                     {quotes: []string{"a door"}},
		`Revert "Revert "a""`:                       {quotes: []string{`Revert "a"`, "a"}},
		"main goes back, past 1a2b3c4":              {names: []string{"1a2b3c4"}},
		`Revert "codie/x at 9999999, past 1a2b3c4"`: {quotes: []string{"codie/x at 9999999, past 1a2b3c4"}},
		"1A2B3C4 goes":                              {names: []string{"1a2b3c4"}},
	} {
		got := mentionOf(".", "", subject, "", known)
		if !slices.Equal(got.names, want.names) || !slices.Equal(got.quotes, want.quotes) {
			t.Errorf("%s: names %q quotes %q", subject, got.names, got.quotes)
		}
	}
}

// a git that does not answer is no «landed»
func TestAGitThatFailsLeavesTheLandingUnknown(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.lands(t)
	if doubt := doubtIn(filepath.Join(w.main, "gone"), landedWork{[]landedPiece{{w.old, w.tip}}, []string{w.tip}}, ""); doubt == nil || !doubt.isUnknown {
		t.Errorf("%+v", doubt)
	}
}

// x's undo line and git's own revert of it are the whole answer, whatever a peer made of the lines since
func TestAnUndoRevertedStandsThoughAPeerWorkedOn(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	first := w.takesBack(t, w.lands(t))
	w.onMain(t, "revert", "--no-edit", first)
	w.commits(t, w.main, "one.txt", "a peer's\n")
	w.onMain(t, "rev-parse", "HEAD")
	if got := takenBackBy(w.main, landed, landed); got != nil {
		t.Errorf("taken back by %v", got)
	}
}

// the piece that brought the first back held work of its own, before that and in a later landing: each may still go
func TestWorkBesideAReturnIsStillWatched(t *testing.T) {
	t.Parallel()
	for name, gone := range map[string]string{"made before the return": "b.txt", "landed after it": "c.txt"} {
		w := newLandWorld(t, `[]`)
		gitT(t, w.tree, "reset", "-q", "--hard", "origin/main")
		w.commits(t, w.tree, "a.txt", "a\n")
		w.lands(t)
		by := w.onMain(t, "revert", "--no-edit", "HEAD")
		gitT(t, w.tree, "merge", "-q", "--ff-only", "main")
		w.commits(t, w.tree, "b.txt", "b\n")
		gitT(t, w.tree, "revert", "--no-edit", by)
		w.lands(t)
		w.commits(t, w.tree, "c.txt", "c\n")
		w.lands(t)
		if got := takenBackBy(w.main, landed, landed); got != nil {
			t.Fatalf("%s: it stands: %v", name, got)
		}
		sha := gitT(t, w.main, "log", "-1", "--format=%h", "--", gone)
		gitT(t, w.main, "rm", "-q", gone)
		gitT(t, w.main, "commit", "-q", "-m", sha+" goes")
		if got := takenBackBy(w.main, landed, landed); got == nil {
			t.Errorf("%s: its loss goes unseen", name)
		}
	}
}
