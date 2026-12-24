package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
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
// leaves a file out before the ps. what guards a delete asks liveSessionIn, which doubts more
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

// one field of another shape leaves the others read
func isWrongField(err error) bool {
	_, ok := errors.AsType[*json.UnmarshalTypeError](err)
	return ok
}

// a live session by its id; empty when none runs. the rename asks it in a loop, so only its own file meets the ps
func registeredSession(sid string) registryEntry {
	for _, e := range readSessions(sessionsDir(), func(e registryEntry) bool { return e.SessionID == sid }) {
		if e.isAlive() {
			return e
		}
	}
	return registryEntry{}
}

func sessionLive(sid string) bool { return sid != "" && registeredSession(sid).isAlive() }

// every live session's own cc name, by its id
func liveNames() map[string]string {
	names := map[string]string{}
	for _, e := range readSessions(sessionsDir(), nil) {
		if e.isAlive() {
			names[e.SessionID] = e.Name
		}
	}
	return names
}
