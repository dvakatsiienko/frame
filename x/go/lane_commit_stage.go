package main

import (
	"cmp"
	"fmt"
	"strings"
	"time"
)

func peerHoldsStep(r *Run, tree string, paths []string, retry commitRetry) error {
	return r.Step("holds", "the paths another session holds", func() (string, error) {
		return "none held by another session", refuseHeld(tree, paths, retry)
	})
}

func refuseHeld(tree string, paths []string, retry commitRetry) error {
	held, err := heldByOthers(tree, paths)
	if err != nil {
		return err
	}
	if len(held) == 0 {
		return nil
	}
	// heldByOthers reads root-form paths; the retry reruns from this cwd, so it names them as typed
	for i := range held {
		held[i].named = cmp.Or(retry.typedAs[held[i].named], held[i].named)
	}
	return heldFail(held, retry)
}

// the named paths formatted, a mod among them validated, then staged
func stageCommit(r *Run, tree string, retry commitRetry, present, paths []string) (waited time.Duration, err error) {
	if err := r.Step("format", "oxc-polish on the named paths", func() (string, error) {
		return format(tree, onDisk(present)), nil
	}); err != nil {
		return 0, err
	}
	if err := r.Step("mods", "claude plugin validate", func() (string, error) {
		return validateMods(tree, present)
	}); err != nil {
		return 0, err
	}
	err = r.Step("stage", "git add", func() (string, error) {
		if len(present) > 0 {
			added, took, err := lockedGit(append([]string{"add", "-A", "--"}, gitSpecs(tree, present...)...)...)
			waited = took
			if err != nil {
				return "", err
			}
			if !added.ok {
				return "", &Fail{Msg: "git add failed: " + added.log, Next: "git status"}
			}
		}
		if !midMerge("") && ok(git(append([]string{"diff", "--cached", "--quiet", "--"}, gitSpecs(tree, paths...)...)...)) {
			return "", nothingStaged(paths, retry)
		}
		return withWait(waited, fmt.Sprintf("%s: %s", plural(len(present), "path"), strings.Join(present, ", "))), nil
	})
	return waited, err
}

func nothingStaged(paths []string, retry commitRetry) *Fail {
	return &Fail{Refused: true, Msg: "nothing staged under " + strings.Join(paths, ", ") + " (repo-root paths) — empty diff, no commit",
		Next: retry.verb + retry.head + " -- <paths that changed>"}
}
