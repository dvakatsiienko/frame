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
func (read sessionsRead) in(tree string) (who, unread string) {
	root := resolved(tree)
	for _, session := range read.rows {
		if slices.ContainsFunc(session.at, func(at string) bool { return isInTree(at, root) }) {
			return session.who, ""
		}
	}
	return "", read.unread
}

// every live session and the folders it may sit in
type sessionsRead struct {
	rows   []sessionRow
	unread string
}

type sessionRow struct {
	who string
	at  []string
}

func liveSessions(sitting sittingRead) (read sessionsRead) {
	dir := sessionsDir()
	if dir == "" {
		return sessionsRead{unread: "no session registry is known"}
	}
	if _, err := os.ReadDir(dir); err != nil {
		return sessionsRead{unread: "the session registry did not read"}
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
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
			read.unread = "the session file " + filepath.Base(file) + " did not read"
			continue
		}
		if err := syscall.Kill(session.Pid, 0); err != nil && !errors.Is(err, syscall.EPERM) {
			continue
		}
		who := fmt.Sprintf("%s (pid %d)", cmp.Or(session.Name, session.ID, "unnamed"), session.Pid)
		last, err := transcriptCwd(session.ID)
		if err != nil {
			read.unread = "the transcript of " + who + " did not read"
		}
		at := sitting.cwdOf(session.Pid)
		if at == "" {
			at = cmp.Or(processCwd(session.Pid), session.Cwd)
		}
		row := sessionRow{who: who}
		for _, at := range []string{at, last} {
			if at != "" {
				row.at = append(row.at, realPathOf(at))
			}
		}
		read.rows = append(read.rows, row)
	}
	return read
}

// a Bash cd moves no process (probed on a bare cc, 2026-11-05); cc stamps the cwd it carried on every transcript row, so the last row says where the session went
func transcriptCwd(id string) (string, error) {
	newest, err := newestTranscript(id)
	if newest == "" {
		return "", err
	}
	return lastCwdIn(newest)
}

// a session moved between trees can leave a transcript under two project dirs: the newest is where it sits. a folder that does not open
// may hold it, so that is an error, never «no transcript yet»
func newestTranscript(id string) (newest string, err error) {
	if id == "" {
		return "", nil
	}
	folders, err := os.ReadDir(projectsDir())
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}
	at := time.Time{}
	for _, folder := range folders {
		file := filepath.Join(projectsDir(), folder.Name(), id+".jsonl")
		info, err := os.Stat(file)
		if errors.Is(err, fs.ErrNotExist) || errors.Is(err, syscall.ENOTDIR) {
			continue
		}
		if err != nil {
			return "", err
		}
		if info.ModTime().After(at) {
			newest, at = file, info.ModTime()
		}
	}
	return newest, nil
}

const transcriptTail = 256 * 1024

// the end of the file first: transcripts run to tens of MB, and this runs per session per tree. a cut first line is
// left out; a tail with no cwd widens, since a last row past its size would read as no session in the tree. a row that does not parse,
// one caught halfway through its write, may name the tree, so it is an error, never the row before it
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
		rows := bytes.Split(tail, []byte("\n"))
		if size < info.Size() {
			rows = rows[1:]
		}
		for _, raw := range slices.Backward(rows) {
			var row struct {
				Cwd string `json:"cwd"`
			}
			if len(bytes.TrimSpace(raw)) == 0 {
				continue
			}
			if err := json.Unmarshal(raw, &row); err != nil {
				return "", err
			}
			if row.Cwd != "" {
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
