package main

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// whether a landing still stands. its commits stay in main's history once it is taken back, so that alone says nothing: a later commit
// on main that names one of them, for whatever reason, raises the doubt, and the files settle it. x's own undo line is exact. a landing
// refused too often costs a look, «landed» said wrongly costs the work

const localMain = "refs/heads/main"

// landingDoubt is why a branch or a commit does not read as landed
type landingDoubt struct {
	// the commits on main that name what it brought, the newest first
	by []string
	// what the landing brought, and every commit in it
	brought []landedPiece
	own     []string
	// each of them is git's own revert, so reverting them may bring it back
	isByGit bool
	// main's reflog does not reach back to the landing, so nobody knows what it brought
	isUnknown bool
}

func (d *landingDoubt) why() string {
	if d.isUnknown {
		return "main's reflog no longer says what its landing brought"
	}
	return "main took its landing back or changed it, see " + shorts(d.by, ", ")
}

// refStep is one entry of a reflog: where the ref stood from that second on
type refStep struct {
	sha, did string
	at       int64
}

func reflogOf(repo, ref string) (steps []refStep) {
	log, _ := gitIn(repo, "reflog", "show", "--date=unix", "--format=%H %gd %gs", ref, "--")
	for _, row := range nonBlank(log.out) {
		sha, rest, _ := strings.Cut(row, " ")
		_, rest, _ = strings.Cut(rest, "@{")
		at, did, _ := strings.Cut(rest, "}")
		second, _ := strconv.ParseInt(at, 10, 64)
		steps = append(steps, refStep{sha: sha, did: strings.TrimSpace(did), at: second})
	}
	slices.Reverse(steps)
	return steps
}

// stoodAt is where a ref stood when that second began: a reflog counts whole seconds, and a fetch goes right before what builds on it
func stoodAt(steps []refStep, at int64) (sha string) {
	for _, step := range steps {
		if step.at > at || step.at == at && !strings.HasPrefix(step.did, "fetch") {
			break
		}
		sha = step.sha
	}
	return sha
}

// broughtBy lists the pieces main got by a branch, the oldest first, or by the landing that brought a commit. they are read off main's own
// reflogs: this mac's steps that carry the branch's name, and the step the tip came in by, on this mac or, where it was there before, on
// origin. a commit made on main itself, which the branch only stands at, is no landing beside those
func broughtBy(repo, tip, branch string) (pieces []landedPiece) {
	here, there := reflogOf(repo, localMain), reflogOf(repo, "refs/remotes/origin/main")
	add := func(end string, steps, others []refStep, i int) bool {
		base := []string{steps[i-1].sha}
		if other := stoodAt(others, steps[i].at); other != "" {
			base = append(base, other)
		}
		came, _ := gitIn(repo, append([]string{"rev-list", end, "--not"}, append(base, "--")...)...)
		met, _ := gitIn(repo, "merge-base", steps[i-1].sha, end)
		piece := landedPiece{met.out, end}
		if came.out != "" && met.ok && !slices.Contains(pieces, piece) {
			pieces = append(pieces, piece)
		}
		return came.out != ""
	}
	for i, step := range here {
		if i > 0 && branch != "" && (strings.HasPrefix(step.did, landDoor+" "+branch+": ") || strings.HasPrefix(step.did, "merge "+branch+": ")) {
			add(step.sha, here, there, i)
		}
	}
	since, _ := gitIn(repo, "rev-list", "--ancestry-path", "origin/main", localMain, "^"+tip, "--")
	holders := map[string]bool{tip: true}
	for _, sha := range nonBlank(since.out) {
		holders[sha] = true
	}
	cameIn := func(steps, others []refStep) bool {
		i := slices.IndexFunc(steps, func(step refStep) bool { return holders[step.sha] })
		switch {
		case i < 0 || i == 0 && !startsIn(repo, steps[0].sha):
			return false
		case i == 0:
			// main held it when this clone began, by no step anyone can read
			pieces = append(pieces, landedPiece{noFiles, tip})
			return true
		case steps[i].sha == tip && len(pieces) > 0 && isMadeOnMain.MatchString(steps[i].did):
			return true
		case isLandingStep.MatchString(steps[i].did) && !strings.HasPrefix(steps[i].did, "merge origin/"):
			return add(steps[i].sha, steps, others, i)
		}
		return add(tip, steps, others, i)
	}
	if !cameIn(here, there) {
		cameIn(there, here)
	}
	return pieces
}

