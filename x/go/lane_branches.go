package main

import (
	"fmt"
	"net/http"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
)

// the branch families a lane leaves behind; a squash merge leaves each with no ancestor on main (FRM-660)
var laneBranchRefs = []string{"refs/heads/worktree-*", "refs/heads/codie/", "refs/heads/strays-*", "refs/heads/keep/", "refs/heads/scratch/"}

// a scratch branch is this mac's alone: one of that name on origin is somebody else's, never read or deleted
func isLocalBranch(ref string) bool { return strings.HasPrefix(ref, "scratch/") }

// the shas a branch was judged at: its delete leases on them, so a push since the read survives
type branchTips struct{ local, remote string }

// how a branch's sha on origin is read, "" for none there
type originRead func(ref string) (string, error)

// originNow asks origin at each call: the read right before a delete
func originNow(main string) originRead {
	return func(ref string) (string, error) { return remoteBranch(main, ref) }
}

// originHeads asks origin once, at the first branch that needs it, for a plan over many; a failed read fails each of them
func originHeads(main string) originRead {
	heads := sync.OnceValues(func() (map[string]string, error) {
		shas := map[string]string{}
		if !ok(gitIn(main, "remote", "get-url", "origin")) {
			return shas, nil
		}
		listed, err := mustGitIn(main, "ls-remote", "ls-remote", "--heads", "origin")
		for line := range strings.Lines(listed) {
			if sha, ref, found := strings.Cut(strings.TrimSpace(line), "\trefs/heads/"); found {
				shas[ref] = sha
			}
		}
		return shas, err
	})
	return func(ref string) (string, error) {
		shas, err := heads()
		return shas[ref], err
	}
}

func (reads *laneReads) treeHolding(ref string, freed func(tree string) bool) string {
	trees, err := reads.trees()
	if err != nil {
		return "the worktree list did not read"
	}
	for _, e := range trees {
		if (e.branch == ref || (e.detached && reads.stoppedOn(e.path) == ref)) && (freed == nil || !freed(e.path)) {
			return "a tree holds it, " + home(e.path)
		}
	}
	return ""
}

// branchStay's rule with the trees freed names (nil: none) read as gone: a tree landed decamps before the drop
func (reads *laneReads) branchStayUnless(ref, uncarried string, carried func(sha string) bool, freed func(tree string) bool, origin originRead) (string, branchTips) {
	var tips branchTips
	main := reads.main
	if why := reads.treeHolding(ref, freed); why != "" {
		return why, tips
	}
	if local, _ := gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/"+ref); local.ok {
		if !carried(local.out) {
			return "the local branch holds a commit " + uncarried, tips
		}
		tips.local = local.out
	}
	if isLocalBranch(ref) {
		return "", tips
	}
	sha, err := origin(ref)
	if err != nil {
		return "origin did not read", tips
	}
	if sha != "" {
		if !ok(gitIn(main, "cat-file", "-e", sha+"^{commit}")) {
			_, _ = gitIn(main, "fetch", "-q", "origin", ref)
		}
		if !carried(sha) {
			return "origin holds a commit " + uncarried, tips
		}
		tips.remote = sha
	}
	return "", tips
}

// an open pr based on the branch would close with it; a read that fails keeps the branch too
func openPrOnBase(as, slug, ref string) string {
	var open []struct {
		Number int `json:"number"`
	}
	if _, err := ghFetch(as, githubBase()+"/repos/"+slug+"/pulls?state=open&base="+url.QueryEscape(ref), &open); err != nil {
		return "the open prs based on it did not read"
	}
	if len(open) > 0 {
		return fmt.Sprintf("#%d is based on it", open[0].Number)
	}
	return ""
}

// main carries a commit it did not take back when git cherry finds its patch there, or merging it would change nothing (onMain). branch
// is the one the commit is asked for, "" for none
func mainCarries(main, branch string) func(sha string) bool {
	return func(sha string) bool {
		if landingTakenBack(main, sha, branch) != nil {
			return false
		}
		// git cherry skips merge commits, so a branch holding one is read by onMain alone
		merges, _ := gitIn(main, "rev-list", "--merges", "origin/main.."+sha)
		cherry, _ := gitIn(main, "cherry", "origin/main", sha)
		if merges.ok && merges.out == "" && cherry.ok && !strings.Contains("\n"+cherry.out, "\n+") &&
			!slices.ContainsFunc(twinsOf(main, "origin/main", sha), func(twin string) bool { return landingTakenBack(main, twin, "") != nil }) {
			return true
		}
		return onMain(main, sha)
	}
}

type prOfSha struct {
	MergedAt *string `json:"merged_at"`
	Head     struct {
		Ref string `json:"ref"`
		Sha string `json:"sha"`
	} `json:"head"`
}

// the prs github names for a commit; 422 is its word for one it never saw, a local one, so no pr holds it
func prsHolding(as, slug, sha string) (prs []prOfSha, err error) {
	status, _, err := ghGet(as, githubBase()+"/repos/"+slug+"/commits/"+sha+"/pulls", &prs)
	if status == http.StatusUnprocessableEntity {
		return nil, nil
	}
	return prs, err
}

