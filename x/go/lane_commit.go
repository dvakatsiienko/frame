package main

import (
	"cmp"
	"errors"
	"os"
	"strings"
)

// commitOwed is one commit, tried again once when all it lacked was a mod's own test run
func commitOwed(r *Run, call commitCall) (any, error) {
	traced.Ids = commitIDs(call.message)
	from, err := os.Getwd()
	if err != nil {
		return nil, err
	}
	on, _ := git("symbolic-ref", "--quiet", "--short", "HEAD")
	call.branch = on.out
	bump := &heldBump{}
	if call.bumpName != "" {
		defer bump.undoOnCut()()
	}
	done, err := commitOnce(r, call, bump)
	owed, isOwed := errors.AsType[owedModTests](err)
	if !isOwed {
		return done, err
	}
	if err = runOwedTests(r, owed); err != nil {
		bump.undo()
		return nil, err
	}
	// every check is read again from the first one: HEAD, the holds and the files may have moved while the tests ran
	if err := os.Chdir(from); err != nil {
		bump.undo()
		return nil, err
	}
	r.failed = ""
	done, err = commitOnce(r, call, bump)
	if err != nil {
		bump.undo()
	}
	if again, isOwed := errors.AsType[owedModTests](err); isOwed {
		again.Msg = "the mod changed while its tests ran, so their green says nothing of it now — nothing was committed\n" + again.Msg
		return nil, again.Fail
	}
	return done, err
}

func commitOnce(r *Run, call commitCall, bump *heldBump) (_ any, err error) {
	leaveTurn := func(error) {}
	defer func() { leaveTurn(err) }()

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
	r.Open(call.branch)
	if !call.push {
		r.skip("push", "verify", "github")
	}
	if err := cmp.Or(refuseCommitPush(tree, call.branch, call), refuseStandingOnMain(tree, call.branch), dryRefusal(tree, call)); err != nil {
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
	// a merge, a cherry-pick or a switch may have come in the wait
	if err := cmp.Or(refuseSwitched(call.branch, retry.verb+retry.rest()), refuseStandingOnMain(tree, call.branch)); err != nil {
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
	bumped, paths, err := bump.take(r, tree, call, paths)
	if err != nil {
		return nil, err
	}
	landed, unstage := false, func() {}
	defer func() {
		if !landed && (err != nil || call.dry) {
			unstage()
			// the bytes the tests read are the bytes the second try commits
			if _, isOwed := errors.AsType[owedModTests](err); !isOwed {
				bump.undo()
			}
		}
	}()
	if err := peerHoldsStep(r, tree, paths, retry); err != nil {
		return nil, err
	}
	present, paths, err := sortCommitPaths(call, retry, paths)
	if err != nil {
		return nil, err
	}
	note := &indexNote{tree: tree, paths: paths, gitRuns: &bump.gitRuns}
	unstage = note.putBack
	bump.unstageOnCut(note.putBack)
	waited, err := stageCommit(r, tree, retry, note, present, paths)
	if err != nil {
		return nil, err
	}
	if err := quotesStep(r, tree, call, paths, dryIndex, retry.verb+retry.rest()); err != nil {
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

	sha, took, stopped := commitHooked(r, tree, call.branch, message, retry, paths, &bump.gitRuns)
	if landed = stopped == nil; landed {
		r.stands, *call.landed = "the commit stands", landedCommit{call.branch, sha, tree}
		r.skip("owed-tests")
	}
	if landed && isKeptMessage(call.message) {
		_ = os.Remove(call.message)
	}
	if stopped != nil {
		return nil, stopped
	}
	return reportCommit(r, commitDone{sha, tree, call.repo, present, bumped, waited + took})
}