// noFiles is git's own empty tree
const noFiles = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

// startsIn says one of main's reflogs opens with that place because the ref was made there, not because older entries expired
func startsIn(repo, sha string) bool {
	for _, path := range gitPaths(repo, "logs/"+localMain, "logs/refs/remotes/origin/main") {
		log, _ := os.ReadFile(path)
		if strings.HasPrefix(string(log), strings.Repeat("0", len(sha))+" "+sha) {
			return true
		}
	}
	return false
}

var isLandingStep = regexp.MustCompile(`^(?:x lane land-on-main|merge) `)

var isMadeOnMain = regexp.MustCompile(`^(?:commit|revert|cherry-pick)\b`)

// commitsIn lists all that these pieces hold, merges too
func commitsIn(repo string, pieces []landedPiece) (shas []string) {
	for _, piece := range pieces {
		args := []string{"rev-list", piece.tip}
		if piece.base != noFiles {
			args = append(args, "--not", piece.base)
		}
		held, _ := gitIn(repo, append(args, "--")...)
		shas = append(shas, nonBlank(held.out)...)
	}
	return shas
}

// doubtOf asks whether what a branch landed stands on main now; nil when it does, or when it never landed. branch is "" for a bare commit
func doubtOf(repo, ref, branch string) *landingDoubt {
	return doubtOnceLanded(repo, ref, branch, false)
}

// doubtOnceLanded asks a branch that is ahead of main as it will stand once the rest of it lands
func doubtOnceLanded(repo, ref, branch string, lands bool) *landingDoubt {
	tip, branch := gitSha(repo, ref), strings.TrimPrefix(branch, "refs/heads/")
	if tip == "" || branch == "main" {
		return nil
	}
	brought := broughtBy(repo, tip, branch)
	isLanded := isAncestor(repo, tip, "origin/main")
	if isLanded && len(brought) == 0 {
		return &landingDoubt{isUnknown: true}
	}
	if isLanded || !lands {
		tip = ""
	}
	return doubtIn(repo, brought, tip)
}

// doubtIn asks it of the pieces a landing brought. ahead is a tip that is to land on top, "" for none
func doubtIn(repo string, brought []landedPiece, ahead string) *landingDoubt {
	if len(brought) == 0 {
		return nil
	}
	mains := []string{gitSha(repo, "origin/main")}
	if here := gitSha(repo, localMain); here != "" && !isAncestor(repo, here, mains[0]) {
		mains = append(mains, here)
	}
	places := mains
	if ahead != "" {
		places = append(slices.Clone(mains), ahead)
	}
	mentions, own := mentionsIn(repo, places...), commitsIn(repo, brought)
	isOffMain := func(m mention) bool {
		return !slices.ContainsFunc(mains, func(main string) bool { return isAncestor(repo, m.sha, main) })
	}
	// what the lane itself names on its way is its work
	doubts := slices.DeleteFunc(naming(repo, mentions, own), isOffMain)
	if len(doubts) == 0 {
		return nil
	}
	left, isExact := standingUndos(repo, mentions, doubts)
	if isExact && len(left) == 0 {
		return nil
	}
	// given back by the lane, and taken away once more in the same work
	isTakenAgain := slices.ContainsFunc(left, func(m mention) bool { return isOffMain(m) || slices.Contains(own, m.sha) })
	if !isTakenAgain && !slices.ContainsFunc(mains, func(main string) bool { return !standsAt(repo, brought, doubts, main, ahead) }) {
		return nil
	}
	if len(left) == 0 {
		left = doubts
	}
	doubt := &landingDoubt{brought: brought, own: own, isByGit: !slices.ContainsFunc(left, func(m mention) bool { return !isGitsRevert(repo, m) })}
	for _, m := range slices.Backward(left) {
		doubt.by = append(doubt.by, m.sha)
	}
	return doubt
}

