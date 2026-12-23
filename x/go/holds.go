package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/text/unicode/norm"
)

// x-mod-holds (the cc mod) holds a file from a session's first edit until it is committed; lane commit
// reads the holds and refuses a named path another live session holds, so a coordinator's commit never
// sweeps a codie's hunk (clio took a live codie's package.json, 2026-10-06). the mod writes each session's
// holder and holds to its own file on the shelf, `holds/<sid>.json`, the one door x reads. the release
// checks are the mod's own: an idle holder, a dead pid, a landed hold that is clean in git. a torn file
// holds nothing, so it never blocks

const holdsIdle = 30 * time.Minute

type modHold struct {
	At     int64  `json:"at"`
	File   string `json:"file"`
	Landed bool   `json:"landed"`
}

type modHolder struct {
	Pid       int    `json:"pid"`
	Start     string `json:"start"`
	IdleSince *int64 `json:"idleSince"`
}

// one session's holds file, as the mod writes it
type holdsFile struct {
	Holder *modHolder `json:"holder"`
	Holds  []modHold  `json:"holds"`
}

// named is the path the caller passed, file the held file under it (the same path unless named is a dir)
type heldPath struct {
	named, file, session, doing string
	since                       time.Duration
}

// the holds dir: X_HOLDS in a test, none under X_TEST without it, the shelf's otherwise
func holdsDir() string {
	if dir := os.Getenv("X_HOLDS"); dir != "" {
		return dir
	}
	if os.Getenv("X_TEST") != "" {
		return ""
	}
	userHome, _ := os.UserHomeDir()
	return filepath.Join(userHome, ".claude", "shelf", "holds")
}

