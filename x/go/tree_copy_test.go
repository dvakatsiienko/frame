package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// FRM-572:W7: what a landed lane left uncommitted goes into one copy that gives it all back, and its tree goes; anything short of
// that keeps the tree with why, and leaves no copy
func TestDecampSweepSavesWhatALandedLaneLeftAndTakesItsTree(t *testing.T) {
	t.Parallel()
	main := repo(t)
	write(t, filepath.Join(main, ".gitignore"), ".claude/\n.scratch/\n*.log\n")
	// tr stands in for git-crypt, and gives a 9 back as an 8
	write(t, filepath.Join(main, ".gitattributes"), "*.key filter=git-crypt\n*.psd filter=lfs\n")
	write(t, filepath.Join(main, "kept/a.txt"), "a\n")
	for name, value := range map[string]string{
		"filter.git-crypt.clean": "tr a-z n-za-m", "filter.git-crypt.smudge": "tr a-z9 n-za-m8", "filter.git-crypt.required": "true",
		"diff.noprefix": "true", "apply.whitespace": "fix",
	} {
		gitT(t, main, "config", name, value)
	}
	write(t, filepath.Join(main, "edited.txt"), "one\ntwo\n")
	write(t, filepath.Join(main, "gone.txt"), "goes\n")
	write(t, filepath.Join(main, "old name.txt"), "a file that moves\n")
	write(t, filepath.Join(main, "run.sh"), "#!/bin/sh\n")
	write(t, filepath.Join(main, "his.key"), "secret\n")
	if err := os.Chmod(filepath.Join(main, "run.sh"), 0o644); err != nil {
		t.Fatal(err)
	}
	gitT(t, main, "add", "-A")
	gitT(t, main, "commit", "-q", "-m", "the ground")

	at := func(name string) string { return filepath.Join(main, ".claude/worktrees", name) }
	// a lane whose one commit main holds, with its changes as leave makes them
	lane := func(name string, leave func(tree string)) string {
		tree := at(name)
		gitT(t, main, "worktree", "add", "-q", tree, "-b", "codie/"+name, "main")
		gitT(t, tree, "commit", "-q", "--allow-empty", "-m", name)
		if strings.Contains(name, "unmerged") {
			file := "work.txt"
			if !strings.Contains(name, "squash") {
				file = "own.txt"
			}
			write(t, filepath.Join(tree, file), "work\n")
			gitT(t, tree, "add", file)
			gitT(t, tree, "commit", "-q", "-m", "work")
		} else {
			gitT(t, main, "merge", "-q", "--no-edit", "codie/"+name)
		}
		leave(tree)
		return tree
	}
	edit := func(tree string) { write(t, filepath.Join(tree, "edited.txt"), "one\nTWO\n") }
	whole := lane("FRM-1-whole", func(tree string) {
		write(t, filepath.Join(tree, "edited.txt"), "one \ntwo\r\nno newline at the end")
		write(t, filepath.Join(tree, "his.key"), "another secret\n")
		write(t, filepath.Join(tree, "new/its own.key"), "newsecret\n")
		write(t, filepath.Join(tree, "new/ключ «a».bin"), "\x00\x01\xff\x00 bytes")
		write(t, filepath.Join(tree, "empty"), "")
		gitT(t, tree, "mv", "old name.txt", "new name.txt")
		if err := errors.Join(os.Remove(filepath.Join(tree, "gone.txt")), os.Chmod(filepath.Join(tree, "run.sh"), 0o755), os.Symlink("/nowhere", filepath.Join(tree, "link"))); err != nil {
			t.Fatal(err)
		}
	})
	// main took this lane's work as a squash, so its commit stands on its own branch alone
	squashed := lane("FRM-1-unmerged-squash", edit)
	write(t, filepath.Join(main, "work.txt"), "work\n")
	gitT(t, main, "add", "work.txt")
	gitT(t, main, "commit", "-q", "-m", "a squash")
	ground := gitT(t, squashed, "rev-parse", "HEAD")
	stays := map[string]string{
		lane("FRM-2-open", edit):      "changes in edited.txt, its ticket FRM-2 is not done",
		lane("FRM-3-canceled", edit):  "changes in edited.txt, its ticket FRM-3 is not done",
		lane("FRM-4-unread", edit):    "changes in edited.txt, its ticket FRM-4 did not read",
		lane("no-ticket", edit):       "changes in edited.txt, no ticket names it, so it is dima's to settle",
		lane("FRM-1-unmerged", edit):  "2 commits on no remote",
		lane("FRM-1-FRM-2-two", edit): "changes in edited.txt, its ticket FRM-2 is not done",
		lane("FRM-1-staged", func(tree string) {
			edit(tree)
			gitT(t, tree, "add", "edited.txt")
			write(t, filepath.Join(tree, "edited.txt"), "three\n")
		}): "changes in edited.txt, and no copy holds them whole: edited.txt is staged one way and stands on disk another",
		lane("FRM-1-forced", func(tree string) {
			edit(tree)
			write(t, filepath.Join(tree, "his.log"), "his\n")
			gitT(t, tree, "add", "-f", "his.log")
		}): "changes in edited.txt, his.log, and no copy holds them whole: the copy would lack his.log",
		lane("FRM-1-nested", func(tree string) {
			write(t, filepath.Join(tree, "inner/his.txt"), "his\n")
			gitT(t, tree, "init", "-q", "inner")
			gitT(t, filepath.Join(tree, "inner"), "add", "his.txt")
			gitT(t, filepath.Join(tree, "inner"), "commit", "-q", "-m", "his")
		}): "inner is a repo of its own",
		lane("FRM-1-lossy", func(tree string) { write(t, filepath.Join(tree, "x.key"), "9\n") }): "changes in x.key, and no copy holds them whole: x.key comes back with other bytes",
		lane("FRM-1-tracked-repo", func(tree string) {
			edit(tree)
			gitT(t, tree, "init", "-q", "kept")
		}): "kept is a repo of its own",
		lane("FRM-1-submodule", func(tree string) {
			edit(tree)
			write(t, filepath.Join(gitDirOf(t, tree), "modules/his/HEAD"), "ref: refs/heads/main\n")
		}): "a submodule keeps its repo in it",
		lane("FRM-1-lfs", func(tree string) { write(t, filepath.Join(tree, "art.psd"), "art\n") }):                              "changes in art.psd, and no copy holds them whole: art.psd goes through a filter that is not git-crypt's",
		lane("FRM-1-attributes", func(tree string) { write(t, filepath.Join(tree, "new/.gitattributes"), "*.txt eol=crlf\n") }): "changes in new/, and no copy holds them whole: new/.gitattributes changes how git writes files",
		lane("FRM-1-unsettled", func(tree string) {
			sides := ""
			for i, side := range []string{"base\n", "ours\n", "theirs\n"} {
				file := filepath.Join(t.TempDir(), "side")
				write(t, file, side)
				sides += "100644 " + gitT(t, tree, "hash-object", "-w", file) + " " + strconv.Itoa(i+1) + "\tedited.txt\n"
			}
			file := filepath.Join(t.TempDir(), "sides")
			write(t, file, "0 0000000000000000000000000000000000000000\tedited.txt\n"+sides)
			sh := exec.Command("sh", "-c", "git update-index --index-info < "+file)
			sh.Dir, sh.Env = tree, cleanEnv()
			if out, err := sh.CombinedOutput(); err != nil {
				t.Fatalf("%v %s", err, out)
			}
			edit(tree)
		}): "changes in edited.txt, and no copy holds them whole: a file in it is unmerged",
		lane("FRM-1-picking", func(tree string) {
			edit(tree)
			write(t, filepath.Join(gitDirOf(t, tree), "MERGE_HEAD"), gitT(t, tree, "rev-parse", "HEAD")+"\n")
		}): "changes in edited.txt, and no copy holds them whole: a merge, a cherry-pick or a revert is half done in it",
	}
	// work begun on a done ticket and never committed: only the tree holds it
	unbegun := at("FRM-1-unbegun")
	gitT(t, main, "worktree", "add", "-q", unbegun, "-b", "codie/FRM-1-unbegun", "main")
	edit(unbegun)
	stays[unbegun] = "its lane has not begun: no commit of its own"
	locked := lane("FRM-1-locked", edit)
	gitT(t, main, "worktree", "lock", "--reason", "tilde's", locked)
	stays[locked] = "locked by hand: tilde's"
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "main")
	for tree := range stays {
		ageAll(t, tree)
	}
	ageAll(t, whole)
	ageAll(t, squashed)
	// a new file of this hour is work too
	young := lane("FRM-1-young", func(string) {})
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "main")
	ageAll(t, young)
	write(t, filepath.Join(young, "new.txt"), "just now\n")
	stays[young] = "recently touched: worked in 0s ago, inside 2h0m0s"
	want := bytesUnder(t, whole)
	head := gitT(t, whole, "rev-parse", "HEAD")

	linear := newFakeLinear(t, func(call gqlCall) string {
		state, isKnown := map[string]string{"FRM-1": "completed", "FRM-2": "started", "FRM-3": "canceled"}[call.Variables["id"].(string)]
		if !isKnown {
			return `{"errors":[{"message":"no"}]}`
		}
		return `{"data":{"issue":{"state":{"type":"` + state + `"}}}}`
	})
	state := t.TempDir()

	got := xIn(t, main, []string{stubPackageManager(t), "X_STATE=" + state, "X_SESSIONS=" + t.TempDir(), "X_KEYS=" + linearKeys(t), "X_LINEAR_URL=" + linear.URL}, "lane", "decamp", "--sweep", "--apply", "--record")

	copies, _ := filepath.Glob(filepath.Join(state, "tree-copies", "*"))
	ofWhole, _ := filepath.Glob(filepath.Join(state, "tree-copies", "*-FRM-1-whole-*"))
	if exists(whole) || exists(squashed) || len(copies) != 2 || len(ofWhole) != 1 {
		t.Fatalf("the landed lane's tree and the squashed one must go and leave a copy each, they stand: %v, %v, copies: %v\n%s", exists(whole), exists(squashed), copies, got.stdout)
	}
	if kept := gitT(t, main, "for-each-ref", "--format=%(objectname)", "refs/tree-copies/"); kept != ground {
		t.Errorf("git must keep the commit a squash left on no branch, and no other: %q, want %s", kept, ground)
	}
	var record sweepRecord
	if err := json.Unmarshal([]byte(readOr(filepath.Join(state, "lane-sweep.json"), "")), &record); err != nil {
		t.Fatal(err)
	}
	if line := home(whole) + " gone, its changes saved in " + home(ofWhole[0]); !slices.Contains(record[main].Gone, line) {
		t.Errorf("the record must hold «%s»: %q", line, record[main].Gone)
	}
	for tree, why := range stays {
		if !exists(tree) || !slices.Contains(record[main].Stays, home(tree)+" stays: "+why) {
			t.Errorf("%s must stay, named with «%s» alone:\n%s", filepath.Base(tree), why, strings.Join(record[main].Stays, "\n"))
		}
	}
	if body := read(t, ofWhole[0]); strings.Contains(body, "secret") {
		t.Errorf("a file git keeps veiled stands open in the copy:\n%s", body)
	}

	back := filepath.Join(t.TempDir(), "back")
	gitT(t, main, "worktree", "add", "-q", "--detach", back, head)
	// the line the copy itself opens with
	apply := exec.Command("sh", "-c", strings.TrimSpace(strings.Split(read(t, ofWhole[0]), "\n")[2]))
	apply.Dir, apply.Env = back, cleanEnv()
	if out, err := apply.CombinedOutput(); err != nil {
		t.Fatalf("the copy did not apply: %v %s", err, out)
	}
	if came := bytesUnder(t, back); came != want {
		t.Errorf("the copy gives back\n%q\nand the tree held\n%q", came, want)
	}
}

