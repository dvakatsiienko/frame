package main

import (
	"cmp"
	"maps"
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
	// git's own words for what a commit reverts, its short form with `revert.reference` set too: `… 1a2b3c4 (the subject, 2026-12-24)`,
	// and for a merge the side it keeps. these alone give work back
	revertsExactly = regexp.MustCompile(`(?m)^This reverts commit ([0-9a-f]{7,40})\b(?: \((.+), \d{4}-\d\d-\d\d\))?(?:, reversing\s+changes made to ([0-9a-f]{7,40})\b)?`)
	shaInWords     = regexp.MustCompile(`\b[0-9a-f]{7,40}\b`)
	hasWord        = regexp.MustCompile(`[\pL\pN]`)
)

// a person's words for it, the verb and its «back» apart and over a line too: `take the chat pass (3d197047) back off main`
var revertsInWords = regexp.MustCompile(`(?is)revert|\bund(?:o|oes|id|one|oing)\b|\brollback\b|\b(?:tak(?:e|es|en|ing)|took|roll(?:s|ed|ing)?|back(?:s|ed|ing)?|put(?:s|ting)?)\b[^.;]{0,80}?[\s-](?:back|out|off)\b`)

// a list belongs to the line that opens it
var (
	sentenceEnd = regexp.MustCompile(`[.;]\s|\n\s*(?:\n|[-*]\s)`)
	listOpens   = regexp.MustCompile(`:\s*\n`)
)

// how `git log` finds both git's words and a person's
const revertGrep = `revert|[0-9a-f]{7}`

