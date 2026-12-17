package main

import (
	"errors"
	"path/filepath"
	"slices"
	"strings"
)

// sweepTrees reads every tree under main's .claude/worktrees/ by landed's own clean rule, its age fence included: a tree it
// passes goes, any other stays with why, and a wing's home (clio-wing-*) is never read; a tree whose commits are on no
// origin ref stays, since no merged head vouches here; a verify tree is read only once spent, since one under review is
// another lane's (FRM-649), and stays named
func sweepTrees(main string) (gone []string, stays []laneTree, err error) {
	listed, err := treesOf(main)
	if err != nil {
		return nil, nil, err
	}
	under := resolved(filepath.Join(main, ".claude", "worktrees")) + string(filepath.Separator)
	selves := []string{resolved(frameRoot())}
	if cwd, cerr := top(); cerr == nil {
		selves = append(selves, resolved(cwd))
	}
	for _, e := range listed {
		name := filepath.Base(e.path)
		if !strings.HasPrefix(resolved(e.path), under) || strings.HasPrefix(name, ownerWingPrefix) || strings.HasPrefix(e.branch, ownerWingPrefix) {
			continue
		}
		if e.detached && strings.HasPrefix(name, "verify-") && !spentVerifyTree(main, name, e.sha, e.detached) {
			stays = append(stays, laneTree{path: e.path, reason: "a verify tree still under review"})
			continue
		}
		if why := treeStayAged(e, true, main, selves, ""); why != "" {
			stays = append(stays, laneTree{path: e.path, reason: why})
			continue
		}
		gone = append(gone, e.path)
	}
	return gone, stays, nil
}

// one line a tree: «<tree> goes» or «<tree> stays: <why>»
func sweepLines(gone []string, stays []laneTree) []string {
	lines := make([]string, 0, len(gone)+len(stays))
	for _, tree := range gone {
		lines = append(lines, home(tree)+" goes")
	}
	for _, t := range stays {
		lines = append(lines, home(t.path)+" stays: "+t.reason)
	}
	return lines
}

// removes each tree the yes approved that a fresh read still passes, one refusal never stopping the rest, then points the
// hook shims home once: a tree written to between the plan and the yes (a commit, a .scratch/ file, a session) stays, with why
func sweepRemove(main string, approved []string) (removed []string, held []laneTree, err error) {
	gone, stays, err := sweepTrees(main)
	if err != nil {
		return nil, nil, err
	}
	var errs []error
	for _, tree := range approved {
		if !slices.Contains(gone, tree) {
			why := "no longer read as done"
			if i := slices.IndexFunc(stays, func(s laneTree) bool { return s.path == tree }); i >= 0 {
				why = stays[i].reason
			}
			held = append(held, laneTree{path: tree, reason: why})
			continue
		}
		if err := removeTree(main, tree); err != nil {
			errs = append(errs, errors.New(home(tree)+": "+err.Error()))
			continue
		}
		removed = append(removed, tree)
	}
	if len(removed) > 0 {
		if _, err := hooksHome(main, removed[0]); err != nil {
			errs = append(errs, err)
		}
	}
	return removed, held, errors.Join(errs...)
}
