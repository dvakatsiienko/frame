package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
)

// linkedWorktree resolves path to a linked worktree of its repo and that repo's main checkout;
// the main checkout itself, or anything git does not list, is refused
func linkedWorktree(path string) (tree, main string, err error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", "", err
	}
	if _, err := os.Stat(abs); errors.Is(err, fs.ErrNotExist) {
		why := "no such folder"
		if trees, _ := treesOf(""); slices.ContainsFunc(trees, func(e worktreeEntry) bool { return e.path == abs || e.path == realPathOf(abs) }) {
			why = folderGoneStay
		}
		return "", "", &Fail{IsUsage: true, Msg: home(abs) + ": " + why, Next: "git worktree list"}
	}
	common, err := mustGitIn(abs, "rev-parse", "rev-parse", "--path-format=absolute", "--git-common-dir")
	if err != nil {
		return "", "", &Fail{IsUsage: true, Msg: path + " is not inside a git repo", Next: "git worktree list"}
	}
	main = filepath.Dir(common)
	trees, err := treesOf(main)
	if err != nil {
		return "", "", err
	}
	// git lists a path as it was added, which may run through a symlink (/var → /private/var)
	same := func(a, b string) bool {
		ra, _ := filepath.EvalSymlinks(a)
		rb, _ := filepath.EvalSymlinks(b)
		return a == b || (ra != "" && ra == rb)
	}
	for _, e := range trees {
		if same(e.path, abs) && !same(e.path, main) {
			return e.path, main, nil
		}
	}
	return "", "", &Fail{IsUsage: true, Msg: path + " is not a linked worktree of " + home(main), Next: "git worktree list"}
}

// hooksHome reinstalls the shared lefthook shims from the main checkout: worktrees share .git/hooks,
// and an install in one points every shim at it
func hooksHome(main, tree string) (string, error) {
	install := packageManagerExec("lefthook", "install")
	installed, _ := run(main, nil, "", install[0], install[1:]...)
	if !installed.ok {
		return "", &Fail{Msg: "lefthook install failed", Next: strings.Join(install, " "), Log: nonBlank(installed.log)}
	}
	for _, name := range []string{"pre-commit", "commit-msg", "pre-push", "post-commit", "post-rewrite"} {
		shim := filepath.Join(main, ".git/hooks", name)
		body, err := os.ReadFile(shim)
		if os.IsNotExist(err) {
			continue
		}
		if err != nil || strings.Contains(string(body), tree) || !strings.Contains(string(body), main+"/node_modules") {
			return "", &Fail{Msg: name + " does not point at the main checkout", Next: strings.Join(packageManagerExec("lefthook", "install"), " "), Log: []string{shim}}
		}
	}
	return "the shims point at " + home(main), nil
}

