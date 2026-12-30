package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// FRM-785 A9: a dev server or a test run would lose its folder with the tree
func TestATreeWithAProcessInItStays(t *testing.T) {
	t.Parallel()
	const works = "a process works in it: sleep (pid "
	t.Run("decamp by its path", func(t *testing.T) {
		t.Parallel()
		w := newMergeWorld(t, "script/foo.ts")
		w.withPackageManager(t, "exit 0")
		tree := w.laneTree(t)
		processIn(t, tree)
		w.env = append(w.env, readsRealProcesses)

		got := xIn(t, w.clone, w.env, "lane", "decamp", tree, "--apply")

		if got.code == 0 || !exists(tree) || strings.Count(got.stdout, works) != 1 || !strings.HasPrefix(got.next, "end it, or run this from outside the tree") {
			t.Errorf("exit %d, tree %v: want it kept, its process named once\n%s", got.code, exists(tree), got.stdout)
		}
	})
	t.Run("land-on-main", func(t *testing.T) {
		t.Parallel()
		w := newMergeWorld(t, "script/foo.ts")
		w.withPackageManager(t, "exit 0")
		tree := w.laneTree(t)
		processIn(t, tree)
		w.env = append(w.env, readsRealProcesses)

		got := w.run(t, "7", "--apply")

		if got.code != 0 || !exists(tree) || !strings.Contains(got.stdout, works) {
			t.Errorf("exit %d, tree %v: want the merge done and the tree kept\n%s", got.code, exists(tree), got.stdout)
		}
	})
	t.Run("the caller's own shell aside", func(t *testing.T) {
		t.Parallel()
		w := newMergeWorld(t, "script/foo.ts")
		w.withPackageManager(t, "exit 0")
		tree := w.laneTree(t)

		// two shells stand in the tree, a script and the one that ran it; each echo keeps its shell from handing its process over
		c := exec.Command("sh", "-c", "sh -c '"+xbin+" lane decamp "+tree+" --apply; echo done'; echo out")
		c.Dir = tree
		c.Env = append(append(cleanEnv(), "X_TEST=1"), w.env...)
		out, _ := c.CombinedOutput()

		if exists(tree) || !strings.Contains(string(out), "done") {
			t.Errorf("tree %v: want it gone\n%s", exists(tree), out)
		}
	})
}

// a mac's lsof escapes a letter past ascii in a plain locale, and one killed halfway leaves a list that looks whole; linux asks /proc
func TestATreeStaysWhateverLsofSays(t *testing.T) {
	t.Parallel()
	bin := t.TempDir()
	write(t, filepath.Join(bin, "lsof"), "#!/bin/sh\nprintf 'p%s\\ncx\\nfcwd\\nn/\\n' $PPID\nkill -9 $$\n")
	if err := os.Chmod(filepath.Join(bin, "lsof"), 0o755); err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ name, env string }{
		{"a plain locale", "LC_ALL=C"},
		{"lsof killed halfway", "PATH=" + bin + ":" + os.Getenv("PATH")},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main := repo(t)
			gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
			tree := filepath.Join(main, ".claude/worktrees/світ")
			gitT(t, main, "worktree", "add", "-q", "--detach", tree, "HEAD")
			processIn(t, tree)

			got := xIn(t, main, []string{"X_SESSIONS=" + t.TempDir(), c.env, readsRealProcesses}, "lane", "decamp", tree, "--apply")

			if got.code == 0 || !exists(tree) || !strings.Contains(got.stdout, "process") {
				t.Errorf("exit %d, tree %v: want it kept for its process\n%s", got.code, exists(tree), got.stdout)
			}
		})
	}
}

