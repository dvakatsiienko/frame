package main

import (
	"cmp"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

const (
	gateRunsTold   = 10
	gateLogTail    = 256 << 10
	gateWordsShown = 160
	gateBoardWords = 60
)

// a run in the queue: the one that holds a turn, or one in line for it
type gateQueued struct {
	State string `json:"state"`
	// when it took the turn, or got in line
	Since   string `json:"since,omitempty"`
	For     string `json:"for,omitempty"`
	Thread  string `json:"thread,omitempty"`
	Folder  string `json:"folder,omitempty"`
	Command string `json:"command,omitempty"`
}

type gateTurnRead struct {
	Turn string `json:"turn"`
	gateQueued
	Waiting []gateQueued `json:"waiting"`
}

type gateRunRow struct {
	At      string `json:"at"`
	Turn    string `json:"turn"`
	State   string `json:"state"`
	Exit    string `json:"exit"`
	Waited  string `json:"waitedSec"`
	Ran     string `json:"ranSec"`
	Thread  string `json:"thread,omitempty"`
	Command string `json:"command"`
}

type gateStatusRead struct {
	Turns []gateTurnRead `json:"turns"`
	Last  []gateRunRow   `json:"last"`
}

// gate status asks the queue's own script who holds and who waits, so the rule for a dead holder and the line's order stand there alone
func gateStatus(r *Run, _ []string, _ Flags) (any, error) {
	script := filepath.Join(frameRoot(), gateQueueScript)
	got, err := run("", nil, "", "bash", script, "--status")
	if err != nil || !got.ok {
		return nil, &Fail{Msg: "the queue's own read failed", Next: "bash " + quote(script) + " --status", Log: nonBlank(got.log)}
	}
	store, _ := readThreadStore(threadStorePath())
	nameOf := func(sid string) string {
		if len(sid) < 8 {
			return ""
		}
		if i := slices.IndexFunc(store.Threads, func(t thread) bool { return strings.HasPrefix(t.SessionID, sid) }); i >= 0 {
			return cmp.Or(store.Threads[i].Name, "session "+sid[:8])
		}
		return "session " + sid[:8]
	}
	read := gateStatusRead{Turns: gateTurns(got.out, nameOf, time.Now()), Last: lastGateRuns(filepath.Join(stateDir(), "gate-queue.log"), nameOf)}
	if r.human {
		r.Board(textBoard("gate status", "", read.lines()))
	}
	return read, nil
}

// gateTurns reads the script's rows: what, turn, state, since when, session, folder, command. gate and long stand there free or not
func gateTurns(rows string, nameOf func(sid string) string, now time.Time) []gateTurnRead {
	turns := []gateTurnRead{}
	of := func(name string) *gateTurnRead {
		i := slices.IndexFunc(turns, func(t gateTurnRead) bool { return t.Turn == name })
		if i < 0 {
			i = len(turns)
			turns = append(turns, gateTurnRead{Turn: name, gateQueued: gateQueued{State: "free"}, Waiting: []gateQueued{}})
		}
		return &turns[i]
	}
	of("gate")
	of("long")
	for line := range strings.Lines(rows) {
		field := strings.SplitN(strings.TrimRight(line, "\n"), "\t", 7)
		// the read's end is trimmed, and with it the last row's empty fields
		field = append(field, make([]string, 7-len(field))...)
		queued := gateQueued{State: field[2], Thread: nameOf(field[4]), Folder: home(field[5]), Command: clip(field[6], gateWordsShown)}
		if at, err := strconv.ParseInt(field[3], 10, 64); err == nil {
			queued.Since, queued.For = time.Unix(at, 0).Format("15:04:05"), now.Sub(time.Unix(at, 0)).Round(time.Second).String()
		}
		turn := of(cmp.Or(field[1], "gate"))
		if field[0] == "turn" {
			turn.gateQueued = queued
		} else {
			turn.Waiting = append(turn.Waiting, queued)
		}
	}
	return turns
}

// lastGateRuns are the newest rows of the queue's log, newest first; a run that took no turn is left out
func lastGateRuns(path string, nameOf func(sid string) string) []gateRunRow {
	runs := []gateRunRow{}
	file, err := os.Open(path)
	if err != nil {
		return runs
	}
	defer file.Close()
	if info, err := file.Stat(); err == nil && info.Size() > gateLogTail {
		_, _ = file.Seek(-gateLogTail, io.SeekEnd)
	}
	raw, _ := io.ReadAll(file)
	for _, line := range slices.Backward(strings.Split(string(raw), "\n")) {
		field := strings.SplitN(line, "\t", 8)
		if len(field) < 8 || field[2] == "none" {
			continue
		}
		state := "failed"
		switch {
		case field[5] == strconv.Itoa(gateQueueDeadline) && field[4] == "-":
			state = "gave up waiting"
		case field[5] == "died", field[4] == "-":
			state = "died"
		case field[5] == "0":
			state = "passed"
		}
		runs = append(runs, gateRunRow{At: field[0], Turn: field[2], State: state, Exit: field[5], Waited: field[3], Ran: field[4], Thread: nameOf(field[6]), Command: clip(field[7], gateWordsShown)})
		if len(runs) == gateRunsTold {
			break
		}
	}
	return runs
}

func (read gateStatusRead) lines() []string {
	var lines []string
	said := func(q gateQueued) string {
		words := []string{q.State}
		if q.For != "" {
			words = append(words, q.For)
		}
		for _, more := range []string{q.Thread, q.Folder, clip(q.Command, gateBoardWords)} {
			if more != "" {
				words = append(words, more)
			}
		}
		return strings.Join(words, "  ")
	}
	for _, turn := range read.Turns {
		lines = append(lines, turn.Turn+"  "+said(turn.gateQueued))
		for i, waiter := range turn.Waiting {
			lines = append(lines, fmt.Sprintf("  %d  %s", i+1, said(waiter)))
		}
	}
	lines = append(lines, "", "the last runs")
	for _, ran := range read.Last {
		lines = append(lines, fmt.Sprintf("  %s  %s  exit %s  %s  %s", ran.At, ran.State, ran.Exit, ran.Turn, clip(ran.Command, gateBoardWords)))
	}
	return lines
}