// the branch's tip when a merged pr has the branch as its head, else "" and why: github names the prs holding a sha
func mergedPrTip(as, main, ref string, origin originRead) (string, string) {
	tip := ""
	if !isLocalBranch(ref) {
		var err error
		if tip, err = origin(ref); err != nil {
			return "", "origin did not read"
		}
	}
	if tip == "" {
		if local, _ := gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/"+ref); local.ok {
			tip = local.out
		}
	}
	slug := originSlugIn(main)
	if tip == "" || slug == "" {
		return "", "no tip or no github origin to find its pr"
	}
	prs, err := prsHolding(as, slug, tip)
	if err != nil {
		return "", "its prs did not read"
	}
	if slices.ContainsFunc(prs, func(pr prOfSha) bool {
		return pr.MergedAt != nil && pr.Head.Ref == ref && (tip == pr.Head.Sha || isAncestor(main, tip, pr.Head.Sha))
	}) {
		return tip, ""
	}
	return "", "no merged pr carries " + short(tip)
}

// why a lane-family branch stays, "" when it may go: main carries every commit, or its merged pr does, and no open
// pr is based on it either way; a tree freed names does not hold it
func (reads *laneReads) mergedBranchStay(as, ref string, freed func(tree string) bool, origin originRead) (string, branchTips) {
	main := reads.main
	if back := landingTakenBack(main, "refs/heads/"+ref, ref); back != nil {
		return back.why(), branchTips{}
	}
	why, tips := reads.branchStayUnless(ref, "main lacks", mainCarries(main, ref), freed, origin)
	if strings.HasSuffix(why, "a commit main lacks") {
		tip, prWhy := mergedPrTip(as, main, ref, origin)
		if tip == "" {
			return why + ", and " + prWhy, tips
		}
		why, tips = reads.branchStayUnless(ref, "its merged pr lacks", func(sha string) bool {
			return sha == tip || isAncestor(main, sha, tip)
		}, freed, origin)
	}
	if why != "" {
		return why, tips
	}
	// a repo with no github origin has no pr to close
	if slug := originSlugIn(main); slug != "" && !isLocalBranch(ref) {
		if open := openPrOnBase(as, slug, ref); open != "" {
			return open, branchTips{}
		}
	}
	return "", tips
}

// what both doors that drop a branch nobody named ask of it: landed's branches line and the sweep
func (reads *laneReads) finishedBranchStay(as, ref string, freed func(tree string) bool, origin originRead) (string, branchTips) {
	why := reads.unendedBranchStay(ref)
	if why == unbegunStay {
		why = reads.unbegunBranchStay(ref)
	}
	if why != "" {
		return why, branchTips{}
	}
	return reads.mergedBranchStay(as, ref, freed, origin)
}

func laneFamilyBranches(main string) ([]string, error) {
	listed, err := mustGitIn(main, "for-each-ref", append([]string{"for-each-ref", "--format=%(refname:lstrip=2)"}, laneBranchRefs...)...)
	return strings.Fields(listed), err
}

// a tree of this ticket's that laneTrees did not claim, a worktree-<id>-* branch or a probe's folder: its leftovers are this lane's chore
func namesTicket(tree laneTree, id string) bool {
	return regexp.MustCompile(`\b` + id + `\b`).MatchString(tree.branch + " " + filepath.Base(tree.path))
}

// the merged lane-family branches go on --apply, by the same lease, one a clean tree holds after landed decamps it; one
// main lacks stays, named, never holding the landing: it is any session's, never this lane's (FRM-553, FRM-660). one that
// another lane's swept tree holds follows that tree, and holds the landing no more than the tree does
func mergedBranchesLine(reads *laneReads, id, headRef string, plan *landedPlan) landedLine {
	line := landedLine{name: "merged branches", ok: true, detail: "no merged lane branch"}
	plan.worktreeDrops = nil
	refs, err := laneFamilyBranches(reads.main)
	if err != nil {
		line.detail = "the branches did not read: " + err.Error()
		return line
	}
	freed := func(tree string) bool {
		return slices.ContainsFunc(slices.Concat(plan.clean, plan.swept), func(t laneTree) bool { return t.path == tree })
	}
	origin := reads.originFetched()
	var going, following, staying []string
	refs = slices.DeleteFunc(refs, func(ref string) bool { return ref == headRef })
	type answer struct {
		why  string
		tips branchTips
	}
	answers := sideBySide(refs, func(ref string) answer {
		why, tips := reads.finishedBranchStay(asCodie, ref, freed, origin)
		return answer{why, tips}
	})
	for i, ref := range refs {
		why, tips := answers[i].why, answers[i].tips
		if why != "" {
			staying = append(staying, ref+" stays: "+why)
			continue
		}
		plan.worktreeDrops = append(plan.worktreeDrops, worktreeDrop{ref, tips})
		if slices.ContainsFunc(plan.swept, func(t laneTree) bool { return t.branch == ref && !namesTicket(t, id) }) {
			following = append(following, ref+" merged, goes with its tree on --apply")
			continue
		}
		going = append(going, ref)
	}
	beside := append(following, staying...)
	switch {
	case len(going) > 0:
		line.ok, line.fix = false, "x lane landed "+id+" --apply"
		line.detail = strings.Join(append([]string{strings.Join(going, ", ") + " merged, taken on --apply"}, beside...), "; ")
	case len(beside) > 0:
		line.detail = strings.Join(beside, "; ")
	}
	return line
}
