package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func realPath(t *testing.T, path string) string {
	t.Helper()
	real, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return real
}

// undone runs the undo line as a shell reads it, in a fresh clone of github's main, and wants the tree of the commit it goes back to
func (w landWorld) undone(t *testing.T, undo, back string) {
	t.Helper()
	clone := filepath.Join(t.TempDir(), "clone")
	gitT(t, w.main, "clone", "-q", w.origin, clone)
	_, line, _ := strings.Cut(undo, " && ")
	line, _, _ = strings.Cut(line, " && x lane push")
	run := exec.Command("sh", "-c", line)
	run.Dir, run.Env = clone, append(cleanEnv(), "GIT_AUTHOR_NAME=f", "GIT_AUTHOR_EMAIL=f@example.com", "GIT_COMMITTER_NAME=f", "GIT_COMMITTER_EMAIL=f@example.com")
	said, err := run.CombinedOutput()
	if left := gitT(t, clone, "diff", "--stat", back, "HEAD"); err != nil || left != "" || gitT(t, clone, "status", "--porcelain") != "" {
		t.Errorf("the undo leaves a difference (%v):\n%s\n%s\n%s", err, undo, said, left)
	}
}

func (w landWorld) commits(t *testing.T, tree, file, text string) {
	t.Helper()
	write(t, filepath.Join(tree, file), text)
	gitT(t, tree, "add", ".")
	gitT(t, tree, "commit", "-q", "-m", "writes "+file)
}

// github cannot be reached until the returned call
func (w landWorld) cutOff(t *testing.T) (back func()) {
	t.Helper()
	gitT(t, w.main, "config", "--unset-all", "url."+w.origin+".pushInsteadOf")
	gitT(t, w.main, "config", "url."+w.origin+"-gone.pushInsteadOf", "https://github.com/o/r.git")
	return func() {
		gitT(t, w.main, "config", "url."+w.origin+".pushInsteadOf", "https://github.com/o/r.git")
		gitT(t, w.main, "config", "--unset-all", "url."+w.origin+"-gone.pushInsteadOf")
	}
}

// a peer lands on github's main past this mac's main
func (w landWorld) rivalPushes(t *testing.T, file, text string) string {
	t.Helper()
	other := filepath.Join(t.TempDir(), "rival")
	gitT(t, w.main, "clone", "-q", w.origin, other)
	w.commits(t, other, file, text)
	gitT(t, other, "push", "-q", w.origin, "HEAD:main")
	return gitT(t, other, "rev-parse", "HEAD")
}