// git lists a tree by the spelling it was made with, the disk may hold the other one
func TestATreeWithAProcessIsKnownInEitherSpelling(t *testing.T) {
	t.Parallel()
	const composed, apart = "\u0439", "\u0438\u0306"
	dir := filepath.Join(t.TempDir(), apart)
	if err := os.MkdirAll(filepath.Join(dir, "app"), 0o755); err != nil {
		t.Fatal(err)
	}
	tree := filepath.Join(filepath.Dir(dir), composed)
	if !exists(tree) {
		t.Skip("this disk holds the two spellings apart")
	}
	rows := []sittingRow{{7, "node", filepath.Join(resolved(filepath.Dir(dir)), apart, "app")}}
	if got := (sittingRead{rows: rows}).in(tree); got != sittingStay+"node (pid 7)" {
		t.Errorf("read %q, want the process named", got)
	}
}

// stubGit puts a git first on x's PATH that runs one case of its arguments, then the real one
func (w *mergeWorld) stubGit(t *testing.T, arm string) {
	t.Helper()
	bin := t.TempDir()
	git, _ := exec.LookPath("git")
	write(t, filepath.Join(bin, "git"), "#!/bin/sh\ncase \"$*\" in "+arm+";; esac\nexec "+git+" \"$@\"\n")
	if err := os.Chmod(filepath.Join(bin, "git"), 0o755); err != nil {
		t.Fatal(err)
	}
	for i, pair := range w.env {
		if path, isPath := strings.CutPrefix(pair, "PATH="); isPath {
			w.env[i] = "PATH=" + bin + ":" + path
		}
	}
}

func TestALandingNamesATreeThatStayed(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, script, want string
		isGithubDown       bool
	}{
		{"taken up since the plan, and the closing read fails", "sleep 20 >/dev/null 2>&1 &", "two stays: a process works in it", true},
		{"a clean one beside it, and the closing read fails", "true", "two stays: changes in dirty.txt", true},
		{"half removed, so git lists it no more", "true", "two stays: git kept the worktree", false},
		{"the Trash takes nothing, and the closing read sees a clean tree", "true", "two stays: the Trash did not take", false},
		{"kept by git itself", "true", "two stays: changes in late.txt", false},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			one, two := filepath.Join(w.clone, ".claude/worktrees/one"), filepath.Join(w.clone, ".claude/worktrees/two")
			planned := filepath.Join(t.TempDir(), "planned")
			w.withPackageManager(t, "touch "+planned+"; [ -d "+two+" ] && cd "+two+" && { "+c.script+"\n}; true")
			for tree, ref := range map[string]string{one: "codie/FRM-1-one", two: "codie/FRM-1-two"} {
				gitT(t, w.clone, "worktree", "add", "-q", tree, "-b", ref, "origin/main")
			}
			if strings.HasPrefix(c.name, "a clean one") {
				write(t, filepath.Join(two, "dirty.txt"), "his\n")
				w.stubGit(t, "*'fetch -q --prune'*) exit 1")
			}
			if c.isGithubDown {
				w.hub.onRead = func(path string) {
					if exists(planned) && path == repoPath+"/pulls/7" {
						w.hub.pages[path] = serverDown
					}
				}
			} else if !strings.HasPrefix(c.name, "kept by git") {
				// an ignored file x takes to the Trash first, in a folder git may not empty
				dist := filepath.Join(two, "dist")
				write(t, filepath.Join(w.clone, ".git/info/exclude"), "dist/\n")
				write(t, filepath.Join(dist, "a.js"), "x\n")
				_ = os.Chmod(dist, 0o555)
				t.Cleanup(func() { _ = os.Chmod(dist, 0o755) })
				bin, _, _ := strings.Cut(strings.TrimPrefix(w.env[0], "PATH="), ":")
				takes := "mv \"$2\" " + t.TempDir() + "/"
				if strings.HasPrefix(c.name, "the Trash takes nothing") {
					takes = "exit 1"
				}
				write(t, filepath.Join(bin, "trash"), "#!/bin/sh\n"+takes+"\n")
				if err := os.Chmod(filepath.Join(bin, "trash"), 0o755); err != nil {
					t.Fatal(err)
				}
			} else {
				w.stubGit(t, "*'worktree remove'*two) echo late > "+two+"/late.txt")
			}

			if strings.HasPrefix(c.name, "taken up") {
				w.env = append(w.env, readsRealProcesses)
			}
			got := w.landedAfterMerge(t, "--apply")

			left, _ := json.Marshal(got.data["left"])
			if got.code != 0 || exists(one) || !exists(two) || strings.Count(string(left), c.want) != 1 {
				t.Errorf("exit %d, one %v, two %v: want the second kept, left to name it once\n%s", got.code, exists(one), exists(two), got.stdout)
			}
			if isUnswept := strings.Contains(string(left), "other lanes' trees were not swept"); isUnswept != strings.HasPrefix(c.name, "a clean one") {
				t.Errorf("says the sweep read nothing: %v\n%s", isUnswept, left)
			}
			if isUnlisted := strings.Contains(string(left), "git lists it no more"); isUnlisted != strings.HasPrefix(c.name, "half removed") {
				t.Errorf("says git lists it no more: %v\n%s", isUnlisted, left)
			}
		})
	}
}

