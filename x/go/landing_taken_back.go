package main

import (
	"cmp"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
)

// whether a landing still stands on main. it is taken back when a commit there says so by one of two lines, and by nothing else: git's own
// «This reverts commit <sha>» of a commit the landing brought, or x's undo line (land_undo.go), known by its subject alone, since the
// commit it reverts is made on the spot and stands on no history

const localMain = "refs/heads/main"

var gitsLine = regexp.MustCompile(`(?m)^This reverts commit ([0-9a-f]{7,40})(?:, reversing\s+changes made to ([0-9a-f]{7,40}))?`)

var undoLine = regexp.MustCompile(`^Revert "(.+) at ([0-9a-f]{7,40}), past ([0-9a-f]{7,40}(?: [0-9a-f]{7,40})*)"$`)

// mainUndo is one such line: it took back all its tip holds past what main held before
type mainUndo struct {
	sha, tip string
	past     []string
	// the branch x's line names, "" for git's
	branch string
	// a later one took it back in turn
	isOver bool
	// the one to revert for the work to be back: itself, or the last that took back an undoing of it
	end string
}

func (u mainUndo) takes(repo, sha string) bool {
	return isAncestor(repo, sha, u.tip) && !slices.ContainsFunc(u.past, func(past string) bool { return isAncestor(repo, sha, past) })
}

var undoWords = []string{"-E", "--grep=^This reverts commit [0-9a-f]{7}", `--grep=^Revert ".+ at [0-9a-f]{7,40}, past `}

// main's own undos, by the commits asked: what a commit holds never changes, and a plan asks it of the same main for every branch. new
// reads forget them (newLaneReads)
var undosRead sync.Map

// undosWith are the undos on those mains as they will stand with the tip. most tips bring none, so main is read once for them all
func undosWith(repo, tip string, mains []string) (undos []mainUndo, ok bool) {
	brings, _ := gitIn(repo, slices.Concat([]string{"log", "-1"}, undoWords, []string{"--format=%H", tip, "--not"}, mains, []string{"--"})...)
	if !brings.ok {
		return nil, false
	}
	if brings.out != "" {
		return undosIn(repo, slices.Concat(mains[:1], []string{tip}, mains[1:])...)
	}
	key := strings.Join(append([]string{repo}, mains...), " ")
	if read, isRead := undosRead.Load(key); isRead {
		return read.([]mainUndo), true
	}
	if undos, ok = undosIn(repo, mains...); ok {
		undosRead.Store(key, undos)
	}
	return undos, ok
}

// undosIn are the undos those places hold, the newest first, each read by the last word on it; ok is false when git did not answer
func undosIn(repo string, places ...string) (undos []mainUndo, ok bool) {
	listed, _ := gitIn(repo, slices.Concat([]string{"log", "--topo-order"}, undoWords, []string{"--format=%H%x00%B%x01"}, places, []string{"--"})...)
	for entry := range strings.SplitSeq(strings.TrimSuffix(listed.out, "\x01"), "\x01") {
		sha, said, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		subject, _, _ := strings.Cut(said, "\n")
		if line := undoLine.FindStringSubmatch(subject); line != nil {
			past := strings.Fields(line[3])
			for i := range past {
				past[i] = cmp.Or(gitSha(repo, past[i]), past[i])
			}
			undos = append(undos, mainUndo{sha: sha, tip: cmp.Or(gitSha(repo, line[2]), line[2]), past: past, branch: line[1], end: sha})
			continue
		}
		for _, line := range gitsLine.FindAllStringSubmatch(said, -1) {
			undos = append(undos, mainUndo{sha: sha, tip: line[1], past: []string{cmp.Or(line[2], line[1]+"^")}, end: sha})
			if isAncestor(repo, line[1], places[0]) {
				continue
			}
			// a rebase of main gave the commit another name
			for _, twin := range twinsOf(repo, places[0], line[1], "^"+line[1]+"^") {
				undos = append(undos, mainUndo{sha: sha, tip: twin, past: []string{twin + "^"}, end: sha})
			}
		}
	}
	for i := range undos {
		for _, isOver := range []bool{true, false} {
			by := slices.IndexFunc(undos[:i], func(later mainUndo) bool { return later.isOver != isOver && later.takes(repo, undos[i].sha) })
			if by >= 0 {
				undos[i].isOver, undos[i].end = isOver, undos[by].end
				break
			}
		}
	}
	return undos, listed.ok
}

// twinsOf are main's commits that hold the very patch of one that commit brings, under another name
func twinsOf(repo, main, sha string, but ...string) (twins []string) {
	same, _ := gitIn(repo, append([]string{"rev-list", "--left-only", "--cherry-mark", "--no-merges", main + "..." + sha}, append(but, "--")...)...)
	for _, row := range nonBlank(same.out) {
		if twin, isSame := strings.CutPrefix(row, "="); isSame {
			twins = append(twins, twin)
		}
	}
	return twins
}

// takenBack is a landing main no longer holds whole
type takenBack struct {
	// the undos that say so, the newest first; none when git did not answer
	by []string
	// the branch still holds some of what they took, so reverting them on it brings that back
	isHeld bool
}

func (back *takenBack) why() string {
	if len(back.by) == 0 {
		return "git did not say whether main took it back"
	}
	return "main took its landing back, see " + shorts(back.by, ", ")
}