// the landing's door takes this ticket's own tree though linear holds the ticket open, and another's by the sweep's read, never one
// worked in this hour
func TestLandedApplySavesWhatItsTreesHoldAndTakesThem(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	left := func(name string) string {
		tree := filepath.Join(w.repo, ".claude/worktrees", name)
		gitT(t, w.repo, "worktree", "add", "-q", tree, "-b", "codie/"+name, "main")
		gitT(t, tree, "commit", "-q", "--allow-empty", "-m", name)
		gitT(t, w.repo, "merge", "-q", "--no-edit", "codie/"+name)
		gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
		write(t, filepath.Join(tree, "x.txt"), "left\n")
		ageAll(t, tree)
		return tree
	}
	own, other, open, young := left("FRM-1-own"), left("FRM-2-other"), left("FRM-3-open"), left("FRM-1-young")
	w.states["FRM-2"] = "completed"
	write(t, filepath.Join(young, "x.txt"), "still at it\n")

	_, got := w.landed(t, "--apply")

	copies, _ := filepath.Glob(filepath.Join(w.state, "tree-copies", "*"))
	if exists(own) || exists(other) || !exists(young) || !exists(open) || !strings.Contains(got.stdout, "changes in x.txt, recently touched: worked in 0s ago") || len(copies) != 2 {
		t.Errorf("own stands %v, another's %v, the young one %v, the open one %v, copies %v\n%s", exists(own), exists(other), exists(young), exists(open), copies, got.stdout)
	}
	for _, copied := range copies {
		if !strings.Contains(got.stdout, home(copied)) {
			t.Errorf("the landing must name %s:\n%s", home(copied), got.stdout)
		}
	}
}

