package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// followContinue runs a stopped rebase's printed next: git's half, then x's
func followContinue(t *testing.T, w *rebaseWorld, next string) ran {
	t.Helper()
	write(t, filepath.Join(w.clone, "clash.txt"), "resolved\n")
	gitT(t, w.clone, "add", "clash.txt")
	git, x, isBoth := strings.Cut(next, " && x ")
	if !isBoth {
		t.Fatalf("next %q names no run that pushes", next)
	}
	gitT(t, w.clone, append([]string{"-c", "core.editor=true"}, strings.Fields(strings.TrimPrefix(git, "GIT_EDITOR=true git "))...)...)
	return xIn(t, w.clone, nil, strings.Fields(x)...)
}

func failPushOnce(t *testing.T, w *rebaseWorld) {
	t.Helper()
	hook := filepath.Join(w.origin, "hooks/pre-receive")
	write(t, hook, "#!/bin/sh\n[ -e hooks/failed ] && exit 0\ntouch hooks/failed\nexit 1\n")
	if err := os.Chmod(hook, 0o755); err != nil {
		t.Fatal(err)
	}
}

func isPushed(t *testing.T, w *rebaseWorld) bool {
	t.Helper()
	return remoteHead(t, w, "codie/x-2") == gitT(t, w.clone, "rev-parse", "HEAD")
}

func TestAPlainRebaseThatStoppedIsFinishedByItsNext(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name       string
		meanwhile  func(t *testing.T, w *rebaseWorld)
		isConflict bool
	}{
		{"a conflict", nil, true},
		{"a conflict, and main moved before the rerun", func(t *testing.T, w *rebaseWorld) { w.mainMoves(t, "later.txt", "later\n") }, true},
		{"a push hook that said no", nil, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w, _ := conflictingLayer(t)
			if !c.isConflict {
				w, _ = layerOffSquash(t)
				failPushOnce(t, w)
			}

			stopped := w.run(t, "--apply")
			if c.meanwhile != nil {
				c.meanwhile(t, w)
			}
			var got ran
			if c.isConflict {
				if mid := w.run(t, "--apply"); mid.next != stopped.next {
					t.Errorf("mid-rebase next %q, want the same %q", mid.next, stopped.next)
				}
				got = followContinue(t, w, stopped.next)
			} else {
				got = xIn(t, w.clone, nil, strings.Fields(strings.TrimPrefix(stopped.next, "x "))...)
			}

			if stopped.code != 1 || got.code != 0 || !isPushed(t, w) || subjectsAboveMain(t, w) != "the layer's change" {
				t.Fatalf("exits %d then %d, pushed %v, above main %q:\n%s", stopped.code, got.code, isPushed(t, w), subjectsAboveMain(t, w), got.stdout)
			}
			if exists(filepath.Join(w.clone, ".git", rebaseRecordName)) {
				t.Error("the record stayed after the push landed")
			}
		})
	}
}

// a branch reset between the two runs is no finished rewrite: its push would take the commits off the remote, their last ref
func TestARerunNeverPushesABranchThatLostACommit(t *testing.T) {
	t.Parallel()
	for _, isOnto := range []bool{false, true} {
		for _, to := range []string{"origin/main", "HEAD~1"} {
			name := "plain, reset to " + to
			if isOnto {
				name = "--onto, reset to " + to
			}
			t.Run(name, func(t *testing.T) {
				t.Parallel()
				w, base := conflictingLayer(t)
				write(t, filepath.Join(w.clone, "more.txt"), "more\n")
				gitT(t, w.clone, "add", "more.txt")
				gitT(t, w.clone, "commit", "-q", "-m", "one more")
				gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
				was := remoteHead(t, w, "codie/x-2")
				args := []string{"--apply"}
				if isOnto {
					args = []string{"--onto", base, "--apply"}
				}
				w.run(t, args...)
				gitT(t, w.clone, "rebase", "--abort")
				gitT(t, w.clone, "reset", "-q", "--hard", to)

				got := w.run(t, args...)

				msg := envelopeOf(got).Error
				if got.code != 1 || remoteHead(t, w, "codie/x-2") != was || !strings.Contains(msg, "«one more»") || strings.Contains(msg, "«the layer's change»") != (to == "origin/main") {
					t.Fatalf("exit %d, remote kept %v, want a refusal naming what is lost:\n%s", got.code, remoteHead(t, w, "codie/x-2") == was, got.stdout)
				}
				// off main's own clash.txt the pick meets the same conflict, a person's to resolve
				if to == "origin/main" {
					return
				}
				gitT(t, w.clone, strings.Fields(got.next)[1:]...)
				if again := w.run(t, args...); strings.Contains(again.stdout, "nothing was pushed") {
					t.Errorf("its next brought the commits back, and it still refuses:\n%s", again.stdout)
				}
			})
		}
	}
}

