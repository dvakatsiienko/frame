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
	// what was committed on this mac's main, no branch's own
	made map[string]bool
}

// each branch and commit a sweep meets asks again: one read for each place main stands at
var mainLogRead sync.Map

func mainLogOf(repo string) mainLog {
	at := repo + " " + gitSha(repo, "origin/main") + " " + gitSha(repo, localMain)
	if read, ok := mainLogRead.Load(at); ok {
		return read.(mainLog)
	}
	log := mainLog{refs: [][]refStep{reflogOf(repo, "refs/remotes/origin/main"), reflogOf(repo, localMain)}, made: map[string]bool{}}
	for _, step := range log.refs[1] {
		if step.isMadeHere() {
			log.made[step.sha] = true
		}
	}
	mainLogRead.Store(at, log)
	return log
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
	main := mainLogOf(repo)
	var before []string
	for _, step := range own.steps {
		switch {
		case slices.Contains(before, step.sha) || bringsMain.MatchString(step.did):
		case step.isMadeHere():
			own.made[step.sha] = true
		default:
			args := append([]string{"rev-list", "--no-merges", step.sha, "--not"}, before...)
			if !step.isCut {
				args = append(args, main.before(step.at)...)
			}
			came, _ := gitIn(repo, append(args, "--")...)
			for _, sha := range nonBlank(came.out) {
				own.made[sha] = !main.made[sha]
			}
		}
		before = append(before, step.sha)
	}
	ownRead.Store(at, own)
	return own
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
		return !slices.ContainsFunc(mainLogOf(own.repo).before(step.at+1), func(main string) bool { return isAncestor(own.repo, sha, main) })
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
	shown, _ := gitIn(repo, "diff-tree", "--root", "-r", "-p", "-U0", "--no-renames", "--no-textconv", "--no-ext-diff", "--no-color", "--no-commit-id", sha, "--")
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

func shareLine(a, b map[string]bool) bool {
	for line := range a {
		if b[line] {
			return true
		}
	}
	return false
}

// takesAway says a commit undoes some of another one: it takes lines that one added, or puts back lines it took
func takesAway(repo, by, sha string) bool {
	undo, work := linesChangedBy(repo, by), linesChangedBy(repo, sha)
	return shareLine(undo.taken, work.added) || shareLine(undo.added, work.taken)
}

// isWorkIn says a commit's work stands at that place: put there again it changes nothing
func isWorkIn(repo, sha, at string) bool {
	again, _ := gitIn(repo, "merge-tree", "--write-tree", "--merge-base="+sha+"^", at, sha)
	stands, _ := gitIn(repo, "rev-parse", at+"^{tree}")
	return again.ok && stands.ok && again.out == stands.out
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
