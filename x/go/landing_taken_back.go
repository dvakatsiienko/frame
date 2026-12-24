package main

import (
	"cmp"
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
	// the revert to revert for the work to come back: its own, or the later one that took its own taking-back away
	by          string
	branch, tip string
	past        []string
	// where that commit stands among the reverts, the newest first
	at int
}

// holds says the landing this revert took back brought that commit
func (r revertOnMain) holds(repo, sha string) bool {
	switch {
	case r.tip == "" || !isAncestor(repo, sha, r.tip):
		return false
	case r.past == nil:
		return strings.HasPrefix(sha, r.tip)
	}
	return !slices.ContainsFunc(r.past, func(base string) bool { return isAncestor(repo, sha, base) })
}

// takenBackBy names the reverts on main that took a branch's landing back, the newest first, as they are reverted in turn; none
// when it stands. a landing goes by its branch's name, whatever the branch became since: reworded, moved to main, or worked on.
// with no name, a commit goes by the landing that brought it
func takenBackBy(repo, sha, branch string) []string {
	return revertsOf(repo, sha, branch, onMainNow(repo))
}

const localMain = "refs/heads/main"

// onMainNow are the reverts that stand on origin's main, and those on this mac's main whose push is still to come
func onMainNow(repo string) []revertOnMain {
	return slices.Concat(standingReverts(repo, "origin/main", localMain), standingReverts(repo, "origin/main"))
}

// stillTakenBackBy leaves out what the branch itself reverts: it brings that work back as it lands
func stillTakenBackBy(repo, sha, branch string) []string {
	after := standingReverts(repo, "origin/main", localMain, sha)
	return revertsOf(repo, sha, branch, slices.DeleteFunc(slices.Clone(after), func(r revertOnMain) bool {
		return !isAncestor(repo, r.sha, "origin/main") && !isAncestor(repo, r.sha, localMain)
	}))
}

// revertsOfCommit are the standing reverts of one commit by its own name
func revertsOfCommit(repo, sha string) (by []string) {
	for _, r := range standingReverts(repo, "origin/main") {
		if r.reverted == gitSha(repo, sha) {
			by = append(by, r.by)
		}
	}
	return by
}

func revertsOf(repo, sha, branch string, standing []revertOnMain) (by []string) {
	branch = strings.TrimPrefix(branch, "refs/heads/")
	sha = gitSha(repo, sha)
	for _, r := range standing {
		isIts := branch != "" && r.branch == branch || r.holds(repo, sha) || r.reverted == sha && isMadeOn(repo, branch, sha)
		if isIts && !slices.Contains(by, r.by) {
			by = append(by, r.by)
		}
	}
	return by
}

// isMadeOn says a branch made a commit itself: one that only stands where main stood lost nothing by that commit's revert
func isMadeOn(repo, branch, sha string) bool {
	if branch == "" {
		return false
	}
	made, _ := commitsMade(repo, "refs/heads/"+branch, isCommitEntry)
	return slices.Contains(made, sha)
}

func gitSha(repo, ref string) string {
	got, _ := gitIn(repo, "rev-parse", "--verify", "-q", ref+"^{commit}")
	return got.out
}

func shorts(shas []string, sep string) string {
	short7 := make([]string, len(shas))
	for i, sha := range shas {
		short7[i] = short(sha)
	}
	return strings.Join(short7, sep)
}

// a sweep asks for every branch and commit it meets, and each read walks main's whole history: one read for each place main stands at
var revertsRead sync.Map

// standingReverts are the reverts those refs hold that no later one took back
func standingReverts(repo string, refs ...string) []revertOnMain {
	var shas []string
	for _, ref := range refs {
		if sha := gitSha(repo, ref); sha != "" && !slices.Contains(shas, sha) {
			shas = append(shas, sha)
		}
	}
	at := repo + " " + strings.Join(shas, " ")
	if read, ok := revertsRead.Load(at); ok {
		return read.([]revertOnMain)
	}
	standing := readReverts(repo, shas)
	revertsRead.Store(at, standing)
	return standing
}

func readReverts(repo string, shas []string) (standing []revertOnMain) {
	if len(shas) == 0 {
		return nil
	}
	args := append(append([]string{"log", "--topo-order"}, shas...), "--grep=^This reverts commit", "--format=%H%x00%s%x00%b%x01", "--")
	listed, _ := gitIn(repo, args...)
	// whom a standing revert took back, and whom a revert would have, had it not been taken back itself: by the revert to revert for that
	takenBack, givenBack, order := map[string]string{}, map[string]string{}, map[string]int{}
	// newest first, so whoever reverts a revert is read before it
	for entry := range strings.SplitSeq(listed.out, "\x01") {
		sha, rest, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		subject, body, _ := strings.Cut(rest, "\x00")
		of := revertsSha.FindAllStringSubmatch(body, -1)
		if len(of) == 0 {
			continue
		}
		order[sha] = len(order)
		undone := takenBack[sha]
		// a landing taken back takes the reverts it brought with it
		if at := slices.IndexFunc(standing, func(r revertOnMain) bool { return r.holds(repo, sha) }); undone == "" && at >= 0 {
			undone = standing[at].by
		}
		for _, one := range of {
			if undone != "" {
				givenBack[one[1]] = cmp.Or(givenBack[one[1]], undone)
				continue
			}
			r := revertOnMain{sha: sha, reverted: one[1], by: cmp.Or(givenBack[sha], sha)}
			r.at = order[r.by]
			takenBack[one[1]] = r.by
			if named := undoneLanding.FindStringSubmatch(subject); named != nil && gitSha(repo, named[2]) != "" {
				r.branch, r.tip = named[1], named[2]
				if r.past = strings.Fields(named[3]); len(r.past) == 0 {
					r.past = pastOf(repo, one[1])
				}
			}
			standing = append(standing, r)
		}
	}
	slices.SortStableFunc(standing, func(a, b revertOnMain) int { return a.at - b.at })
	return standing
}

// isTwinTakenBack says a landing main took back brought a commit's very patch, so git cherry finds in main's history what main lacks
func isTwinTakenBack(repo, sha string) bool {
	return slices.ContainsFunc(onMainNow(repo), func(r revertOnMain) bool {
		if r.tip == "" {
			return false
		}
		twins, _ := gitIn(repo, "cherry", sha, r.tip)
		return !twins.ok || slices.ContainsFunc(nonBlank(twins.out), func(line string) bool {
			twin, isTwin := strings.CutPrefix(line, "- ")
			return isTwin && r.holds(repo, twin)
		})
	})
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
