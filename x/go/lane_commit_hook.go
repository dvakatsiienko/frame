package main

import (
	"cmp"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

var committedAs = regexp.MustCompile(`(?m)^\[[^\]\n]* ([0-9a-f]{4,40})\] `)

// madeCommit is the commit git says it made: HEAD may be a peer's a moment later
func madeCommit(said string) (string, error) {
	if made := committedAs.FindAllStringSubmatch(said, -1); len(made) > 0 {
		return mustGit("rev-parse", "rev-parse", made[len(made)-1][1]+"^{commit}")
	}
	return head()
}

// stagedFiles names each file staged under the paths, as a pathspec that reads as that name alone
func stagedFiles(tree string, paths []string) ([]string, error) {
	listed, err := gitBytes(tree, append([]string{"diff", "--cached", "--name-only", "--no-renames", "-z", "--"}, gitSpecs(tree, paths...)...)...)
	if err != nil {
		return nil, &Fail{Msg: "git could not list what is staged: " + err.Error(), Next: "git status"}
	}
	var files []string
	for file := range strings.SplitSeq(string(listed), "\x00") {
		if file != "" {
			files = append(files, ":(top,literal)"+file)
		}
	}
	return files, nil
}

// the ci jobs, the hooks and the commit, once more on a red of timeouts alone; stopped is what ended it, ci or the hooks
func commitHooked(r *Run, tree, branch, message string, retry commitRetry, paths []string, bump *heldBump) (sha string, waited time.Duration, stopped error) {
	// a folder or a glob takes the files staged now, never one a peer edits under it while the gates run
	files, err := stagedFiles(tree, paths)
	if err != nil {
		return "", 0, err
	}
	// one copy for the ci jobs and the hook; a merge's hook reads the real index, so its copy is the hook's own
	var indexEnv []string
	if exists(filepath.Join(tree, gateCopyRun)) && !midMerge("") {
		if env, done, err := pathsIndex(tree, paths); err == nil {
			defer done()
			defer holdGateCopy(tree, env)()
			indexEnv = env
		}
	}
	if branch == "main" {
		stopped = r.Step("ci", "the ci jobs for the touched paths", func() (string, error) {
			return runCI(tree, paths, indexEnv)
		})
	} else {
		r.skip("ci")
	}
	if stopped != nil {
		return "", 0, stopped
	}
	stopped = r.Step("commit", "hooks, then the commit", func() (string, error) {
		commitArgs, listed := []string{"commit", "-F", message}, ""
		merging := midMerge("")
		if err := refuseStandingOnMain(tree, branch); err != nil {
			return "", err
		}
		if !merging {
			// `git commit --` with no path after it takes the whole index, a peer's staged file too
			if len(files) == 0 {
				return "", nothingStaged(paths, retry)
			}
			commitArgs = append(commitArgs, "--pathspec-from-file=-", "--pathspec-file-nul")
			listed = strings.Join(files, "\x00")
		}
		// lefthook skips the gates this names, so a caller's own value never reaches the commit
		_ = os.Unsetenv("LEFTHOOK_EXCLUDE")
		// a peer may take one of the files while the gates run or the lock is held; git reads them as its commit starts
		commitFree := func() (result, time.Duration, error) {
			took, err := waitIndexLock()
			if err == nil {
				err = cmp.Or(refuseSwitched(branch, retry.verb+retry.rest()), refuseHeld(tree, paths, retry))
			}
			if err != nil {
				return result{}, took, err
			}
			committed, again, err := lockedGitFed(listed, &bump.gitRuns, bump.commitMade, commitArgs...)
			return committed, took + again, err
		}
		committed, took, err := commitFree()
		waited = took
		if err != nil {
			return "", err
		}
		retried := ""
		if !committed.ok && timeoutOnly(committed.log) {
			retried = ", retried a timeout-only red"
			var again time.Duration
			committed, again, err = commitFree()
			took += again
			waited += again
			if err != nil {
				return "", err
			}
		}
		if !committed.ok {
			refused := hookFail(committed.log, retry.verb+retry.rest())
			said := messageReds(tree, message, committed.log)
			refused.Log = append(refused.Log, said...)
			if reds, _ := redChecks(committed.log); len(said) == 0 && owesModTestsAlone(reds) {
				if merging {
					paths = slices.Concat(paths, mergedModFiles(tree))
				}
				return "", owedModTests{refused, tree, paths, retry.verb + retry.rest()}
			}
			return "", refused
		}
		sha, err = madeCommit(committed.out)
		return withWait(took, short(sha)+"  "+firstLine(message)+retried), err
	})
	return sha, waited, stopped
}
