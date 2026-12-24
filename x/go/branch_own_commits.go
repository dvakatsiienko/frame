package main

import (
	"cmp"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
)

// whose a commit is, by when it came: it is the branch's own when the branch held it while main did not. how it came, by a commit, a
// rebase, a pull or a reset, says nothing. what no reflog can tell is the branch's own too, so an undone landing is never missed

// refStep is one entry of a reflog: where the ref stood from that second on
type refStep struct {
	sha, did string
	at       int64
	// the reflog was cut here, so what it held may have come at any time before
	isCut bool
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

// isMadeHere says the entry's commit was made on that very ref
func (s refStep) isMadeHere() bool {
	return !s.isCut && isCommitEntry(s.did) && !strings.HasPrefix(s.did, "commit (merge)")
}

// bringsMain says the entry took in main and nothing else
var bringsMain = regexp.MustCompile(`^(?:merge |branch: Created from )(?:refs/heads/|(?:refs/remotes/)?origin/)?main(?::|$)`)

type mainLog struct {
	// origin's main and this mac's
	refs [][]refStep
	// what was committed on this mac's main, no branch's own while it stands there, and what main dropped again: a commit made there by
	// mistake, or a landing taken off by a reset, belongs to the branch that holds it since
	made, dropped map[string]bool
}

// each branch and commit a sweep meets asks again: one read for each place main stands at
var mainLogRead sync.Map

func mainLogOf(repo string) mainLog {
	at := repo + " " + gitSha(repo, "origin/main") + " " + gitSha(repo, localMain)
	if read, ok := mainLogRead.Load(at); ok {
		return read.(mainLog)
	}
	log := mainLog{refs: [][]refStep{reflogOf(repo, "refs/remotes/origin/main"), reflogOf(repo, localMain)}, made: map[string]bool{}, dropped: map[string]bool{}}
	for i, step := range log.refs[1] {
		if step.isMadeHere() {
			log.made[step.sha] = true
		}
		if i > 0 && dropsCommits.MatchString(step.did) {
			gone, _ := gitIn(repo, "rev-list", "--no-merges", log.refs[1][i-1].sha, "--not", step.sha, "--")
			for _, sha := range nonBlank(gone.out) {
				log.dropped[sha] = true
			}
		}
	}
	mainLogRead.Store(at, log)
	return log
}

var dropsCommits = regexp.MustCompile(`^(?:reset|.*\brebase|replay|commit \(amend\))`)

// landedBy is what this mac's main got by that branch's name, whatever became of the branch and its reflog since
func (l mainLog) landedBy(repo, branch string) (shas []string) {
	for i, step := range l.refs[1] {
		if i > 0 && (strings.HasPrefix(step.did, landDoor+" "+branch+": ") || strings.HasPrefix(step.did, "merge "+branch+": ")) {
			args := append([]string{"rev-list", "--no-merges", step.sha, "--not", l.refs[1][i-1].sha}, l.before(step.at)...)
			came, _ := gitIn(repo, append(args, "--")...)
			shas = append(shas, nonBlank(came.out)...)
		}
	}
	return shas
}

// before is where main stood when that second began, on origin and on this mac. a reflog counts whole seconds, so a landing in that
// very second counts as after it; what came from github in it, as a fetch right before a merge does, as before
func (l mainLog) before(at int64) (stood []string) {
	for _, steps := range l.refs {
		sha := ""
		for _, step := range steps {
			if step.at > at || step.at == at && !strings.HasPrefix(step.did, "fetch") && !strings.HasPrefix(step.did, "pull") {
				break
			}
			sha = step.sha
		}
		if sha != "" {
			stood = append(stood, sha)
		}
	}
	return stood
}

type ownCommits struct {
	repo  string
	steps []refStep
	made  map[string]bool
	main  mainLog
}

var ownRead sync.Map

// commitsOfBranch reads the branch's reflog, and before it the one of its copy on origin, which outlives a deleted branch. merges are
// left out: what one brought is asked commit by commit
func commitsOfBranch(repo, branch string) ownCommits {
	branch = strings.TrimPrefix(branch, "refs/heads/")
	own := ownCommits{repo: repo, made: map[string]bool{}}
	if branch == "" || branch == "main" {
		return own
	}
	tip := gitSha(repo, "refs/heads/"+branch)
	if tip != "" {
		own.steps = reflogOf(repo, "refs/heads/"+branch)
		if len(own.steps) == 0 {
			own.steps = []refStep{{sha: tip}}
		}
		own.steps[0].isCut = !strings.HasPrefix(own.steps[0].did, "branch: Created from ")
	}
	onOrigin := slices.DeleteFunc(reflogOf(repo, "refs/remotes/origin/"+branch), func(step refStep) bool {
		return len(own.steps) > 0 && step.at >= own.steps[0].at
	})
	own.steps = append(onOrigin, own.steps...)
	at := fmt.Sprint(repo, gitSha(repo, "origin/main"), gitSha(repo, localMain), own.steps)
	if read, ok := ownRead.Load(at); ok {
		return read.(ownCommits)
	}
	own.main = mainLogOf(repo)
	for _, sha := range own.main.landedBy(repo, branch) {
		own.made[sha] = !own.main.made[sha]
	}
	var before []string
	for _, step := range own.steps {
		switch {
		case slices.Contains(before, step.sha) || bringsMain.MatchString(step.did):
		case step.isMadeHere():
			own.made[step.sha] = true
		default:
			args := append([]string{"rev-list", "--no-merges", step.sha, "--not"}, before...)
			if !step.isCut {
				args = append(args, own.main.before(step.at)...)
			}
			came, _ := gitIn(repo, append(args, "--")...)
			for _, sha := range nonBlank(came.out) {
				own.made[sha] = own.made[sha] || !own.main.made[sha]
			}
		}
		before = append(before, step.sha)
	}
	ownRead.Store(at, own)
	return own
}

func (own ownCommits) has(sha string) bool {
	return own.made[sha] || own.main.dropped[sha] &&
		slices.ContainsFunc(own.steps, func(step refStep) bool { return isAncestor(own.repo, sha, step.sha) })
}

// wasMadeHere says the branch held a revert before main did: what a lane reverts of its own is its work. in one and the same second it
// is main's
func (own ownCommits) wasMadeHere(sha string) bool {
	if !own.made[sha] {
		return false
	}
	for _, step := range own.steps {
		if step.sha == sha && step.isMadeHere() {
			return true
		}
	}
	for _, step := range own.steps {
		if step.isCut || !isAncestor(own.repo, sha, step.sha) {
			continue
		}
		return !slices.ContainsFunc(own.main.before(step.at+1), func(main string) bool { return isAncestor(own.repo, sha, main) })
	}
	return false
}

// changedLines are the lines a commit adds and takes, and a file made or gone; one changed with no lines to read is in both
type changedLines struct{ added, taken map[string]bool }

var linesChangedRead sync.Map

func linesChangedBy(repo, sha string) changedLines {
	if read, ok := linesChangedRead.Load(sha); ok {
		return read.(changedLines)
	}
	change, path := changedLines{map[string]bool{}, map[string]bool{}}, ""
	// a merge by what it brought its first parent
	shown, _ := gitIn(repo, "show", "--first-parent", "-m", "--format=", "-p", "-U0", "--no-renames", "--no-textconv", "--no-ext-diff", "--no-color", sha, "--")
	inHunk := false
	for line := range strings.SplitSeq(shown.out, "\n") {
		said := strings.TrimSpace(line[min(1, len(line)):])
		switch {
		case strings.HasPrefix(line, "diff --git "):
			path, inHunk = "\x00"+line, false
		case strings.HasPrefix(line, "@@ "):
			inHunk = true
		case !inHunk && strings.HasPrefix(line, "new file"):
			change.added[path] = true
		case !inHunk && strings.HasPrefix(line, "deleted file"):
			change.taken[path] = true
		case !inHunk && (strings.HasPrefix(line, "new mode") || strings.HasPrefix(line, "Binary files") && !strings.Contains(line, "/dev/null")):
			change.added[path], change.taken[path] = true, true
		case inHunk && strings.HasPrefix(line, "+") && hasWord.MatchString(said):
			change.added[said] = true
		case inHunk && strings.HasPrefix(line, "-") && hasWord.MatchString(said):
			change.taken[said] = true
		}
	}
	linesChangedRead.Store(sha, change)
	return change
}

// sharedLines counts the lines of a commit's work that another one takes away, or puts back
func sharedLines(repo, by, sha string) (shared, all int) {
	undo, work := linesChangedBy(repo, by), linesChangedBy(repo, sha)
	for line := range work.added {
		if undo.taken[line] {
			shared++
		}
	}
	for line := range work.taken {
		if undo.added[line] {
			shared++
		}
	}
	return shared, len(work.added) + len(work.taken)
}

// isWorkIn says some commits' work stands whole at that place: it goes from there, the newest first, and comes back to the very same files
func isWorkIn(repo string, shas []string, at string) bool {
	stands, _ := gitIn(repo, "rev-parse", at+"^{tree}")
	left := stands.out
	apply := func(base, side string) bool {
		merged, _ := gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+base, left, side)
		left = merged.out
		return merged.ok
	}
	shas = newestFirst(repo, shas)
	for _, sha := range shas {
		if !apply(sha, sha+"^") {
			return false
		}
	}
	for _, sha := range slices.Backward(shas) {
		if !apply(sha+"^", sha) {
			return false
		}
	}
	return stands.ok && left == stands.out
}

