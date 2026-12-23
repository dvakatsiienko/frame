package main

import (
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var verifyShaName = regexp.MustCompile(`^verify-[0-9a-f]{7,40}$`)

// a tree untouched this long may go; a session reading a tree by path moves nothing in it, so this is the one age a tree has
const touchFence = 2 * time.Hour

// a verify-<sha> tree, of any lane, at a sha origin/main holds is spent: landed decamps it clean, and names it when it stays
func spentVerifyTree(main, name, sha string, detached bool) bool {
	return detached && verifyShaName.MatchString(name) && strings.HasPrefix(sha, strings.TrimPrefix(name, "verify-")) &&
		isAncestor(main, sha, "origin/main")
}

// treeStay, and for another lane's tree its age too
func treeStayAged(e worktreeEntry, other bool, main string, selves []string, mergedHead string) string {
	why := treeStay(e, main, selves, mergedHead)
	if why == "" && other {
		return recentlyTouched(e.path, touchFence)
	}
	return why
}

// why a finished tree stays on its age; a sign that does not read holds the tree, since what cannot be read says nothing
func recentlyTouched(tree string, fence time.Duration) string {
	worked, err := lastWorkedIn(tree)
	if err != nil {
		return "recently touched: when it was last worked in did not read"
	}
	if age := clock().Sub(worked); age < fence {
		return "recently touched: worked in " + age.Round(time.Minute).String() + " ago, inside " + fence.String()
	}
	return ""
}

// the time at the end of a reflog line's name part: git's gc rewrites the file, so its own date says nothing
var reflogTime = regexp.MustCompile(`(?m)> (\d+) [+-]\d{4}(\t|$)`)

// when somebody last worked in a tree: its head's last move, the newest of its tracked files (a line swapped and put back dates
// one), or a verify run's claim on it. never its index: a plain git status by any tool rewrites that, so a tree read once a day
// would never come of age
func lastWorkedIn(tree string) (time.Time, error) {
	pointer, err := os.ReadFile(filepath.Join(tree, ".git"))
	admin, _ := strings.CutPrefix(strings.TrimSpace(string(pointer)), "gitdir: ")
	log, logErr := os.ReadFile(filepath.Join(admin, "logs/HEAD"))
	if err := errors.Join(err, logErr); err != nil {
		return time.Time{}, err
	}
	newest := time.Time{}
	// git's gc empties the log of a head that stood still for 90 days
	if entries := strings.TrimSpace(string(log)); entries != "" {
		moved := reflogTime.FindStringSubmatch(entries[strings.LastIndex(entries, "\n")+1:])
		if moved == nil {
			return time.Time{}, errors.New("no time in its head's log")
		}
		seconds, _ := strconv.ParseInt(moved[1], 10, 64)
		newest = time.Unix(seconds, 0)
	}
	tracked, _ := gitIn(tree, "ls-files", "-z")
	if !tracked.ok {
		return time.Time{}, errors.New("no list of its files")
	}
	claims, _ := filepath.Glob(filepath.Join(admin, "x-verify-tree-claim*"))
	for file := range strings.SplitSeq(tracked.out, "\x00") {
		claims = append(claims, filepath.Join(tree, file))
	}
	for _, path := range claims {
		// a file a sparse checkout left out has no date
		if info, err := os.Lstat(path); err == nil && info.Mode().IsRegular() && info.ModTime().After(newest) {
			newest = info.ModTime()
		}
	}
	return newest, nil
}
