package main

import (
	"os"
	"path/filepath"
	"time"
)

// the ci jobs, the hooks and the commit, once more on a red of timeouts alone; stopped is what ended it, ci or the hooks
func commitHooked(r *Run, tree, branch, message string, retry commitRetry, typed, paths []string) (sha string, waited time.Duration, stopped error) {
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
		commitArgs := []string{"commit", "-F", message}
		merging := midMerge("")
		if err := refuseStandingOnMain(tree, branch); err != nil {
			return "", err
		}
		if !merging {
			commitArgs = append(append(commitArgs, "--"), paths...)
		}
		// lefthook skips the gates this names, so a caller's own value never reaches the commit
		_ = os.Unsetenv("LEFTHOOK_EXCLUDE")
		// a peer may take a file under a named folder while the gates run or the lock is held; git reads the paths as its commit starts
		commitFree := func() (result, time.Duration, error) {
			took, err := waitIndexLock()
			if err == nil {
				err = refuseHeld(tree, paths, typed, retry)
			}
			if err != nil {
				return result{}, took, err
			}
			committed, again, err := lockedGit(commitArgs...)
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
			refused.Log = append(refused.Log, messageReds(tree, message, committed.log)...)
			return "", refused
		}
		sha, err = head()
		return withWait(took, short(sha)+"  "+firstLine(message)+retried), err
	})
	return sha, waited, stopped
}