// heldByOthers also asks git which changed files a glob takes, or an absolute path it could not place in the tree. a real name
// with brackets is both: git takes it as the name and as the glob
func heldByOthers(tree string, paths []string) ([]heldPath, error) {
	held, err := heldBy(tree, paths, false)
	if err != nil {
		return nil, err
	}
	for _, path := range paths {
		if !filepath.IsAbs(path) && !strings.ContainsAny(path, `*?[\`) {
			continue
		}
		listed, err := gitBytes(tree, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all", "--", path)
		if err != nil {
			return nil, &Fail{Refused: true, Msg: "git could not list the files " + path + " names, so whether a session holds one is not known: " + err.Error(), Next: "git status -- " + quote(path)}
		}
		var files []string
		for entry := range strings.SplitSeq(string(listed), "\x00") {
			if len(entry) > 3 && entry[3:] != path {
				files = append(files, entry[3:])
			}
		}
		under, err := heldBy(tree, files, false)
		if err != nil {
			return nil, err
		}
		for _, h := range under {
			h.named = path
			held = append(held, h)
		}
	}
	return held, nil
}

// heldBy lists the live holds on the paths that belong to this session (mine) or to any other
func heldBy(tree string, paths []string, mine bool) ([]heldPath, error) {
	dir := holdsDir()
	if dir == "" {
		return nil, nil
	}
	sessions, err := readHoldsFiles(dir)
	if err != nil {
		return nil, &Fail{Refused: true, Msg: "the holds of the other sessions do not read, so whether one holds a file is not known: " + err.Error(), Next: "ls -la " + quote(dir)}
	}
	self, now := os.Getenv("CLAUDE_CODE_SESSION_ID"), time.Now()
	var held []heldPath
	for _, path := range paths {
		key := heldKey(filepath.Join(tree, path))
		for session, f := range sessions {
			if (session == self) != mine {
				continue
			}
			for _, hold := range f.Holds {
				file := foldName(hold.File)
				// a named dir takes every held file under it
				if file != key && !strings.HasPrefix(file, key+"/") {
					continue
				}
				if holdReleased(f.Holder, hold, now) {
					continue
				}
				rel, err := filepath.Rel(tree, hold.File)
				if err != nil {
					rel = hold.File
				}
				held = append(held, heldPath{path, rel, session, holderDoing(f.Holder, now), now.Sub(time.UnixMilli(hold.At))})
			}
		}
	}
	return held, nil
}

// every `<sid>.json` in the holds dir, by session id; one that does not parse holds nothing, one gone since the listing
// neither; a dir or a file that does not open is an error
func readHoldsFiles(dir string) (map[string]holdsFile, error) {
	sessions := map[string]holdsFile{}
	entries, err := os.ReadDir(dir)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	for _, entry := range entries {
		session, ok := strings.CutSuffix(entry.Name(), ".json")
		if !ok || entry.IsDir() || strings.HasPrefix(session, ".") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		var f holdsFile
		if json.Unmarshal(raw, &f) != nil {
			f = holdsFile{}
		}
		sessions[session] = f
	}
	return sessions, nil
}

// the mod keys a hold by the real path, lowercased (apfs is case-insensitive); a new file by its nearest real dir
func heldKey(path string) string { return foldName(realPathOf(path)) }

// apfs takes a name in any case, and an accent as one letter or as two
func foldName(name string) string { return strings.ToLower(norm.NFC.String(name)) }

// a path's real path; one not on disk is read by its nearest folder that is
func realPathOf(path string) string {
	for dir := path; dir != "/" && dir != "."; dir = filepath.Dir(dir) {
		if real, err := filepath.EvalSymlinks(dir); err == nil {
			return real + path[len(dir):]
		}
	}
	return path
}

// the holds mod says the same in its refusal (`x-mod-holds/hooks/release.ts` refusal)
func holderDoing(holder *modHolder, now time.Time) string {
	if holder == nil || holder.IdleSince == nil {
		return "working now"
	}
	return fmt.Sprintf("idle %d min", int(math.Round(now.Sub(time.UnixMilli(*holder.IdleSince)).Minutes())))
}

func holdReleased(holder *modHolder, hold modHold, now time.Time) bool {
	if holder == nil {
		return true
	}
	if holder.IdleSince != nil && now.Sub(time.UnixMilli(*holder.IdleSince)) >= holdsIdle {
		return true
	}
	if holder.Pid != 0 && holder.Start != "" {
		// the mod stamps ps's own spacing («Jan  1»), processStarted joins it
		if !holderAlive(treeClaim{Pid: holder.Pid, Started: strings.Join(strings.Fields(holder.Start), " ")}) {
			return true
		}
	}
	if !hold.Landed {
		return false
	}
	// a folder gone or outside git can commit nothing, so it holds nothing; a status that failed for any other reason holds,
	// the mod's isClean too
	dir := filepath.Dir(hold.File)
	if _, err := os.Stat(dir); errors.Is(err, fs.ErrNotExist) {
		return true
	}
	clean, _ := run(dir, []string{"LC_ALL=C"}, "", "git", "status", "--porcelain", "--", hold.File)
	if !clean.ok {
		return strings.Contains(clean.log, "not a git repository")
	}
	return clean.out == ""
}

func heldFail(held []heldPath, retry commitRetry, paths []string) *Fail {
	var msg []string
	taken := map[string]bool{}
	for _, h := range held {
		taken[h.named] = true
		msg = append(msg, fmt.Sprintf("%s is held by session %s, which took it %d min ago, %s", h.file, h.session[:min(8, len(h.session))], int(math.Round(h.since.Minutes())), h.doing))
	}
	var free []string
	for _, path := range paths {
		if !taken[path] {
			free = append(free, path)
		}
	}
	next := "ask the holder to commit it, then " + retry.verb + retry.head + " -- " + strings.Join(paths, " ")
	if len(free) > 0 {
		next = retry.verb + retry.head + " -- " + strings.Join(free, " ")
	}
	return &Fail{Refused: true, Msg: strings.Join(msg, "\n") + "\nnothing committed — commit only what this session holds", Next: next}
}
