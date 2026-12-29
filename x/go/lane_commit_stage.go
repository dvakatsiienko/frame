package main

import (
	"cmp"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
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
func stageCommit(r *Run, tree string, retry commitRetry, note *indexNote, present, paths []string) (waited time.Duration, err error) {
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
			// a peer's git may still write its own entries: the note is read once it is done
			held, err := waitIndexLock()
			if err != nil {
				return "", err
			}
			note.gitRuns.Lock()
			note.noteBefore()
			added, took, err := lockedGit(append([]string{"add", "-A", "--"}, gitSpecs(tree, present...)...)...)
			note.noteStaged()
			note.gitRuns.Unlock()
			waited = held + took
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

// indexNote holds the index entries under the paths right before this call's own `git add` and right after it
type indexNote struct {
	tree, head     string
	paths          []string
	before, staged map[string]string
	intended       []string
	// held from the first note to the second, so a cut finds both or none
	gitRuns sync.Locker
}

// each path's entry, a conflict's stages as one text
func (n *indexNote) entries() (map[string]string, error) {
	listed, err := gitBytes(n.tree, append([]string{"ls-files", "-s", "-z", "--"}, gitSpecs(n.tree, n.paths...)...)...)
	if err != nil {
		return nil, err
	}
	byPath := map[string]string{}
	for entry := range strings.SplitSeq(string(listed), "\x00") {
		if _, path, isEntry := strings.Cut(entry, "\t"); isEntry {
			byPath[path] += entry + "\x00"
		}
	}
	return byPath, nil
}

func (n *indexNote) noteBefore() {
	// a merge's commit may name no path, and none here would read as the whole index
	if len(n.paths) == 0 {
		return
	}
	before, err := n.entries()
	if err != nil {
		return
	}
	n.before = before
	n.head, _ = head()
	for _, entry := range before {
		if strings.Contains(entry, emptyBlob) {
			n.intended = intentsToAdd(n.tree, n.paths, before)
			return
		}
	}
}

func (n *indexNote) noteStaged() {
	if n.before != nil {
		n.staged, _ = n.entries()
	}
}

// a `git add -N` entry reads as an empty file, its own file there or gone. to `git diff` it is no entry: a path HEAD lacks shows as
// nothing, where the plumbing calls it added, and a path of HEAD's shows as deleted, though it has an entry
func intentsToAdd(tree string, paths []string, entries map[string]string) []string {
	changed := func(filter string, args ...string) []string {
		listed, _ := gitBytes(tree, slices.Concat(args, []string{"--cached", "--no-renames", "--diff-filter=" + filter, "--name-only", "-z", "HEAD", "--"}, gitSpecs(tree, paths...))...)
		return strings.FieldsFunc(string(listed), func(r rune) bool { return r == 0 })
	}
	staged := changed("A", "diff")
	fresh := slices.DeleteFunc(changed("A", "diff-index"), func(path string) bool { return slices.Contains(staged, path) })
	return slices.Concat(fresh, slices.DeleteFunc(changed("D", "diff"), func(path string) bool { return entries[path] == "" }))
}

// a path goes back to its entry of before only while the index holds what this call staged there, so a peer's later staging, and a
// flag on an entry this call never moved, stay. a path a peer's commit moved in HEAD stays too: an older entry over it reads as a staged revert
func (n *indexNote) putBack() {
	if n.staged == nil {
		return
	}
	if _, err := waitIndexLock(); err != nil {
		return
	}
	now, err := n.entries()
	if err != nil {
		return
	}
	moved := ""
	if at, _ := head(); at != n.head {
		listed, err := gitBytes(n.tree, append([]string{"diff", "--no-renames", "--name-only", "-z", n.head, at, "--"}, gitSpecs(n.tree, n.paths...)...)...)
		if err != nil {
			return
		}
		moved = "\x00" + string(listed)
	}
	var drops, adds strings.Builder
	var intended []string
	touched := maps.Clone(n.before)
	maps.Copy(touched, n.staged)
	for path := range touched {
		isIntent := slices.Contains(n.intended, path)
		if n.before[path] == n.staged[path] && !isIntent || now[path] != n.staged[path] || strings.Contains(moved, "\x00"+path+"\x00") {
			continue
		}
		drops.WriteString("0 " + strings.Repeat("0", 40) + "\t" + path + "\x00")
		if isIntent {
			intended = append(intended, path)
		} else {
			adds.WriteString(n.before[path])
		}
	}
	if drops.Len() == 0 {
		return
	}
	_, _ = run(n.tree, nil, drops.String()+adds.String(), "git", "update-index", "-z", "--index-info")
	for _, path := range intended {
		intendToAdd(n.tree, path)
	}
}

// git takes an intent to add from a file alone, so one whose file is gone is read from a stand-in tree
func intendToAdd(tree, path string) {
	add := []string{"add", "-f", "-N", "--", ":(literal)" + path}
	if exists(filepath.Join(tree, path)) {
		_, _ = gitIn(tree, add...)
		return
	}
	gitDir, err := gitIn(tree, "rev-parse", "--absolute-git-dir")
	if err != nil {
		return
	}
	standIn, err := os.MkdirTemp("", "x-intent-")
	if err != nil {
		return
	}
	defer os.RemoveAll(standIn)
	file := filepath.Join(standIn, path)
	if os.MkdirAll(filepath.Dir(file), 0o700) == nil && os.WriteFile(file, nil, 0o600) == nil {
		_, _ = run(tree, []string{"GIT_DIR=" + gitDir.out, "GIT_WORK_TREE=" + standIn}, "", "git", add...)
	}
}

func nothingStaged(paths []string, retry commitRetry) *Fail {
	return &Fail{Refused: true, Msg: "nothing staged under " + strings.Join(paths, ", ") + " (repo-root paths) — empty diff, no commit",
		Next: retry.verb + retry.head + " -- <paths that changed>"}
}
