package main

import (
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// a folder git lists whole is read file by file; past this many files it is named by its folder and a count
const filesNamed = 3

// what a tree's ignored paths come to: held keeps the tree, each named with its cause; trashed goes to the Trash before the
// tree does, a file on the repo's list or a log or a cache by its name. the rest an install, a build or a seed makes again
type ignoredRead struct {
	held, trashed []string
	// trashed as a line says it: a folder of many files by its name and their count
	trashedSaid []string
}

func readIgnored(tree, main string, listed []string) (read ignoredRead) {
	if !slices.ContainsFunc(listed, func(path string) bool { return !disposable.MatchString(path) }) {
		return read
	}
	rows, unread := remadeRows(main)
	for _, path := range listed {
		if disposable.MatchString(path) {
			continue
		}
		files, err := filesUnder(tree, path)
		if err != nil {
			read.held = append(read.held, path+" (did not read)")
			continue
		}
		var held, trashed []string
		for _, file := range files {
			if disposable.MatchString(file) {
				continue
			}
			why, isSeed := seedCopy(tree, main, file)
			switch {
			case isSeed:
			case isRemade(rows, file), why == "" && logOrCache.MatchString(file):
				trashed = append(trashed, file)
			default:
				held = append(held, file+why)
			}
		}
		read.trashed = append(read.trashed, trashed...)
		read.trashedSaid = append(read.trashedSaid, byFolder(path, trashed)...)
		read.held = append(read.held, byFolder(path, held)...)
	}
	if len(read.held) > 0 && unread != "" {
		read.held = append(read.held, "("+unread+")")
	}
	return read
}

func byFolder(path string, files []string) []string {
	if len(files) > filesNamed {
		return []string{fmt.Sprintf("%s (%d files)", path, len(files))}
	}
	return files
}

// a path as git lists it, a folder ending in / walked to its files; a link is a file, never followed
func filesUnder(tree, path string) ([]string, error) {
	if !strings.HasSuffix(path, "/") {
		return []string{path}, nil
	}
	var files []string
	err := filepath.WalkDir(filepath.Join(tree, path), func(at string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !entry.IsDir() {
			rel, err := filepath.Rel(tree, at)
			files = append(files, rel)
			return err
		}
		return nil
	})
	return files, err
}

// a seed copies the main checkout's file, or an env file with its values blanked, so the main keeps all it holds; why is
// what an env file holds of its own, by key or line, never a value
func seedCopy(tree, main, file string) (why string, isSeed bool) {
	at := filepath.Join(tree, file)
	// a pipe or a socket would hang the read
	if info, err := os.Stat(at); err != nil || !info.Mode().IsRegular() {
		return "", false
	}
	ours, err := os.ReadFile(at)
	if err != nil {
		return "", false
	}
	theirs, err := os.ReadFile(filepath.Join(main, file))
	if err == nil && string(ours) == string(theirs) {
		return "", true
	}
	if !strings.HasPrefix(filepath.Base(file), ".env") {
		return "", false
	}
	if own := ownEnv(string(ours), string(theirs)); own != "" {
		return " (" + own + ")", false
	}
	return "", true
}

// a pad at a base64 line's end is no assignment: a value starting with = is not read as one, so no secret prints as a key
var envLine = regexp.MustCompile(`^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^=\s].*)?$`)

// the first thing an env file holds that main's lacks, "" when every value is empty or main's own
func ownEnv(ours, theirs string) string {
	known := strings.Split(strings.ReplaceAll(theirs, "\r\n", "\n"), "\n")
	inKey, quote := "", ""
	for i, line := range strings.Split(strings.ReplaceAll(ours, "\r\n", "\n"), "\n") {
		found := envLine.FindStringSubmatch(line)
		if inKey != "" {
			found = nil
		}
		isKnown := strings.TrimSpace(line) == "" || slices.Contains(known, line)
		switch {
		case isKnown:
		case inKey != "":
			return inKey + " is not the main checkout's"
		case found == nil:
			return fmt.Sprintf("line %d is not in the main checkout's", i+1)
		case strings.Trim(found[2], `"' `) != "":
			return found[1] + " is not the main checkout's"
		}
		// a quoted value may run over lines: each belongs to its key until the quote closes
		if found != nil {
			if value := found[2]; value != "" && strings.ContainsAny(value[:1], "\"'`") && !strings.Contains(value[1:], value[:1]) {
				inKey, quote = found[1], value[:1]
			}
		} else if inKey != "" && strings.Contains(line, quote) {
			inKey = ""
		}
	}
	return ""
}

// a copy of each file goes to the Trash in one folder named for the tree, so the tree itself is untouched when the Trash refuses
func trashCopies(tree string, files []string) error {
	stage, err := os.MkdirTemp("", "x-decamp-*")
	if err != nil {
		return err
	}
	// x's own copies: what the Trash took is gone from here already
	defer os.RemoveAll(stage)
	folder := filepath.Join(stage, filepath.Base(tree))
	for _, file := range files {
		if err := copyLeft(filepath.Join(tree, file), filepath.Join(folder, file)); err != nil {
			return err
		}
	}
	// with no -s macos' trash exits 0 on a move it could not make
	if out, err := exec.Command("trash", "-s", folder).CombinedOutput(); err != nil || exists(folder) {
		return fmt.Errorf("the Trash did not take %s: %v %s", plural(len(files), "file"), err, strings.TrimSpace(string(out)))
	}
	return nil
}

// a link is copied as a link, whatever it points at; a pipe or a socket is refused, since a read of one hangs
func copyLeft(from, to string) error {
	info, err := os.Lstat(from)
	switch {
	case err != nil:
		return err
	case info.Mode().IsRegular():
		return copyFile(from, to)
	case info.Mode()&fs.ModeSymlink == 0:
		return errors.New(from + " is no plain file")
	}
	target, err := os.Readlink(from)
	return cmp.Or(err, os.MkdirAll(filepath.Dir(to), 0o755), os.Symlink(target, to))
}
