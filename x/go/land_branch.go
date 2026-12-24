package main

import (
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// a branch with no pull request, landed by fast-forward: what the plan read, then what the landing did
type branchLanding struct {
	Decision string `json:"decision"`
	Branch   string `json:"branch"`
	Sha      string `json:"sha"`
	Main     string `json:"main"`
	// what the branch brings, newest first
	Commits []string `json:"commits,omitempty"`
	// what local main already held and origin did not: it goes out with the same push
	Waiting []string `json:"waiting,omitempty"`
	Risky   []string `json:"risky"`
	// the merge brake, on and lifted by dima's own operator-override
	Brake string `json:"brake,omitempty"`
	// what the merger has not read yet, and that none of it holds this lane
	Mail   string  `json:"mail,omitempty"`
	Undo   string  `json:"undo,omitempty"`
	Pushed ordered `json:"pushed,omitempty"`

	home, again, slug string
	// writes down that main holds it, before the push and the wait for ci
	record func()
	// main held it before this call: a landing whose push failed, asked again
	already bool
	lifted  *overrideUsed
}

const landedAlready = "landed already"

func landsNothing(plan any) bool {
	l, isBranch := plan.(*branchLanding)
	return isBranch && l.Decision == landedAlready
}

func landBranchPlan(r *Run, name string, flags Flags) (any, error) {
	for _, flag := range r.verb.OwnFlags() {
		if word, _ := flags[flag].(string); !slices.Contains([]string{"wait-ci", "tell", "needs-him"}, flag) && (word != "" || flags[flag] == true) {
			return nil, usageFail("--"+flag+" goes with a pull request's number, and "+name+" is a branch", landDoor+" "+quote(name)+" --apply --wait-ci")
		}
	}
	tree, err := top()
	if err != nil {
		return nil, err
	}
	l := &branchLanding{Decision: "land", Branch: name, home: mainCheckout(tree), slug: originSlugIn(mainCheckout(tree)), again: landDoor + " " + quote(name) + " --apply"}
	if flags["wait-ci"] == true {
		l.again += " --wait-ci"
	}
	r.Open(name)
	r.steps = []string{"branch", "main", "land", "push", "verify", "github"}
	if flags["wait-ci"] != true {
		r.skip("github")
	}
	if err := r.Step("branch", "reading the branch and its pull requests", func() (string, error) { return l.readBranch() }); err != nil || l.Decision == landedAlready {
		return l, err
	}
	if err := r.Step("main", "reading the main checkout", func() (string, error) {
		if err := l.mainIsFree(); err != nil {
			return "", err
		}
		return l.readRange()
	}); err != nil {
		return l, err
	}
	r.Show(l.rows(), 0)
	return l, nil
}

func refuseLanding(msg, next string) *Fail { return &Fail{Refused: true, Msg: msg, Next: next} }

func (l *branchLanding) readBranch() (string, error) {
	switch {
	case l.Branch == "main":
		return "", usageFail("main is where a branch lands, name the branch", landDoor+" <branch>")
	case isForkBranch(l.Branch, true):
		return "", forkBranchFail(l.Branch)
	case l.slug == "":
		return "", refuseLanding("origin names no github repo, so nobody can say whether an open pull request holds "+l.Branch, "git remote get-url origin")
	case deployGated(l.slug):
		return "", refuseLanding(l.slug+" deploys from main, so its work lands by a pull request", "x lane pr-open <title> <body-file>")
	}
	// git's own spelling, letter for letter: `x~0` and, on this disk, `X` name the same tip, and no pull request answers to either
	listed, _ := gitIn(l.home, "for-each-ref", "--format=%(objectname) %(refname)", "refs/heads/")
	at := slices.IndexFunc(nonBlank(listed.out), func(line string) bool { return strings.HasSuffix(line, " refs/heads/"+l.Branch) })
	if at < 0 {
		return "", refuseLanding("no branch "+l.Branch+" here", "git branch --list "+quote("*"+filepath.Base(l.Branch)+"*"))
	}
	l.Sha, _, _ = strings.Cut(nonBlank(listed.out)[at], " ")
	if _, err := mustGitIn(l.home, "fetch", "fetch", "-q", "origin", "main"); err != nil {
		return "", err
	}
	if doubt := doubtOnceLanded(l.home, l.Sha, l.Branch, true); doubt != nil {
		return "", l.refuseDoubted(doubt)
	}
	if l.has("origin/main", l.Sha) {
		if err := l.treeIsClean(); err != nil {
			return "", err
		}
		l.Decision = landedAlready
		return "origin's main holds it already", nil
	}
	if err := l.noPullHolds(); err != nil {
		return "", err
	}
	if err := l.brakeIsOff(); err != nil {
		return "", err
	}
	if err := l.noMailHolds(); err != nil {
		return "", err
	}
	return short(l.Sha) + ", no open pull request", l.treeIsClean()
}

// a landing typed at a terminal by hand is no thread's, so there is no mail of its own to read
func (l *branchLanding) noMailHolds() error {
	merger := os.Getenv("CLAUDE_CODE_SESSION_ID")
	if merger == "" {
		return nil
	}
	mail := unreadCheck(merger, strings.Join(ticketsOfPr(l.Branch, ""), ""), isMergeCheck, time.Now())
	if l.Mail = mail.Detail; !mail.OK {
		return refuseLanding(mail.Detail, l.again)
	}
	return nil
}

// has says whether the newer commit holds the older one
func (l *branchLanding) has(newer, older string) bool {
	held, _ := gitIn(l.home, "merge-base", "--is-ancestor", older, newer)
	return held.ok
}

// the tree the branch is checked out in, "" when none is
func (l *branchLanding) tree() (string, error) {
	trees, err := treesOf(l.home)
	i := slices.IndexFunc(trees, func(e worktreeEntry) bool { return strings.TrimPrefix(e.branch, "refs/heads/") == l.Branch })
	if i < 0 {
		return "", err
	}
	// git still lists a tree whose folder is gone, and nothing uncommitted is left in it
	if err == nil && !exists(trees[i].path) {
		return "", nil
	}
	return trees[i].path, err
}

// isAsRead is the last look before the merge: the lane may have worked on while the landing waited for its turn
func (l *branchLanding) isAsRead() error {
	if err := l.treeIsClean(); err != nil {
		return err
	}
	tip, err := mustGitIn(l.home, "rev-parse", "rev-parse", "--verify", "refs/heads/"+l.Branch)
	if err == nil && tip != l.Sha {
		err = refuseLanding(l.Branch+" moved while it waited for its turn, from "+short(l.Sha)+" to "+short(tip)+": nothing landed", l.again)
	}
	return err
}

func (l *branchLanding) treeIsClean() error {
	tree, err := l.tree()
	if err == nil && tree == "" {
		return l.noRebaseStands()
	}
	if err != nil {
		return err
	}
	if standing := standingIn(tree); standing != "" {
		return refuseLanding("a "+standing+" stands unfinished in "+home(tree), "git -C "+quote(tree)+" status")
	}
	left, err := changedIn(tree)
	if err != nil {
		return err
	}
	if len(left) > 0 {
		return refuseLanding(home(tree)+" holds work that is not committed: "+printable(strings.Join(left, ", ")), "x lane commit <msg-file> -- <paths…>, then "+l.again)
	}
	return nil
}

// brakeIsOff reads the brake as a pull request's merge does: dima's own override lifts it, and is the only thing that lifts a revert's
func (l *branchLanding) brakeIsOff() error {
	brake, kind, err := brakeOn(l.slug, "main", "")
	if err != nil {
		return brakeReadFail(err)
	}
	if brake == "" {
		return nil
	}
	if grant, on := overrideOn(overrideScopePrs, ""); on {
		used := &overrideUsed{Scope: overrideScopePrs, By: grant.By, At: grant.At, DevBuild: isDevBuild()}
		if liftsBrake(used) {
			l.Brake, l.lifted = liftedBrake(kind, brake), used
			fmt.Fprintln(os.Stderr, brakeWarning(used.Scope, l.Brake))
			return nil
		}
	}
	next := "dima releases it, then " + l.again
	if kind == "revert" {
		next = "dima lifts it by operator-override prs, or it ends 7 days after the revert; then " + l.again
	}
	return refuseLanding("the merge brake is on: "+brake, next)
}

// noRebaseStands: git lists a tree that stopped in a rebase on no branch, while the branch still points at the tip from before it
func (l *branchLanding) noRebaseStands() error {
	trees, err := treesOf(l.home)
	if err != nil {
		return err
	}
	for _, tree := range trees {
		if tree.branch != "" {
			continue
		}
		// update-refs names the lower branches a rebase moves once it ends
		for _, path := range gitPaths(tree.path, "rebase-merge/head-name", "rebase-apply/head-name", "rebase-merge/update-refs") {
			if names, _ := os.ReadFile(path); slices.Contains(strings.Split(string(names), "\n"), "refs/heads/"+l.Branch) {
				return refuseLanding("a rebase of "+l.Branch+" stands unfinished in "+home(tree.path), "git -C "+quote(tree.path)+" status")
			}
		}
	}
	return nil
}

// changedIn names each file that differs from HEAD, git's own hidden edits and new files too
func changedIn(tree string) ([]string, error) {
	listed, err := gitBytes(tree, "status", "--porcelain", "--no-renames", "-z")
	if err != nil {
		return nil, err
	}
	var files []string
	for entry := range strings.SplitSeq(string(listed), "\x00") {
		if len(entry) > 3 {
			files = append(files, entry[3:])
		}
	}
	hidden, isRead := hiddenEdits(tree)
	if !isRead {
		return nil, &Fail{Msg: "the files git was told to overlook did not read in " + home(tree), Next: "git -C " + quote(tree) + " ls-files -v"}
	}
	return append(files, hidden...), nil
}

// mainIsFree refuses whatever a fast-forward would trip over; it is asked again once the checkout's turn is held
func (l *branchLanding) mainIsFree() error {
	at := "git -C " + quote(l.home) + " "
	if on, _ := gitIn(l.home, "symbolic-ref", "--quiet", "--short", "HEAD"); on.out != "main" {
		return refuseLanding(home(l.home)+" is on "+cmp.Or(on.out, "a detached HEAD")+", not main", at+"switch main")
	}
	if standing := standingIn(l.home); standing != "" {
		return standingOnMainFail(l.home, standing)
	}
	main, err := mustGitIn(l.home, "rev-parse", "rev-parse", "refs/heads/main")
	if err != nil {
		return err
	}
	l.Main = main
	var missing []string
	for _, trunk := range []string{"main", "origin/main"} {
		if !l.has(l.Sha, trunk) && !(len(missing) > 0 && l.has("main", trunk)) {
			missing = append(missing, "git merge "+trunk)
		}
	}
	if len(missing) > 0 {
		tree, err := l.tree()
		if err != nil {
			return err
		}
		where := "in a tree of " + l.Branch + ": "
		if tree != "" {
			where = "cd " + quote(tree) + " && "
		}
		return refuseLanding(l.Branch+" lacks commits that main holds; `x lane merge-main` brings only origin's", where+strings.Join(missing, " && ")+", then "+l.again)
	}
	inWay, err := l.filesInWay()
	if err == nil && len(inWay) > 0 {
		err = refuseLanding(home(l.home)+" holds an uncommitted change in what the landing writes: "+printable(strings.Join(inWay, ", ")), "whoever edits it commits or moves it, then "+l.again)
	}
	return err
}

// filesInWay names the main checkout's own uncommitted files the landing would write over, an ignored one at a new path too, which git takes silently
func (l *branchLanding) filesInWay() ([]string, error) {
	changed, err := changedIn(l.home)
	if err != nil {
		return nil, err
	}
	tracked, err := trackedIn(l.home)
	if err != nil {
		return nil, err
	}
	var inWay []string
	for _, kind := range []string{"--diff-filter=A", "--diff-filter=a"} {
		listed, err := gitBytes(l.home, "diff", "--name-only", "--no-renames", "-z", kind, l.Main, l.Sha)
		if err != nil {
			return nil, err
		}
		for file := range strings.SplitSeq(strings.TrimSuffix(string(listed), "\x00"), "\x00") {
			if file == "" {
				continue
			}
			if slices.Contains(changed, file) {
				inWay = append(inWay, file)
			} else if kind == "--diff-filter=A" {
				inWay = append(inWay, untrackedAt(l.home, file, tracked)...)
			}
		}
	}
	slices.Sort(inWay)
	return slices.Compact(inWay), nil
}

// trackedIn holds each file git keeps in the tree, folded to lower case as this disk reads a name
func trackedIn(tree string) (map[string]bool, error) {
	listed, err := gitBytes(tree, "ls-files", "-z")
	tracked := map[string]bool{}
	for file := range strings.SplitSeq(string(listed), "\x00") {
		tracked[strings.ToLower(file)] = true
	}
	return tracked, err
}

// untrackedAt names what git holds no copy of where a new file goes: the file itself, each one in a folder of its name, or a file
// that stands where one of its folders goes. a tracked one is the landing's to move, and its own edits are read as changed
func untrackedAt(root, file string, tracked map[string]bool) []string {
	for at := filepath.Dir(file); at != "."; at = filepath.Dir(at) {
		if info, err := os.Lstat(filepath.Join(root, at)); err == nil && !info.IsDir() {
			if tracked[strings.ToLower(at)] {
				return nil
			}
			return []string{at}
		}
	}
	var found []string
	_ = filepath.WalkDir(filepath.Join(root, file), func(path string, entry fs.DirEntry, err error) error {
		name, _ := filepath.Rel(root, path)
		// a folder that does not read stops git halfway, with some of its files gone
		isUnread := err != nil && !errors.Is(err, fs.ErrNotExist)
		if isUnread || err == nil && !entry.IsDir() && !tracked[strings.ToLower(name)] {
			found = append(found, name)
		}
		return nil
	})
	return found
}

func (l *branchLanding) readRange() (string, error) {
	var err error
	name := func(args ...string) []string {
		listed, readErr := mustGitIn(l.home, "log", append([]string{"log", "--no-merges", "--format=%h %s"}, args...)...)
		err = errors.Join(err, readErr)
		return nonBlank(printable(listed))
	}
	l.Commits, l.Waiting = name(l.Sha, "--not", "main", "origin/main"), name("main", "--not", "origin/main")
	// what a first try of this branch left on main here is its own, no peer's
	for _, piece := range slices.Backward(l.pieces()) {
		tried := name(piece.tip, "--not", piece.base, "origin/main")
		l.Commits = append(l.Commits, tried...)
		l.Waiting = slices.DeleteFunc(l.Waiting, func(commit string) bool { return slices.Contains(tried, commit) })
	}
	changed, readErr := gitBytes(l.home, "diff", "--name-only", "--no-renames", "-z", "origin/main", l.Sha)
	l.Risky, _ = riskyOf(strings.FieldsFunc(string(changed), func(c rune) bool { return c == 0 }))
	said := plural(len(l.Commits), "commit") + " to land"
	if len(l.Waiting) > 0 {
		said += ", " + plural(len(l.Waiting), "commit") + " of main's own waiting to go with it"
	}
	if len(l.Risky) > 0 {
		said += "; risky: " + printable(strings.Join(l.Risky, ", "))
	}
	return said, errors.Join(err, readErr)
}

// rows are what the yes on a terminal is asked about
func (l *branchLanding) rows() []string {
	var rows []string
	for _, part := range []struct {
		title   string
		commits []string
	}{{"lands", l.Commits}, {"waits on main here, goes out with it", l.Waiting}} {
		for i, commit := range part.commits {
			if i == 0 {
				rows = append(rows, ui.label.Render(part.title))
			}
			rows = append(rows, clip("  "+commit, frameWidth()-6))
		}
	}
	return rows
}

func landBranch(r *Run, l *branchLanding, waits bool) (any, error) {
	next := landedNext(l.Branch, "")
	if l.Decision == landedAlready {
		r.skip("main", "land", "push", "verify", "github")
		r.Done(l.Branch+" "+landedAlready+": origin's main holds "+short(l.Sha), next)
		return l, nil
	}
	if err := r.Step("land", "fast-forwarding main", l.fastForward); err != nil {
		return nil, err
	}
	r.stands = "main holds it here"
	l.record()
	l.Undo, l.already = l.undo(), l.Main == l.Sha
	if l.Undo != "" {
		r.Show(wrapped("undo: "+l.Undo, frameWidth()-6), 0)
		if len(l.Waiting) > 0 {
			r.Show(wrapped("what waited on main here went out with it and stays: "+strings.Join(l.Waiting, ", "), frameWidth()-6), 0)
		}
	}
	push := "cd " + quote(l.home) + " && x lane push --wait-ci --apply"
	pushed, err := pushSha(r, shaPush{branch: "main", sha: l.Sha, from: l.home, waits: waits, laterIsGood: true, ciStep: "github", again: push,
		fix: "fix what it names on " + l.Branch + ", then " + l.again, moved: l.again})
	l.Pushed = pushed
	if err != nil {
		return nil, stoodFail(err, "landed "+short(l.Sha)+" on main here"+pushTold(r, pushed)+": ", l, "")
	}
	said := plural(len(l.Commits), "commit")
	if l.already {
		said = "main here held it already"
	}
	if l.lifted != nil {
		if err := overrideLogPass(l.lifted, "branch "+l.Branch+" at "+short(l.Sha)); err != nil {
			fmt.Fprintln(os.Stderr, "the landing stands, but the override's log did not take it: "+err.Error())
		}
	}
	r.Done(fmt.Sprintf("landed %s on main at %s, %s", l.Branch, short(l.Sha), said), next)
	return l, nil
}

// the checkout's turn is given back before the push. a peer may have committed, edited, opened a pull request or put the brake on
// while it waited, so all is read again under it
func (l *branchLanding) fastForward() (_ string, err error) {
	if err := os.Chdir(l.home); err != nil {
		return "", err
	}
	leave, err := takeCommitTurn(l.home, landDoor+" "+l.Branch, l.again)
	if err != nil {
		return "", err
	}
	defer func() { leave(err) }()
	if err := l.noPullHolds(); err != nil {
		return "", err
	}
	if err := l.brakeIsOff(); err != nil {
		return "", err
	}
	if err := l.mainIsFree(); err != nil {
		return "", err
	}
	if err := l.isAsRead(); err != nil {
		return "", err
	}
	if err := l.noMailHolds(); err != nil {
		return "", err
	}
	// main's reflog says whose landing each step was, for the undo of a later try
	_ = os.Setenv("GIT_REFLOG_ACTION", l.reflogAction())
	merged, _, err := lockedGit("merge", "-q", "--ff-only", l.Sha)
	_ = os.Unsetenv("GIT_REFLOG_ACTION")
	if err != nil {
		return "", err
	}
	if !merged.ok {
		return "", &Fail{Refused: true, Msg: "git refused the fast-forward, main has not moved — its words are above", Next: l.again, Log: nonBlank(merged.log)}
	}
	return "main " + short(l.Main) + " → " + short(l.Sha), nil
}