// a commit the resolution made empty is gone from the branch for good reason, and one empty commit under its name says so
func TestARerunTakesACommitDroppedOnPurpose(t *testing.T) {
	t.Parallel()
	w, _ := conflictingLayer(t)
	was := gitT(t, w.clone, "rev-parse", "HEAD")
	w.run(t, "--apply")
	gitT(t, w.clone, "rebase", "--skip")

	refused := w.run(t, "--apply")
	gitT(t, w.clone, "commit", "-q", "--allow-empty", "-C", was)
	got := w.run(t, "--apply")

	if refused.code != 1 || !strings.Contains(refused.stdout, "git commit --allow-empty -C") || got.code != 0 || !isPushed(t, w) {
		t.Fatalf("exits %d then %d, want a refusal that names the way, then the push:\n%s", refused.code, got.code, got.stdout)
	}
}

func TestAPlainRunNeverFinishesAnOntoOne(t *testing.T) {
	t.Parallel()
	w, base := conflictingLayer(t)
	was := remoteHead(t, w, "codie/x-2")
	w.run(t, "--onto", base, "--apply")
	continueByHand(t, w)

	got := w.run(t, "--apply")

	if got.code != 1 || remoteHead(t, w, "codie/x-2") != was {
		t.Fatalf("exit %d, want the other shape's rewrite refused and the remote kept:\n%s", got.code, got.stdout)
	}
}

// the second stop records the head of a rewrite never pushed, so the remote's own old head is known by the first run's lease
func TestAPlainRebaseStoppedTwiceIsFinishedByItsNext(t *testing.T) {
	t.Parallel()
	w, _ := conflictingLayer(t)
	first := w.run(t, "--apply")
	w.mainMoves(t, "clash.txt", "main's second line\n")

	second := followContinue(t, w, first.next)
	if second.code != 1 || !strings.Contains(second.stdout, "conflicts in clash.txt") {
		t.Fatalf("exit %d, want main's newer line to stop it again:\n%s", second.code, second.stdout)
	}
	got := followContinue(t, w, second.next)

	if got.code != 0 || !isPushed(t, w) || subjectsAboveMain(t, w) != "the layer's change" {
		t.Fatalf("exit %d, pushed %v:\n%s", got.code, isPushed(t, w), got.stdout)
	}
}

// git drops a commit its rebase finds empty: that rewrite is this verb's own, so the rerun names nothing as lost
func TestARerunPushesWhatTheRebaseItselfDropped(t *testing.T) {
	t.Parallel()
	w, _ := layerOffSquash(t)
	write(t, filepath.Join(w.clone, "both.txt"), "in both\n")
	gitT(t, w.clone, "add", "both.txt")
	gitT(t, w.clone, "commit", "-q", "-m", "what main took too")
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	// beside another file, so main's patch differs
	for _, file := range []string{"both.txt", "beside.txt"} {
		write(t, filepath.Join(w.side, file), "in both\n")
		gitT(t, w.side, "add", file)
	}
	gitT(t, w.side, "commit", "-q", "-m", "main: both and beside")
	gitT(t, w.side, "push", "-q", "origin", "main")
	failPushOnce(t, w)

	stopped := w.run(t, "--apply")
	got := w.run(t, "--apply")

	if stopped.code != 1 || got.code != 0 || !isPushed(t, w) || subjectsAboveMain(t, w) != "the layer's change" {
		t.Fatalf("exits %d then %d, above main %q:\n%s", stopped.code, got.code, subjectsAboveMain(t, w), got.stdout)
	}
}