// landingTakenBack asks it of what a branch or a commit brought main, nil when that stands or never landed. branch is "" for a bare
// commit. one that is ahead is asked as main will stand with it: an undo reverted on the branch is over then
func landingTakenBack(repo, ref, branch string) (back *takenBack) {
	tip, branch := gitSha(repo, ref), strings.TrimPrefix(branch, "refs/heads/")
	if tip == "" || branch == "main" {
		return nil
	}
	// an undo, or its own undoing, may be on this mac's main alone
	origin, here := gitSha(repo, "origin/main"), gitSha(repo, localMain)
	mains := []string{origin}
	if here != "" && !isAncestor(repo, here, mains[0]) {
		mains = append(mains, here)
	}
	for i, main := range mains {
		// an undo of this mac's may be over on origin's main already
		undos, ok := undosWith(repo, tip, append([]string{main}, mains[:i]...))
		if !ok {
			return &takenBack{}
		}
		for _, undo := range undos {
			if undo.isOver || !isTakenBy(repo, undo, tip, branch, main, origin+" "+here) {
				continue
			}
			back = cmp.Or(back, &takenBack{})
			if !slices.Contains(back.by, undo.end) {
				back.by = append(back.by, undo.end)
			}
			met, _ := gitIn(repo, "merge-base", tip, undo.tip)
			back.isHeld = back.isHeld || met.ok && undo.takes(repo, met.out)
		}
	}
	return back
}

// at names both mains as they stood when the plan asked, so their logs are read once
func isTakenBy(repo string, undo mainUndo, tip, branch, main, at string) bool {
	isOfBranch := func(sha string) bool {
		came := cameInBy(repo, sha, at)
		held, did, _ := strings.Cut(came.step, " ")
		// tree-sync.sh merges a fork by its full ref
		did = strings.TrimPrefix(strings.TrimPrefix(strings.TrimPrefix(did, landDoor+" "), "merge "), "refs/heads/")
		// a peer's commit that was on origin's main before is none of its work
		return branch != "" && strings.HasPrefix(did, branch+": ") && came.at == cameInBy(repo, held, at).at
	}
	// a lane may revert its own commit on its way: that is its work
	if !isAncestor(repo, undo.sha, main) || isOfBranch(undo.sha) {
		return false
	}
	isLanded := isAncestor(repo, tip, main)
	if branch != "" && undo.branch == branch || isLanded && undo.takes(repo, tip) || isOfBranch(undo.tip) {
		return true
	}
	came := cameInBy(repo, undo.tip, at)
	return came.isUnread || isLanded && max(came.at[0], came.at[1]) > 0 && isAncestor(repo, undo.tip, tip) && came.at == cameInBy(repo, tip, at).at
}

// cameIn is how main first got a commit: which step of its reflog, on origin and on this mac, 0 where the log opens with main holding it;
// and this mac's step itself, where it left main and what it did
type cameIn struct {
	at       [2]int
	step     string
	isUnread bool
}

// a sweep asks it of the same few undos for every branch
var cameInRead sync.Map

func cameInBy(repo, sha, mainsAt string) (came cameIn) {
	refs := []string{"refs/remotes/origin/main", localMain}
	at := strings.Join([]string{repo, sha, mainsAt}, " ")
	if read, isRead := cameInRead.Load(at); isRead {
		return read.(cameIn)
	}
	since, _ := gitIn(repo, "rev-list", "--ancestry-path", refs[0], refs[1], "^"+sha, "--")
	came.isUnread = !since.ok
	holders := append(nonBlank(since.out), gitSha(repo, sha))
	for i, ref := range refs {
		log, _ := gitIn(repo, "reflog", "show", "--format=%H %gs", ref, "--")
		came.isUnread = came.isUnread || !log.ok
		steps := nonBlank(log.out)
		slices.Reverse(steps)
		came.at[i] = slices.IndexFunc(steps, func(step string) bool { return slices.Contains(holders, strings.Fields(step)[0]) })
		if came.step = ""; came.at[i] > 0 {
			came.step = steps[came.at[i]]
		}
	}
	if !came.isUnread {
		cameInRead.Store(at, came)
	}
	return came
}

// refuseTakenBack gives the way on: the undos reverted on the branch, or a new name for one that holds none of what they took
func (l *branchLanding) refuseTakenBack(back *takenBack) error {
	tree, _ := l.tree()
	into := "cd " + quote(tree)
	if tree == "" {
		at := filepath.Join(l.home, ".claude/worktrees", strings.ReplaceAll(l.Branch, "/", "-"))
		into = "cd " + quote(l.home) + " && git worktree add -f " + quote(at) + " " + quote(l.Branch) + " && cd " + quote(at)
	}
	if len(back.by) == 0 {
		return refuseLanding("whether "+l.Branch+" stands on main is not known: "+back.why(), l.again)
	}
	other := l.Branch + "-2"
	for i := 3; gitSha(l.home, "refs/heads/"+other) != ""; i++ {
		other = l.Branch + "-" + strconv.Itoa(i)
	}
	underOther := into + " && git switch -c " + quote(other) + ", then " + strings.Replace(l.again, landDoor+" "+quote(l.Branch), landDoor+" "+quote(other), 1)
	settled := "if main is right as it is, nothing is left to land"
	switch {
	case !l.has("origin/main", l.Sha):
		settled = "if main is right as it is, the rest lands by " + underOther
	case tree != "":
		settled += ": x lane decamp " + quote(tree) + " --apply"
	}
	next := underOther
	if back.isHeld {
		trunk := "origin/main"
		if slices.ContainsFunc(back.by, func(sha string) bool { return !l.has(trunk, sha) }) {
			trunk = "main"
		}
		next = into + " && git merge " + trunk + " && git revert --no-edit " + shorts(back.by, " ") + ", then " + l.again
	}
	return refuseLanding(l.Branch+"'s landing was taken back on main by "+shorts(back.by, ", ")+": landing it again starts by reverting that revert. "+settled, next)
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
