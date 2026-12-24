package main

import (
	"cmp"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
)

// a branch landing that main took back: its commits stand in main's history, its work does not. x's own undo line names the landing, and
// its answer is exact; any other revert that names a commit the branch made counts too, so nothing undone is called landed. a lane
// refused too often goes on under another name

var (
	// what an undo line calls the one commit it reverts: the branch, its tip, and what the landing came in on
	undoneLanding = regexp.MustCompile(`^(.+) at ([0-9a-f]{7,40})(?:, past ([0-9a-f ]{7,}))?$`)
	revertSubject = regexp.MustCompile(`^Revert "(.+)"$`)
	// git's own words for what a commit reverts, its short form with `revert.reference` set too: `… 1a2b3c4 (the subject, 2026-12-24)`.
	// these alone give work back
	revertsExactly = regexp.MustCompile(`(?m)^This reverts commit ([0-9a-f]{7,40})\b(?: \((.+), \d{4}-\d\d-\d\d\))?`)
	// a person's words for it: `reverts 123618bf: …`, `revert the chat pass (3d197047)`
	revertsByHand = regexp.MustCompile(`(?i)\b(?:reverts?|undoes|(?:takes?|taking) back|backs? out)\b[^\n]*`)
	shaInWords    = regexp.MustCompile(`\b[0-9a-f]{7,40}\b`)
)

// how `git log` finds both
const revertGrep = `(revert|undoes|(take|takes|taking) back|backs? out)`

type revertOnMain struct {
	sha string
	// the commits it names, short or whole, and those a merge among them brought
	reverted, brought []string
	// the reverted commit's subject, when no commit it names is known here
	subject string
	// the revert to revert for the work to come back: its own, or the later one that took its own taking-back away
	by          string
	branch, tip string
	past        []string
	// where that commit stands among the reverts, the newest first
	at int
}

// holds says the landing this undo took back brought that commit
func (r revertOnMain) holds(repo, sha string) bool {
	switch {
	case r.tip == "" || !isAncestor(repo, sha, r.tip):
		return false
	case r.past == nil:
		return strings.HasPrefix(sha, r.tip)
	}
	return !slices.ContainsFunc(r.past, func(base string) bool { return isAncestor(repo, sha, base) })
}

func (r revertOnMain) names(sha string) bool {
	return slices.Contains(r.brought, sha) || slices.ContainsFunc(r.reverted, func(named string) bool { return strings.HasPrefix(sha, named) })
}

// ownCommits are what a lane made, by its branch's reflog or its step lines. a reflog that does not reach back to the branch's start tells
// nobody's commits apart, so there every commit the branch holds may be its own
type ownCommits struct {
	made      []string
	isUnknown bool
}

func commitsOfBranch(repo, branch string) (own ownCommits) {
	if branch == "" || gitSha(repo, "refs/heads/"+branch) == "" {
		return own
	}
	log, _ := gitIn(repo, "reflog", "show", "--format=%H %gs", "refs/heads/"+branch, "--")
	rows := nonBlank(log.out)
	if len(rows) == 0 || !strings.Contains(rows[len(rows)-1], " branch: Created from ") {
		own.isUnknown = true
	}
	for _, row := range rows {
		sha, did, _ := strings.Cut(row, " ")
		if isCommitEntry(did) || strings.Contains(did, ": Merge made by") {
			own.made = append(own.made, sha)
		} else if _, onto, ok := strings.Cut(did, " onto "); ok && strings.HasPrefix(did, "rebase") {
			rebased, _ := gitIn(repo, "rev-list", "--first-parent", onto+".."+sha, "--")
			own.made = append(own.made, nonBlank(rebased.out)...)
		}
	}
	return own
}

// takenBackBy names the reverts on main that took a branch's landing back, the newest first, as they are reverted in turn; none
// when it stands. a landing goes by its branch's name and by the commits the branch made, whatever it became since: reworded, moved to
// main, or worked on. with no name, a commit goes by the landing that brought it
func takenBackBy(repo, sha, branch string) []string {
	return shasBy(revertsOf(repo, sha, branch, commitsOfBranch(repo, strings.TrimPrefix(branch, "refs/heads/")), onMainNow(repo)))
}

const localMain = "refs/heads/main"

// onMainNow are the reverts that stand on origin's main, and those on this mac's main whose push is still to come
func onMainNow(repo string) []revertOnMain {
	return slices.Concat(standingReverts(repo, "origin/main", localMain), standingReverts(repo, "origin/main"))
}

