package main

import (
	"errors"
	"fmt"
	"strings"
)

// what a commit left behind, for the push after it: HEAD may be a peer's by then
type landedCommit struct {
	branch, sha, tree string
}

// commit is `x lane commit`; under --push the sha it made goes to origin once the commit gave its turn back, so no peer waits out a push; github's verdict is never waited for, `x lane push --wait-ci` reads it
func commit(r *Run, args []string, flags Flags) (any, error) {
	call, err := readCommitCall(args, flags)
	if err != nil {
		return nil, err
	}
	done, err := commitOwed(r, call)
	if !call.push || call.landed.sha == "" {
		return done, err
	}
	again := "x lane push --apply"
	if call.repo != "" {
		again = "cd " + quote(call.landed.tree) + " && " + again
	}
	if fail, isFail := errors.AsType[*Fail](err); isFail {
		return nil, stoodFail(fail, "committed "+short(call.landed.sha)+", not pushed: ", ordered{{"sha", call.landed.sha}}, fail.Next+", then "+again)
	} else if err != nil {
		return nil, err
	}
	return pushCommit(r, *call.landed, done.(ordered), again)
}

// pushTold says how far a push that ended in an error came
func pushTold(r *Run, pushed ordered) string {
	switch {
	case pushed != nil:
		return " and pushed"
	case r.failed == "verify":
		return ", its push not read back"
	}
	return ", not pushed to github"
}

func pushCommit(r *Run, landed landedCommit, done ordered, again string) (any, error) {
	opened := "committed " + short(landed.sha)
	// its hooks ran for minutes, and git commits onto whatever HEAD names at the end
	if !ok(gitIn(landed.tree, "merge-base", "--is-ancestor", landed.sha, "refs/heads/"+landed.branch)) {
		return nil, stoodFail(&Fail{Refused: true, Msg: "the checkout left " + landed.branch + " while the hooks ran, so the commit is on another branch"}, opened+", not pushed: ", done,
			"git -C "+quote(landed.tree)+" branch --contains "+short(landed.sha))
	}
	from, _, err := pushHome()
	if err != nil {
		return nil, stoodFail(err, opened+", not pushed: ", done, again)
	}
	below, err := unpushedBelow(from, landed.branch, landed.sha)
	if err != nil {
		return nil, stoodFail(err, opened+", not pushed: ", done, again)
	}
	if len(below) > 0 {
		done = append(done, kv{"below", below})
	}
	pushed, err := pushSha(r, shaPush{branch: landed.branch, sha: landed.sha, from: from, laterIsGood: true, again: again})
	if pushed != nil {
		done = append(done, kv{"pushed", pushed})
	}
	if err != nil {
		return nil, stoodFail(err, opened+pushTold(r, pushed)+": ", done, "")
	}
	said := fmt.Sprintf("%s on origin/%s", short(landed.sha), landed.branch)
	if len(below) > 0 {
		said += ", with " + plural(len(below), "commit") + " that waited below it"
	}
	next := r.next
	if strings.HasSuffix(next, "x lane push --apply") {
		next = ""
	}
	r.Done(said, next)
	return done, nil
}

// unpushedBelow names what a push of the sha sends beside it: a peer's commits on main, this lane's own older ones
func unpushedBelow(from, branch, sha string) ([]string, error) {
	remote, err := remoteBranch(from, branch)
	if err != nil {
		return nil, err
	}
	args := []string{"log", "--format=%h %s", sha + "^@", "--not"}
	if known, _ := gitIn(from, "rev-parse", "-q", "--verify", "refs/remotes/origin/main"); known.ok {
		args = append(args, known.out)
	}
	if remote != "" {
		if known, _ := gitIn(from, "cat-file", "-e", remote+"^{commit}"); !known.ok {
			if _, err := mustGitIn(from, "fetch", "fetch", "-q", "origin", branch); err != nil {
				return nil, err
			}
		}
		args = append(args, remote)
	}
	listed, err := mustGitIn(from, "log", args...)
	return nonBlank(listed), err
}

// refuseCommitPush stops a --push that could not be right before anything is committed
func refuseCommitPush(tree, branch string, call commitCall) error {
	if !call.push {
		return nil
	}
	call.push = false
	retry := commitRetryLines(call)
	alone := retry.verb + retry.rest()
	_, linked, err := worktreeOf(tree)
	if err != nil {
		return err
	}
	switch {
	case branch == "":
		return &Fail{Refused: true, Msg: "HEAD is on no branch, so --push has nowhere to push — nothing was committed", Next: alone}
	case isForkBranch(branch, linked):
		return &Fail{Refused: true, Msg: branch + " is a fork's branch: it lands through the wing's door, never as a branch on origin — nothing was committed", Next: alone + ", then tree-sync.sh land"}
	case branch == "main" && pushDeploys(tree):
		return &Fail{Refused: true, Msg: "this repo deploys from main, or its origin names no github repo, so its commit and its push stay two calls — nothing was committed", Next: alone}
	}
	return nil
}

func pushDeploys(tree string) bool {
	slug := originSlugIn(tree)
	// an address x cannot read may be any repo's
	return slug == "" || deployGated(slug)
}
