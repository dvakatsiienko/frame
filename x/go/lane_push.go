package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// only git's own lines: curl's over https, github's over ssh («remote: Internal Server Error», «[remote rejected] … (Internal Server
// Error)»); a pre-push hook's words never match, and a 4xx is a refusal that a retry only repeats
var serverError = regexp.MustCompile(`(?im)requested URL returned error: 5\d\d\b|RPC failed; HTTP 5\d\d\b|^remote: (internal server error|bad gateway|service unavailable|gateway time-?out)\s*$|\[remote rejected\].*\((internal server error|bad gateway|service unavailable|gateway time-?out)\)`)

const (
	pushTries = 3
	pushPause = 2 * time.Second
)

// the confirm envelope prints the plan's fields in this order
type pushTarget struct {
	Branch string `json:"branch"`
	Sha    string `json:"sha"`
	From   string `json:"from"`
	Reason string `json:"reason"`
	// a codie/* branch pushed from the linked tree that has it checked out
	Own bool `json:"own"`
}

func pushPlan(r *Run, _ []string, _ Flags) (any, error) {
	name, err := branch()
	if err != nil {
		return nil, err
	}
	tree, err := top()
	if err != nil {
		return nil, err
	}
	_, linked, err := worktreeOf(tree)
	if err != nil {
		return nil, err
	}
	if isForkBranch(name, linked) {
		return nil, forkBranchFail(name)
	}
	r.Open(name)
	target := pushTarget{Own: linked && strings.HasPrefix(name, "codie/")}
	if err := r.Step("tree", "checking the tree", func() (string, error) { return home(tree), nil }); err != nil {
		return nil, err
	}
	if err := r.Step("plan", "reading HEAD and the push home", func() (string, error) {
		sha, err := head()
		if err != nil {
			return "", err
		}
		from, reason, err := pushHome()
		target.Branch, target.Sha, target.From, target.Reason = name, sha, from, reason
		// counted from the remote's own sha: a local origin/<branch> ref can be stale
		detail := fmt.Sprintf("%s to origin/%s", short(sha), name)
		if remote, _ := remoteBranch(".", name); remote != "" {
			if ahead, _ := git("rev-list", "--count", remote+"..HEAD"); ahead.ok {
				n, _ := strconv.Atoi(ahead.out)
				detail = fmt.Sprintf("%s to origin/%s", plural(n, "commit"), name)
			}
		}
		if from != tree {
			detail += ", from " + home(from)
		}
		return detail, err
	}); err != nil {
		return nil, err
	}
	return target, nil
}

func isForkBranch(name string, linked bool) bool {
	return linked && strings.HasPrefix(name, forkBranch)
}

func forkBranchFail(name string) *Fail {
	return &Fail{Refused: true, Msg: name + " is a fork's branch: it lands through the wing's door, never as a branch on origin", Next: "tree-sync.sh land"}
}

// the lane's own branch from its own tree: the push sends that tree's HEAD to that branch only, never forced, and the
// pr's gates sit between it and main, so the plan stop guards nothing there
func ownBranchPush(plan any) bool { return plan.(pushTarget).Own }

func askPush(plan any) string {
	t := plan.(pushTarget)
	return fmt.Sprintf("push %s to origin/%s?", short(t.Sha), t.Branch)
}

func push(r *Run, _ []string, flags Flags, plan any) (any, error) {
	t := plan.(pushTarget)
	waits := flags["wait-ci"] == true
	again := "x lane push --apply"
	if waits {
		again = "x lane push --wait-ci --apply"
	}
	pushed, err := pushSha(r, shaPush{branch: t.Branch, sha: t.Sha, from: t.From, waits: waits, ciStep: "ci", again: again})
	if err != nil {
		return nil, err
	}
	if waits {
		r.Done(short(t.Sha)+" is green on github", "")
	} else {
		r.Done(fmt.Sprintf("%s on origin/%s", short(t.Sha), t.Branch), "x lane pr-open <title> <body-file>")
	}
	return pushed, nil
}

// git's own word for a push that lacks what the remote holds, no hook's
var remoteMoved = regexp.MustCompile(`(?m)^ ! \[(?:remote )?rejected\] .*\((?:fetch first|non-fast-forward|cannot lock ref .*|incorrect old value provided)\)?$`)

// one sha to one branch, never forced, whatever HEAD is by then: the push of each door that sends one
type shaPush struct {
	branch, sha, from string
	// a wait for github's verdict after it
	waits bool
	// a peer's later push that took the remote past the sha is as good
	laterIsGood bool
	// a push github starts no ci for is an answer, not a failure
	goodWithoutRun bool
	ciStep         string
	// the same push again, for the retry line; fix is the whole next step once a hook or github said no
	again, fix string
	// the next step once the remote moved past what the sha holds, "" for a merge of it
	moved string
}

