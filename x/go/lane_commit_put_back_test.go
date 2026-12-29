package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// a peer stages, flags and commits beside a commit whose test goes red: only what this call staged goes back
func TestARefusedCommitPutsBackItsOwnStagingAlone(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	files := map[string]string{
		"d/a.ts": "1\n", "d/half.md": "1\n", "d/peer.md": "1\n", "d/taken.md": "1\n", "d/hidden.md": "1\n", "d/old.md": "1\n", "d/again.md": "1\n", "d/kept-empty.md": "", "other.md": "1\n",
		"package.json": `{"scripts":{"test":"sh peer.sh"}}`,
		"peer.sh": `set -e
echo peer > d/peer.md; git add d/peer.md; echo later > d/peer.md
echo peer > other.md; git commit -q -m peer --no-verify -- other.md d/taken.md
exit 1
`,
	}
	for name, text := range files {
		write(t, filepath.Join(dir, name), text)
	}
	commitAll(t, dir)
	for name, text := range map[string]string{"d/a.ts": "2\n", "d/half.md": "half\n", "d/taken.md": "2\n", "d/peer.md": "2\n", "d/new.md": "new\n", "d/none.md": "", "d/gone.md": "x\n", "d/empty.md": "", "d/.gitignore": "*.log\n", "d/a.log": "x\n"} {
		write(t, filepath.Join(dir, name), text)
	}
	gitT(t, dir, "add", "d/half.md", "d/empty.md")
	gitT(t, dir, "add", "-f", "-N", "d/new.md", "d/none.md", "d/gone.md", "d/a.log")
	// HEAD's own, taken out and said to come again
	gitT(t, dir, "rm", "-q", "--cached", "d/again.md")
	gitT(t, dir, "add", "-N", "d/again.md")
	gitT(t, dir, "mv", "d/old.md", "d/moved.md")
	gitT(t, dir, "update-index", "--skip-worktree", "d/hidden.md")
	write(t, filepath.Join(dir, "d/half.md"), "whole\n")
	write(t, filepath.Join(dir, "d/empty.md"), "filled\n")
	write(t, filepath.Join(dir, "d/hidden.md"), "secret\n")
	if err := os.Rename(filepath.Join(dir, "d/gone.md"), filepath.Join(t.TempDir(), "gone.md")); err != nil {
		t.Fatal(err)
	}
	was := gitT(t, dir, "status", "--porcelain", "--no-renames")
	msg := filepath.Join(t.TempDir(), "msg.txt")
	write(t, msg, "m\n")

	got := xIn(t, dir, []string{"X_STATE=" + t.TempDir()}, "lane", "commit", msg, "--", "d")

	want := strings.NewReplacer(" M d/peer.md\n", "MM d/peer.md\n", " M d/taken.md\n", "").Replace(was)
	if now := gitT(t, dir, "status", "--porcelain", "--no-renames"); got.code != 1 || now != want || !strings.Contains(was, " D d/gone.md") {
		t.Errorf("exit %d, status\n%swant\n%s%s", got.code, now, want, got.stdout)
	}
	if half, peer := gitT(t, dir, "show", ":d/half.md"), gitT(t, dir, "show", ":d/peer.md"); half != "half" || peer != "peer" {
		t.Errorf("the index holds %q and the peer's %q", half, peer)
	}
	if flagged := gitT(t, dir, "ls-files", "-v", "d/hidden.md"); !strings.HasPrefix(flagged, "S ") {
		t.Errorf("the skip-worktree flag is gone: %q", flagged)
	}
}

func TestARefusedMergeCommitKeepsItsConflictOpen(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "a.md"), "base\n")
	commitAll(t, dir)
	gitT(t, dir, "checkout", "-q", "-b", "codie/x")
	write(t, filepath.Join(dir, "a.md"), "lane\n")
	commitAll(t, dir)
	gitT(t, dir, "checkout", "-q", "main")
	write(t, filepath.Join(dir, "a.md"), "main\n")
	commitAll(t, dir)
	gitT(t, dir, "checkout", "-q", "codie/x")
	_, _ = run(dir, cleanEnv(), "", "git", "merge", "-q", "main")
	write(t, filepath.Join(dir, "a.md"), "both\n")
	hook := filepath.Join(dir, ".git/hooks/pre-commit")
	write(t, hook, "#!/bin/sh\nexit 1\n")
	if err := os.Chmod(hook, 0o755); err != nil {
		t.Fatal(err)
	}
	open := gitT(t, dir, "ls-files", "-u")
	msg := filepath.Join(t.TempDir(), "msg.txt")
	write(t, msg, "m\n")

	got := xIn(t, dir, []string{"X_STATE=" + t.TempDir()}, "lane", "commit", msg, "--", "a.md")

	if now := gitT(t, dir, "ls-files", "-u"); got.code != 1 || now != open || strings.Count(open, "a.md") != 3 {
		t.Fatalf("exit %d, unmerged\n%swant\n%s%s", got.code, now, open, got.stdout)
	}
}
