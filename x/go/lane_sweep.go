package main

import (
	"cmp"
	"context"
	"errors"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"
)

// what one sweep reads or takes: a row with no reason goes, any other stays and says why
type sweepRows struct {
	trees    []laneTree
	branches []laneBranch
}

type laneBranch struct {
	ref, reason string
	tips        branchTips
	// what goes with it unsaid otherwise: resetAway
	away string
}

// a detached tree is somebody's hand-made copy, so it waits longer than a lane's or a verify tree
const detachedFence = 48 * time.Hour

// sweptTrees reads every tree under main's .claude/worktrees/; a wing's home (clio-wing-*) is never read. origin is fetched
// first, since a tree is judged by origin/main: a failed fetch judges nothing
func sweptTrees(main string) (trees []laneTree, err error) {
	if err := originIsFetched(main); err != nil {
		return nil, err
	}
	reads := newLaneReads(main)
	listed, err := reads.trees()
	if err != nil {
		return nil, err
	}
	for _, e := range listed {
		if isSwept(main, e) {
			trees = append(trees, reads.sweptTree(e))
		}
	}
	return trees, nil
}

func originIsFetched(main string) error {
	if ok(gitIn(main, "remote", "get-url", "origin")) {
		if silence, isSilent := silentOrigins.Load(main); isSilent {
			return silence.(error)
		}
		if err := fetchWithin(main, fetchDeadline); err != nil {
			silentOrigins.Store(main, err)
			return err
		}
	}
	return nil
}

// the ssh key sits behind 1password, whose prompt nobody answers at 13:20
const fetchDeadline = 2 * time.Minute

// main → why its origin gave no answer: a landing reads the trees again after each part, and would wait the deadline each time
var silentOrigins sync.Map

func fetchWithin(main string, deadline time.Duration) error {
	ctx, cancel := context.WithTimeout(context.Background(), deadline)
	defer cancel()
	fetch := exec.CommandContext(ctx, "git", "fetch", "-q", "--prune", "origin")
	fetch.Dir = main
	// ssh, git's child, may outlive it and hold the pipes
	fetch.WaitDelay = time.Second
	got, _ := runCmd(fetch)
	switch {
	case ctx.Err() != nil:
		return &Fail{Msg: "git fetch failed: no answer from origin in " + deadline.String(), Next: "git fetch origin"}
	case !got.ok:
		return &Fail{Msg: "git fetch failed: " + got.log, Next: "git fetch origin"}
	}
	return nil
}

// sweptBranches reads every local codie/* and scratch/* branch no tree holds, a tree that goes read as gone
func sweptBranches(main string, trees []laneTree, isUnattended bool) (branches []laneBranch, err error) {
	listed, err := treesOf(main)
	if err != nil {
		return nil, err
	}
	isGoing := func(path string) bool {
		return slices.ContainsFunc(trees, func(t laneTree) bool { return t.path == path && t.reason == "" })
	}
	refs, err := sweptRefs(main)
	if err != nil {
		return nil, err
	}
	origin, reads := originHeads(main), newLaneReads(main)
	for _, ref := range refs {
		if slices.ContainsFunc(listed, func(e worktreeEntry) bool { return e.branch == ref && !isGoing(e.path) }) {
			continue
		}
		branches = append(branches, reads.sweptBranch(ref, isGoing, isUnattended, origin))
	}
	return branches, nil
}

// what a lane reset away goes with its branch only where somebody reads the line that names it: the daily run keeps the branch
func (reads *laneReads) sweptBranch(ref string, isGoing func(path string) bool, isUnattended bool, origin originRead) laneBranch {
	row := laneBranch{ref: ref}
	if row.reason, row.tips = reads.finishedBranchStay(asDima, ref, isGoing, origin); row.reason != "" {
		return row
	}
	row.away = resetAway(reads.main, ref)
	if isUnattended && row.away != "" {
		row.reason = strings.TrimPrefix(strings.TrimPrefix(row.away, ", "), "with it ")
	}
	return row
}

func sweptRefs(main string) ([]string, error) {
	refs, err := mustGitIn(main, "for-each-ref", "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads/codie/", "refs/heads/scratch/")
	return strings.Fields(refs), err
}

func isSwept(main string, e worktreeEntry) bool {
	under := resolved(filepath.Join(main, ".claude", "worktrees")) + string(filepath.Separator)
	return strings.HasPrefix(resolved(e.path), under) && !strings.HasPrefix(filepath.Base(e.path), ownerWingPrefix) && !strings.HasPrefix(e.branch, ownerWingPrefix)
}

