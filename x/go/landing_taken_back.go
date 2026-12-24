package main

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// whether a landing still stands. its commits stay in main's history once it is taken back, so that alone says nothing: a later commit
// on main that names one of them, for whatever reason, raises the doubt, and the files settle it. x's own undo line is exact. a landing
// refused too often costs a look, «landed» said wrongly costs the work

const localMain = "refs/heads/main"

// landingDoubt is why a branch or a commit does not read as landed
type landingDoubt struct {
	// the commits on main that name what it brought, the newest first
	by []string
	landedWork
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

// a sweep asks main's two reflogs for every branch and commit it meets, and one read of a long one takes git half a second: one read
// for as long as the file stays as it was, since a landing or a fetch of this very run adds to it
var (
	reflogsRead sync.Map
	reflogFiles sync.Map
)

type reflogRead struct {
	size  int64
	at    time.Time
	steps []refStep
}

func reflogOf(repo, ref string) (steps []refStep, ok bool) {
	name := repo + " " + ref
	path, isKnown := reflogFiles.Load(name)
	if !isKnown {
		paths := gitPaths(repo, "logs/"+ref)
		if paths == nil {
			return nil, false
		}
		path = paths[0]
		reflogFiles.Store(name, path)
	}
	file, err := os.Stat(path.(string))
	if err == nil {
		last, _ := reflogsRead.Load(path)
		if read, isRead := last.(reflogRead); isRead && read.size == file.Size() && read.at.Equal(file.ModTime()) {
			return read.steps, true
		}
	}
	log, _ := gitIn(repo, "reflog", "show", "--date=unix", "--format=%H %gd %gs", ref, "--")
	for _, row := range nonBlank(log.out) {
		sha, rest, _ := strings.Cut(row, " ")
		_, rest, _ = strings.Cut(rest, "@{")
		at, did, _ := strings.Cut(rest, "}")
		second, _ := strconv.ParseInt(at, 10, 64)
		steps = append(steps, refStep{sha: sha, did: strings.TrimSpace(did), at: second})
	}
	slices.Reverse(steps)
	if err == nil && log.ok {
		reflogsRead.Store(path, reflogRead{file.Size(), file.ModTime(), steps})
	}
	return steps, log.ok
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

// landedWork is what main got by a branch: its pieces, the oldest first, and every commit in them, with the merge that took one in
type landedWork struct {
	pieces []landedPiece
	own    []string
}

func (w *landedWork) add(piece landedPiece, commits ...string) {
	if !slices.Contains(w.pieces, piece) {
		w.pieces = append(w.pieces, piece)
	}
	for _, sha := range commits {
		if !slices.Contains(w.own, sha) {
			w.own = append(w.own, sha)
		}
	}
}

// broughtBy reads it off main's own reflogs: this mac's steps that carry the branch's name, and the step the tip came in by, on this mac
// or, where it was there before, on origin. a commit made on main itself, which the branch only stands at, is no landing beside those.
// ok is false when git did not answer
func broughtBy(repo, tip, branch string) (work landedWork, ok bool) {
	here, isHereRead := reflogOf(repo, localMain)
	there, isThereRead := reflogOf(repo, "refs/remotes/origin/main")
	since, _ := gitIn(repo, "rev-list", "--ancestry-path", "origin/main", localMain, "^"+tip, "--")
	ok = isHereRead && isThereRead && since.ok
	add := func(end string, steps, others []refStep, i int) bool {
		base := steps[i-1].sha
		held := []string{base}
		met, _ := gitIn(repo, "merge-base", base, end)
		from := met.out
		// what origin's main held came in with the branch, a taking back too, and is not its work
		if other := stoodAt(others, steps[i].at); other != "" {
			held = append(held, other)
			if theirs, _ := gitIn(repo, "merge-base", other, end); theirs.ok && !isAncestor(repo, theirs.out, from) {
				from = theirs.out
			}
		}
		came, _ := gitIn(repo, append([]string{"rev-list", end, "--not"}, append(held, "--")...)...)
		ok = ok && came.ok && met.ok
		if came.out == "" {
			return false
		}
		work.add(landedPiece{from, end}, append(nonBlank(came.out), mergeOf(repo, end, steps[i].sha)...)...)
		return true
	}
	for i, step := range here {
		if i > 0 && branch != "" && isStepOf(step.did, branch) {
			add(step.sha, here, there, i)
		}
	}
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
			all, _ := gitIn(repo, "rev-list", tip, "--")
			ok = ok && all.ok
			work.add(landedPiece{noFiles, tip}, nonBlank(all.out)...)
			return true
		case steps[i].sha == tip && len(work.pieces) > 0 && isMadeOnMain.MatchString(steps[i].did):
			return true
		case isLandingStep.MatchString(steps[i].did) && !strings.HasPrefix(steps[i].did, "merge origin/"):
			return add(steps[i].sha, steps, others, i)
		}
		return add(tip, steps, others, i)
	}
	if !cameIn(here, there) {
		cameIn(there, here)
	}
	return work, ok
}

// isStepOf says a step of main's reflog names that branch as what it took in; tree-sync.sh merges a fork by its full ref
func isStepOf(did, branch string) bool {
	return slices.ContainsFunc([]string{landDoor + " ", "merge ", "merge refs/heads/"}, func(door string) bool {
		return strings.HasPrefix(did, door+branch+": ")
	})
}

