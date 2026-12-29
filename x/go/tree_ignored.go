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
	"strings"
)

// a folder git lists whole is read file by file; past this many files it is named by its folder and a count
const filesNamed = 3

// inside a folder git ignores whole, a folder named out/ or build/ may hold anybody's work: only what no hand writes passes
var installed = regexp.MustCompile(`(^|/)(node_modules|__pycache__|\.pnpm-store|\.vercel/output)/|(^|/)\.DS_Store$`)

// an env file holds keys a hand typed, so a build's folder never hides one: dist/.env.local is read like any other
func isEnvFile(file string) bool {
	return strings.HasPrefix(filepath.Base(file), ".env") || strings.HasSuffix(file, ".env")
}

// what a tree's ignored paths come to: held keeps the tree, each named with its cause; trashed goes to the Trash before the
// tree does, a file on the repo's list or a log or a cache by its name. the rest an install, a build or a seed makes again
type ignoredRead struct {
	held, trashed []string
	// trashed as a line says it: a folder of many files by its name and their count
	trashedSaid []string
}

func readIgnored(tree, main string, listed []string) (read ignoredRead) {
	rows, unread := remadeRows(main)
	for _, path := range listed {
		isBuilt := disposable.MatchString(path) && !inScratch(path)
		files, err := filesUnder(tree, path)
		if err != nil {
			read.held = append(read.held, path+" (did not read)")
			continue
		}
		isMade := func(string) bool { return true }
		if isBuilt && namedByAnybody.MatchString(path) {
			isMade = madeByBuild(tree, main, files)
		}
		var held, trashed []string
		for _, file := range files {
			if inScratch(file) {
				held = append(held, file)
				continue
			}
			if installed.MatchString(file) {
				continue
			}
			if isBuilt && !isEnvFile(file) {
				switch info, err := os.Lstat(filepath.Join(tree, file)); {
				case isMade(file):
				case err == nil && !info.Mode().IsRegular() && info.Mode()&fs.ModeSymlink == 0:
					// the Trash takes no pipe or socket
					held = append(held, file)
				default:
					trashed = append(trashed, file)
				}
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

// a scratch folder at any depth holds plans and notes, whatever its files are called
func inScratch(path string) bool { return strings.Contains("/"+path, "/.scratch/") }

func byFolder(path string, files []string) []string {
	if len(files) > filesNamed {
		return []string{fmt.Sprintf("%s (%d files)", path, len(files))}
	}
	return files
}

// a path as git lists it, a folder ending in / walked to its files, an install's folder left unread; a link is a file, never
// followed
func filesUnder(tree, path string) ([]string, error) {
	if !strings.HasSuffix(path, "/") {
		return []string{path}, nil
	}
	var files []string
	err := filepath.WalkDir(filepath.Join(tree, path), func(at string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(tree, at)
		switch {
		case err != nil:
			return err
		case !entry.IsDir():
			files = append(files, rel)
		case installed.MatchString(rel+"/") && !inScratch(rel+"/"):
			return fs.SkipDir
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
	// main's link into this tree would let the file vouch for itself
	if strings.HasPrefix(resolved(filepath.Join(main, file)), resolved(tree)+string(filepath.Separator)) {
		return "", false
	}
	theirs, err := os.ReadFile(filepath.Join(main, file))
	if err == nil && string(ours) == string(theirs) {
		return "", true
	}
	if !isEnvFile(file) {
		return "", false
	}
	if own := ownEnv(string(ours), string(theirs)); own != "" {
		return " (" + own + ")", false
	}
	return "", true
}

// a pad at a base64 line's end is no assignment: a value starting with = is not read as one, and a blank key counts only when
// main has it or it is written as env keys are, so a secret's last line is neither lost nor printed as a key
var envLine = regexp.MustCompile(`^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([^=\s].*)?$`)

var upperKey = regexp.MustCompile(`^[A-Z0-9_]+$`)

// a key main lacks is known by its look: a long run of capitals and digits is a secret's own line
func isEnvName(key string) bool {
	return upperKey.MatchString(key) && (strings.Contains(key, "_") || len(key) < 16)
}

// the first thing an env file holds that main's lacks, "" when every value is empty or main's own
func ownEnv(ours, theirs string) string {
	known := map[string]bool{}
	keys := map[string]bool{}
	for _, row := range envRows(theirs, func(string) bool { return true }) {
		known[row.line], keys[row.key] = true, true
	}
	for i, row := range envRows(ours, func(key string) bool { return keys[key] || isEnvName(key) }) {
		isBlank := strings.TrimSpace(row.line) == "" || row.isStart && strings.Trim(row.value, `"' `) == ""
		switch {
		case isBlank || known[row.line]:
		case row.key != "":
			return row.key + " is not the main checkout's"
		default:
			return fmt.Sprintf("line %d is not in the main checkout's", i+1)
		}
	}
	return ""
}

// one line of an env file and the key it belongs to: a quoted value may run over lines, each its key's until the quote closes
type envRow struct {
	line, key, value string
	isStart          bool
}

func envRows(text string, isKey func(key string) bool) (rows []envRow) {
	key, quote := "", ""
	for line := range strings.SplitSeq(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		if key != "" {
			rows = append(rows, envRow{line: line, key: key})
			if strings.Contains(line, quote) {
				key = ""
			}
			continue
		}
		found := envLine.FindStringSubmatch(line)
		if found == nil || !isKey(found[1]) {
			rows = append(rows, envRow{line: line})
			continue
		}
		value := found[2]
		rows = append(rows, envRow{line: line, key: found[1], value: value, isStart: true})
		if value != "" && strings.ContainsAny(value[:1], "\"'`") && !strings.Contains(value[1:], value[:1]) {
			key, quote = found[1], value[:1]
		}
	}
	return rows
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

// each file's size and time, so one written to after its copy is seen
func stampsOf(tree string, files []string) string {
	var stamps strings.Builder
	for _, file := range files {
		if info, err := os.Lstat(filepath.Join(tree, file)); err == nil {
			fmt.Fprintln(&stamps, file, info.Size(), info.ModTime().UnixNano())
		}
	}
	return stamps.String()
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
