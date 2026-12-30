package main

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// why a tree must stay, or "" when it may go: its own dirt, a git lock, a live session or any other process in it, since a dev server
// or a test run would lose its folder
func (reads *laneReads) treeStay(e worktreeEntry, selves []string, mergedHead string) string {
	dirt := func() string { return treeDirt(e.path, reads.main) }
	reason := reads.treeStayBy(e, selves, dirt, func() string { return unsavedStay(e.path, e.branch, reads.main, mergedHead) })
	if who := reads.sitting().butCallers().in(e.path); who != "" && !strings.Contains(reason, liveSessionStay) {
		reason = strings.TrimPrefix(reason+", "+who, ", ")
	}
	return reason
}

const folderGoneStay = "its folder is gone, moved or deleted by hand: git worktree repair <its new path>, or git worktree prune"

const liveSessionStay = "a live session sits in it"

// one question that may hold a tree, "" for no; the dearest are asked last where one reason is enough
type stayCheck struct {
	ask  func() string
	cost int
}

const (
	costRead = iota
	costGit
	costGithub
)

func isFolderGone(tree string) bool {
	_, err := os.Stat(tree)
	return errors.Is(err, fs.ErrNotExist)
}

func (reads *laneReads) treeStayBy(e worktreeEntry, selves []string, dirt, workStay func() string) string {
	if isFolderGone(e.path) {
		return folderGoneStay
	}
	var reasons []string
	for _, check := range reads.stayChecks(e, selves, dirt, workStay) {
		if why := check.ask(); why != "" {
			reasons = append(reasons, why)
		}
	}
	return strings.Join(reasons, ", ")
}

// stayChecks is every reason a standing tree may have, in the order they are said. workStay answers why the tree's commits hold it: a named
// tree asks that they are saved, a swept one that they are merged; dirt answers which files hold it
func (reads *laneReads) stayChecks(e worktreeEntry, selves []string, dirt, workStay func() string) []stayCheck {
	when := func(is bool, why string) string {
		if is {
			return why
		}
		return ""
	}
	return []stayCheck{
		{func() string { return when(slices.Contains(selves, resolved(e.path)), "x runs from it") }, costRead},
		{dirt, costGit},
		{func() string {
			return when(holdsAFile(filepath.Join(e.path, ".scratch")), "holds a file in .scratch/")
		}, costRead},
		{func() string { return when(reads.stoppedOn(e.path) != "", "a rebase or bisect is stopped in it") }, costRead},
		{workStay, costGithub},
		{func() string { return leftCommitStay(e.path, e.branch, reads.main) }, costGit},
		{func() string {
			// git worktree lock: a session working in it, git refuses to remove it either way
			if e.locked {
				return lockSays(e)
			}
			return ""
		}, costRead},
		{func() string {
			who, unread := reads.sessions().in(e.path)
			return strings.Trim(when(who != "", liveSessionStay+": "+who)+", "+unread, ", ")
		}, costRead},
	}
}

// the ignored paths an install, a build, a seed or a known job (the hotkey scan) makes again, from frame's and bytes'
// .gitignore lines;
// any other ignored path keeps the tree, since worktree remove deletes it (nothing of dima's is destroyed). a build's folder
// is one git ignores whole: a file git names alone inside a build/ is somebody's, the folder being tracked
var disposable = regexp.MustCompile(`(^|/)(node_modules|\.next|\.vite|\.turbo|\.vercel|\.generated|dist|build|out|coverage|\.vitest|__pycache__|\.pnpm-store)/$` +
	`|(^|/)\.claude-plugin/types/` +
	`|(^|/)(\.DS_Store|\.worktree-offset|[^/]*\.tsbuildinfo|(npm|yarn|\.pnpm)-[^/]*\.log[^/]*)$` +
	`|^(x/go/bin/|x/go/x$|home/\.claude/sline/(bin/|sline$)|schedule/jobs/[^/]+/bin/|home/\.claude/plugin-x/mods/[^/]+/tsconfig\.json$|hotkeys/hotkeys\.json$)`)

// the paths git status names, changed or ignored, .scratch/ and the seed's link apart. a read writes nothing: a status that
// refreshed the index would read as the tree touched this minute (FRM-729 F)
func treeStatus(tree string) (isRead bool, changed, ignored []string) {
	status, _ := gitIn(tree, "--no-optional-locks", "status", "--porcelain", "-z", "--ignored=matching")
	isSource := false
	for entry := range strings.SplitSeq(status.out, "\x00") {
		// a rename's source follows it as a bare path
		if isSource || len(entry) <= 2 {
			isSource = false
			continue
		}
		// run trims stdout, so the first entry may have lost its leading status blank
		file := strings.TrimSpace(entry[2:])
		isSource = strings.ContainsAny(entry[:2], "RC")
		switch {
		case !strings.HasPrefix(entry, "!!"):
			changed = append(changed, file)
		case file != ".scratch/" && file != seedLink:
			ignored = append(ignored, file)
		}
	}
	hidden, isHiddenRead := hiddenEdits(tree)
	return status.ok && isHiddenRead, append(changed, hidden...), ignored
}