// FRM-786 exit 14: whatever the branch held and however many tries it took, one line brings back all but the landing
func TestTheUndoOfABranch(t *testing.T) {
	t.Parallel()
	for name, prepare := range map[string]func(t *testing.T, w landWorld) (back string){
		"a conflict its merge settled": func(t *testing.T, w landWorld) string {
			w.commits(t, w.main, "shared.txt", "a peer's own words\n")
			gitT(t, w.main, "push", "-q", "origin", "main")
			gitT(t, w.tree, "merge", "-q", "-s", "ours", "--no-commit", "main")
			w.commits(t, w.tree, "shared.txt", "both words\n")
			return "main"
		},
		"an empty commit": func(t *testing.T, w landWorld) string {
			gitT(t, w.tree, "commit", "-q", "--allow-empty", "-m", "runs ci again")
			return "main"
		},
		"a fix main took too": func(t *testing.T, w landWorld) string {
			w.commits(t, w.tree, "pick.txt", "needed by both\n")
			gitT(t, w.main, "cherry-pick", landed)
			gitT(t, w.main, "push", "-q", "origin", "main")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
			return "main"
		},
		"a second try after a lost connection": func(t *testing.T, w landWorld) string {
			defer w.cutOff(t)()
			w.land(t, "--apply")
			return w.old
		},
		"a fix after a hook's red": func(t *testing.T, w landWorld) string {
			hook := filepath.Join(w.main, ".git/hooks/pre-push")
			write(t, hook, "#!/bin/sh\nexit 1\n")
			w.land(t, "--apply")
			write(t, hook, "#!/bin/sh\nexit 0\n")
			w.commits(t, w.tree, "fix.txt", "the fix\n")
			return w.old
		},
		"a second landing after one that went out": func(t *testing.T, w landWorld) string {
			w.land(t, "--apply")
			w.commits(t, w.main, "between.txt", "a peer's\n")
			gitT(t, w.main, "push", "-q", "origin", "main")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
			w.commits(t, w.tree, "more.txt", "more\n")
			return "main"
		},
		"a peer's commit between two tries": func(t *testing.T, w landWorld) string {
			back := w.cutOff(t)
			w.land(t, "--apply")
			back()
			w.commits(t, w.main, "between.txt", "a peer's\n")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
			w.commits(t, w.tree, "fix.txt", "the fix\n")
			gitT(t, w.main, "branch", "want", w.old)
			want := filepath.Join(t.TempDir(), "want")
			gitT(t, w.main, "worktree", "add", "-q", want, "want")
			w.commits(t, want, "between.txt", "a peer's\n")
			gitT(t, want, "push", "-q", w.origin, "want")
			return "origin/want"
		},
		"a rival's push between two tries": func(t *testing.T, w landWorld) string {
			back := w.cutOff(t)
			w.land(t, "--apply")
			back()
			rival := w.rivalPushes(t, "rival.txt", "a rival's\n")
			gitT(t, w.tree, "fetch", "-q", "origin", "main")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "origin/main")
			return rival
		},
		"main taken back, and landed on again": func(t *testing.T, w landWorld) string {
			back := w.cutOff(t)
			w.land(t, "--apply")
			back()
			gitT(t, w.main, "reset", "-q", "--hard", w.old)
			w.commits(t, w.tree, "fix.txt", "the fix\n")
			return w.old
		},
		"github's main in the first try, and more of it later": func(t *testing.T, w landWorld) string {
			takeIn := func() {
				gitT(t, w.tree, "fetch", "-q", "origin", "main")
				gitT(t, w.tree, "merge", "-q", "--no-edit", "origin/main")
			}
			w.rivalPushes(t, "first.txt", "a rival's\n")
			takeIn()
			back := w.cutOff(t)
			w.land(t, "--apply")
			back()
			w.commits(t, w.main, "between.txt", "a peer's\n")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
			rival := w.rivalPushes(t, "second.txt", "a rival's\n")
			takeIn()
			w.commits(t, w.tree, "fix.txt", "the fix\n")
			want := filepath.Join(t.TempDir(), "want")
			gitT(t, w.main, "worktree", "add", "-q", "-b", "want", want, rival)
			w.commits(t, want, "between.txt", "a peer's\n")
			gitT(t, want, "push", "-q", w.origin, "want")
			return "origin/want"
		},
		"a reflog that was cleared": func(t *testing.T, w landWorld) string {
			gitT(t, w.main, "config", "core.logAllRefUpdates", "false")
			gitT(t, w.main, "reflog", "expire", "--expire=now", "--all")
			if err := os.Remove(filepath.Join(w.main, ".git/logs/refs/heads/main")); err != nil {
				t.Fatal(err)
			}
			return "main"
		},
		"main ahead here and on github": func(t *testing.T, w landWorld) string {
			w.rivalPushes(t, "rival.txt", "a rival's\n")
			w.commits(t, w.main, "waits.txt", "a peer's\n")
			gitT(t, w.tree, "fetch", "-q", "origin", "main")
			gitT(t, w.main, "branch", "want", "main")
			want := filepath.Join(t.TempDir(), "want")
			gitT(t, w.main, "worktree", "add", "-q", want, "want")
			gitT(t, want, "merge", "-q", "--no-edit", "origin/main")
			gitT(t, want, "push", "-q", w.origin, "want")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
			gitT(t, w.tree, "merge", "-q", "--no-edit", "origin/main")
			return "origin/want"
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newLandWorld(t, `[]`)
			back := prepare(t, w)
			if back == "main" {
				back = gitT(t, w.main, "rev-parse", "main")
			}

			got := w.land(t, "--apply")

			if got.code != 0 || originHolds(t, w.origin, "main") != gitT(t, w.tree, "rev-parse", "HEAD") {
				t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
			}
			w.undone(t, fmt.Sprint(got.data["undo"]), back)
			if waited, _ := got.data["waiting"].([]any); len(waited) != map[string]int{"a peer's commit between two tries": 1, "github's main in the first try, and more of it later": 1, "main ahead here and on github": 1}[name] {
				t.Errorf("waiting names %v", waited)
			}
			if brings, _ := got.data["commits"].([]any); name == "a fix after a hook's red" && len(brings) != 3 {
				t.Errorf("the first try's commits are the branch's own: %v", brings)
			}
		})
	}
}

