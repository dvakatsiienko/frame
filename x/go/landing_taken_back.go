package main

import (
	"regexp"
	"slices"
	"strings"
	"sync"
)

// a branch landing that main took back by its undo line: its commits stay in main's history, its work does not

// what an undo line calls the one commit it reverts: the branch, its tip, and what the landing came in on
var undoneLanding = regexp.MustCompile(`^Revert "(.+) at ([0-9a-f]{7,40})(?:, past ([0-9a-f ]{7,}))?"$`)

type revertOnMain struct {
	sha, reverted string
	branch, tip   string
	past          []string
}

// takenBackBy names the revert on origin's main that took a commit's landing back, "" when none stands. branch is the lane's, "" when
// not known: moved on to main's own tip with nothing new of its own, it is still the landing main took back
func takenBackBy(repo, sha, branch string) string {
	sha = gitSha(repo, sha)
	for _, r := range standingReverts(repo) {
		if r.reverted == sha {
			return r.sha
		}
		if r.tip == "" {
			continue
		}
		if isAncestor(repo, sha, r.tip) {
			if r.past == nil && !strings.HasPrefix(sha, r.tip) {
				continue
			}
			if !slices.ContainsFunc(r.past, func(base string) bool { return isAncestor(repo, sha, base) }) {
				return r.sha
			}
			continue
		}
		if branch != "" && r.branch == strings.TrimPrefix(branch, "refs/heads/") && isAncestor(repo, r.tip, sha) && !hasNewWork(repo, r.branch, r.tip) {
			return r.sha
		}
	}
	return ""
}

func gitSha(repo, ref string) string {
	got, _ := gitIn(repo, "rev-parse", "--verify", "-q", ref+"^{commit}")
	return got.out
}

// hasNewWork: the branch got a commit of its own after that tip. a reflog that does not read says none
func hasNewWork(repo, branch, tip string) bool {
	made, _ := commitsMade(repo, "refs/heads/"+branch, isCommitEntry)
	return slices.ContainsFunc(made, func(sha string) bool { return !strings.HasPrefix(sha, tip) && isAncestor(repo, tip, sha) })
}

// a sweep asks for every branch and commit it meets, and each read walks main's whole history: one read for each place main stands at
var revertsRead sync.Map

// standingReverts are the reverts on origin's main that no later one took back
func standingReverts(repo string) []revertOnMain {
	at := repo + " " + gitSha(repo, "origin/main")
	if read, ok := revertsRead.Load(at); ok {
		return read.([]revertOnMain)
	}
	standing := readReverts(repo)
	revertsRead.Store(at, standing)
	return standing
}

func readReverts(repo string) (standing []revertOnMain) {
	listed, _ := gitIn(repo, "log", "origin/main", "--grep=^This reverts commit", "--format=%H%x00%s%x00%b%x01")
	takenBack := map[string]bool{}
	// newest first, so whoever reverts a revert is read before it
	for entry := range strings.SplitSeq(listed.out, "\x01") {
		sha, rest, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		subject, body, _ := strings.Cut(rest, "\x00")
		of := revertsSha.FindAllStringSubmatch(body, -1)
		if takenBack[sha] || len(of) == 0 {
			continue
		}
		for _, one := range of {
			takenBack[one[1]] = true
			r := revertOnMain{sha: sha, reverted: one[1]}
			if named := undoneLanding.FindStringSubmatch(subject); named != nil && gitSha(repo, named[2]) != "" {
				r.branch, r.tip = named[1], named[2]
				if r.past = strings.Fields(named[3]); len(r.past) == 0 {
					r.past = pastOf(repo, one[1])
				}
			}
			standing = append(standing, r)
		}
	}
	return standing
}

// pastOf reads an undo made before its line named what the landing came in on: the made-up commit's parent, while this clone still
// has it. nil when it is gone, or was itself made up
func pastOf(repo, made string) []string {
	parent, _ := gitIn(repo, "log", "-1", "--format=%P %s", made+"^", "--")
	if !parent.ok || strings.HasSuffix(parent.out, " main") {
		return nil
	}
	return []string{made + "^"}
}