// stillTakenBack leaves out what the branch itself reverts: it brings that work back as it lands
func stillTakenBack(repo, sha, branch string) []revertOnMain {
	after := standingReverts(repo, "origin/main", localMain, sha)
	return revertsOf(repo, sha, branch, commitsOfBranch(repo, branch), slices.DeleteFunc(slices.Clone(after), func(r revertOnMain) bool {
		return !isAncestor(repo, r.sha, "origin/main") && !isAncestor(repo, r.sha, localMain)
	}))
}

func stillTakenBackBy(repo, sha, branch string) []string {
	return shasBy(stillTakenBack(repo, sha, branch))
}

func shasBy(reverts []revertOnMain) (by []string) {
	for _, r := range reverts {
		by = append(by, r.by)
	}
	return by
}

func revertsOf(repo, sha, branch string, own ownCommits, standing []revertOnMain) (its []revertOnMain) {
	branch = strings.TrimPrefix(branch, "refs/heads/")
	sha = gitSha(repo, sha)
	subjects := sync.OnceValue(func() map[string]bool { return subjectsOnMain(repo, own.made) })
	for _, r := range standing {
		// what a lane reverts of its own is its work
		isOwn := slices.Contains(own.made, r.sha)
		isIts := branch != "" && r.branch == branch || r.holds(repo, sha) || !isOwn && (slices.ContainsFunc(own.made, r.names) ||
			r.subject != "" && subjects()[r.subject]) ||
			own.isUnknown && slices.ContainsFunc(slices.Concat(r.reverted, r.brought), func(named string) bool { return isAncestor(repo, named, sha) })
		if isIts && !slices.ContainsFunc(its, func(has revertOnMain) bool { return has.by == r.by }) {
			its = append(its, r)
		}
	}
	return its
}

func subjectsOnMain(repo string, made []string) map[string]bool {
	subjects := map[string]bool{}
	for _, sha := range made {
		if isAncestor(repo, sha, "origin/main") || isAncestor(repo, sha, localMain) {
			said, _ := gitIn(repo, "log", "-1", "--format=%s", sha, "--")
			subjects[said.out] = true
		}
	}
	return subjects
}

// isStillIn says a commit holds some of the work this revert took back, so main's side of a merge takes it away again
func (r revertOnMain) isStillIn(repo, sha string) bool {
	if r.tip != "" {
		met, _ := gitIn(repo, "merge-base", sha, r.tip)
		return !met.ok || r.holds(repo, met.out)
	}
	return r.subject != "" || slices.ContainsFunc(slices.Concat(r.reverted, r.brought), func(named string) bool { return isAncestor(repo, named, sha) })
}

// bringsBack says those reverts, reverted on the branch once main is merged in, go through and each gives something back
func bringsBack(repo, sha, trunk string, by []string) bool {
	merged, _ := gitIn(repo, "merge-tree", "--write-tree", sha, trunk)
	left := merged.out
	for _, revert := range by {
		if !merged.ok {
			return false
		}
		merged, _ = gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+revert, left, revert+"^")
		if merged.out == left {
			return false
		}
		left = merged.out
	}
	return merged.ok
}