// commitT commits one file of the clone, under another commit's author, date and subject when as names one
func commitT(t *testing.T, w *rebaseWorld, file, body, said string, as ...string) {
	t.Helper()
	write(t, filepath.Join(w.clone, file), body)
	gitT(t, w.clone, "add", file)
	if len(as) > 0 {
		gitT(t, w.clone, "commit", "-q", "-C", as[0])
		return
	}
	gitT(t, w.clone, "commit", "-q", "-m", said)
}

// two commits split from one share its author, second and subject: the half that stayed vouches for itself alone
func TestARerunTellsTwoCommitsOfOneNameApart(t *testing.T) {
	t.Parallel()
	for _, isAmended := range []bool{false, true} {
		w, _ := layerOffSquash(t)
		commitT(t, w, "a.txt", "a\n", "split")
		commitT(t, w, "b.txt", "b\n", "", "HEAD")
		gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
		was := remoteHead(t, w, "codie/x-2")
		failPushOnce(t, w)
		w.run(t, "--apply")
		gitT(t, w.clone, "reset", "-q", "--hard", "HEAD~1")
		// the half that stayed holds more now, so its patch is no longer the recorded one
		if isAmended {
			write(t, filepath.Join(w.clone, "beside.txt"), "beside\n")
			gitT(t, w.clone, "add", "beside.txt")
			gitT(t, w.clone, "commit", "-q", "--amend", "--no-edit")
		}

		got := w.run(t, "--apply")
		isKept := remoteHead(t, w, "codie/x-2") == was
		if got.code != 1 || !isKept || !strings.HasPrefix(got.next, "git cherry-pick ") {
			t.Fatalf("amended %v: exit %d, remote kept %v, want the lost half refused:\n%s", isAmended, got.code, isKept, got.stdout)
		}
		gitT(t, w.clone, strings.Fields(got.next)[1:]...)

		if again := w.run(t, "--apply"); again.code != 0 || gitT(t, w.clone, "show", "origin/codie/x-2:b.txt") != "b" {
			t.Fatalf("amended %v: exit %d, want it pushed once its next brought the half back:\n%s", isAmended, again.code, again.stdout)
		}
	}
}

// what git or the resolving hand left out of a finished rebase is said, never refused: its next has to end in a push
func TestARerunPushesWhatTheResolutionLeftOut(t *testing.T) {
	t.Parallel()
	for _, isMainsSide := range []bool{false, true} {
		w, _ := conflictingLayer(t)
		commitT(t, w, "both.txt", "in both\n", "what main took too")
		commitT(t, w, "own.txt", "own\n", "its own")
		gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
		w.mainMoves(t, "both.txt", "in both\n")

		stopped := w.run(t, "--apply")
		var got ran
		if isMainsSide {
			gitT(t, w.clone, "checkout", "-q", "--ours", "clash.txt")
			gitT(t, w.clone, "add", "clash.txt")
			gitT(t, w.clone, "-c", "core.editor=true", "rebase", "--continue")
			got = w.run(t, "--apply")
		} else {
			got = followContinue(t, w, stopped.next)
		}

		want := map[bool]string{true: "its own", false: "its own\nthe layer's change"}[isMainsSide]
		if got.code != 0 || !isPushed(t, w) || subjectsAboveMain(t, w) != want || strings.Contains(jsonOf(got.data["dropped"]), "«the layer's change»") != isMainsSide {
			t.Errorf("main's side %v: exit %d, above main %q, want it pushed and only what nothing holds named:\n%s", isMainsSide, got.code, subjectsAboveMain(t, w), got.stdout)
		}
	}
}

// after a rewrite whose push failed, a squash keeps every change, so nothing is lost
func TestARerunPushesASquashOfTheRewrite(t *testing.T) {
	t.Parallel()
	w, _ := layerOffSquash(t)
	commitT(t, w, "a.txt", "a\n", "one more")
	failPushOnce(t, w)
	w.run(t, "--apply")
	gitT(t, w.clone, "reset", "-q", "--soft", "HEAD~2")
	gitT(t, w.clone, "commit", "-q", "-m", "both in one")

	got := w.run(t, "--apply")

	if got.code != 0 || !isPushed(t, w) || subjectsAboveMain(t, w) != "both in one" {
		t.Fatalf("exit %d, above main %q:\n%s", got.code, subjectsAboveMain(t, w), got.stdout)
	}
}

