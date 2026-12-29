package main

import (
	"cmp"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// a path resolves from the cwd, as git resolves a pathspec; every later step reads the root form, and a retry hint keeps
// the form the caller typed, since it reruns from the same cwd
func commitPaths(tree string, call commitCall) ([]string, error) {
	prefix := ""
	if call.repo != "" {
		// a worktree nested in the repo is another tree: a path typed there reads from the repo's root
		if own, _ := gitIn(call.startCwd, "rev-parse", "--show-toplevel"); own.out == tree {
			prefix = prefixInside(tree, call.startCwd)
		}
	} else if shown, _ := git("rev-parse", "--show-prefix"); shown.ok {
		prefix = shown.out
	}
	return rootPaths(tree, prefix, commitRetryLines(call))
}

// prefixInside is where cwd sits under tree, ending in a slash, "" at the root or outside it: with --repo the run enters that
// repo's root, so the caller's own cwd says whether a typed path reads from a subfolder of it
func prefixInside(tree, cwd string) string {
	realTree, errTree := filepath.EvalSymlinks(tree)
	realCwd, errCwd := filepath.EvalSymlinks(cwd)
	if errTree != nil || errCwd != nil {
		return ""
	}
	rel, err := filepath.Rel(realTree, realCwd)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, "../") {
		return ""
	}
	return filepath.ToSlash(rel) + "/"
}

// rootPaths turns each path the caller typed from a subfolder (prefix, ending in a slash) into its repo-root form, as git
// resolves a pathspec from the cwd. when the cwd reading carries no change and the root reading does, the call is refused
// naming both: the caller wrote a root path from a subfolder, and neither reading is picked silently
func rootPaths(tree, prefix string, retry commitRetry) ([]string, error) {
	changed := func(path string) bool {
		status, _ := gitIn(tree, "status", "--porcelain", "--untracked-files=all", "--", gitSpecs(tree, path)[0])
		return status.out != ""
	}
	out := make([]string, len(retry.typed))
	for i, typed := range retry.typed {
		if rest, fromTop := strings.CutPrefix(typed, ":/"); fromTop {
			out[i] = pathspecOf(strings.TrimPrefix(filepath.Clean("/"+rest), "/"))
			continue
		}
		if typed == "" || strings.HasPrefix(typed, ":") {
			return nil, usageFail(fmt.Sprintf("%q is git's pathspec magic, which the checks before a commit do not read", typed), retry.verb+retry.head+" -- <plain paths, or :/<path from the repo root>>")
		}
		if filepath.IsAbs(typed) {
			out[i] = absoluteToRoot(tree, typed)
			continue
		}
		fromCwd, fromRoot := filepath.ToSlash(filepath.Join(prefix, typed)), filepath.ToSlash(filepath.Clean(typed))
		if fromRoot != fromCwd && !changed(fromCwd) && changed(fromRoot) {
			return nil, &Fail{Refused: true,
				Msg:  typed + " run from " + strings.TrimSuffix(prefix, "/") + "/ reads " + fromCwd + ", which has no change; " + fromRoot + " from the repo root does. a path resolves from the cwd, like git; :/ names one from the root",
				Next: retry.with(typed, ":/"+fromRoot)}
		}
		out[i] = pathspecOf(fromCwd)
	}
	return out, nil
}

// a name that opens with a colon is magic to git unless a folder leads it
func pathspecOf(path string) string {
	switch {
	case path == "":
		return "."
	case strings.HasPrefix(path, ":"):
		return "./" + path
	}
	return path
}

const globSigns = `*?[\\`

// gitSpecs is how the named paths go to git: a name that stands is that file or folder alone, though it holds a glob's signs (next's
// app/[id]), or it would take a peer's app/i along. a folder that stands is read as named too, so app/[id]/*.tsx takes that folder's
// files; any other name with the signs stays a glob
func gitSpecs(tree string, paths ...string) []string {
	specs := make([]string, len(paths))
	for i, path := range paths {
		switch plain := plainPartOf(tree, path); {
		case !strings.ContainsAny(plain, globSigns):
			specs[i] = path
		case plain == path:
			specs[i] = ":(literal)" + path
		default:
			specs[i] = globEscaper.Replace(plain) + path[len(plain):]
		}
	}
	return specs
}

