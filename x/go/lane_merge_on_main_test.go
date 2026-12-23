package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// mergeStoppedOn leaves a merge standing on the branch: conflicting in readme.txt or not, with a stranger's file staged beside it
func mergeStoppedOn(t *testing.T, branch string, conflict bool) string {
	t.Helper()
	dir := repo(t)
	gitT(t, dir, "switch", "-q", "-c", "other")
	write(t, filepath.Join(dir, "theirs.txt"), "from the other branch\n")
	if conflict {
		write(t, filepath.Join(dir, "readme.txt"), "the other branch's line\n")
	}
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "other")
	gitT(t, dir, "switch", "-q", "main")
	if branch != "main" {
		gitT(t, dir, "switch", "-q", "-c", branch)
	}
	write(t, filepath.Join(dir, "sub/ours.txt"), "one\n")
	if conflict {
		write(t, filepath.Join(dir, "readme.txt"), "this branch's line\n")
	}
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "ours")
	if conflict {
		// gitT ends the test on the exit 1 a conflict answers
		merge := exec.Command("git", "-c", "user.name=fixture", "-c", "user.email=fixture@example.com", "merge", "-q", "--no-commit", "other")
		merge.Dir, merge.Env = dir, cleanEnv()
		_ = merge.Run()
	} else {
		gitT(t, dir, "merge", "-q", "--no-commit", "other")
	}
	if !midMerge(dir) {
		t.Fatal("the fixture holds no merge")
	}
	write(t, filepath.Join(dir, "stranger.txt"), "a stranger's\n")
	gitT(t, dir, "add", "stranger.txt")
	write(t, filepath.Join(dir, "sub/ours.txt"), "two\n")
	return dir
}

func TestAMergeOnMainIsEndedByItsOwnerAlone(t *testing.T) {
	t.Parallel()
	calls := map[string]func(dir string) (cwd string, args []string){
		"a commit in it": func(dir string) (string, []string) { return dir, []string{"commit", "", "--", "sub/ours.txt"} },
		"from a subfolder": func(dir string) (string, []string) {
			return filepath.Join(dir, "sub"), []string{"commit", "", "--", "ours.txt"}
		},
		"a commit by --repo": func(dir string) (string, []string) {
			return repo(t), []string{"commit", "--repo", dir, "", "--", "sub/ours.txt"}
		},
		"merge-main": func(dir string) (string, []string) { return dir, []string{"merge-main"} },
	}
	for name, call := range calls {
		t.Run(name, func(t *testing.T) {
			dir := mergeStoppedOn(t, "main", false)
			before := gitT(t, dir, "rev-parse", "HEAD")
			cwd, args := call(dir)
			for i := range args {
				if args[i] == "" {
					args[i] = message(t)
				}
			}

			got := xIn(t, cwd, nil, append([]string{"lane"}, args...)...)

			said := envelopeOf(got).Error
			if got.code != 1 || !strings.Contains(said, "stranger.txt") || !strings.Contains(said, "theirs.txt") {
				t.Fatalf("exit %d, error %q, want a refusal naming all that is staged", got.code, said)
			}
			if gitT(t, dir, "rev-parse", "HEAD") != before || !midMerge(dir) {
				t.Error("the merge was ended or HEAD moved")
			}
			if staged := gitT(t, dir, "diff", "--cached", "--name-only"); strings.Contains(staged, "sub/ours.txt") {
				t.Errorf("staged %q: the refusal came after the stage", staged)
			}
			_, rest, _ := strings.Cut(got.next, "`git -C ")
			root, tail, _ := strings.Cut(rest, " ")
			if command, _, _ := strings.Cut(tail, "`"); command != "commit --no-edit" {
				t.Fatalf("next %q, want the owner's `git -C <root> commit --no-edit`", got.next)
			}
			gitT(t, root, "commit", "-q", "--no-edit")
			if parents := gitT(t, dir, "show", "-s", "--format=%P", "HEAD"); len(strings.Fields(parents)) != 2 {
				t.Errorf("parents %q, want the merge ended by the printed command", parents)
			}
		})
	}
}

// git refuses a commit beside a cherry-pick or a revert only once this one's file is staged into it
func TestACherryPickOrARevertOnMainIsEndedByItsOwnerAlone(t *testing.T) {
	t.Parallel()
	for _, standing := range []string{"cherry-pick", "revert"} {
		t.Run(standing, func(t *testing.T) {
			t.Parallel()
			dir := repo(t)
			for _, line := range []string{"two\n", "three\n"} {
				write(t, filepath.Join(dir, "readme.txt"), line)
				gitT(t, dir, "commit", "-q", "-am", line)
			}
			// gitT ends the test on the exit 1 a conflict answers
			stop := exec.Command("git", "-c", "user.name=fixture", "-c", "user.email=fixture@example.com", standing, "HEAD~1")
			stop.Dir, stop.Env = dir, cleanEnv()
			_ = stop.Run()
			write(t, filepath.Join(dir, "stranger.txt"), "a stranger's\n")
			gitT(t, dir, "add", "stranger.txt")
			write(t, filepath.Join(dir, "mine.txt"), "mine\n")
			index := gitT(t, dir, "status", "--porcelain")

			got := xIn(t, dir, nil, "lane", "commit", message(t), "--", "mine.txt")

			if said := envelopeOf(got).Error; got.code != 1 || !strings.Contains(said, "mid-"+standing+" on main") || !strings.Contains(said, "stranger.txt") || !strings.Contains(got.next, standing+" --continue`") {
				t.Errorf("exit %d, error %q, next %q", got.code, said, got.next)
			}
			if now := gitT(t, dir, "status", "--porcelain"); now != index {
				t.Errorf("the index moved from %q to %q", index, now)
			}
		})
	}
}