// standsAt says the pieces stand whole on main, or will with the work ahead of it merged in: that work belongs to the same series, since
// a fix may stand on the very line it brings back
func standsAt(repo string, pieces []landedPiece, doubts []mention, main, ahead string) bool {
	if ahead == "" {
		return isWorkIn(repo, asOneWhereBack(repo, pieces, doubts), main)
	}
	merged, _ := gitIn(repo, "merge-tree", "--write-tree", main, ahead)
	met, _ := gitIn(repo, "merge-base", main, ahead)
	return merged.ok && met.ok && isWorkIn(repo, asOneWhereBack(repo, append(slices.Clone(pieces), landedPiece{met.out, ahead}), doubts), merged.out)
}

// asOneWhereBack makes one piece of all up to the commit of a later one that brought the earlier work back whole, past a commit that took
// some of it. what the lane did on from there is its work, a fix on the very line it brought back too
func asOneWhereBack(repo string, pieces []landedPiece, doubts []mention) (left []landedPiece) {
	for _, piece := range pieces {
		if len(left) > 0 {
			if back := broughtBackAt(repo, left, piece, doubts); back != "" {
				own, _ := gitIn(repo, "rev-list", "--no-merges", back+"^@", "--not", piece.base, "--")
				before, ok := withoutWork(repo, left, back)
				if ok {
					before, ok = withoutWork(repo, piecesOf(repo, nonBlank(own.out)), before)
				}
				if ok {
					left = []landedPiece{{before, back}, {back, piece.tip}}
					continue
				}
			}
		}
		left = append(left, piece)
	}
	return left
}

// broughtBackAt is "" where the work stood whole before that piece: then the piece brought nothing back
func broughtBackAt(repo string, work []landedPiece, by landedPiece, doubts []mention) string {
	if isWorkIn(repo, work, by.base) {
		return ""
	}
	for _, m := range doubts {
		if !isAncestor(repo, m.sha, by.tip) || isWorkIn(repo, work, m.sha) {
			continue
		}
		past, _ := gitIn(repo, "rev-list", "--topo-order", "--reverse", "--ancestry-path", by.tip, "^"+m.sha, "^"+by.base, "--")
		for _, sha := range nonBlank(past.out) {
			if isAncestor(repo, m.sha, sha) && isWorkIn(repo, work, sha) {
				return sha
			}
		}
	}
	return ""
}

// withoutWork is the tree at that place with the pieces' work gone, the newest first
func withoutWork(repo string, pieces []landedPiece, at string) (tree string, ok bool) {
	tree = gitTree(repo, at)
	for _, piece := range slices.Backward(pieces) {
		merged, _ := gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+piece.tip, tree, piece.base)
		if !merged.ok {
			return "", false
		}
		tree = merged.out
	}
	return tree, tree != ""
}

// naming lists the later commits that name one of these, or name one that does, however far; what the landing brought itself is its work
func naming(repo string, mentions []mention, brought []string) (doubts []mention) {
	subjects, isIn := map[string][]string{}, map[string]bool{}
	known := knownCommits(repo, brought)
	for _, sha := range brought {
		isIn[sha] = true
		c, _ := known(sha)
		subjects[c.subject] = append(subjects[c.subject], sha)
	}
	isNamed := func(m mention) bool {
		if slices.ContainsFunc(m.names, func(sha string) bool { return isIn[sha] }) {
			return true
		}
		return slices.ContainsFunc(m.quotes, func(quote string) bool {
			return slices.ContainsFunc(subjects[quote], func(sha string) bool { return !isAncestor(repo, m.sha, sha) })
		})
	}
	// a commit may name one on another line of the history, listed after it
	for isGrown := true; isGrown; {
		isGrown = false
		for _, m := range mentions {
			if !isIn[m.sha] && isNamed(m) {
				isIn[m.sha], isGrown = true, true
				subjects[m.subject] = append(subjects[m.subject], m.sha)
			}
		}
	}
	for _, m := range mentions {
		if isIn[m.sha] && !slices.Contains(brought, m.sha) {
			doubts = append(doubts, m)
		}
	}
	return doubts
}