var globEscaper = strings.NewReplacer(`\`, `\\`, `*`, `\*`, `?`, `\?`, `[`, `\[`)

// plainPartOf is as much of the path as names a file or a folder: all before the first part with a glob's signs that stands nowhere
func plainPartOf(tree, path string) string {
	end := 0
	for part := range strings.SplitAfterSeq(path, "/") {
		next := end + len(part)
		if strings.ContainsAny(part, globSigns) && !isStanding(tree, strings.TrimSuffix(path[:next], "/")) {
			return path[:end]
		}
		end = next
	}
	return path
}

// isStanding says the name is on the disk, in the index or in HEAD, or was once in HEAD's history: a delete another commit already took
// leaves it nowhere else. what stood once in a call stands to its end: a stage of a file added and gone from the disk leaves no trace
func isStanding(tree, name string) bool {
	root := tree
	if root == "" {
		root, _ = os.Getwd()
	}
	key, literal := [2]string{resolved(root), name}, ":(literal)"+name
	stood, isAsked := plainNames.Load(key)
	if isAsked && stood.(bool) {
		return true
	}
	isFound := isOnDisk(filepath.Join(tree, name)) || ok(gitIn(tree, "ls-files", "--error-unmatch", "--", literal)) || ok(gitIn(tree, "cat-file", "-e", "HEAD:"+name))
	if !isFound && !isAsked {
		logged, _ := gitIn(tree, "log", "-1", "--full-history", "--format=%h", "--", literal)
		isFound = logged.ok && logged.out != ""
	}
	plainNames.Store(key, isFound)
	return isFound
}

// by tree and name; false once the history was asked in vain, the slow part of the question
var plainNames sync.Map

// a link that leads nowhere is on the disk too
func isOnDisk(path string) bool { _, err := os.Lstat(path); return err == nil }

// absoluteToRoot reads the folder's real path, never the file's: a deleted file has none, and a named symlink stays the link. a
// path outside the tree stays as typed, for git to refuse in its own words
func absoluteToRoot(tree, typed string) string {
	realTree, err := filepath.EvalSymlinks(tree)
	if err != nil {
		return typed
	}
	path := filepath.Clean(typed)
	if real, err := filepath.EvalSymlinks(path); err == nil && real == realTree {
		return "."
	}
	rel, err := filepath.Rel(realTree, realPathOf(filepath.Dir(path))+"/"+filepath.Base(path))
	if err != nil || rel == ".." || strings.HasPrefix(rel, "../") {
		return typed
	}
	return pathspecOf(filepath.ToSlash(rel))
}

// a path gone from both the tree and the index (the old side of a mv) kills `add`,
// so stage only what exists and let the index carry the removal
func sortCommitPaths(call commitCall, retry commitRetry, paths []string) (present, named []string, err error) {
	for _, path := range paths {
		named = append(named, path)
		spec := gitSpecs("", path)[0]
		if isOnDisk(path) || ok(git("ls-files", "--error-unmatch", "--", spec)) {
			present = append(present, path)
		} else if logged, _ := git("log", "-1", "--format=%h", "--", spec); !ok(git("cat-file", "-e", "HEAD:"+path)) && logged.out != "" && ok(git("diff", "--cached", "--quiet", "--", spec)) {
			// a racing commit (the pocket hook's) already landed this delete: nothing is left to commit for it. HEAD can't be
			// asked for a glob, so a delete staged under one is read off the index
			named = named[:len(named)-1]
		} else if typed := cmp.Or(retry.typedAs[path], path); len(strings.Fields(typed)) > 1 && !ok(git("cat-file", "-e", "HEAD:"+path)) && !isStagedUnder(spec) {
			// zsh hands a quoted "$paths" over as one argument; «nothing staged» hid that (2026-10-18)
			return nil, nil, usageFail(fmt.Sprintf("%q names no file: the path list arrived as one word", path),
				retry.with(typed, strings.Fields(typed)...))
		} else if call.dry {
			// a dry run's index holds HEAD, so a path it cannot find matches nothing a real commit could take
			return nil, nil, &Fail{Refused: true, Msg: "pathspec " + path + " matches no file: a real commit refuses it", Next: "x lane commit --dry " + quote(call.msgFile) + " -- <paths that exist>"}
		}
	}
	// with no path after it git reads the whole index, a peer's staged file too; a merge is concluded with no path on purpose
	if len(named) == 0 && !midMerge("") {
		return nil, nil, &Fail{Refused: true, Msg: "every named path is already gone from HEAD and the disk (" + strings.Join(paths, ", ") + "): another commit took the delete, nothing is left to commit",
			Next: "git log -1 -- " + quote(paths[0])}
	}
	return present, named, nil
}

// a glob over files already gone by git rm names them in the index alone
func isStagedUnder(spec string) bool {
	staged, _ := git("diff", "--cached", "--name-only", "--", spec)
	return staged.out != ""
}

func onDisk(paths []string) []string {
	var found []string
	for _, path := range paths {
		if exists(path) {
			found = append(found, path)
		}
	}
	return found
}