// an old base that main itself holds stays under the rewrite, and a main that moved since is followed: neither replays main's commits
func TestAnOntoRerunFinishesOnTheNewestMain(t *testing.T) {
	t.Parallel()
	for _, isBaseOnMain := range []bool{false, true} {
		w, base := conflictingLayer(t)
		if isBaseOnMain {
			gitT(t, w.clone, "fetch", "-q", "origin")
			base = gitT(t, w.clone, "merge-base", "origin/main", "HEAD")
			w.mainMoves(t, "clash.txt", "main's second line\n")
		} else {
			w.mainMoves(t, "later.txt", "later\n")
		}
		stopped := w.run(t, "--onto", base, "--apply")
		if isBaseOnMain {
			for strings.Contains(gitT(t, w.clone, "status"), "rebase in progress") {
				continueByHand(t, w)
			}
		} else {
			// over its own line, so a replay of main's own commits would stop
			w.mainMoves(t, "later.txt", "newer\n")
			continueByHand(t, w)
		}

		got := w.run(t, "--onto", base, "--apply")

		behind := gitT(t, w.clone, "rev-list", "--count", "HEAD..origin/main")
		if stopped.code != 1 || got.code != 0 || !isPushed(t, w) || behind != "0" || strings.Contains(subjectsAboveMain(t, w), "main: ") {
			t.Errorf("base on main %v: exits %d then %d, %s behind, above main %q:\n%s", isBaseOnMain, stopped.code, got.code, behind, subjectsAboveMain(t, w), got.stdout)
		}
	}
}

// a push that landed and lost its answer is no rival's: the remote holds the very commit
func TestAPushThatLostItsAnswerIsALandedOne(t *testing.T) {
	t.Parallel()
	w, _ := layerOffSquash(t)
	hook := filepath.Join(w.clone, ".git/hooks/pre-push")
	write(t, hook, "#!/bin/sh\n[ -n \"$LANDED\" ] && exit 0\nLANDED=1 git push -q --force origin HEAD:refs/heads/codie/x-2\nexit 1\n")
	if err := os.Chmod(hook, 0o755); err != nil {
		t.Fatal(err)
	}

	if got := w.run(t, "--apply"); got.code != 0 || !isPushed(t, w) {
		t.Fatalf("exit %d, want the landed push read as landed:\n%s", got.code, got.stdout)
	}
}

// a revert changes nothing on a main that never had what it reverts, and it is lost all the same once HEAD has that back
func TestARerunNamesALostRevert(t *testing.T) {
	t.Parallel()
	w, _ := layerOffSquash(t)
	commitT(t, w, "a.txt", "a\n", "add a")
	gitT(t, w.clone, "revert", "--no-edit", "HEAD")
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	was := remoteHead(t, w, "codie/x-2")
	failPushOnce(t, w)
	w.run(t, "--apply")
	gitT(t, w.clone, "reset", "-q", "--hard", "HEAD~1")

	got := w.run(t, "--apply")

	if msg := envelopeOf(got).Error; got.code != 1 || remoteHead(t, w, "codie/x-2") != was || !strings.Contains(msg, `«Revert "add a"»`) {
		t.Fatalf("exit %d, want the revert named and the remote kept:\n%s", got.code, got.stdout)
	}
}

// one patch in HEAD stands for one commit: the same change made again after its revert is lost when only the first is back
func TestARerunCountsAPatchOnce(t *testing.T) {
	t.Parallel()
	w, _ := conflictingLayer(t)
	commitT(t, w, "a.txt", "a\n", "add a")
	commitT(t, w, "a.txt", "b\n", "a to b")
	first := gitT(t, w.clone, "rev-parse", "HEAD")
	gitT(t, w.clone, "revert", "--no-edit", "HEAD")
	revert := gitT(t, w.clone, "rev-parse", "HEAD")
	commitT(t, w, "a.txt", "b\n", "a to b again")
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	w.run(t, "--apply")
	gitT(t, w.clone, "rebase", "--abort")
	gitT(t, w.clone, "reset", "-q", "--hard", "origin/main")
	gitT(t, w.clone, "cherry-pick", first+"~1", first, revert)

	got := w.run(t, "--apply")

	if msg := envelopeOf(got).Error; got.code != 1 || !strings.Contains(msg, "«a to b again»") || strings.Contains(msg, "«a to b»") {
		t.Fatalf("exit %d, want the second of the two named alone:\n%s", got.code, got.stdout)
	}
}

