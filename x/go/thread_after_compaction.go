package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// what a thread meets right after a compaction, straight from disk: what binds its seat, and dima's lines its summary may have lost.
// it answers whatever does not read: a compaction waits on it, and a silence would read as «nothing binds»

// claude code keeps 10,000 characters of each hook's text (measured 24 Dec, each hook on its own); the hook's own line for a member
// and this stay under 9,000 together
const compactionRoom = 8300

func threadAfterCompaction(_ *Run, args []string, flags Flags) (any, error) {
	session := args[0]
	transcript := cmp.Or(hangTranscript(session), flagString(flags, "transcript"))
	return ordered{{"text", afterCompaction(session, transcript, time.Now())}}, nil
}

func afterCompaction(session, transcript string, now time.Time) string {
	var unread []string
	seat := thread{SessionID: session}
	store, err := readThreadStore(threadStorePath())
	if err != nil {
		unread = append(unread, "which seat this thread holds was not read, so no limits stand here: "+oneLine(err.Error()))
	} else if i := slices.IndexFunc(store.Threads, func(t thread) bool { return t.SessionID == session }); i >= 0 {
		seat = store.Threads[i]
	} else {
		unread = append(unread, "this thread has no row in "+home(threadStorePath())+", so nobody knows its seat and no limits stand here")
	}
	foot := "the transcript: " + cmp.Or(transcript, "not found") + ". search it with `x thread search <its id> '<words>'`, never by hand, before you say why something was chosen."
	room := compactionRoom - utf16Size(foot) - 1

	var parts []string
	add := func(rows ...string) {
		part := strings.Join(rows, "\n")
		parts = append(parts, part)
		room -= utf16Size(part) + 2
	}
	if path := limitsPath(seat); path != "" {
		text, err := readLimitsFile(path)
		if err != nil {
			unread = append(unread, "the limits that bind this seat were not read: "+oneLine(err.Error()))
		} else {
			// his lines keep a little room of their own: their place on disk, and the newest at least cut
			add(openLimitRows(text, path, room-1300, now)...)
		}
	}
	his, doubts, err := hisLinesSince(session, transcript, now)
	unread = append(unread, doubts...)
	switch {
	case err != nil:
		unread = append(unread, "dima's words since your last handoff were not read: "+oneLine(err.Error()))
	case len(his) == 0:
		add("no line of dima's was found here since your last handoff.")
	default:
		head := "dima's lines since your last handoff, word for word, newer than your summary and any ⏳ block:"
		rows, err := fittedInFile(his, compactionLinesFile(session, transcript), room-utf16Size(head)-len(strings.Join(unread, ""))-100)
		if err != nil {
			unread = append(unread, "his older lines found no file, search the transcript for them: "+oneLine(err.Error()))
		}
		add(append([]string{head}, rows...)...)
	}
	for _, why := range unread {
		add("⚠️ " + cutRunes(why, 300))
	}
	return strings.Join(append(parts, foot), "\n\n")
}

func cutRunes(text string, most int) string {
	if runes := []rune(text); len(runes) > most {
		return string(runes[:most]) + "…"
	}
	return text
}

func openLimitRows(text, path string, room int, now time.Time) []string {
	var open []string
	for _, line := range readLimits(text, now) {
		if !line.IsStruck {
			open = append(open, line.Raw)
		}
	}
	if len(open) == 0 {
		return []string{"no limit binds this seat now, by " + path}
	}
	head := "limits that bind now, whatever the summary says (" + path + "):"
	shown, isAll := fitLines(open, room-utf16Size(head)-len(path)-80)
	if !isAll {
		head += fmt.Sprintf("\n- %d of the %d stand here, the newest; read the rest in %s", len(shown), len(open), path)
	}
	return append([]string{head}, shown...)
}

func hisLinesSince(session, transcript string, now time.Time) (lines, doubts []string, err error) {
	if transcript == "" {
		return nil, nil, errors.New("this thread has no transcript here")
	}
	// a mark that does not read means from the start: too many of his lines are cheaper than one lost
	mark, err := readHandoffMark(session)
	if err != nil {
		doubts = append(doubts, "where your last handoff left off did not read, so dima's lines stand from the thread's start: "+oneLine(err.Error()))
	}
	found, err := readHisLines(transcript, mark, now.Add(hisLinesDeadline))
	if found.IsCutShort {
		doubts = append(doubts, "the transcript's last line is broken: if it was dima's, his words there were not read")
	}
	return hisLineTexts(found), doubts, err
}

func compactionLinesFile(session, transcript string) string {
	return filepath.Join(filepath.Dir(transcript), session, "his-lines-after-compaction.md")
}

// fittedInFile gives the lines whole within the room, or the newest of them under a line that says where all stand whole
func fittedInFile(lines []string, path string, room int) ([]string, error) {
	shown, isAll := fitLines(lines, room)
	if isAll {
		return shown, nil
	}
	err := os.MkdirAll(filepath.Dir(path), 0o700)
	if err == nil {
		err = os.WriteFile(path, []byte(strings.Join(lines, "\n")+"\n"), 0o600)
	}
	if err != nil {
		return shown, err
	}
	shown, _ = fitLines(lines, room-len(path)-80)
	return append([]string{fmt.Sprintf("- all %d of them stand whole in %s", len(lines), path)}, shown...), nil
}
