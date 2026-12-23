package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// a build's folder anybody may name so and write into by hand; a tool's own (.next, .turbo) is not one
var namedByAnybody = regexp.MustCompile(`(^|/)(out|build|dist|coverage|\.generated)/$`)

var fileName = regexp.MustCompile(`[\w.@$~+-]+`)

// a file past this names nothing: a page or a script is smaller, an archive in build/ is not read into memory
const namesRead = 16 << 20

// which files of a build's folder its build made: main's own folder has the path, or a file so known names it, as an index.html
// names its script and that script its chunks. any other can't be told from a hand's, whatever it is called
func madeByBuild(tree, main string, files []string) func(file string) bool {
	made, unknown := map[string]bool{}, map[string][]string{}
	var unread []string
	take := func(file string) {
		made[file] = true
		unread = append(unread, file)
	}
	for _, file := range files {
		if isMainsOwnPath(tree, main, file) {
			take(file)
		} else {
			unknown[filepath.Base(file)] = append(unknown[filepath.Base(file)], file)
		}
	}
	for len(unread) > 0 && len(unknown) > 0 {
		at := filepath.Join(tree, unread[0])
		unread = unread[1:]
		if info, err := os.Lstat(at); err != nil || !info.Mode().IsRegular() || info.Size() > namesRead {
			continue
		}
		body, err := os.ReadFile(at)
		if err != nil {
			continue
		}
		for _, name := range fileName.FindAll(body, -1) {
			for _, file := range unknown[string(name)] {
				take(file)
			}
			delete(unknown, string(name))
		}
	}
	return func(file string) bool { return made[file] }
}

// main's link into this tree would let the file vouch for itself
func isMainsOwnPath(tree, main, file string) bool {
	theirs := filepath.Join(main, file)
	info, err := os.Lstat(theirs)
	return err == nil && !info.IsDir() && !strings.HasPrefix(resolved(theirs), resolved(tree)+string(filepath.Separator))
}
