package main

import (
	"os"
	"strings"
)

func commit(r *Run, args []string, flags Flags) (_ any, err error) {
	leaveTurn := func(error) {}
	defer func() { leaveTurn(err) }()
	call, err := readCommitCall(args, flags)
	if err != nil {
		return nil, err
	}

	traced.Ids = commitIDs(call.message)

	tree, err := top()
	if err != nil {
		return nil, err
	}
	paths, err := commitPaths(tree, call)
	if err != nil {
		return nil, err
	}
	if err := os.Chdir(tree); err != nil {
		return nil, err
	}
	name, _ := git("symbolic-ref", "--quiet", "--short", "HEAD")
	r.Open(name.out)
	if err := refuseStandingOnMain(tree, name.out); err != nil {
		return nil, err
	}
	if err := dryRefusal(tree, call); err != nil {
		return nil, err
	}

	if err := r.Step("tree", "checking the tree", func() (string, error) {
		return home(tree), assertUnlocked(tree)
	}); err != nil {
		return nil, err
	}
	// before all that reads the tree or the index: a git commit holds the shared index lock through its hook, so a stage outside
	// the turn dies on a peer's, an edit in the wait would skip format and quotes, and a peer's commit moves the HEAD a dry run copies
	retry := commitRetryLines(call)
	for i, path := range paths {
		retry.typedAs[path] = call.paths[i]
	}
	if err := r.Step("turn", "waiting for the commit's turn", func() (string, error) {
		leave, err := takeCommitTurn(tree, retry.verb+retry.paths, retry.verb+retry.rest())
		leaveTurn = leave
		return "", err
	}); err != nil {
		return nil, err
	}
	// a merge or a cherry-pick may have started in the wait
	if err := refuseStandingOnMain(tree, name.out); err != nil {
		return nil, err
	}
	var dryIndex []string
	if call.dry {
		env, done, err := headIndex(tree)
		if err != nil {
			return nil, err
		}
		defer done()
		// from here on every git of this run stages and reads the temp index, as a pathspec commit's hooks do
		_, path, _ := strings.Cut(env[0], "=")
		if err := os.Setenv("GIT_INDEX_FILE", path); err != nil {
			return nil, err
		}
		dryIndex = env
	} else {
		r.skip("gates")
	}
	bumped, paths, undoBump, err := bumpForCommit(r, tree, call, paths)
	if err != nil {
		return nil, err
	}
	landed := false
	defer func() {
		if !landed && (err != nil || call.dry) {
			undoBump()
		}
	}()
	if err := peerHoldsStep(r, tree, paths, retry); err != nil {
		return nil, err
	}
	present, paths, err := sortCommitPaths(call, retry, paths)
	if err != nil {
		return nil, err
	}
	waited, err := stageCommit(r, tree, retry, present, paths)
	if err != nil {
		return nil, err
	}
	if err := r.Step("quotes", "dima's quoted lines in memory, skill and rules files", func() (string, error) {
		return quotesKept(call.message, call.msgFile, retry.verb+retry.rest(), paths)
	}); err != nil {
		return nil, err
	}
	message := call.message
	copied, err := ftrMessage(r, tree, message, paths)
	if err != nil {
		return nil, err
	}
	if copied != "" {
		defer os.Remove(copied)
		message = copied
	}

	if call.dry {
		return dryCommit(r, tree, message, dryIndex, retry.verb+retry.rest(), "x lane commit "+retry.rest())
	}

	sha, took, stopped := commitHooked(r, tree, name.out, message, retry, paths)
	// from here the bump is in HEAD: a refresh that fails must not take it back
	landed = stopped == nil
	if landed && isKeptMessage(call.message) {
		_ = os.Remove(call.message)
	}
	if stopped != nil {
		return nil, stopped
	}
	return reportCommit(r, commitDone{sha, tree, call.repo, present, bumped, waited + took})
}