func TestALandingThatChangesNoFileHasNoUndo(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.land(t, "--apply")
	gitT(t, w.tree, "commit", "-q", "--allow-empty", "-m", "runs ci again")
	if got := w.land(t, "--apply"); got.code != 0 || got.data["undo"] != nil {
		t.Errorf("exit %d, undo %v", got.code, got.data["undo"])
	}
	// it only joins the two mains
	w.rivalPushes(t, "rival.txt", "a rival's\n")
	w.commits(t, w.main, "waits.txt", "a peer's\n")
	gitT(t, w.tree, "fetch", "-q", "origin", "main")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main", "origin/main")
	if got := w.land(t, "--apply"); got.code != 0 || got.data["undo"] != nil {
		t.Errorf("the two mains joined: exit %d, undo %v", got.code, got.data["undo"])
	}
}

// a peer wrote over the first try's file before the second one landed: half the reverts would run
func TestTheUndoNeverStopsHalfWay(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	back := w.cutOff(t)
	w.land(t, "--apply")
	back()
	first := gitT(t, w.tree, "log", "--no-merges", "--format=%h", w.old+"..HEAD")
	w.commits(t, w.main, "one.txt", "a peer's\n")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	w.commits(t, w.tree, "fix.txt", "the fix\n")

	got := w.land(t, "--apply")

	undo := fmt.Sprint(got.data["undo"])
	if got.code != 0 || !strings.HasPrefix(undo, undoneByHand+gitT(t, w.tree, "rev-parse", "--short", "HEAD")) {
		t.Errorf("exit %d, undo %s", got.code, undo)
	}
	for sha := range strings.FieldsSeq(first) {
		if !strings.Contains(undo, sha) {
			t.Errorf("%s goes unnamed: %s", sha, undo)
		}
	}
}

func TestTheUndoSaysWhenNoOneRevertDoes(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	w.rivalPushes(t, "same.txt", "a rival's\n")
	w.commits(t, w.main, "same.txt", "a peer's\n")
	gitT(t, w.tree, "fetch", "-q", "origin", "main")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "main")
	gitT(t, w.tree, "merge", "-q", "-s", "ours", "--no-edit", "origin/main")

	got := w.land(t, "--apply")

	if undo := fmt.Sprint(got.data["undo"]); got.code != 0 || !strings.HasPrefix(undo, undoneByHand) {
		t.Errorf("exit %d, undo %s", got.code, undo)
	}
}

// what a rival's push refused is no hook's red, and a tree whose folder is gone holds no work
func TestLandABranchReadsTheRemoteAndTheDisk(t *testing.T) {
	t.Parallel()
	w := newLandWorld(t, `[]`)
	once := filepath.Join(t.TempDir(), "once")
	write(t, filepath.Join(w.main, ".git/hooks/pre-push"), "#!/bin/sh\n[ -e "+once+" ] && exit 0\n: > "+once+"\nunset GIT_DIR\ncd "+w.origin+"\ngit update-ref refs/heads/main $(git -c user.name=r -c user.email=r@example.com commit-tree -p main -m rival 'main^{tree}')\n")
	if got := w.land(t, "--apply"); got.code != 1 || !strings.Contains(got.stdout, "origin's main moved on meanwhile") || !strings.HasPrefix(got.next, landDoor) {
		t.Errorf("a rival's push: exit %d, next %q\n%s", got.code, got.next, got.stdout)
	}
	gitT(t, w.tree, "fetch", "-q", "origin", "main")
	gitT(t, w.tree, "merge", "-q", "--no-edit", "origin/main")
	if err := os.Rename(w.tree, w.tree+"-gone"); err != nil {
		t.Fatal(err)
	}
	if got := xIn(t, w.main, w.env, "lane", "land-on-main", landed, "--apply"); got.code != 0 {
		t.Errorf("a tree with no folder: exit %d\n%s", got.code, got.stdout)
	}
}