// a failure with the pushed fields beside it came after the push stood
func pushSha(r *Run, p shaPush) (ordered, error) {
	// asked again after a peer's push, the remote is past the sha: nothing to push, and its run still answers
	holds := func(remote string) bool {
		return remote == p.sha || (p.waits || p.laterIsGood) && remote != "" && holdsCommit(p.from, p.branch, remote, p.sha)
	}
	if err := r.Step("push", "git push", func() (_ string, err error) {
		if p.waits {
			if remote, _ := remoteBranch(p.from, p.branch); holds(remote) {
				return "origin/" + p.branch + " holds it already", nil
			}
		}
		done, err := checkoutGates(p.from, p.fix, p.again)
		if err != nil {
			return "", err
		}
		defer done()
		leave, err := takePushTurn(p.from, "x lane push "+p.branch, p.again)
		if err != nil {
			return "", err
		}
		defer func() { leave(err) }()
		pushed, tries := pushRetrying(p.from, p.sha+":refs/heads/"+p.branch)
		if !pushed.ok {
			next := cmp.Or(p.fix, "fix what the pre-push hooks name, then "+p.again)
			// a no of a hook or of github ends on this line of git's; a connection that broke does not, and a 5xx is no answer
			if !strings.Contains(pushed.log, "failed to push some refs") || serverError.MatchString(pushed.log) {
				next = p.again
			}
			if remoteMoved.MatchString(pushed.log) {
				return "", &Fail{Msg: "origin's " + p.branch + " moved on meanwhile, so it took nothing", Next: cmp.Or(p.moved, "git fetch origin "+p.branch+" && git merge origin/"+p.branch+", then "+p.again), Log: nonBlank(pushed.log)}
			}
			return "", &Fail{Msg: fmt.Sprintf("push failed after %s — the git and hook output is above", plural(tries, "try")), Next: next, Log: nonBlank(pushed.log)}
		}
		if tries > 1 {
			return fmt.Sprintf("origin/%s, on try %d of %d", p.branch, tries, pushTries), nil
		}
		return "origin/" + p.branch, nil
	}); err != nil {
		return nil, err
	}
	var remote string
	if err := r.Step("verify", "reading the remote back", func() (string, error) {
		var err error
		if remote, err = remoteBranch(p.from, p.branch); err != nil {
			return "", err
		}
		if !holds(remote) {
			return "", &Fail{Msg: fmt.Sprintf("remote is %s, HEAD is %s", cmp.Or(remote, "empty"), p.sha), Next: p.again}
		}
		return "the remote holds " + short(remote), nil
	}); err != nil {
		return nil, err
	}
	pushed := ordered{{"branch", p.branch}, {"from", p.from}, {"remote", remote}, {"sha", p.sha}}
	if !p.waits {
		return pushed, nil
	}
	if err := r.Step(p.ciStep, "waiting for github", func() (string, error) {
		said, answered, err := waitForCI(p.from, p.branch, p.sha, p.again)
		if none, isNone := errors.AsType[noCIRun](err); isNone && p.goodWithoutRun {
			pushed = append(pushed, kv{"ci", ordered{{"conclusion", "none"}, {"said", none.Msg}}})
			return none.Msg, nil
		}
		if err != nil {
			return "", err
		}
		cleared := clearOwed(p.from, answered.HeadSha)
		pushed = append(pushed, kv{"ci", ordered{{"cleared", cleared}, {"conclusion", answered.Conclusion}, {"head", answered.HeadSha}, {"url", answered.URL}}})
		return said, nil
	}); err != nil {
		return pushed, err
	}
	return pushed, nil
}

// checkoutGates runs the pre-push gates that read the live checkout, each under that checkout's turn, before the push takes the gate turn:
// waiting for a checkout with the gate turn held would deadlock with a commit there that waits for the gate turn to run its go suite.
// the push's own hook then skips them; a plain git push holds no turn and runs them itself
func checkoutGates(from, fix, again string) (func(), error) {
	gates, err := readHookGates(from, "pre-push")
	if err != nil {
		return nil, err
	}
	const exclude = "LEFTHOOK_EXCLUDE"
	before, had := os.LookupEnv(exclude)
	passed := strings.FieldsFunc(before, func(r rune) bool { return r == ',' })
	for _, g := range gates {
		if !strings.HasPrefix(g.run, gateQueueScript+" --checkout ") || slices.Contains(passed, g.name) {
			continue
		}
		if got, _ := run(from, nil, "", "sh", "-c", g.run); !got.ok {
			return nil, &Fail{Msg: g.name + " refused the push, nothing was sent — its output is above", Next: cmp.Or(fix, "fix what "+g.name+" names, then "+again), Log: nonBlank(got.log)}
		}
		passed = append(passed, g.name)
	}
	_ = os.Setenv(exclude, strings.Join(passed, ","))
	return func() {
		if had {
			_ = os.Setenv(exclude, before)
		} else {
			_ = os.Unsetenv(exclude)
		}
	}, nil
}

func pushRetrying(from string, args ...string) (result, int) {
	var pushed result
	tries := 1
	for ; ; tries++ {
		pushed, _ = gitIn(from, append([]string{"push", "-q", "origin"}, args...)...)
		if pushed.ok || tries == pushTries || !serverError.MatchString(pushed.log) {
			return pushed, tries
		}
		time.Sleep(time.Duration(tries) * pushPause)
	}
}

// frame's pre-push mirror gate reads ~ symlinks that point at the main checkout, so a
// frame worktree's own push always fails; the main checkout pushes the same sha (shared objects)
func pushHome() (string, string, error) {
	tree, err := top()
	if err != nil {
		return "", "", err
	}
	common, linked, err := worktreeOf(tree)
	if err != nil {
		return "", "", err
	}
	if !linked {
		return tree, "main checkout", nil
	}
	frameCommon, _ := gitIn(sourceDir(), "rev-parse", "--path-format=absolute", "--git-common-dir")
	if frameCommon.out != common {
		return tree, "worktree", nil
	}
	return filepath.Dir(common), "frame worktree: the mirror gate passes only in the main checkout", nil
}
