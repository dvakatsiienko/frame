package main

import (
	"encoding/json"
	"path"
	"regexp"
	"slices"
	"strings"
)

// a repo's own list of what its apps make again at a run, at its root
const remadeFile = "worktree-remade-files.json"

type remadeRow struct {
	Path   string `json:"path"`   // from the repo's root, a folder ending in /; a leading **/ means at any depth
	Remake string `json:"remake"` // the command that makes it again
}

// the list as origin/main holds it, never the tree's copy: a tree can't vouch for itself. a repo with none lists nothing;
// one that does not parse lists nothing either, and says so, so its paths hold the tree
func remadeRows(main string) (rows []remadeRow, unread string) {
	if named, _ := gitIn(main, "ls-tree", "--name-only", "origin/main", "--", remadeFile); named.ok && named.out == "" {
		return nil, ""
	}
	raw, _ := gitIn(main, "show", "origin/main:"+remadeFile)
	if !raw.ok || json.Unmarshal([]byte(raw.out), &rows) != nil {
		return nil, remadeFile + " did not read on origin/main"
	}
	for _, row := range rows {
		bare := strings.TrimPrefix(strings.TrimSuffix(row.Path, "/"), "**/")
		if row.Remake == "" || bare == "" || bare == "." || path.IsAbs(bare) || path.Clean(bare) != bare || strings.HasPrefix(bare, "..") || strings.Contains(bare, "*") {
			return nil, remadeFile + " on origin/main holds a row that names no path or no remake: " + row.Path
		}
	}
	return rows, ""
}

func isRemade(rows []remadeRow, file string) bool {
	return slices.ContainsFunc(rows, func(row remadeRow) bool {
		isFolder := strings.HasSuffix(row.Path, "/")
		if deep, isAnyDepth := strings.CutPrefix(row.Path, "**/"); isAnyDepth {
			return strings.HasSuffix("/"+file, "/"+deep) || isFolder && strings.Contains("/"+file, "/"+deep)
		}
		return file == row.Path || isFolder && strings.HasPrefix(file, row.Path)
	})
}

// a log or a cache by its name: nobody's work, yet it goes to the Trash before its tree does
var logOrCache = regexp.MustCompile(`\.log$|(^|/)(cache|\.cache|\.[^/]+_cache)/`)
