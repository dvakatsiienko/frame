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
}

func (u mainUndo) takes(repo, sha string) bool {
	return isAncestor(repo, sha, u.tip) && !slices.ContainsFunc(u.past, func(past string) bool { return isAncestor(repo, sha, past) })
}

// undosIn are the undos those places hold, the newest first; ok is false when git did not answer
func undosIn(repo string, places ...string) (undos []mainUndo, ok bool) {
	listed, _ := gitIn(repo, append(append([]string{"log", "--topo-order", "-E", "--grep=^This reverts commit [0-9a-f]{7}", "--format=%H%x00%s%x00%b%x01"}, places...), "--")...)
	for entry := range strings.SplitSeq(strings.TrimSuffix(listed.out, "\x01"), "\x01") {
		sha, said, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		subject, body, _ := strings.Cut(said, "\x00")
		if line := undoLine.FindStringSubmatch(subject); line != nil {
			undos = append(undos, mainUndo{sha, line[2], strings.Fields(line[3]), line[1]})
			continue
		}
		for _, line := range gitsLine.FindAllStringSubmatch(body, -1) {
			undos = append(undos, mainUndo{sha, line[1], []string{cmp.Or(line[2], line[1]+"^")}, ""})
		}
	}
	return undos, listed.ok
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
	mains := []string{gitSha(repo, "origin/main")}
	if here := gitSha(repo, localMain); here != "" && !isAncestor(repo, here, mains[0]) {
		mains = append(mains, here)
	}
	for _, main := range mains {
		undos, ok := undosIn(repo, main, tip)
		if !ok {
			return &takenBack{}
		}
		var standing []mainUndo
		for _, undo := range undos {
			// the last word counts
			if slices.ContainsFunc(standing, func(later mainUndo) bool { return later.takes(repo, undo.sha) }) {
				continue
			}
			standing = append(standing, undo)
			if !isTakenBy(repo, undo, tip, branch, main) {
				continue
			}
			back = cmp.Or(back, &takenBack{})
			if !slices.Contains(back.by, undo.sha) {
				back.by = append(back.by, undo.sha)
			}
			met, _ := gitIn(repo, "merge-base", tip, undo.tip)
			back.isHeld = back.isHeld || met.ok && undo.takes(repo, met.out)
		}
	}
	return back
}

func isTakenBy(repo string, undo mainUndo, tip, branch, main string) bool {
	isOfBranch := func(sha string) bool {
		came := cameInBy(repo, sha)
		held, did, _ := strings.Cut(came.step, " ")
		// tree-sync.sh merges a fork by its full ref
		did = strings.TrimPrefix(strings.TrimPrefix(strings.TrimPrefix(did, landDoor+" "), "merge "), "refs/heads/")
		// a peer's commit that was on origin's main before is none of its work
		return branch != "" && strings.HasPrefix(did, branch+": ") && came.at == cameInBy(repo, held).at
	}
	// a lane may revert its own commit on its way: that is its work
	if !isAncestor(repo, undo.sha, main) || isOfBranch(undo.sha) {
		return false
	}
	isLanded := isAncestor(repo, tip, main)
	if branch != "" && undo.branch == branch || isLanded && undo.takes(repo, tip) || isOfBranch(undo.tip) {
		return true
	}
	came := cameInBy(repo, undo.tip)
	return isLanded && max(came.at[0], came.at[1]) > 0 && isAncestor(repo, undo.tip, tip) && came.at == cameInBy(repo, tip).at
}

// cameIn is how main first got a commit: which step of its reflog, on origin and on this mac, 0 where the log opens with main holding it;
// and this mac's step itself, where it left main and what it did
type cameIn struct {
	at   [2]int
	step string
}

// a sweep asks it of the same few undos for every branch
var cameInRead sync.Map

func cameInBy(repo, sha string) (came cameIn) {
	refs := []string{"refs/remotes/origin/main", localMain}
	at := strings.Join([]string{repo, sha, gitSha(repo, refs[0]), gitSha(repo, refs[1])}, " ")
	if read, isRead := cameInRead.Load(at); isRead {
		return read.(cameIn)
	}
	since, _ := gitIn(repo, "rev-list", "--ancestry-path", refs[0], refs[1], "^"+sha, "--")
	holders := append(nonBlank(since.out), gitSha(repo, sha))
	for i, ref := range refs {
		log, _ := gitIn(repo, "reflog", "show", "--format=%H %gs", ref, "--")
		steps := nonBlank(log.out)
		slices.Reverse(steps)
		came.at[i] = slices.IndexFunc(steps, func(step string) bool { return slices.Contains(holders, strings.Fields(step)[0]) })
		if came.step = ""; came.at[i] > 0 {
			came.step = steps[came.at[i]]
		}
	}
	cameInRead.Store(at, came)
	return came
}

// isTwinTakenBack asks it of a commit main lacks and holds the very patch of under another name
func isTwinTakenBack(repo, sha string) bool {
	same, _ := gitIn(repo, "rev-list", "--left-only", "--cherry-mark", "--no-merges", "origin/main..."+sha, "--")
	return !same.ok || slices.ContainsFunc(nonBlank(same.out), func(row string) bool {
		twin, isSame := strings.CutPrefix(row, "=")
		return isSame && landingTakenBack(repo, twin, "") != nil
	})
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
		if !l.has(trunk, back.by[0]) {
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