// one tree by landed's own clean read, and by what only the sweep asks, since nobody named the tree to it: its work is on
// main or in a merged pr, never only pushed; no process sits in it; no stash names its branch; its lane has begun; its age
func (reads *laneReads) sweptTree(e worktreeEntry) laneTree {
	main := reads.main
	reasons := []string{reads.treeStayBy(e, sweepSelves(), func() string { return reads.sweptDirt(e) }, func() string { return unmergedStay(e.path, e.branch, main) })}
	if who := reads.sitting().in(e.path); who != "" && !strings.Contains(reasons[0], liveSessionStay) {
		reasons = append(reasons, who)
	}
	if e.branch != "" {
		reasons = append(reasons, reads.unendedBranchStay(e.branch))
	}
	reason := strings.Join(slices.DeleteFunc(reasons, func(why string) bool { return why == "" }), ", ")
	if reason == "" {
		reason = recentlyTouched(e.path, fenceOf(e))
	}
	row := laneTree{path: e.path, branch: e.branch, reason: reason}
	if row.reason == "" || strings.HasPrefix(row.reason, ignoredStay) {
		_, _, ignored := treeStatus(e.path)
		read := readIgnored(e.path, main, ignored)
		row.note = trashedNote(read.trashedSaid) + changesNote(e.path)
		row.isIgnoredAlone = row.reason == ignoredStay+strings.Join(read.held, ", ")
	}
	return row
}

func fenceOf(e worktreeEntry) time.Duration {
	if e.detached && !strings.HasPrefix(filepath.Base(e.path), "verify-") {
		return detachedFence
	}
	return touchFence
}

func sweepSelves() []string {
	selves := []string{resolved(frameRoot())}
	if cwd, err := top(); err == nil {
		selves = append(selves, resolved(cwd))
	}
	return selves
}

// one line a tree or a branch: «<name> goes» or «<name> stays: <why>»
func (rows sweepRows) lines(goes string) []string {
	going, staying := rows.split(goes)
	return append(going, staying...)
}

func (rows sweepRows) split(goes string) (going, staying []string) {
	going, staying = []string{}, []string{}
	for _, tree := range rows.trees {
		switch {
		case tree.reason != "":
			staying = append(staying, home(tree.path)+" stays: "+tree.reason)
		default:
			going = append(going, home(tree.path)+" "+goes+tree.note)
		}
	}
	for _, branch := range rows.branches {
		if branch.reason != "" {
			staying = append(staying, branch.ref+" stays: "+branch.reason)
			continue
		}
		going = append(going, branch.ref+" "+goes+", its tip "+short(cmp.Or(branch.tips.local, branch.tips.remote))+branch.away)
	}
	return going, staying
}

func (rows sweepRows) going() (trees []laneTree, branches []laneBranch) {
	return slices.DeleteFunc(slices.Clone(rows.trees), func(t laneTree) bool { return t.reason != "" }),
		slices.DeleteFunc(slices.Clone(rows.branches), func(b laneBranch) bool { return b.reason != "" })
}

func (rows sweepRows) staying() sweepRows {
	return sweepRows{slices.DeleteFunc(slices.Clone(rows.trees), func(t laneTree) bool { return t.reason == "" }),
		slices.DeleteFunc(slices.Clone(rows.branches), func(b laneBranch) bool { return b.reason == "" })}
}

// takes each row the yes approved that a fresh read right before it still passes, one refusal never stopping the rest: a tree
// written to since the plan (a commit, a .scratch/ file, a session) stays, with why. the
// hook shims point home once
func takeSweep(main string, approved sweepRows, isUnattended bool) (taken sweepRows, err error) {
	var errs []error
	trees, branches := approved.going()
	removed := ""
	for _, tree := range trees {
		row := tree
		again := treeAgain(main, tree.path, func(e worktreeEntry) string {
			row = newLaneReads(main).sweptTree(e)
			return row.reason
		})
		if row.reason = again(); row.reason == "" {
			if row.note, err = removeTree(main, row.path, again); err != nil {
				var fail *Fail
				isGone := again() == treeIsGone
				row.reason = err.Error()
				switch {
				case isGone:
					row.reason = treeIsGone
				// a tree written to since is held, not failed
				case !errors.As(err, &fail) || !fail.Refused:
					errs = append(errs, errors.New(home(row.path)+": "+err.Error()))
				}
			}
		}
		// another sweep took it meanwhile
		if row.reason == treeIsGone {
			continue
		}
		taken.trees = append(taken.trees, row)
		if row.reason != "" {
			continue
		}
		removed = row.path
	}
	for _, branch := range branches {
		branch = newLaneReads(main).sweptBranch(branch.ref, nil, isUnattended, originNow(main))
		if !ok(gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/"+branch.ref)) {
			continue
		}
		if branch.reason == "" {
			if note, isGone := branchDrop(main, branch.ref, branch.tips); !isGone {
				errs = append(errs, errors.New(note))
				branch.reason = strings.TrimPrefix(note, "⚠ "+branch.ref+" stays: ")
			}
		}
		taken.branches = append(taken.branches, branch)
	}
	if removed != "" {
		if _, err := hooksHome(main, removed); err != nil {
			errs = append(errs, err)
		}
	}
	return taken, errors.Join(errs...)
}
