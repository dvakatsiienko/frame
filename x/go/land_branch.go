package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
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
	Undo    string   `json:"undo,omitempty"`
	Pushed  ordered  `json:"pushed,omitempty"`

	home, again string
}

const landedAlready = "landed already"

func landsNothing(plan any) bool {
	l, isBranch := plan.(*branchLanding)
	return isBranch && l.Decision == landedAlready
}

func landBranchPlan(r *Run, name string, flags Flags) (any, error) {
	for _, flag := range r.verb.OwnFlags() {
		if word, _ := flags[flag].(string); flag != "wait-ci" && (word != "" || flags[flag] == true) {
			return nil, usageFail("--"+flag+" goes with a pull request's number, and "+name+" is a branch", landDoor+" "+quote(name)+" --apply --wait-ci")
		}
	}
	tree, err := top()
	if err != nil {
		return nil, err
	}
	l := &branchLanding{Decision: "land", Branch: name, home: mainCheckout(tree), again: landDoor + " " + quote(name) + " --apply"}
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
	return l, r.Step("main", "reading the main checkout", func() (string, error) {
		if err := l.mainIsFree(); err != nil {
			return "", err
		}
		return l.readRange()
	})
}

func refuseLanding(msg, next string) *Fail { return &Fail{Refused: true, Msg: msg, Next: next} }

func (l *branchLanding) readBranch() (string, error) {
	slug := originSlugIn(l.home)
	switch {
	case l.Branch == "main":
		return "", usageFail("main is where a branch lands, name the branch", landDoor+" <branch>")
	case slug == "":
		return "", refuseLanding("origin names no github repo, so nobody can say whether an open pull request holds "+l.Branch, "git remote get-url origin")
	case deployGated(slug):
		return "", refuseLanding(slug+" deploys from main, so its work lands by a pull request", "x lane pr-open <title> <body-file>")
	}
	tip, _ := gitIn(l.home, "rev-parse", "-q", "--verify", "refs/heads/"+l.Branch+"^{commit}")
	if !tip.ok {
		return "", refuseLanding("no branch "+l.Branch+" here", "git branch --list "+quote("*"+filepath.Base(l.Branch)+"*"))
	}
	l.Sha = tip.out
	if _, err := mustGitIn(l.home, "fetch", "fetch", "-q", "origin", "main"); err != nil {
		return "", err
	}
	if l.has("origin/main", l.Sha) {
		l.Decision = landedAlready
		return "origin's main holds it already", nil
	}
	pull, err := openPullOf(githubBase()+"/repos/"+slug, slug, l.Branch)
	switch {
	case err != nil:
		return "", refuseLanding("github was not read, so nobody can say whether an open pull request holds "+l.Branch+": "+oneLine(err.Error()), l.again)
	case pull != 0:
		return "", refuseLanding(fmt.Sprintf("#%d is open on %s, and its gates stand before main", pull, l.Branch), fmt.Sprintf("%s %d", landDoor, pull))
	}
	return short(l.Sha) + ", no open pull request", l.treeIsClean()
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
	return trees[i].path, err
}

func (l *branchLanding) treeIsClean() error {
	tree, err := l.tree()
	if err != nil || tree == "" {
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
		return refuseLanding(home(tree)+" holds work that is not committed: "+strings.Join(left, ", "), "x lane commit <msg-file> -- <paths…>, then "+l.again)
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
		err = refuseLanding(home(l.home)+" holds an uncommitted change in what the landing writes: "+strings.Join(inWay, ", "), "whoever edits it commits or moves it, then "+l.again)
	}
	return err
}

// filesInWay names the main checkout's own uncommitted files the landing would write over, an ignored one at a new path too, which git takes silently
func (l *branchLanding) filesInWay() ([]string, error) {
	changed, err := changedIn(l.home)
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
			_, statErr := os.Lstat(filepath.Join(l.home, file))
			if file != "" && (slices.Contains(changed, file) || kind == "--diff-filter=A" && statErr == nil) {
				inWay = append(inWay, file)
			}
		}
	}
	return inWay, nil
}