// what a rebase left out stays named through an amend, a main that moved and a push that failed, until the push that takes it away
func TestARerunKeepsNamingWhatWasLeftOut(t *testing.T) {
	t.Parallel()
	w, _ := conflictingLayer(t)
	commitT(t, w, "own.txt", "own\n", "its own")
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	w.run(t, "--apply")
	gitT(t, w.clone, "rebase", "--skip")
	gitT(t, w.clone, "commit", "-q", "--amend", "-m", "its own, reworded")
	w.mainMoves(t, "later.txt", "later\n")
	failPushOnce(t, w)

	red := w.run(t, "--apply")
	got := w.run(t, "--apply")

	if red.code != 1 || got.code != 0 || !isPushed(t, w) || !strings.Contains(jsonOf(got.data["dropped"]), "«the layer's change»") {
		t.Fatalf("exits %d then %d, want it pushed with the skipped commit named:\n%s", red.code, got.code, got.stdout)
	}
}

// a layer already off its old base stays so when the rebase that follows main does not start
func TestAnOntoRerunOutlivesAFollowThatDidNotStart(t *testing.T) {
	t.Parallel()
	w, base := layerOffSquash(t)
	failPushOnce(t, w)
	w.run(t, "--onto", base, "--apply")
	w.mainMoves(t, "later.txt", "later\n")
	write(t, filepath.Join(w.clone, "layer.txt"), "half an edit\n")
	dirty := w.run(t, "--onto", base, "--apply")
	gitT(t, w.clone, "checkout", "-q", "--", "layer.txt")

	got := w.run(t, "--onto", base, "--apply")

	if dirty.code != 1 || got.code != 0 || !isPushed(t, w) || subjectsAboveMain(t, w) != "the layer's change" {
		t.Fatalf("exits %d then %d, above main %q:\n%s", dirty.code, got.code, subjectsAboveMain(t, w), got.stdout)
	}
}

// mergeWithWork merges main into the layer and adds a file by hand inside the merge commit
func mergeWithWork(t *testing.T, w *rebaseWorld) {
	t.Helper()
	gitT(t, w.clone, "fetch", "-q", "origin")
	gitT(t, w.clone, "merge", "-q", "--no-ff", "--no-commit", "origin/main")
	write(t, filepath.Join(w.clone, "inside.txt"), "work\n")
	gitT(t, w.clone, "add", "inside.txt")
	gitT(t, w.clone, "commit", "-q", "-m", "merge with work")
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	w.mainMoves(t, "later.txt", "later\n")
}

// a rebase flattens a merge and leaves out what a hand put into it: said on the first run and on a rerun, refused once a reset took it
func TestARebaseSaysWhatAMergeCommitHeld(t *testing.T) {
	t.Parallel()
	for _, how := range []string{"a clean run", "a failed push", "a reset"} {
		t.Run(how, func(t *testing.T) {
			t.Parallel()
			w, _ := layerOffSquash(t)
			mergeWithWork(t, w)
			if how != "a clean run" {
				failPushOnce(t, w)
				w.run(t, "--apply")
			}
			if how == "a reset" {
				gitT(t, w.clone, "reset", "-q", "--hard", "ORIG_HEAD")
				gitT(t, w.clone, "reset", "-q", "--hard", "HEAD~1")
			}

			got := w.run(t, "--apply")

			if how == "a reset" {
				if got.code != 1 || !strings.Contains(envelopeOf(got).Error, "«merge with work»") || !strings.HasPrefix(got.next, "git show --remerge-diff ") {
					t.Fatalf("exit %d, next %q, want the merge named and nothing pushed:\n%s", got.code, got.next, got.stdout)
				}
				return
			}
			if got.code != 0 || !isPushed(t, w) || !strings.Contains(jsonOf(got.data["dropped"]), "«merge with work»") {
				t.Fatalf("exit %d, want it pushed and the merge's own work named:\n%s", got.code, got.stdout)
			}
		})
	}
}