// standingUndos leaves out each revert a later one of git's own took back whole, and puts that one's own undoing in its place. isExact
// says every doubt is x's undo line or such a revert of it, so what is left is the whole answer
func standingUndos(repo string, mentions, doubts []mention) (left []mention, isExact bool) {
	backBy := map[string]mention{}
	for _, m := range mentions {
		if m.reverts != "" && isGitsRevert(repo, m) {
			backBy[m.reverts] = m
		}
	}
	isOver, inChain := map[string]bool{}, map[string]bool{}
	for _, m := range doubts {
		if isOver[m.sha] {
			continue
		}
		end, isOff := m, false
		chain := []string{m.sha}
		for next, ok := backBy[end.sha]; ok; next, ok = backBy[end.sha] {
			end, isOff = next, !isOff
			chain = append(chain, end.sha)
		}
		for _, sha := range chain {
			isOver[sha] = true
			inChain[sha] = inChain[sha] || m.undoes != "" && isGitsRevert(repo, m)
		}
		if !isOff {
			left = append(left, end)
		}
	}
	order := func(sha string) int { return slices.IndexFunc(mentions, func(m mention) bool { return m.sha == sha }) }
	slices.SortFunc(left, func(a, b mention) int { return order(a.sha) - order(b.sha) })
	return left, !slices.ContainsFunc(doubts, func(m mention) bool { return !inChain[m.sha] })
}

// isGitsRevert says a commit is what git makes by itself of the one it reverts: finished by hand, git's own words may give back half
func isGitsRevert(repo string, m mention) bool {
	if m.reverts == "" {
		return false
	}
	made, _ := gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+m.reverts, m.sha+"^", m.reverts+"^")
	return made.ok && made.out == gitTree(repo, m.sha)
}

// isWorkIn says the pieces' work stands whole at that place, asked of all at once, since one may stand on another: it goes from there, the
// newest first, and comes back to the very same files
func isWorkIn(repo string, pieces []landedPiece, at string) bool {
	left, ok := withoutWork(repo, pieces, at)
	for _, piece := range pieces {
		if !ok {
			return false
		}
		merged, _ := gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+piece.base, left, piece.tip)
		left, ok = merged.out, merged.ok
	}
	return ok && left == gitTree(repo, at)
}

// piecesOf takes commits one by one, the oldest first
func piecesOf(repo string, shas []string) (pieces []landedPiece) {
	if len(shas) == 0 {
		return nil
	}
	listed, _ := gitIn(repo, append(append([]string{"rev-list", "--topo-order", "--reverse"}, shas...), "--")...)
	for _, sha := range nonBlank(listed.out) {
		if slices.Contains(shas, sha) {
			pieces = append(pieces, landedPiece{sha + "^", sha})
		}
	}
	return pieces
}

// twinDoubt asks it of a commit main lacks and holds the very patch of, under another name
func twinDoubt(repo, sha string) *landingDoubt {
	same, _ := gitIn(repo, "rev-list", "--left-only", "--cherry-mark", "--no-merges", "origin/main..."+sha, "--")
	var twins []string
	for _, row := range nonBlank(same.out) {
		if twin, isSame := strings.CutPrefix(row, "="); isSame {
			twins = append(twins, twin)
		}
	}
	return doubtIn(repo, piecesOf(repo, twins), "")
}

