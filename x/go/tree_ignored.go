package main

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// a folder git lists whole is read file by file; past this many held files it is named by its folder and a count
const heldFilesNamed = 3

// each ignored path that holds the tree, named with its cause; the rest an install, a build or a seed makes again
func heldIgnored(tree, main string, listed []string) (held []string) {
	for _, path := range listed {
		if disposable.MatchString(path) {
			continue
		}
		files, err := filesUnder(tree, path)
		if err != nil {
			held = append(held, path+" (did not read)")
			continue
		}
		var own []string
		for _, file := range files {
			if disposable.MatchString(file) {
				continue
			}
			if why, isSeed := seedCopy(tree, main, file); !isSeed {
				own = append(own, file+why)
			}
		}
		if len(own) > heldFilesNamed {
			own = []string{fmt.Sprintf("%s (%d files)", path, len(own))}
		}
		held = append(held, own...)
	}
	return held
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
	ours, err := os.ReadFile(filepath.Join(tree, file))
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