// what comes between the copy and the removal: a new line keeps the tree and drops the copy, a git that would not finish keeps both
func TestRemoveTreeKeepsItsCopyOnceGitWasAsked(t *testing.T) {
	// serial: X_STATE names where the copies stand
	state := t.TempDir()
	t.Setenv("X_STATE", state)
	for _, c := range []struct {
		name, why string
		meanwhile func(main, tree string)
		copies    int
	}{
		{"a line written after the copy", "written to while it was read: its changes", func(_, tree string) { write(t, filepath.Join(tree, "left.txt"), "more\n") }, 0},
		{"a git that keeps the tree", ", its changes saved in ", func(main, tree string) { gitT(t, main, "worktree", "lock", tree) }, 1},
	} {
		main, tree := sweepWorld(t)
		write(t, filepath.Join(tree, "left.txt"), "left\n")
		asked := 0

		_, err := removeTree(main, tree, func() string {
			if asked++; asked == 2 {
				c.meanwhile(main, tree)
			}
			return ""
		})

		copies, _ := filepath.Glob(filepath.Join(state, "tree-copies", "*"))
		if err == nil || !strings.Contains(err.Error(), c.why) || !exists(filepath.Join(tree, "left.txt")) || len(copies) != c.copies {
			t.Errorf("%s: %v, copies %v", c.name, err, copies)
		}
	}
}