// broughtWith is what main got as those commits came in, the newest named first: all its landing brought, and each of them that came in
// by another step
func broughtWith(repo string, shas []string) (work landedWork, ok bool) {
	work, ok = broughtBy(repo, shas[0], "")
	rest := slices.DeleteFunc(slices.Clone(shas), func(sha string) bool { return slices.Contains(work.own, sha) })
	return landedWork{append(piecesOf(repo, rest), work.pieces...), append(work.own, rest...)}, ok
}

// mergeOf is the merge on main's own line that took a tip in, none when main moved onto it
func mergeOf(repo, tip, main string) []string {
	line, _ := gitIn(repo, "rev-list", "--first-parent", "--ancestry-path", tip+".."+main, "--")
	shas := nonBlank(line.out)
	if len(shas) == 0 || isAncestor(repo, tip, shas[len(shas)-1]+"^1") {
		return nil
	}
	return shas[len(shas)-1:]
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
	work, ok := broughtBy(repo, tip, branch)
	ahead, _ := gitIn(repo, "rev-list", tip, "^origin/main", "--")
	isLanded := ahead.out == ""
	if !ok || !ahead.ok || isLanded && len(work.pieces) == 0 {
		return &landingDoubt{isUnknown: true}
	}
	if isLanded || !lands {
		tip = ""
	}
	return doubtIn(repo, work, tip)
}

// doubtIn asks it of the work a landing brought, on origin's main and, where it stands elsewhere, on this mac's: each by its own history,
// since a taking back or a return may be on one alone. ahead is a tip that is to land on top, "" for none
func doubtIn(repo string, work landedWork, ahead string) (doubt *landingDoubt) {
	if len(work.pieces) == 0 {
		return nil
	}
	mains := []string{gitSha(repo, "origin/main")}
	if here := gitSha(repo, localMain); here != "" && !isAncestor(repo, here, mains[0]) {
		mains = append(mains, here)
	}
	for _, main := range mains {
		left, isKnown := doubtsOn(repo, work, main, ahead)
		if !isKnown {
			return &landingDoubt{isUnknown: true}
		}
		if len(left) > 0 && doubt == nil {
			doubt = &landingDoubt{landedWork: work, isByGit: true}
		}
		for _, m := range slices.Backward(left) {
			doubt.isByGit = doubt.isByGit && isGitsRevert(repo, m)
			if !slices.Contains(doubt.by, m.sha) {
				doubt.by = append(doubt.by, m.sha)
			}
		}
	}
	return doubt
}

// doubtsOn lists the commits one main names the work by, the oldest first, none when it stands there
func doubtsOn(repo string, work landedWork, main, ahead string) (left []mention, isKnown bool) {
	onMain, isKnown := mentionsIn(repo, main)
	mentions := onMain
	if ahead != "" && isKnown {
		mentions, isKnown = mentionsIn(repo, main, ahead)
	}
	if !isKnown {
		return nil, false
	}
	isOffMain := func(m mention) bool {
		return !slices.ContainsFunc(onMain, func(on mention) bool { return on.sha == m.sha })
	}
	// what the lane itself names on its way is its work
	doubts := slices.DeleteFunc(naming(repo, mentions, work.own), isOffMain)
	if len(doubts) == 0 {
		return nil, true
	}
	left, isExact := standingUndos(repo, mentions, doubts)
	if isExact && len(left) == 0 {
		return nil, true
	}
	// given back by the lane, and taken away once more in the same work
	isTakenAgain := slices.ContainsFunc(left, func(m mention) bool { return isOffMain(m) || slices.Contains(work.own, m.sha) })
	if !isTakenAgain && standsAt(repo, work.pieces, doubts, main, ahead) {
		return nil, true
	}
	if len(left) == 0 {
		return doubts, true
	}
	return left, true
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
	if !same.ok {
		return &landingDoubt{isUnknown: true}
	}
	var twins []string
	for _, row := range nonBlank(same.out) {
		if twin, isSame := strings.CutPrefix(row, "="); isSame {
			twins = append(twins, twin)
		}
	}
	return doubtIn(repo, landedWork{piecesOf(repo, twins), twins}, "")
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
	return merged.ok && isWorkIn(repo, asOneWhereBack(repo, append(slices.Clone(d.pieces), landedPiece{met.out, sha}), taken), merged.out)
}

// refuseDoubted gives the way on where the whole work comes with it: git's own reverts reverted, or a new name for a branch that holds none of
// what main took. anything else is a person's to look at, and the message holds what to run once they know main is right as it is
func (l *branchLanding) refuseDoubted(doubt *landingDoubt) error {
	tree, _ := l.tree()
	into := "cd " + quote(tree)
	if tree == "" {
		at := filepath.Join(l.home, ".claude/worktrees", strings.ReplaceAll(l.Branch, "/", "-"))
		into = "cd " + quote(l.home) + " && git worktree add -f " + quote(at) + " " + quote(l.Branch) + " && cd " + quote(at)
	}
	other := l.freeName()
	underOther := into + " && git switch -c " + quote(other) + ", then " + strings.Replace(l.again, landDoor+" "+quote(l.Branch), landDoor+" "+quote(other), 1)
	ahead, _ := gitIn(l.home, "rev-list", "origin/main.."+l.Sha)
	settled := "if main is right as it is, nothing is left to land"
	switch {
	case ahead.out != "" || !ahead.ok:
		settled = "if main is right as it is, the rest lands by " + underOther
	case tree != "":
		settled += ": x lane decamp " + quote(tree) + " --apply"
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
