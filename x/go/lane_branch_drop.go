package main

import (
	"cmp"
	"os"
	"strings"
)

// only a lane's own branch shape goes by itself
func isLaneBranch(ref string) bool {
	return strings.HasPrefix(ref, "codie/")
}

func branchStands(main, ref string, origin originRead) bool {
	if ok(gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/"+ref)) {
		return true
	}
	sha, err := origin(ref)
	return sha != "" || err != nil
}

// a rebase or a bisect detaches its tree, and only these files still name what it will come back to
func stoppedOn(tree string) string {
	for _, path := range gitPaths(tree, "rebase-merge/head-name", "rebase-apply/head-name", "BISECT_START") {
		if raw, err := os.ReadFile(path); err == nil {
			return strings.TrimPrefix(strings.TrimSpace(string(raw)), "refs/heads/")
		}
	}
	return ""
}

// why a branch must stay, "" when it may go: a tree on it, or a commit carried does not vouch for
func branchStay(main, ref, uncarried string, carried func(sha string) bool) (string, branchTips) {
	return newLaneReads(main).branchStayUnless(ref, uncarried, carried, nil, originNow(main))
}

func branchDrop(main, ref string, tips branchTips) (note string, gone bool) {
	if tips == (branchTips{}) {
		return "⚠ " + ref + " stays: no tip of it was read", false
	}
	// github was asked between the read and here, and update-ref takes a branch a tree stands on
	if why := newLaneReads(main).treeHolding(ref, nil); tips.local != "" && why != "" {
		return "⚠ " + ref + " stays: " + why, false
	}
	// the reflog that names them goes with the branch
	away := ""
	if tips.local != "" {
		away = resetAway(main, ref)
	}
	// origin first: a local branch gone before a refused push would strand the one on origin, where no sweep looks
	if tips.remote != "" {
		// a ref delete carries no commit for the pre-push gates to read
		if deleted, _ := gitIn(main, "-c", "core.hooksPath=/dev/null", "push", "-q", "--force-with-lease=refs/heads/"+ref+":"+tips.remote, "origin", ":refs/heads/"+ref); !deleted.ok && !isGoneFromOrigin(main, ref) {
			return "⚠ " + ref + " stays: origin kept it, the delete failed or it moved since the read", false
		}
	}
	if tips.local != "" {
		if deleted, _ := gitIn(main, "update-ref", "-d", "refs/heads/"+ref, tips.local); !deleted.ok && ok(gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/"+ref)) {
			if tips.remote != "" {
				return "⚠ " + ref + " stays: it moved since the read, the one on origin is gone, its tip " + short(tips.remote), false
			}
			return "⚠ " + ref + " stays: it moved since the read", false
		}
	}
	return ref + " gone, its tip " + short(cmp.Or(tips.local, tips.remote)) + away, true
}

// another sweep, or github itself, deleted it between the read and the delete
func isGoneFromOrigin(main, ref string) bool {
	sha, err := remoteBranch(main, ref)
	return err == nil && sha == ""
}

// an open pr based on the branch would close with it
func (reads *laneReads) laneBranchWhy(as, slug, ref, head string, origin originRead) (string, branchTips) {
	if why := reads.stashStay(ref); why != "" {
		return why, branchTips{}
	}
	if why := openPrOnBase(as, slug, ref); why != "" {
		return why, branchTips{}
	}
	return reads.branchStayUnless(ref, "the merge did not carry", func(sha string) bool {
		return sha == head || isAncestor(reads.main, sha, head)
	}, nil, origin)
}

// one line on the merged branch, "" when no lane branch stands
func laneBranchNote(as, main, slug, ref, head string) (note string, gone bool) {
	if !isLaneBranch(ref) || !branchStands(main, ref, originNow(main)) {
		return "", false
	}
	why, tips := newLaneReads(main).laneBranchWhy(as, slug, ref, head, originNow(main))
	if why != "" {
		return ref + " stays: " + why, false
	}
	return branchDrop(main, ref, tips)
}
