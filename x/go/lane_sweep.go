package main

import (
	"errors"
	"path/filepath"
	"strings"
)

// sweepTrees reads every tree under main's .claude/worktrees/ by landed's own clean rule, its age fence included: a tree it
// passes goes, any other stays with why, and a wing's home (clio-wing-*) is never read; a tree whose commits are on no
// origin ref stays, since no merged head vouches here; a verify tree is read only once spent, since one under review is
// another lane's (FRM-649)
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

// removes each tree the sweep passed, one refusal never stopping the rest, then points the hook shims home once
func sweepRemove(main string, gone []string) (string, error) {
	var errs []error
	removed := 0
	for _, tree := range gone {
		if err := removeTree(main, tree); err != nil {
			errs = append(errs, errors.New(home(tree)+": "+err.Error()))
			continue
		}
		removed++
	}
	if removed > 0 {
		if _, err := hooksHome(main, gone[0]); err != nil {
			errs = append(errs, err)
		}
	}
	return plural(removed, "tree") + " removed", errors.Join(errs...)
}