// every door removes through here. git deletes ignored files without a word, so what is neither built nor a seed's copy goes
// to the Trash first, then stays, the door's own whole read, runs once more, and the files are read last, since stays may wait
// on github: what came since the plan or meanwhile keeps the tree
// a door whose read lets a changed tree go, the sweep's alone, has the changes in a proven copy first (tree_copy.go).
// said is what went to the Trash and where the copy stands, for the door's own line
func removeTree(main, tree string, stays func() string) (said string, err error) {
	if why := repoInside(tree); why != "" {
		return "", &Fail{Refused: true, Msg: why, Next: settledThenDecamp(tree, why)}
	}
	_, changed, ignored := treeStatus(tree)
	copied, err := copyBefore(main, tree, changed, stays)
	if err != nil {
		return "", err
	}
	isTouched := false
	defer func() {
		if !isTouched {
			copied.drop(main)
		}
	}()
	first := readIgnored(tree, main, ignored)
	stamps := stampsOf(tree, first.trashed)
	if len(first.trashed) > 0 {
		if err := trashCopies(tree, first.trashed); err != nil {
			return "", &Fail{Msg: err.Error(), Next: "x lane decamp " + home(tree) + " --apply"}
		}
	}
	why := stays()
	isRead, _, ignored := treeStatus(tree)
	last := readIgnored(tree, main, ignored)
	came := append(last.held, slices.DeleteFunc(last.trashed, func(file string) bool { return slices.Contains(first.trashed, file) })...)
	if holdsAFile(filepath.Join(tree, ".scratch")) {
		came = append(came, "a file in .scratch/")
	}
	if stampsOf(tree, first.trashed) != stamps {
		came = append(came, strings.Join(first.trashedSaid, ", "))
	}
	if !isRead {
		came = append(came, "git status failed")
	}
	force := []string{}
	if copied.path != "" {
		// git refuses a changed tree, and here the copy holds the changes
		force = append(force, "--force")
		if !copied.isStill(tree) {
			came = append(came, "its changes")
		}
	}
	next := settledThenDecamp(tree, why)
	if len(came) > 0 {
		return "", &Fail{Refused: true, Msg: "written to while it was read: " + strings.Join(came, ", "), Next: next}
	}
	if why != "" {
		return "", &Fail{Refused: true, Msg: why, Next: next}
	}
	// from here git may have deleted half of the tree, so the copy stays whatever comes
	isTouched = true
	// no --force but on a copy: git refuses a tree with changes, and that refusal is the answer
	// git's untracked cache stays off for its last read: it names a folder whose files are gone as untracked
	removed, _ := gitIn(main, slices.Concat([]string{"-c", "core.untrackedCache=false", "worktree", "remove"}, force, []string{tree})...)
	if !removed.ok && exists(tree) {
		return "", &Fail{Msg: "git kept the worktree: " + removed.log[strings.LastIndex(removed.log, "\n")+1:] + copied.note(), Next: "commit or stash in " + home(tree) + ", then x lane decamp " + home(tree) + " --apply", Log: nonBlank(removed.log)}
	}
	return trashedNote(first.trashedSaid) + copied.note(), nil
}

// a pipe typed inside the tree is a process of the tree too, so the next try starts outside it
func settledThenDecamp(tree, why string) string {
	first := "settle it"
	if strings.HasPrefix(why, sittingStay) {
		first = "end it, or run this from outside the tree when it is your own command's"
	}
	return first + ", then x lane decamp " + home(tree) + " --apply"
}

func removeTreeHooksHome(main string, tree laneTree) (string, error) {
	said, err := removeTree(main, tree.path, tree.again)
	if err != nil {
		return "", err
	}
	shims, err := hooksHome(main, tree.path)
	return shims + said, err
}

func trashedNote(said []string) string {
	if len(said) == 0 {
		return ""
	}
	return ", to the Trash first: " + strings.Join(said, ", ")
}

const forkBranch = "worktree-fork-"

func listingStale(flags Flags) bool { return flags["list-stale"] == true }

// the sweep's plan: the trees and branches of finished work, and each that stays with why
type sweepPlan struct {
	Lines []string `json:"lines"`
	main  string
	rows  sweepRows
}

func decampPlan(r *Run, args []string, flags Flags) (any, error) {
	if listingStale(flags) {
		return listStale(r)
	}
	if flags["sweep"] == true {
		return planSweep(r, flags["record"] == true, flags["record"] == true && flags["apply"] == true)
	}
	if len(args) == 0 {
		return nil, usageFail("x lane decamp takes a worktree to remove, --sweep or --list-stale", "x lane decamp <path> --apply")
	}
	r.Open(args[0])
	var tree, main, branch string
	if err := r.Step("tree", "finding it among the worktrees", func() (string, error) {
		var err error
		if tree, main, err = linkedWorktree(args[0]); err != nil {
			return "", err
		}
		trees, err := treesOf(main)
		if err != nil {
			return "", err
		}
		for _, e := range trees {
			if e.path != tree {
				continue
			}
			if why := namedTreeStay(e, main); why != "" {
				return "", &Fail{Refused: true, Msg: home(tree) + " stays: " + why, Next: settledThenDecamp(tree, why)}
			}
			if strings.HasPrefix(e.branch, forkBranch) || isLaneBranch(e.branch) {
				branch = e.branch
			}
		}
		return "a worktree of " + home(main), nil
	}); err != nil {
		return nil, err
	}
	return ordered{{"tree", tree}, {"main", main}, {"branch", branch}}, nil
}