// every file under a tree with its bytes, what kind it is and whether it runs, all git keeps of a mode; git's own pointer apart
func bytesUnder(t *testing.T, tree string) string {
	t.Helper()
	var all strings.Builder
	err := filepath.WalkDir(tree, func(path string, entry os.DirEntry, err error) error {
		if err != nil || entry.IsDir() || entry.Name() == ".git" {
			return err
		}
		rel, _ := filepath.Rel(tree, path)
		info, err := entry.Info()
		if err != nil {
			return err
		}
		body, linkErr := os.Readlink(path)
		if linkErr != nil {
			raw, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			body = string(raw)
		}
		fmt.Fprintf(&all, "%s %v %v %s\n", rel, info.Mode().Type(), info.Mode()&0o100 != 0, body)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return all.String()
}

// ageTree dates what git tracks; what a lane left new is as old
func ageAll(t *testing.T, tree string) {
	t.Helper()
	ageTree(t, tree)
	then := time.Now().Add(-49 * time.Hour)
	for file := range strings.SplitSeq(gitT(t, tree, "ls-files", "-z", "--others", "--exclude-standard"), "\x00") {
		if info, err := os.Lstat(filepath.Join(tree, file)); err == nil && info.Mode().IsRegular() {
			if err := os.Chtimes(filepath.Join(tree, file), then, then); err != nil {
				t.Fatal(err)
			}
		}
	}
}
