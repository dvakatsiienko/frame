package main

import (
	"cmp"
	"fmt"
	"slices"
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

// git's name for a file of no bytes
const emptyBlob = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"

// the index entries under the paths as they stand; the func puts them back as they were, a conflict's stages too, and no other path's. once a
// peer's commit moved HEAD they stay: an older entry over a newer HEAD reads as a staged revert
func savedEntries(tree string, paths []string) (putBack func()) {
	// a merge's commit may name no path, and none here would read as the whole index
	if len(paths) == 0 {
		return func() {}
	}
	entries := func() (string, error) {
		listed, err := gitBytes(tree, append([]string{"ls-files", "-s", "-z", "--"}, gitSpecs(tree, paths...)...)...)
		return string(listed), err
	}
	before, err := entries()
	if err != nil {
		return func() {}
	}
	was, _ := head()
	// a `git add -N` entry reads as an empty file here, and put back as one it would be staged
	var intended []string
	if strings.Contains(before, emptyBlob) {
		if listed, err := gitBytes(tree, append([]string{"diff-files", "--diff-filter=A", "--name-only", "-z", "--"}, gitSpecs(tree, paths...)...)...); err == nil {
			intended = strings.FieldsFunc(string(listed), func(r rune) bool { return r == 0 })
		}
	}
	return func() {
		now, err := entries()
		if at, _ := head(); err != nil || now == before && intended == nil || at != was {
			return
		}
		var lines strings.Builder
		for entry := range strings.SplitSeq(now, "\x00") {
			if _, path, isEntry := strings.Cut(entry, "\t"); isEntry {
				lines.WriteString("0 " + strings.Repeat("0", 40) + "\t" + path + "\x00")
			}
		}
		for entry := range strings.SplitSeq(before, "\x00") {
			if _, path, isEntry := strings.Cut(entry, "\t"); isEntry && !slices.Contains(intended, path) {
				lines.WriteString(entry + "\x00")
			}
		}
		if _, err := waitIndexLock(); err != nil {
			return
		}
		_, _ = run(tree, nil, lines.String(), "git", "update-index", "-z", "--index-info")
		for _, path := range intended {
			_, _ = gitIn(tree, "add", "-f", "-N", "--", ":(literal)"+path)
		}
	}
}

func nothingStaged(paths []string, retry commitRetry) *Fail {
	return &Fail{Refused: true, Msg: "nothing staged under " + strings.Join(paths, ", ") + " (repo-root paths) — empty diff, no commit",
		Next: retry.verb + retry.head + " -- <paths that changed>"}
}
