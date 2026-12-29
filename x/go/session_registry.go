package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

type sessionState int

const (
	sessionDead sessionState = iota
	sessionAlive
	// a file that did not read whole: a write caught halfway, so nobody knows; its pid comes from the file's name
	sessionTorn
)

// one file of cc's session registry
type registryEntry struct {
	SessionID       string `json:"sessionId"`
	Pid             int    `json:"pid"`
	ProcStart       string `json:"procStart"`
	Name            string `json:"name"`
	Cwd             string `json:"cwd"`
	Status          string `json:"status"`
	WaitingFor      string `json:"waitingFor"`
	StatusUpdatedAt int64  `json:"statusUpdatedAt"`
	StartedAt       int64  `json:"startedAt"`
	state           sessionState
}

func (e registryEntry) isAlive() bool { return e.state == sessionAlive }

// readSessions is the one answer to «who is alive»: an entry lives while its pid runs and that pid started when the entry says, since
// this mac hands a dead session's pid to another process within minutes. one ps for them all; with no ps answer, or no start time in
// the entry, a live pid is enough. a session id that stands in two files is one entry, its live one. isAsked (nil: every entry)
// leaves a file out before the ps. what guards a delete asks laneReads.sessions, which doubts more
func readSessions(dir string, isAsked func(registryEntry) bool) []registryEntry {
	if dir == "" {
		return nil
	}
	files, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	var entries []registryEntry
	for _, file := range files {
		entry := registryEntry{}
		raw, err := os.ReadFile(file)
		if err != nil || !json.Valid(raw) {
			entry.Pid, _ = strconv.Atoi(strings.TrimSuffix(filepath.Base(file), ".json"))
			entry.state = sessionTorn
			if isLeftover(file, entry.Pid) {
				continue
			}
		} else if err := json.Unmarshal(raw, &entry); err != nil && !isWrongField(err) || entry.SessionID == "" {
			continue
		}
		if isAsked != nil && !isAsked(entry) {
			continue
		}
		entry.ProcStart = strings.Join(strings.Fields(entry.ProcStart), " ")
		if entry.state != sessionTorn && pidAlive(entry.Pid) {
			entry.state = sessionAlive
		}
		entries = append(entries, entry)
	}
	var claimed []registryEntry
	for _, e := range entries {
		if e.isAlive() && e.ProcStart != "" {
			claimed = append(claimed, e)
		}
	}
	running := procStarts(claimed)
	var kept []registryEntry
	at := map[string]int{}
	for _, e := range entries {
		if e.isAlive() && e.ProcStart != "" && running != nil && running[e.Pid] != e.ProcStart {
			e.state = sessionDead
		}
		i, isTwice := at[e.SessionID]
		switch {
		case e.state == sessionTorn || !isTwice:
			if e.state != sessionTorn {
				at[e.SessionID] = len(kept)
			}
			kept = append(kept, e)
		case e.isAlive() && !kept[i].isAlive() || e.state == kept[i].state && e.StartedAt > kept[i].StartedAt:
			kept[i] = e
		}
	}
	return kept
}

// a write takes milliseconds, so a file torn for longer was cut by the end of its session
const tornFresh = time.Minute

// lower case alone: the desktop app's programs are «Claude» and «Claude Helper», and no session of cc's
var claudeProgram = regexp.MustCompile(`(^|/)claude($|[^.a-zA-Z0-9])`)

// isLeftover says a torn file is a dead session's: it is old, and its pid runs something else than claude now. age alone says
// nothing, and neither does a ps that did not answer
func isLeftover(file string, pid int) bool {
	info, err := os.Stat(file)
	if err != nil || time.Since(info.ModTime()) < tornFresh || !pidAlive(pid) {
		return false
	}
	// the program alone, never its arguments: half of what runs here names a file under ~/.claude. cc titles its own process, and a
	// background one adds words («claude bg-spare»)
	ps, _ := run("", nil, "", "ps", "-o", "comm=", "-p", strconv.Itoa(pid))
	program := strings.TrimSpace(ps.out)
	return ps.ok && program != "" && !claudeProgram.MatchString(program)
}

// one field of another shape leaves the others read
func isWrongField(err error) bool {
	_, ok := errors.AsType[*json.UnmarshalTypeError](err)
	return ok
}

// settledSessions reads until no running process's file is half written, since cc writes each in place and a read may fall in the middle;
// one still half written past the wait leaves isWhole false, and then a session no entry names may be that one
func settledSessions(isAsked func(registryEntry) bool) (entries []registryEntry, isWhole bool) {
	asked := func(e registryEntry) bool { return e.state == sessionTorn || isAsked == nil || isAsked(e) }
	deadline := time.Now().Add(durationEnv("X_REGISTRY_WAIT", time.Second))
	for {
		entries = readSessions(sessionsDir(), asked)
		isWhole = !slices.ContainsFunc(entries, func(e registryEntry) bool { return e.state == sessionTorn && pidAlive(e.Pid) })
		if isWhole || time.Now().After(deadline) {
			return entries, isWhole
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// a live session by its id; empty when none runs, and isKnown false when a half-written file may be its own. the rename asks it in a
// loop, so only its own file meets the ps
func registeredSession(sid string) (entry registryEntry, isKnown bool) {
	isOwn := func(e registryEntry) bool { return e.SessionID == sid }
	for _, e := range readSessions(sessionsDir(), isOwn) {
		if e.isAlive() {
			return e, true
		}
	}
	entries, isWhole := settledSessions(isOwn)
	for _, e := range entries {
		if e.isAlive() {
			return e, true
		}
	}
	return registryEntry{}, isWhole
}

// a session that is live, or whose half-written file keeps anybody from saying it is not
func mayBeLive(sid string) bool {
	entry, isKnown := registeredSession(sid)
	return sid != "" && (entry.isAlive() || !isKnown)
}

var errRegistryTorn = errors.New("a file of the session registry is half written, so whether the thread runs is not known")

// herdrTerminalOfSession is herdrTerminalOf by the session's id: not known is an error, never «no terminal»
func herdrTerminalOfSession(sid string) (address string, isIdle bool, err error) {
	entry, isKnown := registeredSession(sid)
	if !isKnown {
		return "", false, errRegistryTorn
	}
	return herdrTerminalOf(entry)
}

// every live session's own cc name, by its id; not whole while a file is half written, so one may be missing
func liveNames() (names map[string]string, isWhole bool) {
	names = map[string]string{}
	entries, isWhole := settledSessions(nil)
	for _, e := range entries {
		if e.isAlive() {
			names[e.SessionID] = e.Name
		}
	}
	return names, isWhole
}