// main once took the change and took it back, so its patch there vouches for nothing
func TestARerunNamesACommitMainTookBack(t *testing.T) {
	t.Parallel()
	w, _ := layerOffSquash(t)
	commitT(t, w, "a.txt", "a\n", "add a")
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	was := remoteHead(t, w, "codie/x-2")
	w.mainMoves(t, "a.txt", "a\n")
	gitT(t, w.side, "revert", "--no-edit", "HEAD")
	gitT(t, w.side, "push", "-q", "origin", "main")
	failPushOnce(t, w)
	w.run(t, "--apply")
	gitT(t, w.clone, "reset", "-q", "--hard", "ORIG_HEAD")
	gitT(t, w.clone, "reset", "-q", "--hard", was+"~1")

	got := w.run(t, "--apply")

	if msg := envelopeOf(got).Error; got.code != 1 || remoteHead(t, w, "codie/x-2") != was || !strings.Contains(msg, "«add a»") {
		t.Fatalf("exit %d, want the lost commit refused:\n%s", got.code, got.stdout)
	}
}

// a reset while the rebase stood paused loses what it had replayed, though git finishes it all the same; a skip is told apart
func TestARerunRefusesAResetInsideThePausedRebase(t *testing.T) {
	t.Parallel()
	// a reset to where the pause stands takes back the conflict alone, as a skip does
	for _, c := range []struct {
		to                string
		isLost, isAmended bool
	}{{"origin/main", true, false}, {"origin/main", true, true}, {"HEAD", false, false}} {
		to, isLost := c.to, c.isLost
		w, _ := layerOffSquash(t)
		commitT(t, w, "clash.txt", "the layer's line\n", "clashes")
		commitT(t, w, "own.txt", "own\n", "its own")
		gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
		was := remoteHead(t, w, "codie/x-2")
		w.mainMoves(t, "clash.txt", "main's line\n")
		w.run(t, "--apply")
		gitT(t, w.clone, "reset", "-q", "--hard", to)
		gitT(t, w.clone, "-c", "core.editor=true", "rebase", "--continue")
		// git's finished head leaves the branch, and the reset stays what it was
		if c.isAmended {
			gitT(t, w.clone, "commit", "-q", "--amend", "-m", "its own, said better")
		}

		got := w.run(t, "--apply")

		if isLost && (got.code != 1 || remoteHead(t, w, "codie/x-2") != was || !strings.Contains(envelopeOf(got).Error, "«the layer's change»")) {
			t.Errorf("reset to %s: exit %d, want what it took named and nothing pushed:\n%s", to, got.code, got.stdout)
		}
		if !isLost && (got.code != 0 || !isPushed(t, w) || !strings.Contains(jsonOf(got.data["dropped"]), "«clashes»")) {
			t.Errorf("reset to %s: exit %d, want it pushed and the commit left out named:\n%s", to, got.code, got.stdout)
		}
	}
}

// a record left behind says nothing of a branch pushed by hand since, of a new one under its name, or after a rebase that never started
func TestAStaleRecordNeverRefusesALawfulBranch(t *testing.T) {
	t.Parallel()
	for _, how := range []string{"pushed by hand", "a new branch", "never started"} {
		t.Run(how, func(t *testing.T) {
			t.Parallel()
			w, _ := layerOffSquash(t)
			commitT(t, w, "debug.txt", "debug\n", "debug")
			if how == "never started" {
				write(t, filepath.Join(w.clone, "layer.txt"), "half an edit\n")
				w.run(t, "--apply")
				gitT(t, w.clone, "checkout", "-q", "--", "layer.txt")
			} else {
				gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
				failPushOnce(t, w)
				w.run(t, "--apply")
			}
			if how == "a new branch" {
				gitT(t, w.clone, "switch", "-q", "--detach", "origin/main")
				gitT(t, w.clone, "branch", "-q", "-D", "codie/x-2")
				gitT(t, w.clone, "push", "-q", "origin", ":codie/x-2")
				gitT(t, w.clone, "switch", "-q", "-c", "codie/x-2")
			} else {
				gitT(t, w.clone, "reset", "-q", "--hard", "HEAD~1")
			}
			if how == "pushed by hand" {
				gitT(t, w.clone, "push", "-q", "--force", "origin", "codie/x-2")
			}
			commitT(t, w, "new.txt", "new\n", "new work")

			if got := w.run(t, "--apply"); got.code != 0 || !isPushed(t, w) || strings.Contains(subjectsAboveMain(t, w), "debug") {
				t.Fatalf("exit %d, above main %q:\n%s", got.code, subjectsAboveMain(t, w), got.stdout)
			}
		})
	}
}