func (l *branchLanding) readRange() (string, error) {
	var err error
	name := func(args ...string) []string {
		listed, readErr := mustGitIn(l.home, "log", append([]string{"log", "--no-merges", "--format=%h %s"}, args...)...)
		err = errors.Join(err, readErr)
		return nonBlank(listed)
	}
	l.Commits, l.Waiting = name(l.Sha, "--not", "main", "origin/main"), name("main", "--not", "origin/main")
	changed, readErr := gitBytes(l.home, "diff", "--name-only", "--no-renames", "-z", "origin/main", l.Sha)
	l.Risky, _ = riskyOf(strings.FieldsFunc(string(changed), func(c rune) bool { return c == 0 }))
	said := plural(len(l.Commits), "commit") + " to land"
	if len(l.Waiting) > 0 {
		said += ", " + plural(len(l.Waiting), "commit") + " of main's own waiting to go with it"
	}
	if len(l.Risky) > 0 {
		said += "; risky: " + strings.Join(l.Risky, ", ")
	}
	return said, errors.Join(err, readErr)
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
	l.Undo = l.undo()
	push := "cd " + quote(l.home) + " && x lane push --wait-ci --apply"
	pushed, err := pushSha(r, shaPush{branch: "main", sha: l.Sha, from: l.home, waits: waits, laterIsGood: true, ciStep: "github", again: push,
		fix: "fix what it names on " + l.Branch + ", then " + l.again})
	l.Pushed = pushed
	if err != nil {
		return nil, stoodFail(err, "landed "+short(l.Sha)+" on main here"+pushTold(r, pushed)+": ", l, "")
	}
	said := plural(len(l.Commits), "commit")
	if l.Main == l.Sha {
		// a landing whose push failed, asked again: the first call named the undo
		said = "main here held it already"
	}
	if l.Undo != "" {
		r.Show([]string{clip("undo: "+l.Undo, frameWidth()-6)}, 0)
	}
	r.Done(fmt.Sprintf("landed %s on main at %s, %s", l.Branch, short(l.Sha), said), next)
	return l, nil
}

// the checkout's turn is held for the fast-forward alone: a peer may have committed or edited while it waited, so all is read again
func (l *branchLanding) fastForward() (_ string, err error) {
	if err := os.Chdir(l.home); err != nil {
		return "", err
	}
	leave, err := takeCommitTurn(l.home, landDoor+" "+l.Branch, l.again)
	if err != nil {
		return "", err
	}
	defer func() { leave(err) }()
	if err := l.mainIsFree(); err != nil {
		return "", err
	}
	merged, _, err := lockedGit("merge", "-q", "--ff-only", l.Sha)
	if err != nil {
		return "", err
	}
	if !merged.ok {
		return "", &Fail{Refused: true, Msg: "git refused the fast-forward, main has not moved — its words are above", Next: l.again, Log: nonBlank(merged.log)}
	}
	return "main " + short(l.Main) + " → " + short(l.Sha), nil
}

// undo reverts the landing's own commits, newest first: a push over main is refused, and a revert stops at a merge commit
func (l *branchLanding) undo() string {
	list := func(kind string) []string {
		listed, _ := gitIn(l.home, "rev-list", "--topo-order", kind, l.Sha, "--not", l.Main, "origin/main")
		return nonBlank(listed.out)
	}
	own := list("--no-merges")
	for i, sha := range own {
		own[i] = short(sha)
	}
	if len(own) == 0 {
		return ""
	}
	said := "git revert --no-edit " + strings.Join(own, " ") + ", then x lane push --apply"
	if len(list("--merges")) > 0 {
		said += "; what a merge commit in the range settled by hand is not undone"
	}
	return said
}