func TestAConflictOnMainNamesTheOwnersCommands(t *testing.T) {
	t.Parallel()
	dir := mergeStoppedOn(t, "main", true)

	got := xIn(t, dir, nil, "lane", "merge-main")

	if got.code != 1 || !strings.Contains(envelopeOf(got).Error, "conflicts: readme.txt; staged there") || !strings.Contains(got.next, " add readme.txt`, then `git -C ") {
		t.Errorf("exit %d, error %q, next %q", got.code, envelopeOf(got).Error, got.next)
	}
}

// the merge this very call stops on a conflict gets the same way out, never lane commit, which refuses it
func TestMergeMainStoppedOnMainNeverNamesLaneCommit(t *testing.T) {
	t.Parallel()
	origin := repo(t)
	clone := filepath.Join(t.TempDir(), "clone")
	gitT(t, origin, "clone", "-q", origin, clone)
	write(t, filepath.Join(clone, "readme.txt"), "the clone's line\n")
	gitT(t, clone, "commit", "-q", "-am", "clone edits readme")
	write(t, filepath.Join(origin, "readme.txt"), "origin's line\n")
	gitT(t, origin, "commit", "-q", "-am", "origin edits readme")

	got := xIn(t, clone, nil, "lane", "merge-main")

	if got.code != 1 || strings.Contains(got.next, "x lane commit") || !strings.Contains(got.next, "commit --no-edit`") {
		t.Errorf("exit %d, next %q", got.code, got.next)
	}
}

func TestAMergeOnMainWhoseFilesDoNotListSaysSo(t *testing.T) {
	t.Parallel()
	dir := mergeStoppedOn(t, "main", false)
	write(t, filepath.Join(dir, ".git/index"), "torn")

	if fail := standingOnMainFail(dir, "merge"); strings.Contains(fail.Msg, "nothing") || strings.Contains(fail.Next, "commit") {
		t.Errorf("%s · %s", fail.Msg, fail.Next)
	}
}

// a red commit-msg hook leaves the merge standing with no conflict
func TestAMergeAHookStoppedOnMainNamesTheOwnersCommand(t *testing.T) {
	t.Parallel()
	clone := mainAhead(t)
	gitT(t, clone, "switch", "-q", "main")
	write(t, filepath.Join(clone, "ours.txt"), "ours\n")
	gitT(t, clone, "add", ".")
	gitT(t, clone, "commit", "-q", "-m", "ours")
	hook := filepath.Join(clone, ".git/hooks/commit-msg")
	write(t, hook, "#!/bin/sh\necho the hook said no >&2\nexit 1\n")
	if err := os.Chmod(hook, 0o755); err != nil {
		t.Fatal(err)
	}

	got := xIn(t, clone, nil, "lane", "merge-main")

	if got.code != 1 || !strings.Contains(got.next, "commit --no-edit`") || !strings.Contains(envelopeOf(got).Error, "new.txt") {
		t.Errorf("exit %d, error %q, next %q", got.code, envelopeOf(got).Error, got.next)
	}
}

func TestAMergeOnALanesBranchIsConcludedByLaneCommit(t *testing.T) {
	t.Parallel()
	dir := mergeStoppedOn(t, "side", false)

	got := xIn(t, dir, nil, "lane", "commit", message(t), "--", "sub/ours.txt")

	if parents := gitT(t, dir, "show", "-s", "--format=%P", "HEAD"); got.code != 0 || len(strings.Fields(parents)) != 2 {
		t.Errorf("exit %d, parents %q, want the merge concluded\n%s", got.code, parents, got.stdout)
	}
}

// the ci jobs take minutes, and a peer may start a merge meanwhile: the commit reads it again right before git runs
func TestAMergeStartedDuringTheCiJobsStopsTheCommit(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "package.json"), `{"scripts":{"typecheck":"tsc"}}`)
	write(t, filepath.Join(dir, "a.ts"), "export {};\n")
	before := gitT(t, dir, "rev-parse", "HEAD")
	manager := filepath.Join(t.TempDir(), "manager")
	if err := os.WriteFile(manager, []byte("#!/bin/sh\necho "+before+" > "+filepath.Join(dir, ".git/MERGE_HEAD")+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}

	got := xIn(t, dir, []string{"X_PACKAGE_MANAGER=" + manager}, "lane", "commit", message(t), "--", "a.ts")

	if got.code != 1 || !strings.Contains(envelopeOf(got).Error, "is mid-merge on main") || gitT(t, dir, "rev-parse", "HEAD") != before {
		t.Errorf("exit %d, error %q, want the merge seen and HEAD unmoved", got.code, envelopeOf(got).Error)
	}
}