// on main by ancestry, or by a squash: merging any of its commits into main would change nothing. each commit, since a
// branch that reverted its own work matches main at its tip
func onMain(main, sha string) bool {
	if isAncestor(main, sha, "origin/main") {
		return true
	}
	tree, _ := gitIn(main, "rev-parse", "origin/main^{tree}")
	commits, _ := gitIn(main, "rev-list", "origin/main.."+sha)
	if !tree.ok || !commits.ok {
		return false
	}
	for commit := range strings.SplitSeq(commits.out, "\n") {
		if merged, _ := gitIn(main, "merge-tree", "--write-tree", "origin/main", commit); !merged.ok || merged.out != tree.out {
			return false
		}
	}
	return true
}

// a squash leaves a lane's commits off main, so its merged pr is what vouches for them: the pr github names for the
// branch's origin tip (its local one with no origin), then the same rule and lease as lane landed. a branch decamp kept
// while landed ran on its tree is the case this closes (FRM-553)
func mergedLaneBranchNote(main, branch string) string {
	tip, why := mergedPrTip(asDima, main, branch, originNow(main))
	if tip == "" {
		return branch + " stays: " + why
	}
	// the merged pr carries the tip, so the tip is the head the rule reads
	note, _ := laneBranchNote(asDima, main, originSlugIn(main), branch, tip)
	return note
}

type staleBranch struct {
	Name   string `json:"name"`
	Merged bool   `json:"merged"`
	Why    string `json:"why,omitempty"`
	Age    string `json:"age"`
}

func listStale(r *Run) (any, error) {
	r.Open("the lane branches")
	repo, err := top()
	if err != nil {
		return nil, err
	}
	main := mainCheckout(repo)
	branches := []staleBranch{}
	unfetched := ""
	if err := r.Step("read", "the lane branches against origin/main", func() (string, error) {
		if _, err := mustGitIn(main, "fetch", "fetch", "-q", "origin", "main"); err != nil {
			why, _, _ := strings.Cut(err.Error(), "\n")
			unfetched = "main did not fetch, so each branch is read against an older one: " + why
		}
		refs, err := mustGitIn(main, "for-each-ref", append([]string{"for-each-ref", "--format=%(refname:lstrip=2) %(committerdate:unix)"}, laneBranchRefs...)...)
		if err != nil {
			return "", err
		}
		origin, reads := originHeads(main), newLaneReads(main)
		for line := range strings.SplitSeq(refs, "\n") {
			name, at, found := strings.Cut(line, " ")
			if !found {
				continue
			}
			seconds, _ := strconv.ParseInt(at, 10, 64)
			// a tree on it says nothing of its merge: the listing reads every tree as gone
			why, _ := reads.mergedBranchStay(asDima, name, func(string) bool { return true }, origin)
			branches = append(branches, staleBranch{name, why == "", why, fmt.Sprintf("%dd", (clock().Unix()-seconds)/86400)})
		}
		return plural(len(branches), "branch"), nil
	}); err != nil {
		return nil, err
	}
	var lines []string
	if unfetched != "" {
		lines = append(lines, "⚠ "+unfetched)
	}
	for _, b := range branches {
		state := "not merged: " + b.Why
		if b.Merged {
			state = "merged"
		}
		lines = append(lines, b.Name+" "+state+" "+b.Age)
	}
	r.Done(strings.Join(lines, "\n"), "")
	data := ordered{{"count", len(branches)}, {"branches", branches}}
	if unfetched != "" {
		data = append(data, kv{"unfetched", unfetched})
	}
	return data, nil
}

func planSweep(r *Run, isUnattended, isRecorded bool) (any, error) {
	repo, err := top()
	if err != nil {
		return nil, err
	}
	main := mainCheckout(repo)
	r.Open(home(main) + "'s worktrees and lane branches")
	plan := sweepPlan{main: main}
	if err := r.Step("tree", "each worktree by landed's clean read", func() (string, error) {
		var err error
		plan.rows.trees, err = sweptTrees(main)
		return plural(len(plan.rows.trees), "tree") + " read", err
	}); err != nil {
		if isRecorded {
			err = recordedFail(main, sweepRows{}, unreadRows(main), err)
		}
		return nil, err
	}
	if err := r.Step("branch", "each lane branch no tree holds", func() (string, error) {
		var err error
		plan.rows.branches, err = sweptBranches(main, plan.rows.trees, isUnattended)
		return plural(len(plan.rows.branches), "branch") + " read", err
	}); err != nil {
		if isRecorded {
			// what the trees read stands, but nothing of it is taken
			rows := plan.rows.staying()
			err = recordedFail(main, rows, unreadBranches(main), err)
		}
		return nil, err
	}
	plan.Lines = plan.rows.lines("goes")
	if trees, _ := plan.rows.going(); len(trees) > 0 {
		plan.Lines = append(plan.Lines, "to keep a tree longer: git worktree lock <path>")
	}
	r.Done(strings.Join(plan.Lines, "\n"), "")
	return plan, nil
}

