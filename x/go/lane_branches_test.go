package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// a branch off main with one commit per change, pushed, and its local copy in the clone
func (w *mergeWorld) sideBranch(t *testing.T, name string, changes ...string) string {
	t.Helper()
	gitT(t, w.seed, "fetch", "-q", "origin", "main")
	gitT(t, w.seed, "switch", "-q", "-c", name, "origin/main")
	for i, change := range changes {
		write(t, filepath.Join(w.seed, "side.txt"), strings.Join(changes[:i+1], "\n")+"\n")
		gitT(t, w.seed, "add", "side.txt")
		gitT(t, w.seed, "commit", "-q", "-m", change)
	}
	gitT(t, w.seed, "push", "-q", "origin", name)
	gitT(t, w.clone, "fetch", "-q", "origin", name+":"+name)
	return strings.TrimSpace(gitT(t, w.seed, "rev-parse", "HEAD"))
}

// main takes the branch's whole change as one commit, the way github squashes a pr
func (w *mergeWorld) squashOntoMain(t *testing.T, name string) {
	t.Helper()
	gitT(t, w.seed, "switch", "-q", "--detach", "origin/main")
	gitT(t, w.seed, "merge", "-q", "--squash", name)
	gitT(t, w.seed, "commit", "-q", "-m", "squash of "+name)
	gitT(t, w.seed, "push", "-q", "origin", "HEAD:main")
}

// FRM-660 done test 1: a squash-merged lane branch and its clean tree both go at its landing
func TestLandedApplyTakesASquashMergedLaneBranchAndItsCleanTree(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	w.withPackageManager(t, "exit 0")
	tip := w.sideBranch(t, "codie/FRM-1-old", "first line", "second line")
	w.squashOntoMain(t, "codie/FRM-1-old")
	// a squash of two commits leaves git cherry two + lines: the merged pr is what vouches
	w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"codie/FRM-1-old","sha":"` + tip + `"}}]`
	tree := filepath.Join(w.clone, ".claude/worktrees/old")
	gitT(t, w.clone, "worktree", "add", "-q", tree, "codie/FRM-1-old")

	got := w.landedAfterMerge(t, "--apply")

	if exists(tree) || w.onClone(t, "codie/FRM-1-old") || w.onOrigin(t, "codie/FRM-1-old") || !strings.Contains(got.stdout, "codie/FRM-1-old gone") {
		t.Fatalf("exit %d, tree %v, local %v, remote %v: want the tree and the branch gone, named\n%s",
			got.code, exists(tree), w.onClone(t, "codie/FRM-1-old"), w.onOrigin(t, "codie/FRM-1-old"), got.stdout)
	}
}

// FRM-572 (1 Dec): a squash-merged pr of the lane that is not the one landing, its branch deleted on github, leaves its tree's
// commits on no remote; the merged pr's head vouches for them, and only an allow-listed ignored file goes with the tree
func TestLandedApplyTakesATreeAtAMergedPrsHeadWhoseBranchGithubDeleted(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, extra, stays string
		isOutside          bool
	}{
		{"the hotkey scan's output goes with it", "hotkeys/hotkeys.json", "", false},
		{"an env file keeps it", ".env.local", "ignored files no build or seed makes: .env.local", false},
		{"a scratch file keeps it", ".scratch/notes.md", "holds a file in .scratch/", false},
		{"a commit past the pr's head keeps it", "", "1 commit past the merged pr", false},
		{"a tree outside .claude/worktrees is never taken", "hotkeys/hotkeys.json", "", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			w.withPackageManager(t, "exit 0")
			tip := w.sideBranch(t, "codie/FRM-1-old", "first line", "second line")
			w.squashOntoMain(t, "codie/FRM-1-old")
			gitT(t, w.seed, "push", "-q", "origin", "--delete", "codie/FRM-1-old")
			gitT(t, w.clone, "fetch", "-q", "--prune", "origin")
			w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"codie/FRM-1-old","sha":"` + tip + `"}}]`
			tree := filepath.Join(w.clone, ".claude/worktrees/old")
			if c.isOutside {
				tree = filepath.Join(filepath.Dir(w.clone), "old")
			}
			gitT(t, w.clone, "worktree", "add", "-q", tree, "codie/FRM-1-old")
			write(t, filepath.Join(w.clone, ".git/info/exclude"), "hotkeys/hotkeys.json\n.env.local\n.scratch/\n")
			if c.extra != "" {
				write(t, filepath.Join(tree, c.extra), "{}\n")
			} else {
				write(t, filepath.Join(tree, "side.txt"), "past\n")
				gitT(t, tree, "commit", "-q", "-am", "past the pr")
			}

			got := w.landedAfterMerge(t, "--apply")

			if c.isOutside {
				if !exists(tree) || !w.onClone(t, "codie/FRM-1-old") {
					t.Fatalf("exit %d, tree %v: want the tree and its branch kept\n%s", got.code, exists(tree), got.stdout)
				}
				return
			}
			if c.stays == "" {
				if exists(tree) || w.onClone(t, "codie/FRM-1-old") || !strings.Contains(got.stdout, "codie/FRM-1-old gone") {
					t.Fatalf("exit %d, tree %v, branch %v: want both gone, named\n%s", got.code, exists(tree), w.onClone(t, "codie/FRM-1-old"), got.stdout)
				}
				return
			}
			if !exists(tree) || !strings.Contains(got.stdout, "worktrees/old stays: "+c.stays) {
				t.Fatalf("exit %d, tree %v: want it kept and named «%s»\n%s", got.code, exists(tree), c.stays, got.stdout)
			}
		})
	}
}

