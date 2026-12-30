package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// why a tree's work is not finished: main carries it, by ancestry or a squash, or a merged pr does. pushed is safe, not
// finished, so an origin branch vouches for nothing here
func unmergedStay(tree, branch, main string) string {
	head, _ := gitIn(tree, "rev-parse", "HEAD")
	ahead, _ := gitIn(tree, "rev-list", "HEAD", "--not", "origin/main")
	local, _ := gitIn(tree, "rev-list", "HEAD", "--not", "origin/main", "--remotes=origin")
	switch {
	case !head.ok || !ahead.ok || !local.ok:
		return "git rev-list failed"
	}
	if back := landingTakenBack(main, head.out, branch); back != nil {
		return back.why()
	}
	switch {
	case ahead.out == "" || mainCarries(main, branch)(head.out):
		return ""
	}
	commits := strings.Split(ahead.out, "\n")
	why := plural(len(commits), "commit") + " pushed, not merged"
	if local.out != "" {
		why = plural(len(strings.Split(local.out, "\n")), "commit") + " on no remote"
	}
	return mergedPrStay(tree, branch, main, commits, why)
}

// a commit made on a detached head and then left is held by the tree's own reflog alone, which goes with the tree. what the
// branch's reflog holds too was left by its own lane, and an amended commit lives on in the next one
func leftCommitStay(tree, branch, main string) string {
	made, isRead := commitsMade(tree, "HEAD", isCommitEntry)
	if !isRead {
		return "its reflog did not read"
	}
	if branch != "" {
		onBranch, _ := gitIn(tree, "reflog", "show", "--format=%H", "refs/heads/"+branch, "--")
		made = slices.DeleteFunc(made, func(sha string) bool { return strings.Contains(onBranch.out, sha) })
	}
	left, isRead := onNoRef(tree, made)
	if !isRead {
		return "git rev-list failed"
	}
	lost := slices.DeleteFunc(left, mainCarries(main, ""))
	if len(lost) == 0 {
		return ""
	}
	return plural(len(lost), "commit") + " only its reflog holds: " + short(lost[0])
}

// the commits of a ref's reflog whose entry is one asked for, one an amend replaced aside
func commitsMade(dir, ref string, isAsked func(did string) bool) (made []string, isRead bool) {
	log, _ := gitIn(dir, "reflog", "show", "--format=%H %gs", ref, "--")
	newer := ""
	for entry := range strings.SplitSeq(log.out, "\n") {
		sha, did, _ := strings.Cut(entry, " ")
		if isAsked(did) && !strings.HasPrefix(newer, "commit (amend)") {
			made = append(made, sha)
		}
		newer = did
	}
	return made, log.ok
}

// --all is every ref and the head of the tree it runs in
func onNoRef(dir string, made []string) (left []string, isRead bool) {
	if len(made) == 0 {
		return nil, true
	}
	listed, _ := gitIn(dir, append(append([]string{"rev-list"}, made...), "--not", "--all")...)
	return strings.Fields(listed.out), listed.ok
}

// what a branch's line says of the commits its lane reset away, whose patch neither the branch nor main holds: they go with the
// branch and nothing else names them. every entry of its reflog counts, since a rebase or a `switch -C` brings a commit in too.
// a rebased twin is held by its patch, so it stays unsaid
func resetAway(main, ref string) string {
	const unread = ", what it had reset away did not read"
	made, isRead := commitsMade(main, "refs/heads/"+ref, func(string) bool { return true })
	if !isRead {
		return unread
	}
	left, isRead := onNoRef(main, made)
	if !isRead {
		return unread
	}
	var away []string
	for _, sha := range left {
		isHeld := slices.ContainsFunc([]string{"refs/heads/" + ref, "origin/main"}, func(by string) bool {
			twin, _ := gitIn(main, "cherry", by, sha, sha+"^")
			return twin.ok && strings.HasPrefix(twin.out, "-")
		})
		if !isHeld && !mainCarries(main, "")(sha) {
			away = append(away, short(sha))
		}
	}
	if len(away) == 0 {
		return ""
	}
	return ", with it " + plural(len(away), "commit") + " it had reset away: " + strings.Join(away, ", ")
}

func isCommitEntry(did string) bool {
	return slices.ContainsFunc([]string{"commit", "cherry-pick", "am:", "revert"}, func(made string) bool { return strings.HasPrefix(did, made) })
}

// why a branch is not at its end though main may carry it: a stash names it, or its lane has not begun, since it never got a
// commit of its own. a branch past main holds commits, whatever its reflog says; at main, its reflog is the one witness, and
// one that does not read says it has not begun
func (reads *laneReads) unendedBranchStay(ref string) string {
	main := reads.main
	if why := reads.stashStay(ref); why != "" {
		return why
	}
	if !isLaneBranch(ref) || !isAncestor(main, "refs/heads/"+ref, "origin/main") {
		return ""
	}
	log, _ := gitIn(main, "reflog", "show", "--format=%gs", "refs/heads/"+ref, "--")
	for entry := range strings.SplitSeq(log.out, "\n") {
		if isCommitEntry(entry) {
			return ""
		}
	}
	return unbegunStay
}

const unbegunStay = "its lane has not begun: no commit of its own"

var refMovedAt = regexp.MustCompile(`@\{(\d+)\}$`)