// FRM-785 A9 and A13: what was taken up since the plan stays as a chore, and the landing goes on to its end
func TestALandingGoesOnPastATreeOrBranchTakenUpSinceItsPlan(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	one, two := filepath.Join(w.clone, ".claude/worktrees/one"), filepath.Join(w.clone, ".claude/worktrees/two")
	// this script runs as the first tree is gone, ahead of the second
	w.withPackageManager(t, "cd "+w.clone+"; echo kept > readme.txt && git stash store -m 'On codie/x: mine' $(git stash create) && git checkout -q -- readme.txt; [ -d "+two+" ] && cd "+two+" && { sleep 20 >/dev/null 2>&1 & }; true")
	gitT(t, w.clone, "fetch", "-q", "origin", "codie/x:codie/x")
	gitT(t, w.clone, "worktree", "add", "-q", one, "-b", "codie/FRM-1-one", "origin/main")
	gitT(t, w.clone, "worktree", "add", "-q", two, "-b", "codie/FRM-1-two", "origin/main")

	w.env = append(w.env, readsRealProcesses)
	got := w.landedAfterMerge(t, "--apply")

	if exists(one) || !exists(two) || !strings.Contains(got.stdout, "a process works in it: sleep") {
		t.Errorf("exit %d, one %v, two %v: want the first gone, the second kept and named\n%s", got.code, exists(one), exists(two), got.stdout)
	}
	if !w.onClone(t, "codie/x") || !strings.Contains(got.stdout, "codie/x stands: a stash names its branch") {
		t.Errorf("exit %d, branch %v: want the lane's own branch kept for its stash\n%s", got.code, w.onClone(t, "codie/x"), got.stdout)
	}
}

// another landing or the daily sweep may take a planned tree first: gone is what this one wanted, so its later steps run
func TestALandingGoesOnPastATreeAPeerTookSinceItsPlan(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	one, two := filepath.Join(w.clone, ".claude/worktrees/one"), filepath.Join(w.clone, ".claude/worktrees/two")
	// this script runs as the first tree is gone, ahead of the second
	w.withPackageManager(t, "cd "+w.clone+"; [ -d "+two+" ] && git worktree remove "+two+"; true")
	gitT(t, w.clone, "fetch", "-q", "origin", "codie/x:codie/x")
	gitT(t, w.clone, "worktree", "add", "-q", one, "-b", "codie/FRM-1-one", "origin/main")
	gitT(t, w.clone, "worktree", "add", "-q", two, "-b", "codie/FRM-1-two", "origin/main")

	got := w.landedAfterMerge(t, "--apply")

	left, _ := json.Marshal(got.data["left"])
	if got.code != 0 || exists(one) || exists(two) || w.onClone(t, "codie/x") || strings.Contains(string(left), two) {
		t.Errorf("exit %d, one %v, two %v, branch %v: want all gone and none left\n%s", got.code, exists(one), exists(two), w.onClone(t, "codie/x"), got.stdout)
	}
}