// FRM-785 A13: what came to a merged branch between the landing's plan and its own turn keeps it, and the landing goes on
func TestLandedApplyKeepsABranchTakenUpSinceItsPlan(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, says string }{{"a stash", "a stash names its branch"}, {"an open pr on it", "#9 is based on it"}, {"nothing", ""}, {"its delete by someone else", ""}} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			// a freed tree's hooks go home by this script, past the plan and ahead of the branches
			planned := filepath.Join(t.TempDir(), "planned")
			script := "touch " + planned
			if c.name == "a stash" {
				script += "; cd " + w.clone + " && echo kept > readme.txt && git stash store -m 'On codie/FRM-2-kept: mine' $(git stash create) && git checkout -q -- readme.txt"
			}
			if strings.HasPrefix(c.name, "its delete") {
				script += "; cd " + w.clone + " && git push -q origin --delete codie/FRM-2-kept; git branch -q -D codie/FRM-2-kept"
			}
			w.withPackageManager(t, script)
			w.hub.onRead = func(string) {
				if c.name == "an open pr on it" && exists(planned) {
					w.hub.pages[repoPath+"/pulls"] = `[{"number":9}]`
				}
			}
			for _, name := range []string{"codie/FRM-1-old", "codie/FRM-2-kept"} {
				tip := w.sideBranch(t, name, "a line of "+name)
				w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"` + name + `","sha":"` + tip + `"}}]`
			}
			gitT(t, w.clone, "worktree", "add", "-q", filepath.Join(w.clone, ".claude/worktrees/old"), "codie/FRM-1-old")

			got := w.landedAfterMerge(t, "--apply")

			isKept := w.onClone(t, "codie/FRM-2-kept") && w.onOrigin(t, "codie/FRM-2-kept")
			if !exists(planned) || isKept != (c.says != "") || (isKept && !strings.Contains(got.stdout, "codie/FRM-2-kept stays: "+c.says)) || (!isKept && strings.Contains(got.stdout, "codie/FRM-2-kept stays")) {
				t.Errorf("exit %d, kept %v, want it to say %q\n%s", got.code, isKept, c.says, got.stdout)
			}
		})
	}
}

// FRM-660: a branch whose change main no longer matches goes when github names its merged pr
func TestLandedApplyTakesABranchItsMergedPrCarries(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	tip := w.sideBranch(t, "strays-chores", "a stray's change")
	w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":5,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"strays-chores","sha":"` + tip + `"}}]`

	got := w.landedAfterMerge(t, "--apply")

	if w.onClone(t, "strays-chores") || w.onOrigin(t, "strays-chores") {
		t.Fatalf("exit %d: want strays-chores gone, local and remote\n%s", got.code, got.stdout)
	}
}

// FRM-660 done test 2: a branch holding a commit main lacks, and no merged pr, stays and is named
func TestLandedApplyKeepsAndNamesABranchMainLacks(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	tip := w.sideBranch(t, "keep/probe", "work nobody merged")
	w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[]`

	got := w.landedAfterMerge(t, "--apply")

	if !w.onClone(t, "keep/probe") || !strings.Contains(got.stdout, "keep/probe stays: the local branch holds a commit main lacks, and no merged pr carries") {
		t.Fatalf("exit %d, kept %v: want keep/probe kept and named\n%s", got.code, w.onClone(t, "keep/probe"), got.stdout)
	}
}

// FRM-660: the halt's listing calls a branch whose patch main holds (an empty git cherry) merged and names one main lacks
func TestDecampListStaleReadsASquashAsMerged(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	w.sideBranch(t, "codie/FRM-2-done", "one")
	w.squashOntoMain(t, "codie/FRM-2-done")
	// main edits the line since, so merging the branch would conflict: only its patch-id still matches
	write(t, filepath.Join(w.seed, "side.txt"), "one, edited on main\n")
	gitT(t, w.seed, "commit", "-q", "-am", "main moves on")
	gitT(t, w.seed, "push", "-q", "origin", "HEAD:main")
	tip := w.sideBranch(t, "keep/open", "unmerged")
	w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[]`

	got := xIn(t, w.clone, w.env, "lane", "decamp", "--list-stale")

	if !strings.Contains(got.stdout, `"name":"codie/FRM-2-done","merged":true`) || !strings.Contains(got.stdout, `"name":"keep/open","merged":false`) {
		t.Fatalf("exit %d: want the squash merged and keep/open not\n%s", got.code, got.stdout)
	}
}