// an edit in a file flagged skip-worktree or assume-unchanged, which git status never names; one a sparse checkout left out
// is no edit
func hiddenEdits(tree string) (edited []string, isRead bool) {
	listed, _ := gitIn(tree, "ls-files", "-s", "-v", "-z")
	for entry := range strings.SplitSeq(listed.out, "\x00") {
		about, file, _ := strings.Cut(entry, "\t")
		fields := strings.Fields(about)
		if len(fields) < 3 || (fields[0] != "S" && fields[0] == strings.ToUpper(fields[0])) {
			continue
		}
		info, err := os.Lstat(filepath.Join(tree, file))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		now, _ := gitIn(tree, "hash-object", "--", file)
		if err == nil && info.Mode()&fs.ModeSymlink != 0 {
			// git holds a link as the words it points with
			target, _ := os.Readlink(filepath.Join(tree, file))
			now, _ = run(tree, nil, target, "git", "hash-object", "--stdin")
		}
		if !now.ok || now.out != fields[2] {
			edited = append(edited, file)
		}
	}
	return edited, listed.ok
}

const ignoredStay = "ignored files no build or seed makes: "

func treeDirt(tree, main string) string {
	var reasons []string
	// worktree remove deletes ignored files too: only build, install and seed output goes with the tree
	status, changed, ignored := treeStatus(tree)
	held := readIgnored(tree, main, ignored).held
	switch {
	case !status:
		reasons = append(reasons, "git status failed")
	case len(changed) > 0:
		reasons = append(reasons, changedStay+strings.Join(changed, ", "))
	}
	if len(held) > 0 {
		reasons = append(reasons, ignoredStay+strings.Join(held, ", "))
	}
	return strings.Join(reasons, ", ")
}

func unsavedStay(tree, branch, main, mergedHead string) string {
	// a squash merge leaves the branch's commits off main, and a deleted branch leaves them on no remote:
	// a tree at the merged pr's head, or at an earlier one, holds nothing the pr did not carry
	if mergedHead != "" && isAncestor(tree, "HEAD", mergedHead) {
		return ""
	}
	ahead, _ := gitIn(tree, "rev-list", "HEAD", "--not", "--remotes=origin")
	commits := strings.Split(ahead.out, "\n")
	switch {
	case !ahead.ok:
		return "git rev-list failed"
	// commits on no remote that origin/main holds by a squash are landed: nothing would be lost (PK-404)
	case ahead.out == "" || onMain(main, commits[0]):
		return ""
	}
	return mergedPrStay(tree, branch, main, commits, plural(len(commits), "commit")+" on no remote")
}

// a squash merge whose branch github deleted leaves the tree's commits on no remote: the merged pr github names for one
// of them, the newest first and five at most, vouches for its head; a detached tree names no branch, so any merged pr may.
// why the tree stays, "" when that pr carries its head
func mergedPrStay(tree, branch, main string, commits []string, why string) string {
	slug := originSlugIn(main)
	if slug == "" {
		return why
	}
	unread := ""
	for _, sha := range commits[:min(len(commits), 5)] {
		// a local commit has no pr: the next one down may be the pr's
		prs, err := prsHolding(asDima, slug, sha)
		if err != nil {
			unread = ", its prs did not read"
			continue
		}
		i := slices.IndexFunc(prs, func(pr prOfSha) bool {
			return pr.MergedAt != nil && (branch == "" || pr.Head.Ref == branch) && pr.Head.Sha != ""
		})
		if i < 0 {
			continue
		}
		head := prs[i].Head.Sha
		if isAncestor(tree, "HEAD", head) {
			return ""
		}
		// a tree rebased after the merge holds the pr's work as new commits: not past it, beside it
		if !isAncestor(tree, head, "HEAD") {
			return "diverged from the merged pr"
		}
		count, _ := gitIn(tree, "rev-list", "--count", head+"..HEAD")
		if n, err := strconv.Atoi(count.out); count.ok && err == nil {
			return plural(n, "commit") + " past the merged pr"
		}
		return why
	}
	return why + unread
}

// worktree-seed.sh's link for a fork's tree: nothing of a session's, and excluded so git calls it ignored
const seedLink = ".claude/agents/wishkeeper.md"

// a walk that fails holds something it could not read, so it reads as holding a file
func holdsAFile(dir string) bool {
	found := false
	err := filepath.WalkDir(dir, func(_ string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !entry.IsDir() {
			found = true
			return fs.SkipAll
		}
		return nil
	})
	return found || err != nil && !errors.Is(err, fs.ErrNotExist)
}
