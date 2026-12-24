package main

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// the session registry names each session's pid; a file left by a dead pid says nothing, and the registry's cwd may be
// where the session started, so the process's own cwd says where it sits. the session sitting in tree, named, or "";
// no registry known, or a registry or a row that does not read, is unread, a stay reason, since what cannot be read says nothing (FRM-729 F)
func liveSessionIn(tree string) (who, unread string) {
	dir := sessionsDir()
	if dir == "" {
		return "", "no session registry is known"
	}
	if _, err := os.ReadDir(dir); err != nil {
		return "", "the session registry did not read"
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	root := resolved(tree)
	for _, file := range files {
		var session struct {
			Cwd  string `json:"cwd"`
			Pid  int    `json:"pid"`
			Name string `json:"name"`
			ID   string `json:"sessionId"`
		}
		raw, err := os.ReadFile(file)
		if errors.Is(err, fs.ErrNotExist) {
			// the session ended between the list and the read
			continue
		}
		if err == nil && json.Unmarshal(raw, &session) == nil && session.Pid <= 0 {
			// cc names each row by its pid
			session.Pid, _ = strconv.Atoi(strings.TrimSuffix(filepath.Base(file), ".json"))
		}
		if session.Pid <= 0 {
			unread = "the session file " + filepath.Base(file) + " did not read"
			continue
		}
		if err := syscall.Kill(session.Pid, 0); err != nil && !errors.Is(err, syscall.EPERM) {
			continue
		}
		who := fmt.Sprintf("%s (pid %d)", cmp.Or(session.Name, session.ID, "unnamed"), session.Pid)
		last, err := transcriptCwd(session.ID)
		if err != nil {
			unread = "the transcript of " + who + " did not read"
		}
		for _, at := range []string{cmp.Or(processCwd(session.Pid), session.Cwd), last} {
			if at != "" && isInTree(realPathOf(at), root) {
				return who, ""
			}
		}
	}
	return "", unread
}

// a Bash cd moves no process (probed on a bare cc, 2026-11-05); cc stamps the cwd it carried on every transcript row, so the last row says where the session went
func transcriptCwd(id string) (string, error) {
	newest := newestTranscript(id)
	if newest == "" {
		return "", nil
	}
	return lastCwdIn(newest)
}

// a session moved between trees can leave a transcript under two project dirs: the newest is where it sits
func newestTranscript(id string) string {
	if id == "" {
		return ""
	}
	files, _ := filepath.Glob(filepath.Join(projectsDir(), "*", id+".jsonl"))
	newest, at := "", time.Time{}
	for _, file := range files {
		if info, err := os.Stat(file); err == nil && info.ModTime().After(at) {
			newest, at = file, info.ModTime()
		}
	}
	return newest
}

const transcriptTail = 256 * 1024

// the end of the file first: transcripts run to tens of MB, and this runs per session per tree. a cut first line fails
// its parse and is skipped; a tail with no cwd widens, since a last row past its size would read as no session in the tree
func lastCwdIn(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return "", err
	}
	for size := min(info.Size(), transcriptTail); ; size = min(info.Size(), size*4) {
		tail := make([]byte, size)
		if _, err := file.ReadAt(tail, info.Size()-size); err != nil {
			return "", err
		}
		for _, raw := range slices.Backward(bytes.Split(tail, []byte("\n"))) {
			var row struct {
				Cwd string `json:"cwd"`
			}
			if json.Unmarshal(raw, &row) == nil && row.Cwd != "" {
				return row.Cwd, nil
			}
		}
		if size == info.Size() {
			return "", nil
		}
	}
}

// "" when the process can't be read, and the caller falls back on the registry: a wrong spare costs a later landed, a wrong decamp a live tree
func processCwd(pid int) string {
	if link, err := os.Readlink(fmt.Sprintf("/proc/%d/cwd", pid)); err == nil {
		return link
	}
	got, err := run("", nil, "", "lsof", "-a", "-p", strconv.Itoa(pid), "-d", "cwd", "-Fn")
	if err != nil || !got.ok {
		return ""
	}
	for line := range strings.SplitSeq(got.out, "\n") {
		if name, ok := strings.CutPrefix(line, "n"); ok {
			return name
		}
	}
	return ""
}