func TestARerunTakesAnAmendUnderANewMessage(t *testing.T) {
	t.Parallel()
	for _, isLost := range []bool{false, true} {
		t.Run(fmt.Sprintf("a commit lost beside it %v", isLost), func(t *testing.T) {
			t.Parallel()
			w, _ := conflictingLayer(t)
			if isLost {
				write(t, filepath.Join(w.clone, "more.txt"), "more\n")
				gitT(t, w.clone, "add", "more.txt")
				gitT(t, w.clone, "commit", "-q", "-m", "one more", "--date=2026-01-02T03:04:05Z")
			}
			w.run(t, "--apply")
			gitT(t, w.clone, "rebase", "--abort")
			if isLost {
				gitT(t, w.clone, "reset", "-q", "--hard", "HEAD~1")
			}
			// what clashed is out of the amend, so the rerun meets no conflict
			gitT(t, w.clone, "show", "origin/main:clash.txt")
			gitT(t, w.clone, "checkout", "-q", "origin/main", "--", "clash.txt")
			write(t, filepath.Join(w.clone, "beside.txt"), "the change, put elsewhere\n")
			gitT(t, w.clone, "add", "beside.txt")
			gitT(t, w.clone, "commit", "-q", "--amend", "-m", "another name for it")

			got := w.run(t, "--apply")

			msg := envelopeOf(got).Error
			if isLost && (got.code != 1 || !strings.Contains(msg, "«one more»") || strings.Contains(msg, "«the layer's change»")) {
				t.Errorf("exit %d, %q: want the lost commit alone named", got.code, msg)
			}
			if !isLost && (strings.Contains(msg, "the head this verb rewrote") || got.code != 0) {
				t.Errorf("exit %d: the amend reads as lost: %s", got.code, msg)
			}
		})
	}
}

// the branch was never landed by this record, so an empty landing meets the remote's empty answer
func TestAnOldRecordIsNotAskedOnceItsRemoteBranchIsGone(t *testing.T) {
	t.Parallel()
	w, _ := conflictingLayer(t)
	gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
	w.run(t, "--apply")
	gitT(t, w.clone, "rebase", "--abort")
	gitT(t, w.clone, "push", "-q", "origin", ":codie/x-2")
	gitT(t, w.clone, "switch", "-q", "-C", "codie/x-2", "origin/main")
	commitT(t, w, "new.txt", "new\n", "new work")

	if got := w.run(t, "--apply"); got.code != 0 || !isPushed(t, w) {
		t.Fatalf("exit %d, want the new branch pushed:\n%s", got.code, got.stdout)
	}
}

// two commits of one second: the amend that stands under a new name is one of them, and says nothing for the other
func TestAnAmendNeverVouchesForALostCommitOfItsSecond(t *testing.T) {
	t.Parallel()
	w, _ := conflictingLayer(t)
	const second = "2026-01-02T03:04:05Z"
	gitT(t, w.clone, "commit", "-q", "--amend", "--no-edit", "--date="+second)
	write(t, filepath.Join(w.clone, "more.txt"), "more\n")
	gitT(t, w.clone, "add", "more.txt")
	gitT(t, w.clone, "commit", "-q", "-m", "one more", "--date="+second)
	gitT(t, w.clone, "push", "-q", "--force", "origin", "codie/x-2")
	w.run(t, "--apply")
	gitT(t, w.clone, "rebase", "--abort")
	gitT(t, w.clone, "reset", "-q", "--hard", "HEAD~1")
	// the first one's change whole, one file more, another message
	write(t, filepath.Join(w.clone, "beside.txt"), "beside\n")
	gitT(t, w.clone, "add", "beside.txt")
	gitT(t, w.clone, "commit", "-q", "--amend", "-m", "another name for it")

	got := w.run(t, "--apply")

	if msg := envelopeOf(got).Error; got.code != 1 || !strings.Contains(msg, "«one more»") {
		t.Fatalf("exit %d, %q: want the lost commit named", got.code, msg)
	}
}

