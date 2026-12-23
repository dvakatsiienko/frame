package main

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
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
	case ahead.out == "" || mainCarries(main)(head.out):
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
	log, _ := gitIn(tree, "reflog", "show", "--format=%H %gs", "HEAD")
	if !log.ok {
		return "its reflog did not read"
	}
	onBranch := ""
	if branch != "" {
		kept, _ := gitIn(tree, "reflog", "show", "--format=%H", "refs/heads/"+branch, "--")
		onBranch = kept.out
	}
	var made []string
	newer := ""
	for entry := range strings.SplitSeq(log.out, "\n") {
		sha, did, _ := strings.Cut(entry, " ")
		if isCommitEntry(did) && !strings.HasPrefix(newer, "commit (amend)") && !strings.Contains(onBranch, sha) {
			made = append(made, sha)
		}
		newer = did
	}
	if len(made) == 0 {
		return ""
	}
	// --all is every ref and this tree's head
	left, _ := gitIn(tree, append(append([]string{"rev-list"}, made...), "--not", "--all")...)
	if !left.ok {
		return "git rev-list failed"
	}
	lost := slices.DeleteFunc(strings.Fields(left.out), mainCarries(main))
	if len(lost) == 0 {
		return ""
	}
	return plural(len(lost), "commit") + " only its reflog holds: " + short(lost[0])
}

func isCommitEntry(did string) bool {
	return slices.ContainsFunc([]string{"commit", "cherry-pick", "am:", "revert"}, func(made string) bool { return strings.HasPrefix(did, made) })
}

// why a branch is not at its end though main may carry it: a stash names it, or its lane has not begun, since it never got a
// commit of its own. a branch past main holds commits, whatever its reflog says; at main, its reflog is the one witness, and
// one that does not read says it has not begun
func unendedBranchStay(main, ref string) string {
	stashes, _ := gitIn(main, "stash", "list", "--format=%gs")
	if !stashes.ok {
		return "the stashes did not read"
	}
	for stash := range strings.SplitSeq(stashes.out, "\n") {
		on, _, _ := strings.Cut(stash, ": ")
		if on == "WIP on "+ref || on == "On "+ref {
			return "a stash names its branch"
		}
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
	return "its lane has not begun: no commit of its own"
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
		// lsof exits 1 when one process would not say, its other rows whole
		got, _ := run("", nil, "", "lsof", "-w", "-d", "cwd", "-Fpcn")
		rows = lsofCwds(got.out)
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

func (read sittingRead) in(tree string) string {
	if read.unread {
		return "the running processes did not read"
	}
	root := resolved(tree)
	for _, row := range read.rows {
		if row.pid != os.Getpid() && (row.cwd == root || strings.HasPrefix(row.cwd, root+string(filepath.Separator))) {
			return fmt.Sprintf("a process works in it: %s (pid %d)", row.name, row.pid)
		}
	}
	return ""
}