// why a branch whose lane has not begun stays: main holds all it has, so only a lane still to come would miss it. its ticket says
// whether one may, its age whether one just made it. a tree keeps the plain reason, its changes are nowhere else
func (reads *laneReads) unbegunBranchStay(ref string) string {
	if why := reads.notLandedStay(worktreeEntry{branch: ref}); why != "" {
		return unbegunStay + ", " + why
	}
	log, _ := gitIn(reads.main, "reflog", "show", "-1", "--date=unix", "--format=%gd", "refs/heads/"+ref, "--")
	moved := refMovedAt.FindStringSubmatch(log.out)
	if moved == nil {
		return unbegunStay + ", and when it was made did not read"
	}
	seconds, _ := strconv.ParseInt(moved[1], 10, 64)
	if clock().Sub(time.Unix(seconds, 0)) < touchFence {
		return unbegunStay + ", made or moved inside " + touchFence.String()
	}
	return ""
}

// a stash outlives its branch, but only the branch says what it was made on
func (reads *laneReads) stashStay(ref string) string {
	stashes := reads.stashes()
	if !stashes.ok {
		return "the stashes did not read"
	}
	for stash := range strings.SplitSeq(stashes.out, "\n") {
		on, _, _ := strings.Cut(stash, ": ")
		if on == "WIP on "+ref || on == "On "+ref {
			return "a stash names its branch"
		}
	}
	return ""
}

// every process this user runs and the folder it works in, one read a sweep
type sittingRead struct {
	rows   []sittingRow
	unread bool
}

type sittingRow struct {
	pid       int
	name, cwd string
}

func processesSitting() sittingRead {
	rows := procCwds()
	if rows == nil {
		// lsof exits 1 when one process would not say, its other rows whole; from the root, or it would name itself in the tree x runs in;
		// in any other locale it prints a letter past ascii as an escape, which no path matches
		got, err := run("/", []string{"LC_ALL=en_US.UTF-8"}, "", "lsof", "-w", "-d", "cwd", "-Fpcn")
		if exit, isExit := errors.AsType[*exec.ExitError](err); !isExit || exit.ExitCode() == 1 {
			rows = lsofCwds(got.out)
		}
	}
	return sittingOf(rows)
}

// a list that lacks this very process did not read
func sittingOf(rows []sittingRow) sittingRead {
	return sittingRead{rows, !slices.ContainsFunc(rows, func(row sittingRow) bool { return row.pid == os.Getpid() })}
}

func lsofCwds(out string) (rows []sittingRow) {
	var row sittingRow
	for line := range strings.SplitSeq(out, "\n") {
		if line == "" {
			continue
		}
		switch value := line[1:]; line[0] {
		case 'p':
			row = sittingRow{}
			row.pid, _ = strconv.Atoi(value)
		case 'c':
			row.name = value
		case 'n':
			row.cwd = value
			rows = append(rows, row)
		}
	}
	return rows
}

// linux answers from /proc, nil on a mac
func procCwds() (rows []sittingRow) {
	links, _ := filepath.Glob("/proc/[0-9]*/cwd")
	for _, link := range links {
		cwd, err := os.Readlink(link)
		if err != nil {
			continue
		}
		pid, _ := strconv.Atoi(filepath.Base(filepath.Dir(link)))
		name, _ := os.ReadFile(filepath.Join(filepath.Dir(link), "comm"))
		rows = append(rows, sittingRow{pid, strings.TrimSpace(string(name)), cwd})
	}
	return rows
}

// the rows without the shell and the session that called x: whoever names a tree from inside it means it
func (read sittingRead) butCallers() sittingRead {
	callers := map[int]bool{os.Getppid(): true}
	if table, err := processesOnce(); err == nil {
		for pid := os.Getppid(); pid > 1 && table.parent[pid] > 0; pid = table.parent[pid] {
			callers[pid] = true
		}
	}
	read.rows = slices.DeleteFunc(slices.Clone(read.rows), func(row sittingRow) bool { return callers[row.pid] })
	return read
}

// a letter past ascii has two spellings, one sign or a sign and its accent, and git and the disk may each hold another
func isSpelledTwoWays(paths ...string) bool {
	return slices.ContainsFunc(paths, func(path string) bool {
		return strings.ContainsFunc(path, func(r rune) bool { return r > unicode.MaxASCII })
	})
}

func isUnder(path, root string) bool {
	want, err := os.Stat(root)
	for ; err == nil && len(path) > 1; path = filepath.Dir(path) {
		if at, err := os.Stat(path); err == nil && os.SameFile(at, want) {
			return true
		}
	}
	return false
}

// isInTree says a folder is the tree or under it, both with their links resolved. a mac's disk takes a path in any letter case and in
// either spelling of an accent, and the folder itself may be gone by now
func isInTree(path, root string) bool {
	at, top := strings.ToLower(path), strings.ToLower(root)
	return at == top || strings.HasPrefix(at, top+string(filepath.Separator)) || isSpelledTwoWays(at, top) && isUnder(path, root)
}

const sittingStay = "a process works in it: "

func (read sittingRead) cwdOf(pid int) string {
	i := slices.IndexFunc(read.rows, func(row sittingRow) bool { return row.pid == pid })
	if i < 0 {
		return ""
	}
	return read.rows[i].cwd
}

func (read sittingRead) in(tree string) string {
	if read.unread {
		return "the running processes did not read"
	}
	root := resolved(tree)
	for _, row := range read.rows {
		if row.pid != os.Getpid() && isInTree(row.cwd, root) {
			return fmt.Sprintf(sittingStay+"%s (pid %d)", row.name, row.pid)
		}
	}
	return ""
}