// two commits of one second, the first redone as two: neither half stands for the second one, under any name
func TestACommitRedoneAsTwoNeverVouchesForALostOne(t *testing.T) {
	t.Parallel()
	for half, lostIn := range map[string]string{"its own name": "clash.txt", "a new name": "more.txt", "a new name, the lost one's file": "beside.txt"} {
		t.Run(half, func(t *testing.T) {
			t.Parallel()
			w, _ := conflictingLayer(t)
			const second = "2026-01-02T03:04:05Z"
			write(t, filepath.Join(w.clone, "beside.txt"), "beside\n")
			gitT(t, w.clone, "add", "beside.txt")
			gitT(t, w.clone, "commit", "-q", "--amend", "--no-edit", "--date="+second)
			first := gitT(t, w.clone, "rev-parse", "HEAD")
			write(t, filepath.Join(w.clone, lostIn), "beside\nmore\n")
			gitT(t, w.clone, "add", lostIn)
			gitT(t, w.clone, "commit", "-q", "-m", "one more", "--date="+second)
			gitT(t, w.clone, "push", "-q", "--force", "origin", "codie/x-2")
			was := remoteHead(t, w, "codie/x-2")
			w.run(t, "--apply")
			gitT(t, w.clone, "rebase", "--abort")
			gitT(t, w.clone, "reset", "-q", "--hard", "origin/main")
			write(t, filepath.Join(w.clone, "clash.txt"), "resolved\n")
			gitT(t, w.clone, "commit", "-q", "-a", "-C", first)
			write(t, filepath.Join(w.clone, "beside.txt"), "beside\n")
			gitT(t, w.clone, "add", "beside.txt")
			gitT(t, w.clone, "commit", "-q", "-C", first)
			if half != "its own name" {
				gitT(t, w.clone, "commit", "-q", "--amend", "-m", "the rest of it")
			}

			got := w.run(t, "--apply")

			if msg := envelopeOf(got).Error; got.code != 1 || !strings.Contains(msg, "«one more»") || remoteHead(t, w, "codie/x-2") != was {
				t.Fatalf("exit %d, %q: want the lost commit named and no push", got.code, msg)
			}
		})
	}
}

// a branch no remote had at the record, pushed by hand since and squashed into main: the same name anew is another branch. one whose
// commit main never took is still the recorded one
func TestARecordOfABranchNeverPushedEndsWithItsSquash(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name               string
		isSquashed, isLate bool
	}{{"squashed", true, false}, {"squashed, and main wrote over it since", true, true}, {"never landed", false, false}, {"a commit reset away before the squash", false, false}} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w, _ := conflictingLayer(t)
			gitT(t, w.clone, "push", "-q", "origin", ":codie/x-2")
			// main holds the last text of é.txt alone, never the first one
			commitT(t, w, "é.txt", "one\n", "a first text")
			commitT(t, w, "é.txt", "two\n", "a second text")
			w.run(t, "--apply")
			isReset := strings.Contains(c.name, "reset away")
			if isReset {
				gitT(t, w.clone, "reset", "-q", "--hard", "origin/main")
				gitT(t, w.clone, "-c", "core.editor=true", "rebase", "--continue")
			} else {
				continueByHand(t, w)
			}
			if c.isSquashed || isReset {
				gitT(t, w.clone, "push", "-q", "origin", "codie/x-2")
				gitT(t, w.clone, "switch", "-q", "--detach", "origin/main")
				gitT(t, w.clone, "merge", "-q", "--squash", "codie/x-2")
				gitT(t, w.clone, "commit", "-q", "-m", "the layer, squashed")
				gitT(t, w.clone, "push", "-q", "origin", "HEAD:main", ":codie/x-2")
			}
			if c.isLate {
				w.mainMoves(t, "é.txt", "main's later text\n")
			}
			gitT(t, w.clone, "fetch", "-q", "origin")
			gitT(t, w.clone, "switch", "-q", "-C", "codie/x-2", "origin/main")
			commitT(t, w, "new.txt", "new\n", "new work")

			got := w.run(t, "--apply")

			if c.isSquashed != (got.code == 0 && isPushed(t, w)) || !c.isSquashed && !strings.Contains(got.stdout, "the head this verb rewrote") {
				t.Fatalf("exit %d, want it taken as a new branch %v:\n%s", got.code, c.isSquashed, got.stdout)
			}
		})
	}
}