// refuseTakenBack gives the way on only where the whole work comes with it: the reverts reverted, or a new name for a branch that holds
// none of what main took. anything else is a person's to look at
func (l *branchLanding) refuseTakenBack(reverts []revertOnMain) error {
	by := shasBy(reverts)
	tree, _ := l.tree()
	into := "cd " + quote(tree)
	if tree == "" {
		tree = filepath.Join(l.home, ".claude/worktrees", strings.ReplaceAll(l.Branch, "/", "-"))
		into = "cd " + quote(l.home) + " && git worktree add " + quote(tree) + " " + quote(l.Branch) + " && cd " + quote(tree)
	}
	trunk := "origin/main"
	if !l.has(trunk, by[0]) {
		trunk = "main"
	}
	ahead, _ := gitIn(l.home, "rev-list", "origin/main.."+l.Sha)
	isAhead := ahead.out != ""
	isRedone := isAhead && !slices.ContainsFunc(reverts, func(r revertOnMain) bool { return r.isStillIn(l.home, l.Sha) })
	next := "git show --stat " + shorts(by, " ")
	switch {
	case isRedone:
		next = into + " && git switch -c " + quote(l.Branch+"-2") + ", then " + strings.Replace(l.again, l.Branch, l.Branch+"-2", 1)
	case !isAhead || bringsBack(l.home, l.Sha, trunk, by):
		next = into + " && git merge " + trunk + " && git revert --no-edit " + shorts(by, " ") + ", then " + l.again
	}
	return refuseLanding("main took "+l.Branch+" back by the revert "+shorts(by, ", ")+": landing it again starts by reverting that revert, and work that goes on without it lands from a branch of another name", next)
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
	args := append(append([]string{"log", "--topo-order"}, shas...), "-E", "-i", "--grep="+revertGrep, "--format=%H%x00%s%x00%b%x01", "--")
	listed, _ := gitIn(repo, args...)
	// whom a standing revert took back, and whom a revert would have, had it not been taken back itself: by the revert to revert for that
	takenBack, givenBack, order := map[string]string{}, map[string]string{}, map[string]int{}
	// newest first, so whoever reverts a revert is read before it
	for entry := range strings.SplitSeq(listed.out, "\x01") {
		sha, rest, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		subject, body, _ := strings.Cut(rest, "\x00")
		reverts := revertsIn(repo, sha, subject, body)
		if len(reverts) == 0 {
			continue
		}
		order[sha] = len(order)
		undone := byShortSha(takenBack, sha)
		// a landing taken back takes the reverts it brought with it
		if at := slices.IndexFunc(standing, func(r revertOnMain) bool { return r.holds(repo, sha) }); undone == "" && at >= 0 {
			undone = standing[at].by
		}
		for _, r := range reverts {
			r.by = cmp.Or(byShortSha(givenBack, sha), sha)
			r.at = order[r.by]
			// a person's words take work back and never give it back
			if isExact := revertsExactly.MatchString(body); isExact && undone != "" {
				givenBack[r.reverted[0]] = cmp.Or(givenBack[r.reverted[0]], undone)
			} else if isExact {
				takenBack[r.reverted[0]] = r.by
			}
			if undone == "" {
				standing = append(standing, r)
			}
		}
	}
	slices.SortStableFunc(standing, func(a, b revertOnMain) int { return a.at - b.at })
	return standing
}

// byShortSha looks a commit up under its whole name or a short one
func byShortSha(at map[string]string, sha string) string {
	for named, by := range at {
		if strings.HasPrefix(sha, named) {
			return by
		}
	}
	return ""
}

// revertsIn reads what one commit says it reverts: git's own lines, else a person's
func revertsIn(repo, sha, subject, body string) (reverts []revertOnMain) {
	quoted := ""
	if named := revertSubject.FindStringSubmatch(subject); named != nil {
		quoted = named[1]
	}
	for _, exact := range revertsExactly.FindAllStringSubmatch(body, -1) {
		r := revertOnMain{sha: sha, reverted: []string{exact[1]}}
		isKnown, said := r.readReverted(repo)
		for _, called := range []string{quoted, exact[2], said} {
			if named := undoneLanding.FindStringSubmatch(called); named != nil && r.tip == "" && gitSha(repo, named[2]) != "" {
				r.branch, r.tip = named[1], named[2]
				if r.past = strings.Fields(named[3]); len(r.past) == 0 {
					r.past = pastOf(repo, exact[1])
				}
			}
		}
		if !isKnown && r.tip == "" {
			r.subject = cmp.Or(exact[2], quoted)
		}
		reverts = append(reverts, r)
	}
	if len(reverts) > 0 {
		return reverts
	}
	r := revertOnMain{sha: sha}
	for _, words := range revertsByHand.FindAllString(subject+"\n"+body, -1) {
		r.reverted = append(r.reverted, shaInWords.FindAllString(words, -1)...)
	}
	if isKnown, _ := r.readReverted(repo); !isKnown {
		r.subject = quoted
	}
	if len(r.reverted) == 0 && r.subject == "" {
		return nil
	}
	return []revertOnMain{r}
}

// readReverted finds what a merge among the named commits brought, and the last one's subject; false when this clone has none of them
func (r *revertOnMain) readReverted(repo string) (isKnown bool, subject string) {
	for _, named := range r.reverted {
		read, _ := gitIn(repo, "log", "-1", "--format=%P%x00%s", named, "--")
		if !read.ok {
			continue
		}
		parents, said, _ := strings.Cut(read.out, "\x00")
		if isKnown, subject = true, said; strings.Contains(parents, " ") {
			brought, _ := gitIn(repo, "rev-list", named+"^1.."+named, "--")
			r.brought = append(r.brought, nonBlank(brought.out)...)
		}
	}
	return isKnown, subject
}

// isTwinTakenBack says a landing main took back brought a commit's very patch, so git cherry finds in main's history what main lacks
func isTwinTakenBack(repo, sha string) bool {
	return slices.ContainsFunc(onMainNow(repo), func(r revertOnMain) bool {
		if r.tip == "" {
			return slices.ContainsFunc(r.reverted, func(named string) bool {
				twin, _ := gitIn(repo, "cherry", sha, named, named+"^")
				return twin.ok && strings.HasPrefix(twin.out, "-")
			})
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