func askDecamp(plan any) string {
	if sweep, ok := plan.(sweepPlan); ok {
		trees, branches := sweep.rows.going()
		return "remove " + plural(len(trees), "finished worktree") + " and " + plural(len(branches), "merged branch") + "?"
	}
	return "remove the worktree " + home(plan.(ordered)[0].value.(string)) + "?"
}

// worktree remove takes ignored files with it, .scratch/ among them; a branch keeps its commits, a detached tree does not
func namedTreeStay(e worktreeEntry, main string) string {
	merged := e.sha
	if e.detached {
		merged = ""
	}
	return newLaneReads(main).treeStay(e, nil, merged)
}

func decamp(r *Run, _ []string, flags Flags, plan any) (any, error) {
	if sweep, ok := plan.(sweepPlan); ok {
		var taken sweepRows
		trees, branches := sweep.rows.going()
		err := r.Step("decamp", plural(len(trees), "tree")+", "+plural(len(branches), "branch"), func() (string, error) {
			var err error
			taken, err = takeSweep(sweep.main, sweep.rows, flags["record"] == true)
			trees, branches := taken.going()
			return plural(len(trees), "tree") + ", " + plural(len(branches), "branch") + " removed", err
		})
		// a tree that failed to go still leaves every stay named
		staying := sweep.rows.staying()
		sweep.Lines = append(taken.lines("gone"), staying.lines("")...)
		if flags["record"] == true {
			rows := sweepRows{append(taken.trees, staying.trees...), append(taken.branches, staying.branches...)}
			err = errors.Join(err, recordSweep(sweep.main, rows, 0, err))
		}
		if err != nil {
			return nil, &Fail{Msg: err.Error() + "\n" + strings.Join(sweep.Lines, "\n"), Next: "x lane decamp --sweep"}
		}
		r.Done(strings.Join(sweep.Lines, "\n"), "")
		return sweep, nil
	}
	fields := plan.(ordered)
	tree, main := fields[0].value.(string), fields[1].value.(string)
	trashed := ""
	if err := r.Step("remove", "git worktree remove", func() (string, error) {
		said, err := removeTree(main, tree, treeAgain(main, tree, func(e worktreeEntry) string { return namedTreeStay(e, main) }))
		trashed = said
		return "removed" + trashed, err
	}); err != nil {
		return nil, err
	}
	if err := r.Step("hooks", "lefthook install in the main checkout", func() (string, error) { return hooksHome(main, tree) }); err != nil {
		return nil, err
	}
	said := home(tree) + " removed, hooks home" + trashed
	result := ordered{{"tree", tree}, {"main", main}}
	if branch := fields[2].value.(string); branch != "" {
		if err := r.Step("branch", branch, func() (string, error) {
			var note string
			if isLaneBranch(branch) {
				note = mergedLaneBranchNote(main, branch)
			} else {
				_, _ = gitIn(main, "fetch", "-q", "origin", "main")
				why, tips := newLaneReads(main).finishedBranchStay(asDima, branch, nil, originNow(main))
				note = branch + " stays: " + why
				if why == "" {
					note, _ = branchDrop(main, branch, tips)
				}
			}
			if strings.HasPrefix(note, "⚠") {
				return "", &Fail{Msg: note, Next: "git branch --list " + branch}
			}
			said += "\n" + note
			result = append(result, kv{"branch", note})
			return note, nil
		}); err != nil {
			return nil, err
		}
	}
	r.Done(said, "")
	return result, nil
}