func newestFirst(repo string, shas []string) []string {
	if len(shas) < 2 {
		return shas
	}
	listed, _ := gitIn(repo, append(append([]string{"rev-list", "--topo-order"}, shas...), "--")...)
	return slices.DeleteFunc(nonBlank(listed.out), func(sha string) bool { return !slices.Contains(shas, sha) })
}

// namedCommit is a commit a message names, short or whole
type namedCommit struct {
	sha, subject string
	parents      []string
}

func knownCommits(repo string, names []string) func(name string) (namedCommit, bool) {
	var known []namedCommit
	read := func(asked ...string) bool {
		got, _ := gitIn(repo, append(append([]string{"log", "--no-walk=unsorted", "--ignore-missing", "--format=%H%x00%P%x00%s"}, asked...), "--")...)
		for _, row := range nonBlank(got.out) {
			parts := strings.SplitN(row, "\x00", 3)
			known = append(known, namedCommit{sha: parts[0], parents: strings.Fields(parts[1]), subject: parts[2]})
		}
		return got.ok
	}
	// a name two objects share stops the whole read
	if names = slices.Compact(slices.Sorted(slices.Values(names))); len(names) > 0 && !read(names...) {
		for _, name := range names {
			read(name)
		}
	}
	slices.SortFunc(known, func(a, b namedCommit) int { return cmp.Compare(a.sha, b.sha) })
	return func(name string) (namedCommit, bool) {
		at, _ := slices.BinarySearchFunc(known, name, func(c namedCommit, name string) int { return cmp.Compare(c.sha, name) })
		if at < len(known) && strings.HasPrefix(known[at].sha, name) {
			return known[at], true
		}
		return namedCommit{}, false
	}
}
