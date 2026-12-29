package main

import (
	"slices"
	"strings"
)

// a ticket with no pull request and no 🚀 line rode along in another's lane: the verifier's word is the proof of its landing, its own
// step lines on main when there is none. work after the verdict, on a branch alone, takes the word back
func undispatchedMerged(repo, id string, issue landedRead, fetchErr error) ([]string, landedLine) {
	merged := landedLine{name: "merged"}
	commits := ticketCommits(repo, id)
	verified := issue.verified()
	switch {
	case verified == "" && len(commits) == 0:
		merged.detail = id + " was never dispatched, and it has no verified commit and no commit of its own"
		merged.fix = "wait for the verifier's comment on " + id + ", verified: <sha>, or pass --pr <n>"
		return nil, merged
	case verified == "":
		merged.detail, merged.fix = plural(len(commits), "commit")+" for "+id+" on origin/main", "land "+id+"'s commits on main, or pass --pr <n>"
		brought := broughtFor(repo, commits)
		if merged.ok = standsOnMain(repo, id, brought, brought[0], &merged); !merged.ok {
			return nil, merged
		}
		return commits, merged
	}
	merged.fix = "land it: x lane land-on-main <its branch> --apply"
	if !isAncestor(repo, verified, "origin/main") {
		merged.detail = "verified " + short(verified) + " is not on main"
		if len(commits) > 0 {
			merged.detail += ", though main holds " + plural(len(commits), "commit") + " for " + id + ": " + strings.Join(commits, ", ")
			merged.fix += ", or, when main holds that work under another name, say so on " + id + ": verified: <its commit on main>"
		}
		return nil, merged
	}
	brought := []string{gitSha(repo, verified)}
	if len(commits) > 0 {
		brought = append(brought, slices.DeleteFunc(broughtFor(repo, commits), func(sha string) bool { return sha == brought[0] })...)
	}
	if !standsOnMain(repo, id, brought, verified, &merged) {
		return nil, merged
	}
	merged.detail = "verified " + short(verified) + " is on origin/main, " + id + " had no dispatch of its own"
	beside, isRead := commitsMainLacks(repo, id)
	switch {
	case fetchErr != nil:
		merged.detail = "origin did not answer, so whether " + id + " has work past the verified " + short(verified) + " is not known"
		merged.fix = "git -C " + home(repo) + " fetch origin"
		return nil, merged
	case !isRead:
		merged.detail = "git log failed, so whether " + id + " has work past the verified " + short(verified) + " is not known"
		merged.fix = "git -C " + home(repo) + " fsck"
		return nil, merged
	case len(beside) > 0:
		merged.detail += ", and main lacks " + plural(len(beside), "commit") + " of it: " + strings.Join(beside, ", ")
		return nil, merged
	}
	merged.ok = true
	// the verified commit may be another lane's: its rows alone name the trees that go as this ticket's
	return commits, merged
}

// commitsMainLacks are the commits whose step line names the ticket, on any branch here or on origin, whose work main does not hold
func commitsMainLacks(repo, id string) (rows []string, isRead bool) {
	got, _ := gitIn(repo, "log", "--branches", "--remotes=origin", "--not", "origin/main", "--no-merges", "-E", "--grep="+ticketLine(id), "--format=%h %s")
	for _, row := range nonBlank(got.out) {
		if name, _, _ := strings.Cut(row, " "); !mainHoldsPatch(repo, gitSha(repo, name)) {
			rows = append(rows, row)
		}
	}
	return rows, got.ok
}

// mainHoldsPatch asks it of one commit alone: what stands under it on its branch may be another ticket's, not landed yet
func mainHoldsPatch(repo, sha string) bool {
	twins := twinsOf(repo, "origin/main", sha, "^"+sha+"^")
	return len(twins) > 0 && !slices.ContainsFunc(twins, func(twin string) bool { return landingTakenBack(repo, twin, "") != nil }) || mainCarries(repo, "")(sha)
}
