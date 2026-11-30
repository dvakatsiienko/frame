package main

import (
	"encoding/json"
	"fmt"
	"maps"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// x-mod-holds (the cc mod) holds a file from a session's first edit until it is committed; lane commit
// reads the holds and refuses a named path another live session holds, so a coordinator's commit never
// sweeps a codie's hunk (clio took a live codie's package.json, 2026-10-06). the mod writes each session's
// holder and holds to its own file on the shelf, `holds/<sid>.json`, the one door x reads. the release
// checks are the mod's own: an idle holder, a dead pid, a landed hold that is clean in git. an unreadable
// file reads as no holds, so it never blocks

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
	named, file, session string
	since                time.Duration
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

func heldByOthers(tree string, paths []string) []heldPath { return heldBy(tree, paths, false) }

// heldBy lists the live holds on the paths that belong to this session (mine) or to any other
func heldBy(tree string, paths []string, mine bool) []heldPath {
	dir := holdsDir()
	if dir == "" {
		return nil
	}
	sessions := readHoldsFiles(dir)
	storeHolds(sessions)
	self, now := os.Getenv("CLAUDE_CODE_SESSION_ID"), time.Now()
	var held []heldPath
	for _, path := range paths {
		key := heldKey(filepath.Join(tree, path))
		for session, f := range sessions {
			if (session == self) != mine {
				continue
			}
			for _, hold := range f.Holds {
				file := strings.ToLower(hold.File)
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
				held = append(held, heldPath{path, rel, session, now.Sub(time.UnixMilli(hold.At))})
			}
		}
	}
	return held
}

// every `<sid>.json` in the holds dir, by session id; one that does not parse holds nothing
func readHoldsFiles(dir string) map[string]holdsFile {
	sessions := map[string]holdsFile{}
	entries, _ := os.ReadDir(dir)
	for _, entry := range entries {
		session, ok := strings.CutSuffix(entry.Name(), ".json")
		if !ok || entry.IsDir() || strings.HasPrefix(session, ".") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			sessions[session] = holdsFile{}
			continue
		}
		var f holdsFile
		if json.Unmarshal(raw, &f) != nil {
			f = holdsFile{}
		}
		sessions[session] = f
	}
	return sessions
}

// until: the release after FRM-571. a session that started on the old mod keeps taking holds into the mod's
// store until its turn ends and the mod reloads (holds.go once read the store alone, the reason it read it at
// all): a session with no holds file is read from the store's `hold:<sid>:` keys, one with a file never
var storeHoldsFile = regexp.MustCompile(`^x-mod-holds_.*\.json$`)

// the store dir: X_HOLDS_STORE in a test, none under X_TEST without it, cc's plugin store otherwise
func holdsStoreDir() string {
	if dir := os.Getenv("X_HOLDS_STORE"); dir != "" {
		return dir
	}
	if os.Getenv("X_TEST") != "" {
		return ""
	}
	userHome, _ := os.UserHomeDir()
	return filepath.Join(userHome, ".claude", "plugins", "store")
}

func storeHolds(sessions map[string]holdsFile) {
	dir := holdsStoreDir()
	if dir == "" {
		return
	}
	entries, _ := os.ReadDir(dir)
	store := map[string]json.RawMessage{}
	for _, entry := range entries {
		if !storeHoldsFile.MatchString(entry.Name()) {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			continue
		}
		var one map[string]json.RawMessage
		if json.Unmarshal(raw, &one) == nil {
			maps.Copy(store, one)
		}
	}
	old := map[string]holdsFile{}
	for name, value := range store {
		rest, ok := strings.CutPrefix(name, "hold:")
		session, _, cut := strings.Cut(rest, ":")
		if _, filed := sessions[session]; !ok || !cut || filed {
			continue
		}
		var hold modHold
		if json.Unmarshal(value, &hold) != nil {
			continue
		}
		f := old[session]
		if f.Holder == nil {
			if raw, ok := store["holder:"+session]; ok {
				_ = json.Unmarshal(raw, &f.Holder)
			}
		}
		f.Holds = append(f.Holds, hold)
		old[session] = f
	}
	maps.Copy(sessions, old)
}

// the mod keys a hold by the real path, lowercased (apfs is case-insensitive); a new file by its nearest real dir
func heldKey(path string) string {
	if real, err := filepath.EvalSymlinks(path); err == nil {
		return strings.ToLower(real)
	}
	dir := filepath.Dir(path)
	for ; dir != "/" && dir != "."; dir = filepath.Dir(dir) {
		if real, err := filepath.EvalSymlinks(dir); err == nil {
			return strings.ToLower(real + path[len(dir):])
		}
	}
	return strings.ToLower(path)
}

func holdReleased(holder *modHolder, hold modHold, now time.Time) bool {
	if holder == nil {
		return true
	}
	if holder.IdleSince != nil && now.Sub(time.UnixMilli(*holder.IdleSince)) >= holdsIdle {
		return true
	}
	if holder.Pid != 0 && holder.Start != "" {
		// a reused pid starts at another time
		got, _ := run("", nil, "", "ps", "-o", "lstart=", "-p", strconv.Itoa(holder.Pid))
		if strings.TrimSpace(got.out) != holder.Start {
			return true
		}
	}
	if hold.Landed {
		// a folder gone or outside git can commit nothing, so it holds nothing — the mod's isClean
		clean, _ := gitIn(filepath.Dir(hold.File), "status", "--porcelain", "--", hold.File)
		return !clean.ok || clean.out == ""
	}
	return false
}

func heldFail(held []heldPath, msgFile string, paths []string) *Fail {
	var msg []string
	taken := map[string]bool{}
	for _, h := range held {
		taken[h.named] = true
		msg = append(msg, fmt.Sprintf("%s is held by session %s, which took it %d min ago", h.file, h.session[:min(8, len(h.session))], int(math.Round(h.since.Minutes()))))
	}
	var free []string
	for _, path := range paths {
		if !taken[path] {
			free = append(free, path)
		}
	}
	next := "ask the holder to commit it, then x lane commit " + msgFile + " -- " + strings.Join(paths, " ")
	if len(free) > 0 {
		next = "x lane commit " + msgFile + " -- " + strings.Join(free, " ")
	}
	return &Fail{Refused: true, Msg: strings.Join(msg, "\n") + "\nnothing staged — commit only what this session holds", Next: next}
}