func TestASessionsTranscriptKeepsTheTreeItNames(t *testing.T) {
	// serial: t.Setenv points the registry and the transcripts at fixtures
	tree := filepath.Join(t.TempDir(), "Tree")
	if err := os.MkdirAll(filepath.Join(tree, "app"), 0o755); err != nil {
		t.Fatal(err)
	}
	isOneCase := exists(filepath.Join(filepath.Dir(tree), "tREE"))
	for _, c := range []struct {
		name, cwd, want string
		shut            string
		tail            string
	}{
		{name: "its last folder is in the tree", cwd: filepath.Join(tree, "app"), want: "sits"},
		{name: "a folder of the tree that is gone", cwd: filepath.Join(tree, "gone/deep"), want: "sits"},
		{name: "the tree in another letter case", cwd: filepath.Join(filepath.Dir(tree), "tREE", "app"), want: "sits"},
		{name: "another tree of a longer name", cwd: tree + "-2", want: ""},
		{name: "it does not read", cwd: "/", want: "the transcript of n (pid", shut: "p/s.jsonl"},
		{name: "its folder does not open", cwd: "/", want: "the transcript of n (pid", shut: "p"},
		{name: "a row caught halfway", want: "the transcript of n (pid", tail: `{"cwd":"/els`},
		{name: "a row caught halfway after a whole one", cwd: "/", want: "the transcript of n (pid", tail: `{"cwd":"/els`},
		{name: "none yet"},
	} {
		t.Run(c.name, func(t *testing.T) {
			if strings.Contains(c.name, "letter case") && !isOneCase {
				t.Skip("this disk tells the two cases apart")
			}
			registryWorld(t, "", map[string]string{"1.json": fmt.Sprintf(`{"sessionId":"s","pid":%d,"name":"n","cwd":"/"}`, processIn(t, t.TempDir()))})
			t.Setenv("HOME", t.TempDir())
			transcript := filepath.Join(projectsDir(), "p", "s.jsonl")
			if c.cwd != "" {
				c.tail = fmt.Sprintf("{\"cwd\":%q}\n", c.cwd) + c.tail
			}
			if c.tail != "" {
				write(t, transcript, c.tail)
			}
			if c.shut != "" {
				shut := filepath.Join(projectsDir(), c.shut)
				if err := os.Chmod(shut, 0); err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { _ = os.Chmod(shut, 0o755) })
				if _, err := os.ReadFile(transcript); err == nil {
					t.Skip("root reads every file")
				}
			}
			who, unread := newLaneReads(tree).sessions().in(tree)
			got := unread
			if who != "" {
				got = "sits"
			}
			if got != c.want && (c.want == "" || !strings.HasPrefix(got, c.want)) {
				t.Errorf("reads «%s» «%s», want «%s»", who, unread, c.want)
			}
		})
	}
}

func TestATreeMovedAwaySaysItsFolderIsGone(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	tree := w.laneTree(t, "moved")
	if err := os.Rename(tree, filepath.Join(t.TempDir(), "elsewhere")); err != nil {
		t.Fatal(err)
	}
	if envelope, _ := w.landed(t); !strings.Contains(linesOf(envelope), "moved stays: its folder is gone") {
		t.Errorf("reads\n%s", linesOf(envelope))
	}
	if got := decampIn(t, w.repo, tree); got.code != 2 || !strings.Contains(got.stdout, folderGoneStay[:18]) {
		t.Errorf("decamp: exit %d\n%s", got.code, got.stdout)
	}
	if got := decampIn(t, w.repo, tree+"-typo"); got.code != 2 || !strings.Contains(got.stdout, "no such folder") {
		t.Errorf("a name no tree had: exit %d\n%s", got.code, got.stdout)
	}
}
