package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// `x thread rename <thread> --role main|wing:<n>`: the main seat moves between two live clio threads in one call, no reboot
// (FRM-596). the role record is the one truth: threads.json is written first, then the main-session file the fork guard reads,
// both under the store's lock, so two switches at once end with one coordinator

// the file the fork guard reads for who is main: `pid=` and `session=` lines; X_MAIN_SESSION points a test at a fixture
func mainSessionPath() string {
	return storePath("X_MAIN_SESSION", ".local/state/clio/main-session")
}

// under X_TEST a wait says so in the file X_SEAT_LOG names, so a test waits on the line and not on a clock
func seatSaid(line string) {
	if os.Getenv("X_TEST") == "" || os.Getenv("X_SEAT_LOG") == "" {
		return
	}
	if f, err := os.OpenFile(os.Getenv("X_SEAT_LOG"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil {
		_, _ = fmt.Fprintln(f, line)
		_ = f.Close()
	}
}

// the old main's `x lane commit` holds the main checkout's index lock while it commits: the seat waits for it to clear and never
// breaks it, up to the commit's own wait (X_LOCK_WAIT under X_TEST), then refuses with nothing written
func waitMainIndexLock() error {
	common, err := exec.Command("git", "-C", frameRoot(), "rev-parse", "--path-format=absolute", "--git-common-dir").Output()
	if err != nil {
		return nil
	}
	lock := filepath.Join(strings.TrimSpace(string(common)), "index.lock")
	deadline := durationEnv("X_LOCK_WAIT", lockWait)
	started := time.Now()
	for isWaiting := false; ; time.Sleep(lockPause) {
		if !exists(lock) {
			return nil
		}
		if !isWaiting {
			seatSaid("waiting on the main checkout's index lock")
			isWaiting = true
		}
		if time.Since(started) >= deadline {
			return &Fail{Refused: true, Msg: "the main checkout's index lock is still held after " + deadline.String() + ": " + lock + ", so the seat did not move", Next: "x thread rename <thread> --role main|wing:<n>"}
		}
	}
}

var wingAlias = regexp.MustCompile(`^wing(\d+)$`)

// the thread a switch names: the alias `main` or `wing<n>`, else a session id or display
func threadForSwitch(threads []thread, key string) (int, error) {
	isSeat := func(t thread) bool { return t.Role != "" && !t.Fallback }
	if key == "main" {
		for i, t := range threads {
			if isSeat(t) && t.Role == "coordinator" {
				return i, nil
			}
		}
		return -1, &Fail{Refused: true, Msg: "no thread holds the main seat", Next: "x thread list"}
	}
	if m := wingAlias.FindStringSubmatch(key); m != nil {
		n, _ := strconv.Atoi(m[1])
		for i, t := range threads {
			if isSeat(t) && t.Role == "wing" && t.Wing == n {
				return i, nil
			}
		}
		return -1, &Fail{Refused: true, Msg: "no thread is wing " + m[1], Next: "x thread list"}
	}
	return threadToRename(threads, key)
}

// the new seat holder and the old one, by index; the old steps down to the wing number the new one held. wing:<n> is the same
// swap read from the main's side: the main takes wing n and that wing takes the seat
func seatSwap(threads []thread, target int, role string) (promote, demote int, err error) {
	usage := "x thread rename <thread> --role main|wing:<n>"
	switch {
	case role == "main":
		if threads[target].Role == "coordinator" {
			return 0, 0, &Fail{Refused: true, Msg: threads[target].SessionID + " holds the main seat already", Next: "x thread list"}
		}
		if threads[target].Role != "wing" {
			return 0, 0, &Fail{Refused: true, Msg: threads[target].SessionID + " is a " + threads[target].Role + ", and only a wing takes the main seat", Next: "x thread list"}
		}
		for i, t := range threads {
			if t.Role == "coordinator" && !t.Fallback {
				return target, i, nil
			}
		}
		return target, -1, nil
	case strings.HasPrefix(role, "wing:"):
		n, convErr := strconv.Atoi(strings.TrimPrefix(role, "wing:"))
		if convErr != nil || n < 1 {
			return 0, 0, usageFail("--role wing:<n> takes a wing number from 1", usage)
		}
		if threads[target].Role != "coordinator" {
			return 0, 0, &Fail{Refused: true, Msg: "only the main takes a wing number, by handing the seat to that wing: run --role main on the thread that should hold it", Next: usage}
		}
		for i, t := range threads {
			if t.Role == "wing" && t.Wing == n && !t.Fallback {
				return i, target, nil
			}
		}
		return 0, 0, &Fail{Refused: true, Msg: "no thread is wing " + strconv.Itoa(n) + " to take the seat", Next: "x thread list"}
	}
	return 0, 0, usageFail("--role is main or wing:<n>, not "+role, usage)
}

// the line each moved thread reads at its next prompt: a file by session id, taken by clio's prompt hook; a note that cannot
// be written never holds the seat
func seatNotePath(sid string) string {
	return filepath.Join(filepath.Dir(mainSessionPath()), "seat-notes", sid)
}

func seatNote(role string) string {
	if role == "coordinator" {
		return "you are main now"
	}
	return "you are a wing now"
}

func writeSeatNote(sid, line string) error {
	path := seatNotePath(sid)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return atomicWrite(path, []byte(line+"\n"))
}

func writeMainSession(path string, pid int, sid string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, []byte(fmt.Sprintf("pid=%d\nsession=%s\n", pid, sid)), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// the switch: both records and the main-session file under one lock, then every live place of both threads takes its new
// name; a place that does not take it at once follows in the background, so a busy thread never holds the call
func threadRoleSwitch(r *Run, key, role string) (any, error) {
	path := threadStorePath()
	if path == "" {
		return nil, &Fail{Msg: "no thread store to write", Next: "x thread list"}
	}
	r.Open("the thread store")
	if err := waitMainIndexLock(); err != nil {
		return nil, err
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return nil, err
	}
	before, _ := os.ReadFile(path)
	store, err := readThreadStore(path)
	if err != nil {
		unlock()
		return nil, &Fail{Msg: err.Error(), Next: "jq . " + quote(path)}
	}
	target, err := threadForSwitch(store.Threads, key)
	if err != nil {
		unlock()
		return nil, err
	}
	promote, demote, err := seatSwap(store.Threads, target, role)
	if err != nil {
		unlock()
		return nil, err
	}
	next := store.Threads[promote]
	if sessionPid(next.SessionID) == 0 {
		unlock()
		return nil, &Fail{Refused: true, Msg: next.SessionID + " is not a live session, so it cannot take the main seat", Next: "x thread list"}
	}
	wing, now := next.Wing, time.Now()
	store.Threads[promote].SeatTakenFrom, store.Threads[promote].SeatTakenAt = "", 0
	if demote >= 0 {
		store.Threads[promote].SeatTakenFrom, store.Threads[promote].SeatTakenAt = store.Threads[demote].SessionID, now.UnixMilli()
		store.Threads[demote].SeatTakenFrom, store.Threads[demote].SeatTakenAt = "", 0
	}
	store.Threads[promote].Role, store.Threads[promote].Wing, store.Threads[promote].Title = "coordinator", 0, ""
	drawNames(&store.Threads[promote])
	moved := []string{next.SessionID}
	if demote >= 0 {
		store.Threads[demote].Role, store.Threads[demote].Wing, store.Threads[demote].Title = "wing", wing, ""
		drawNames(&store.Threads[demote])
		moved = append(moved, store.Threads[demote].SessionID)
	}
	err = writeThreadStore(path, now, store.Threads)
	if err == nil {
		err = writeMainSession(mainSessionPath(), sessionPid(next.SessionID), next.SessionID)
	}
	if err != nil && before != nil {
		// the second write failed after the first took: the store goes back as it was, so no half-moved seat is left
		if restoreErr := os.WriteFile(path, before, 0o644); restoreErr != nil {
			unlock()
			return nil, &Fail{Msg: "the seat file was not written (" + err.Error() + ") and the store could not be put back (" + restoreErr.Error() + "): " + path + " holds the new seat, main-session the old", Next: "x thread list"}
		}
		err = fmt.Errorf("%w; the store is as it was", err)
	}
	lines, noteErrs := map[string]string{}, map[string]error{}
	if err == nil {
		for _, t := range store.Threads {
			if slices.Contains(moved, t.SessionID) {
				lines[t.SessionID] = seatNote(t.Role)
				noteErrs[t.SessionID] = writeSeatNote(t.SessionID, seatNote(t.Role))
			}
		}
	}
	unlock()
	if err != nil {
		return nil, &Fail{Msg: "the seat was not moved: " + err.Error(), Next: "x thread list"}
	}
	var places, told []ordered
	behind := 0
	for _, sid := range moved {
		rows := renamePlaces(sid, recordDisplay(sid), 0, 0)
		behind += followUntaken(sid, rows[1:])
		places = append(places, rows...)
		told = append(told, seatTold(sid, lines[sid], noteErrs[sid]))
	}
	r.Done(next.SessionID+" holds the main seat", "")
	data := ordered{{"main", next.SessionID}, {"places", places}, {"behind", behind}, {"notes", told}}
	if demote >= 0 {
		data = append(data, kv{"wing", ordered{{"session", store.Threads[demote].SessionID}, {"number", wing}}})
	}
	return data, nil
}

// an idle herdr thread hears its line at once, as a message; a busy one reads it at its next prompt. a note that no longer
// holds the line was read already, or a later switch wrote over it: no send
func seatTold(sid, line string, noteErr error) ordered {
	row := ordered{{"session", sid}, {"noted", noteErr == nil}}
	if noteErr != nil {
		row = append(row, kv{"error", noteErr.Error()})
	}
	kept, _ := os.ReadFile(seatNotePath(sid))
	if _, idle := herdrTerminalOf(sessionPid(sid)); !idle || noteErr == nil && strings.TrimSpace(string(kept)) != line {
		return append(row, kv{"sent", false})
	}
	sent, command := tellThread(sid, line)
	row = append(row, kv{"sent", sent})
	if !sent {
		row = append(row, kv{"command", command})
	}
	return row
}

// the start time the guard wrote beside the pid, read the same way, so a reused pid reads gone
func processStart(pid int) string {
	got, _ := run("", nil, "", "ps", "-o", "lstart=", "-p", strconv.Itoa(pid))
	if !got.ok {
		return ""
	}
	return strings.TrimSpace(got.out)
}
