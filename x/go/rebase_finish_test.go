package main

import (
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
	gitT(t, w.clone, strings.Fields(git)[1:]...)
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