type revertOnMain struct {
	sha string
	// the commits it says it took, merges aside, whole names
	took []string
	// a person's words name a commit for any reason: they count for one most of whose lines the revert undoes, and for any line of one
	// that shares a sentence with a word for undoing
	isByWords  bool
	besideWord map[string]bool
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

// takenBack is a revert that took some of a lane's work, and which of the lane's own commits
type takenBack struct {
	revertOnMain
	lost []string
}

// takenBackBy names the reverts on main that took a branch's landing back, the newest first, as they are reverted in turn; none
// when it stands. a landing goes by its branch's name and by the commits the branch made, whatever it became since: reworded, moved to
// main, or worked on. with no name, a commit goes by the landing that brought it
func takenBackBy(repo, sha, branch string) []string {
	return shasBy(revertsOf(repo, sha, branch, commitsOfBranch(repo, branch), onMainNow(repo)))
}

const localMain = "refs/heads/main"

// onMainNow are the reverts that stand on origin's main, and those on this mac's main whose push is still to come
func onMainNow(repo string) []revertOnMain {
	return slices.Concat(standingReverts(repo, "origin/main", localMain), standingReverts(repo, "origin/main"))
}

// stillTakenBack leaves out what the branch itself brings back as it lands: a revert it reverts, or work it holds again past the revert
func stillTakenBack(repo, sha, branch string) []takenBack {
	after := standingReverts(repo, "origin/main", localMain, sha)
	still := revertsOf(repo, sha, branch, commitsOfBranch(repo, branch), slices.DeleteFunc(slices.Clone(after), func(r revertOnMain) bool {
		return !isAncestor(repo, r.sha, "origin/main") && !isAncestor(repo, r.sha, localMain)
	}))
	return withoutBack(still, func(r takenBack, lost []string) bool {
		return isAncestor(repo, r.sha, sha) && isWorkIn(repo, lost, sha)
	})
}

func stillTakenBackBy(repo, sha, branch string) []string {
	return shasBy(stillTakenBack(repo, sha, branch))
}

func shasBy(reverts []takenBack) (by []string) {
	for _, r := range reverts {
		if !slices.Contains(by, r.by) {
			by = append(by, r.by)
		}
	}
	return by
}

// revertsOf picks the reverts that took this lane's work: the undo of its landing by name, any other by the commits the lane made, unless
// main holds their work again
func revertsOf(repo, sha, branch string, own ownCommits, standing []revertOnMain) (its []takenBack) {
	branch = strings.TrimPrefix(branch, "refs/heads/")
	sha = gitSha(repo, sha)
	for _, r := range standing {
		lost := r.lostOf(repo, own)
		isByName := branch != "" && r.branch == branch || r.holds(repo, sha)
		if !isByName && (len(lost) == 0 || own.wasMadeHere(r.sha)) {
			continue
		}
		if !slices.ContainsFunc(its, func(has takenBack) bool { return has.sha == r.sha && slices.Equal(has.lost, lost) }) {
			its = append(its, takenBack{r, lost})
		}
	}
	return withoutBack(its, func(r takenBack, lost []string) bool { return r.isBackOnMain(repo, lost) })
}

// withoutBack drops the reverts whose work stands again: all of the lane's at once, since one commit alone may not go from under another,
// else each by itself
func withoutBack(reverts []takenBack, isBack func(r takenBack, lost []string) bool) (left []takenBack) {
	var all []string
	for _, r := range reverts {
		for _, sha := range r.lost {
			if !slices.Contains(all, sha) {
				all = append(all, sha)
			}
		}
	}
	isAll := len(all) > 0 && !slices.ContainsFunc(reverts, func(r takenBack) bool { return len(r.lost) > 0 && !isBack(r, all) })
	for _, r := range reverts {
		if len(r.lost) == 0 || !isAll && !isBack(r, r.lost) {
			left = append(left, r)
		}
	}
	return left
}

func (r revertOnMain) undoes(repo, sha string) bool {
	if !r.isByWords {
		return true
	}
	shared, all := sharedLines(repo, r.sha, sha)
	return shared > 0 && (r.besideWord[sha] || 2*shared >= all)
}

func (r revertOnMain) lostOf(repo string, own ownCommits) (lost []string) {
	for _, sha := range r.took {
		if own.has(sha) && r.undoes(repo, sha) {
			lost = append(lost, sha)
		}
	}
	if r.subject == "" {
		return lost
	}
	made := slices.Collect(maps.Keys(own.made))
	known := knownCommits(repo, made)
	for _, sha := range made {
		if said, _ := known(sha); own.made[sha] && said.subject == r.subject && (isAncestor(repo, sha, "origin/main") || isAncestor(repo, sha, localMain)) {
			lost = append(lost, sha)
		}
	}
	return lost
}

// isBackOnMain says each main that holds the revert holds the work again, by a cherry-pick or by hand
func (r revertOnMain) isBackOnMain(repo string, lost []string) bool {
	return !slices.ContainsFunc([]string{"origin/main", localMain}, func(main string) bool {
		return isAncestor(repo, r.sha, main) && !isWorkIn(repo, lost, main)
	})
}

// isStillIn says a commit holds some of the work this revert took back, so main's side of a merge takes it away again
func (r takenBack) isStillIn(repo, sha string) bool {
	if r.tip != "" {
		met, _ := gitIn(repo, "merge-base", sha, r.tip)
		return !met.ok || r.holds(repo, met.out)
	}
	return slices.ContainsFunc(r.lost, func(own string) bool { return isAncestor(repo, own, sha) })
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
// none of what main took. a revert in a person's words may hold more than the taking back, so it is a person's to look at, as is the rest
func (l *branchLanding) refuseTakenBack(reverts []takenBack) error {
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
	isRedone := isAhead && !slices.ContainsFunc(reverts, func(r takenBack) bool { return r.isStillIn(l.home, l.Sha) })
	isByWords := slices.ContainsFunc(reverts, func(r takenBack) bool { return r.isByWords })
	next := "git -C " + quote(l.home) + " show --stat " + shorts(by, " ")
	switch {
	case isByWords:
	case isRedone:
		next = into + " && git switch -c " + quote(l.Branch+"-2") + ", then " + strings.Replace(l.again, l.Branch, l.Branch+"-2", 1)
	case bringsBack(l.home, l.Sha, trunk, by):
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
	known := knownCommits(repo, shaInWords.FindAllString(strings.NewReplacer("\x00", " ", "\x01", " ").Replace(listed.out), -1))
	// whom a standing revert took back, and whom a revert would have, had it not been taken back itself: by the revert to revert for that
	takenBack, givenBack, order := map[string]string{}, map[string]string{}, map[string]int{}
	// newest first, so whoever reverts a revert is read before it
	for entry := range strings.SplitSeq(listed.out, "\x01") {
		sha, rest, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		subject, body, _ := strings.Cut(rest, "\x00")
		if !revertsInWords.MatchString(subject + "\n" + body) {
			continue
		}
		reverts := revertsIn(repo, sha, subject, body, known)
		if len(reverts) == 0 {
			continue
		}
		order[sha] = len(order)
		undone := takenBack[sha]
		// a landing taken back takes the reverts it brought with it
		if at := slices.IndexFunc(standing, func(r revertOnMain) bool { return r.holds(repo, sha) }); undone == "" && at >= 0 {
			undone = standing[at].by
		}
		by := cmp.Or(givenBack[sha], sha)
		for _, exact := range revertsExactly.FindAllStringSubmatch(body, -1) {
			// a person's words take work back and never give it back
			if named, isKnown := known(exact[1]); isKnown && undone != "" {
				givenBack[named.sha] = cmp.Or(givenBack[named.sha], undone)
			} else if isKnown {
				takenBack[named.sha] = by
			}
		}
		for _, r := range reverts {
			r.by, r.at = by, order[by]
			if undone == "" {
				standing = append(standing, r)
			}
		}
	}
	slices.SortStableFunc(standing, func(a, b revertOnMain) int { return a.at - b.at })
	return standing
}

// revertsIn reads what one commit says it reverts: git's own lines, then every other commit its message names
func revertsIn(repo, sha, subject, body string, known func(name string) (namedCommit, bool)) (reverts []revertOnMain) {
	quoted := ""
	if named := revertSubject.FindStringSubmatch(subject); named != nil {
		quoted = named[1]
	}
	brought := func(args ...string) []string {
		listed, _ := gitIn(repo, append(append([]string{"rev-list", "--no-merges"}, args...), "--")...)
		return nonBlank(listed.out)
	}
	words := subject + "\n" + revertsExactly.ReplaceAllStringFunc(body, func(line string) string {
		// a merge whose kept side went unsaid may have lost either
		if exact := revertsExactly.FindStringSubmatch(line); exact[3] == "" {
			if c, _ := known(exact[1]); len(c.parents) > 1 {
				return line
			}
		}
		return ""
	})
	for _, exact := range revertsExactly.FindAllStringSubmatch(body, -1) {
		r := revertOnMain{sha: sha}
		c, isKnown := known(exact[1])
		for _, called := range []string{quoted, exact[2], c.subject} {
			if named := undoneLanding.FindStringSubmatch(called); named != nil && r.tip == "" && gitSha(repo, named[2]) != "" {
				r.branch, r.tip = named[1], named[2]
				if r.past = strings.Fields(named[3]); len(r.past) == 0 {
					r.past = pastOf(repo, exact[1])
				}
				words = strings.ReplaceAll(words, called, "")
			}
		}
		switch {
		case r.tip != "" && r.past != nil:
			r.took = brought(append([]string{r.tip, "--not"}, r.past...)...)
		case r.tip != "":
			r.took = []string{gitSha(repo, r.tip)}
		case !isKnown:
			r.subject = cmp.Or(exact[2], quoted)
		case len(c.parents) > 1 && exact[3] != "":
			// the merge itself is a lane's when no step line names what it brought
			r.took = append(brought(c.sha, "--not", exact[3]), c.sha)
		default:
			r.took = []string{c.sha}
		}
		reverts = append(reverts, r)
	}
	r := revertOnMain{sha: sha, isByWords: true, besideWord: map[string]bool{}}
	for _, sentence := range sentenceEnd.Split(listOpens.ReplaceAllString(words, ": "), -1) {
		if revertsInWords.MatchString(sentence) {
			for _, name := range shaInWords.FindAllString(sentence, -1) {
				c, _ := known(name)
				r.besideWord[c.sha] = true
			}
		}
	}
	for _, name := range shaInWords.FindAllString(words, -1) {
		c, isKnown := known(name)
		switch {
		case !isKnown || slices.Contains(r.took, c.sha):
		case len(c.parents) > 1:
			r.took = append(r.took, brought(c.parents[0]+"..."+c.parents[1])...)
		default:
			r.took = append(r.took, c.sha)
		}
	}
	if len(r.took) == 0 && len(reverts) == 0 {
		// git's own subject, whatever became of its body
		r.subject, r.isByWords = quoted, false
	}
	if len(r.took) > 0 || r.subject != "" {
		reverts = append(reverts, r)
	}
	return reverts
}

// isTwinTakenBack says main took a commit's very patch back under another name, so git cherry finds in main's history what main lacks
func isTwinTakenBack(repo, sha string) bool {
	ahead, _ := gitIn(repo, "rev-list", "--no-merges", "origin/main.."+sha, "--")
	return slices.ContainsFunc(nonBlank(ahead.out), func(own string) bool {
		work := linesChangedBy(repo, own)
		return slices.ContainsFunc(onMainNow(repo), func(r revertOnMain) bool {
			return slices.ContainsFunc(r.took, func(twin string) bool {
				its := linesChangedBy(repo, twin)
				return maps.Equal(work.added, its.added) && maps.Equal(work.taken, its.taken) &&
					r.undoes(repo, twin) && !r.isBackOnMain(repo, []string{own})
			})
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