// FRM-785 A12: with github or origin down no squash can be told from open work, so the listing says what did not read
func TestDecampListStaleSaysWhyABranchIsNotMerged(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, why string
		isOffline bool
	}{{"github is down", "its prs did not read", false}, {"origin is gone", "origin did not read", true}} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			w.sideBranch(t, "codie/FRM-2-open", "one")
			if c.isOffline {
				origin := filepath.Join(filepath.Dir(w.clone), "origin.git")
				if err := os.Rename(origin, origin+".away"); err != nil {
					t.Fatal(err)
				}
			}

			got := xIn(t, w.clone, w.env, "lane", "decamp", "--list-stale")

			if want := `"merged":false,"why":"the local branch holds a commit main lacks, and ` + c.why; got.code != 0 || !strings.Contains(got.stdout, want) || strings.Contains(got.stdout, `"unfetched":"main did not fetch`) != c.isOffline {
				t.Errorf("exit %d, want %s\n%s", got.code, want, got.stdout)
			}
			if board := xIn(t, w.clone, w.env, "lane", "decamp", "--list-stale", "--board"); !strings.Contains(board.stdout, "codie/FRM-2-open not merged: the local branch holds a commit main lacks") {
				t.Errorf("the board says no why\n%s", board.stdout)
			}
		})
	}
}

// a merged layer an open pr still sits on stays, whether its merged pr or main itself carries it: deleting a base
// closes the pr above it
func TestLandedApplyKeepsAMergedBranchAnOpenPrIsBasedOn(t *testing.T) {
	t.Parallel()
	for _, onMain := range []bool{false, true} {
		t.Run(fmt.Sprintf("squashed onto main %v", onMain), func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			tip := w.sideBranch(t, "codie/FRM-2-low", "a lower layer")
			if onMain {
				w.squashOntoMain(t, "codie/FRM-2-low")
			}
			w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"codie/FRM-2-low","sha":"` + tip + `"}}]`
			w.hub.pages[repoPath+"/pulls"] = `[{"number":9}]`

			got := w.landedAfterMerge(t, "--apply")

			if !w.onClone(t, "codie/FRM-2-low") || !w.onOrigin(t, "codie/FRM-2-low") || !strings.Contains(got.stdout, "codie/FRM-2-low stays: #9 is based on it") {
				t.Fatalf("exit %d: want codie/FRM-2-low kept, named with #9\n%s", got.code, got.stdout)
			}
		})
	}
}

// a clean tree landed decamps frees its branch only when main or a merged pr carries the branch
func TestLandedNamesATreeHeldBranchMainLacksAsStaying(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	w.withPackageManager(t, "exit 0")
	w.sideBranch(t, "codie/FRM-1-wip", "pushed, never merged")
	tree := filepath.Join(w.clone, ".claude/worktrees/wip")
	gitT(t, w.clone, "worktree", "add", "-q", tree, "codie/FRM-1-wip")

	got := w.landedAfterMerge(t)

	if !strings.Contains(got.stdout, "codie/FRM-1-wip stays: the local branch holds a commit main lacks") || strings.Contains(got.stdout, "codie/FRM-1-wip merged") {
		t.Fatalf("exit %d: want the plan to keep codie/FRM-1-wip, named\n%s", got.code, got.stdout)
	}
}

// git cherry skips merge commits: a merge carrying its own edit is work main lacks
func TestDecampListStaleReadsAnEvilMergeAsNotMerged(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	w.sideBranch(t, "codie/FRM-3-src", "one")
	fork := strings.TrimSpace(gitT(t, w.seed, "rev-parse", "origin/main"))
	w.squashOntoMain(t, "codie/FRM-3-src")
	gitT(t, w.seed, "switch", "-q", "-c", "keep/merge", fork)
	gitT(t, w.seed, "merge", "-q", "--no-ff", "--no-commit", "codie/FRM-3-src")
	write(t, filepath.Join(w.seed, "evil.txt"), "an edit only the merge holds\n")
	gitT(t, w.seed, "add", "evil.txt")
	gitT(t, w.seed, "commit", "-q", "-m", "a merge with its own edit")
	gitT(t, w.seed, "push", "-q", "origin", "keep/merge")
	gitT(t, w.clone, "fetch", "-q", "origin", "keep/merge:keep/merge")
	w.hub.pages[repoPath+"/commits/"+strings.TrimSpace(gitT(t, w.seed, "rev-parse", "HEAD"))+"/pulls"] = `[]`

	got := xIn(t, w.clone, w.env, "lane", "decamp", "--list-stale")

	if !strings.Contains(got.stdout, `"name":"keep/merge","merged":false`) {
		t.Fatalf("exit %d: want keep/merge not merged\n%s", got.code, got.stdout)
	}
}