// bringsBack says those reverts, reverted on the branch once main is merged in, go through and give the whole work back
func (d *landingDoubt) bringsBack(repo, sha, trunk string) bool {
	taken := make([]mention, len(d.by))
	for i, by := range d.by {
		taken[i].sha = by
	}
	merged, _ := gitIn(repo, "merge-tree", "--write-tree", sha, trunk)
	for _, revert := range d.by {
		if !merged.ok {
			return false
		}
		before := merged.out
		// git stops at a revert that changes nothing
		if merged, _ = gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+revert, before, revert+"^"); merged.out == before {
			return false
		}
	}
	met, _ := gitIn(repo, "merge-base", sha, trunk)
	return merged.ok && isWorkIn(repo, asOneWhereBack(repo, append(slices.Clone(d.brought), landedPiece{met.out, sha}), taken), merged.out)
}

// refuse gives the way on where the whole work comes with it: git's own reverts reverted, or a new name for a branch that holds none of
// what main took. anything else is a person's to look at, and the message holds what to run once they know main is right as it is
func (l *branchLanding) refuseDoubted(doubt *landingDoubt) error {
	tree, _ := l.tree()
	into := "cd " + quote(tree)
	if tree == "" {
		at := filepath.Join(l.home, ".claude/worktrees", strings.ReplaceAll(l.Branch, "/", "-"))
		into = "cd " + quote(l.home) + " && git worktree add " + quote(at) + " " + quote(l.Branch) + " && cd " + quote(at)
	}
	other := l.freeName()
	underOther := into + " && git switch -c " + quote(other) + ", then " + strings.Replace(l.again, l.Branch, other, 1)
	ahead, _ := gitIn(l.home, "rev-list", "origin/main.."+l.Sha)
	settled := "if main is right as it is, nothing is left to land"
	switch {
	case ahead.out != "":
		settled = "if main is right as it is, the rest lands by " + underOther
	case tree != "":
		settled += ": x lane decamp " + quote(home(tree)) + " --apply"
	}
	if doubt.isUnknown {
		return refuseLanding("main holds "+l.Branch+"'s commits, and "+doubt.why()+", so nobody knows whether it still stands. "+settled, "git -C "+quote(l.home)+" log --stat -5 "+short(l.Sha))
	}
	trunk := "origin/main"
	if !l.has(trunk, doubt.by[0]) {
		trunk = "main"
	}
	next := "git -C " + quote(l.home) + " show --stat " + shorts(doubt.by, " ")
	switch {
	case ahead.out != "" && !slices.ContainsFunc(doubt.own, func(sha string) bool { return l.has(l.Sha, sha) }):
		next = underOther
	case doubt.isByGit && doubt.bringsBack(l.home, l.Sha, trunk):
		next = into + " && git merge " + trunk + " && git revert --no-edit " + shorts(doubt.by, " ") + ", then " + l.again
	}
	return refuseLanding(l.Branch+"'s landing does not stand whole on main, taken back or changed since by "+shorts(doubt.by, ", ")+": landing it again starts by reverting that revert. "+settled, next)
}

// freeName is the branch's name with the first number no branch has
func (l *branchLanding) freeName() string {
	for i := 2; ; i++ {
		if name := l.Branch + "-" + strconv.Itoa(i); gitSha(l.home, "refs/heads/"+name) == "" {
			return name
		}
	}
}

func gitSha(repo, ref string) string {
	got, _ := gitIn(repo, "rev-parse", "--verify", "-q", ref+"^{commit}")
	return got.out
}

func gitTree(repo, at string) string {
	got, _ := gitIn(repo, "rev-parse", "--verify", "-q", at+"^{tree}")
	return got.out
}

func shorts(shas []string, sep string) string {
	short7 := make([]string, len(shas))
	for i, sha := range shas {
		short7[i] = short(sha)
	}
	return strings.Join(short7, sep)
}
