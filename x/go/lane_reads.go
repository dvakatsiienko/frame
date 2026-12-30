package main

import (
	"slices"
	"strings"
	"sync"
)

// laneReads is what one plan asks once and every tree and branch of it reads. a delete never leans on it: what goes is asked again
// right before, by reads of its own
type laneReads struct {
	main     string
	fetched  func() error
	sitting  func() sittingRead
	sessions func() sessionsRead
	trees    func() ([]worktreeEntry, error)
	stashes  func() result
	stopped  sync.Map
	tickets  sync.Map
}

func newLaneReads(main string) *laneReads {
	// a git call that failed inside the plan's read of the undos must not vouch for a delete
	undosRead.Clear()
	reads := &laneReads{main: main}
	reads.fetched = sync.OnceValue(func() error { return originIsFetched(main) })
	reads.sitting = sync.OnceValue(processesSitting)
	reads.sessions = sync.OnceValue(func() sessionsRead { return liveSessions(reads.sitting()) })
	reads.trees = sync.OnceValues(func() ([]worktreeEntry, error) { return treesOf(main) })
	reads.stashes = sync.OnceValue(func() result {
		listed, _ := gitIn(main, "stash", "list", "--format=%gs")
		return listed
	})
	return reads
}

func (reads *laneReads) stoppedOn(tree string) string {
	if ref, isRead := reads.stopped.Load(tree); isRead {
		return ref.(string)
	}
	ref := stoppedOn(tree)
	reads.stopped.Store(tree, ref)
	return ref
}

// originFetched reads origin's branches off this mac's own refs, which the plan's fetch brought up to date a moment ago, and asks origin
// itself where that fetch failed
func (reads *laneReads) originFetched() originRead {
	if reads.fetched() != nil || !ok(gitIn(reads.main, "remote", "get-url", "origin")) {
		return originHeads(reads.main)
	}
	heads := sync.OnceValues(func() (map[string]string, error) {
		shas := map[string]string{}
		listed, err := mustGitIn(reads.main, "for-each-ref", "for-each-ref", "--format=%(objectname) %(refname:lstrip=3)", "refs/remotes/origin/")
		for line := range strings.SplitSeq(listed, "\n") {
			sha, ref, _ := strings.Cut(line, " ")
			shas[ref] = sha
		}
		return shas, err
	})
	return func(ref string) (string, error) {
		shas, err := heads()
		return shas[ref], err
	}
}

// doneTrees are the swept trees nothing holds, by the sweep's own reasons, the cheap ones asked first: one is enough, since the plan names
// none of them. isOut leaves out a tree the plan has read already
func (reads *laneReads) doneTrees(isOut func(e worktreeEntry) bool) (done []laneTree, err error) {
	if err := reads.fetched(); err != nil {
		return nil, err
	}
	listed, err := reads.trees()
	if err != nil {
		return nil, err
	}
	selves := sweepSelves()
	left := slices.DeleteFunc(slices.Clone(listed), func(e worktreeEntry) bool { return !isSwept(reads.main, e) || isOut(e) || isFolderGone(e.path) })
	isDone := sideBySide(left, func(e worktreeEntry) bool { return !reads.isHeld(e, selves) })
	for i, e := range left {
		if isDone[i] {
			done = append(done, laneTree{path: e.path, branch: e.branch, note: changesNote(e.path)})
		}
	}
	return done, nil
}

// isHeld asks every reason the sweep knows until one holds
func (reads *laneReads) isHeld(e worktreeEntry, selves []string) bool {
	checks := append(reads.stayChecks(e, selves, func() string { return reads.sweptDirt(e) }, func() string { return unmergedStay(e.path, e.branch, reads.main) }),
		stayCheck{func() string { return reads.sitting().in(e.path) }, costRead},
		stayCheck{func() string {
			if e.branch == "" {
				return ""
			}
			return reads.unendedBranchStay(e.branch)
		}, costRead},
		stayCheck{func() string { return recentlyTouched(e.path, fenceOf(e)) }, costRead})
	slices.SortStableFunc(checks, func(a, b stayCheck) int { return a.cost - b.cost })
	return slices.ContainsFunc(checks, func(check stayCheck) bool { return check.ask() != "" })
}

// how many of a plan's questions run at once: git and github answer in a fraction of the wait, and the mac stays usable
const askedAtOnce = 4

// sideBySide answers in the order asked
func sideBySide[T, R any](items []T, ask func(T) R) []R {
	answers, turns := make([]R, len(items)), make(chan struct{}, askedAtOnce)
	var asked sync.WaitGroup
	for i, item := range items {
		asked.Go(func() {
			turns <- struct{}{}
			defer func() { <-turns }()
			answers[i] = ask(item)
		})
	}
	asked.Wait()
	return answers
}
