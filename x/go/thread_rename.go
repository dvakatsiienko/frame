package main

import (
	"bytes"
	"cmp"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unicode"
)

// hcBin is the herdr cli a rename speaks through; X_HC points a test at a fake, and under X_TEST without it there is none,
// so no test reaches the live herdr
func hcBin() string {
	if bin := os.Getenv("X_HC"); bin != "" {
		return bin
	}
	if os.Getenv("X_TEST") != "" {
		return ""
	}
	return "hc"
}

// herdrAppBin is the herdr window's cli a tab rename speaks through; X_HERDR_APP points a test at a fake, and under X_TEST
// without it there is none, so no test reaches the live window
func herdrAppBin() string {
	if bin := os.Getenv("X_HERDR_APP"); bin != "" {
		return bin
	}
	if os.Getenv("X_TEST") != "" {
		return ""
	}
	return "herdr-app"
}

var errHerdrLate = errors.New("no answer")

// how long one herdr call may take; X_HERDR_DEADLINE (seconds) shortens it under X_TEST only
func herdrDeadline() time.Duration {
	if os.Getenv("X_TEST") != "" {
		if seconds, err := strconv.ParseFloat(os.Getenv("X_HERDR_DEADLINE"), 64); err == nil {
			return time.Duration(seconds * float64(time.Second))
		}
	}
	return 10 * time.Second
}

// herdrCall is one call of hc or herdr-app: its stdout, and on a failure an error in herdr's own words. a send waits up to a minute
// for dima's draft, so it gets longer than that
func herdrCall(bin string, env []string, args ...string) ([]byte, error) {
	limit := herdrDeadline()
	if args[0] == "send" {
		limit *= 9
	}
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	call := exec.CommandContext(ctx, bin, args...)
	// a child of it may hold the pipe past its own end
	call.WaitDelay = time.Second
	call.Env = env
	var out, said bytes.Buffer
	call.Stdout, call.Stderr = &out, &said
	err := call.Run()
	switch {
	case err == nil || errors.Is(err, exec.ErrWaitDelay):
		return out.Bytes(), nil
	case ctx.Err() != nil:
		return nil, fmt.Errorf("%w in %s", errHerdrLate, limit)
	}
	if words := strings.TrimSpace(said.String() + out.String()); words != "" {
		return nil, fmt.Errorf("%s (%w)", words, err)
	}
	return nil, err
}

func hasNoHerdr(err error) bool {
	return errors.Is(err, exec.ErrNotFound) || errors.Is(err, fs.ErrNotExist)
}

// a follow lives as long as its thread, but a herdr that stays silent this long is off, and asking on would only start processes
func herdrSilence() time.Duration {
	if os.Getenv("X_TEST") != "" {
		if seconds, err := strconv.ParseFloat(os.Getenv("X_HERDR_SILENCE"), 64); err == nil {
			return time.Duration(seconds * float64(time.Second))
		}
	}
	return 2 * time.Minute
}

// renameTabOf is renameTab for a session: a herdr that did not say which terminal is its own leaves the tab behind, never absent
func renameTabOf(sid, name string) ordered {
	terminal, _, err := herdrTerminalOf(registeredSession(sid))
	if err != nil {
		return ordered{{"place", "herdr tab"}, {"renamed", false}, {"command", "x thread sync " + sid}, {"error", err.Error()}, {"isSilent", true}}
	}
	return renameTab(terminal, name)
}

// renameTab gives the herdr tab holding a terminal its name: the tab id from `herdr-app ls`, a new last one
// when the terminal sits in none (herdr makes a tab from a label naming an id it does not know, last in its space and with
// dima's focus untouched; terminal.keep took both, FRM-723:W25); the row says whether it took, with the exact commands left when it did not
func renameTab(terminal, name string) ordered {
	row := ordered{{"place", "herdr tab"}}
	bin := herdrAppBin()
	if terminal == "" {
		return append(row, kv{"renamed", false}, kv{"command", "none: no herdr terminal holds the thread, so it has no tab"}, kv{"isAbsent", true})
	}
	rename := func(tab string) string {
		return "herdr-app do tab.rename " + quote(`{"id":"`+tab+`","name":`+marshal(name)+`}`)
	}
	if bin == "" {
		return append(row, kv{"renamed", false}, kv{"command", rename("<tab>")}, kv{"error", "no herdr-app to ask"})
	}
	listed, err := herdrCall(bin, nil, "ls")
	var window struct {
		Spaces []struct {
			ID     string `json:"id"`
			Active bool   `json:"active"`
			Tabs   []struct {
				ID        string `json:"id"`
				Terminals []struct {
					Terminal string `json:"terminal"`
				} `json:"terminals"`
			} `json:"tabs"`
		} `json:"spaces"`
	}
	if err != nil || json.Unmarshal(listed, &window) != nil {
		return append(row, kv{"renamed", false}, kv{"command", rename("<tab>")}, kv{"error", "herdr-app ls did not answer"}, kv{"isSilent", !hasNoHerdr(err)})
	}
	tab, space, isNew := "", "", false
	for _, s := range window.Spaces {
		if space == "" || s.Active {
			space = s.ID
		}
		for _, candidate := range s.Tabs {
			if slices.ContainsFunc(candidate.Terminals, func(t struct {
				Terminal string `json:"terminal"`
			}) bool {
				return t.Terminal == terminal
			}) {
				tab = candidate.ID
			}
		}
	}
	if tab == "" {
		id := make([]byte, 16)
		rand.Read(id)
		tab, isNew = fmt.Sprintf("tb%x", id), true
		label := []string{"label", terminal, "herdr.space=" + space, "herdr.tab=" + tab}
		hc := hcBin()
		if space == "" || hc == "" {
			return append(row, kv{"renamed", false}, kv{"command", rename("<tab>")}, kv{"error", "the terminal is in no tab, and no herdr space or hc answered to make one"})
		}
		if _, err := herdrCall(hc, nil, label...); err != nil {
			return append(row, kv{"renamed", false}, kv{"command", "hc " + strings.Join(label, " ") + ", then " + rename(tab)}, kv{"error", "the terminal got no tab: " + err.Error()}, kv{"isSilent", errors.Is(err, errHerdrLate)})
		}
	}
	// the window learns of a new tab a moment after its label (live 2026-12-10, thread-tab.ts): retry up to 4 s
	tries := 1
	if isNew {
		tries = 20
	}
	for ; tries > 0; tries-- {
		if _, err = herdrCall(bin, nil, "do", "tab.rename", `{"id":"`+tab+`","name":`+marshal(name)+`}`); err == nil {
			return append(row, kv{"renamed", true}, kv{"command", rename(tab)})
		}
		if errors.Is(err, errHerdrLate) {
			break
		}
		time.Sleep(renamePoll() / 5)
	}
	return append(row, kv{"renamed", false}, kv{"command", rename(tab)}, kv{"error", err.Error()}, kv{"isSilent", errors.Is(err, errHerdrLate)})
}

// renameThread gives a live session the display its record now draws: typed as a /rename into its herdr terminal when
// that terminal sits idle, or handed back as the exact command when it is busy or out of reach. with a wait, a busy
// terminal or a draft in its box is retried until the deadline, then reads pending; a thread still busy after nudgeAfter is
// asked once to end its turn at its next step, and told to resume once renamed — never an Esc or a forced stop. a herdr that
// did not answer is asked again for silence, counted from its first silent answer
// display is read again before each try, so a later rename of the record wins over an earlier one still waiting
func renameThread(sid string, display func() string, wait, nudgeAfter, silence, poll time.Duration) ordered {
	start := time.Now()
	var silentSince time.Time
	isNudged, isTold := false, false
	// a thread that was asked to end its turn is told to resume however the rename ended: landed, failed or timed out
	finish := func(row ordered) ordered {
		if isNudged {
			sent, command, _ := tellThread(sid, "resume")
			row = append(row, kv{"nudged", true}, kv{"resumed", sent})
			if !sent {
				row = append(row, kv{"resumeCommand", command})
			}
		}
		return row
	}
	for {
		row, blocked := renameOnce(sid, display())
		if blocked == "" || wait <= 0 {
			return finish(row)
		}
		if blocked != "silent" {
			silentSince = time.Time{}
		} else if silentSince.IsZero() {
			silentSince = time.Now()
		}
		if blocked == "silent" && time.Since(silentSince) >= silence {
			return finish(row)
		}
		if time.Since(start) > wait {
			return finish(append(row, kv{"pending", true}))
		}
		if !isTold {
			isTold = true
			limit := " as long as it lives"
			if wait != asLongAsItLives {
				limit = fmt.Sprintf(" up to %s, asked to end its turn after %s", wait, nudgeAfter)
			}
			fmt.Fprintf(os.Stderr, "x: %s has %s, so its name waits%s\n", sid, map[string]string{"busy": "a turn running", "draft": "a draft in its box", "silent": "no answer from herdr"}[blocked], limit)
		}
		if blocked == "busy" && !isNudged && time.Since(start) >= nudgeAfter {
			sent, _, err := tellThread(sid, "end your turn at your next step")
			// a send that was cut may have arrived: never twice, and its resume is still due
			isNudged = sent || errors.Is(err, errHerdrLate)
		}
		time.Sleep(poll)
		// cc's own file says a turn still runs: one read each tick, where a try starts herdr's cli several times
		for wait == asLongAsItLives && registeredSession(sid).Status == "busy" {
			time.Sleep(renamePoll())
		}
	}
}

// a plain message to a thread's herdr terminal, as one member writes to another: whether it was sent, and the exact
// command that sends it. a message waits for an empty input box, or it would join dima's draft and send it
func tellThread(sid, text string) (isSent bool, command string, err error) {
	terminal, _, _ := herdrTerminalOf(registeredSession(sid))
	if terminal == "" {
		return false, "", nil
	}
	command = "env -u HC_TERMINAL_ID hc send " + terminal + " " + quote(text)
	if isEmpty, err := isInputBoxEmpty(terminal); !isEmpty {
		return false, command, err
	}
	_, err = herdrCall(hcBin(), nil, "send", terminal, text)
	return err == nil, command, err
}

// how long a thread rename waits for an idle terminal, and how long before it asks the thread to end its turn;
// X_RENAME_WAIT and X_RENAME_NUDGE (seconds) shorten them under X_TEST only
func renameWait() (time.Duration, time.Duration) {
	wait, nudge := 5*time.Minute, 2*time.Minute
	if os.Getenv("X_TEST") != "" {
		if seconds, err := strconv.ParseFloat(os.Getenv("X_RENAME_WAIT"), 64); err == nil {
			wait = time.Duration(seconds * float64(time.Second))
		}
		if seconds, err := strconv.ParseFloat(os.Getenv("X_RENAME_NUDGE"), 64); err == nil {
			nudge = time.Duration(seconds * float64(time.Second))
		}
	}
	return wait, nudge
}

func renamePoll() time.Duration {
	if os.Getenv("X_TEST") != "" {
		return 20 * time.Millisecond
	}
	return time.Second
}

// one try: the row, and why only the moment stood in the way ("busy", "draft", "silent" when herdr did not answer; "" when nothing did), so a later try may land. a slash command
// typed from inside a herdr thread arrives wrapped in an <hc from> tag and never runs, so the send drops HC_TERMINAL_ID
func renameOnce(sid, display string) (ordered, string) {
	row := ordered{{"session", sid}, {"display", display}}
	terminal, idle, err := herdrTerminalOf(registeredSession(sid))
	if err != nil {
		return append(row, kv{"renamed", false}, kv{"command", "/rename " + display + " in the thread's own chat"}, kv{"error", err.Error()}), "silent"
	}
	if terminal == "" {
		return append(row, kv{"renamed", false}, kv{"command", "/rename " + display + " in the thread's own chat: no herdr terminal holds it"}, kv{"noTerminal", true}), ""
	}
	command := "env -u HC_TERMINAL_ID hc send " + terminal + " " + quote("/rename "+display)
	if !idle {
		return append(row, kv{"renamed", false}, kv{"command", command}), "busy"
	}
	// a send waits out a typing pause, then lands in the box after the draft: dima's half-typed prompt would carry it
	isEmpty, err := isInputBoxEmpty(terminal)
	if err != nil {
		return append(row, kv{"renamed", false}, kv{"command", command}, kv{"error", "herdr did not answer hc read: " + oneLine(err.Error())}), "silent"
	}
	if !isEmpty {
		return append(row, kv{"renamed", false}, kv{"command", command}, kv{"why", "its input box holds text, or did not read"}), "draft"
	}
	env := slices.DeleteFunc(os.Environ(), func(pair string) bool { return len(pair) > 15 && pair[:15] == "HC_TERMINAL_ID=" })
	if _, err := herdrCall(hcBin(), env, "send", terminal, "/rename "+display); err != nil {
		return append(row, kv{"renamed", false}, kv{"command", command}, kv{"error", err.Error()}), ""
	}
	return append(row, kv{"renamed", true}, kv{"command", command}), ""
}

// every live place a thread's name sits in besides its record, after the record took it: the herdr tab and cc's name
func renamePlaces(sid, name string, wait, nudgeAfter time.Duration) []ordered {
	return []ordered{{{"place", "record"}, {"renamed", true}}, renameTabOf(sid, name), renameThread(sid, func() string { return name }, wait, nudgeAfter, 0, renamePoll())}
}

// the display a session's record draws now, read fresh from the store; "" when it has no record
func recordDisplay(sid string) string {
	store, err := readThreadStore(threadStorePath())
	if err != nil {
		return ""
	}
	for _, t := range store.Threads {
		if t.SessionID == sid && t.Role != "" && !t.Fallback {
			return threadDisplay(t)
		}
	}
	return ""
}

// a live place that did not take a record's new name follows it in the background, once the thread idles: `x thread sync`,
// detached, so a landing or a dispatch never holds for a busy thread and no surface is left on the old name. under X_TEST
// the call is logged to X_RENAME_FOLLOW instead, so no test starts a process that outlives it
func followRename(sid string) {
	if os.Getenv("X_TEST") != "" {
		if log := os.Getenv("X_RENAME_FOLLOW"); log != "" {
			if f, err := os.OpenFile(log, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil {
				_, _ = fmt.Fprintln(f, "thread sync "+sid)
				_ = f.Close()
			}
		}
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	follow := exec.Command(exe, "thread", "sync", sid)
	follow.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if follow.Start() == nil {
		_ = follow.Process.Release()
	}
}

// renames that did not take, followed in the background, each row saying so; the count of live places left behind. a cc
// name no herdr terminal holds is out of every follow's reach, so it starts none
func followUntaken(sid string, places []ordered) int {
	behind := 0
	for i, place := range places {
		if !placeTook(place) && !rowSays(place, "noTerminal") {
			behind++
			places[i] = append(place, kv{"following", "x thread sync " + sid + " runs in the background and gives it this name once it idles"})
		}
	}
	if behind > 0 {
		followRename(sid)
	}
	return behind
}

// whether a rename row took, or has nothing to take (a thread with no herdr tab)
func placeTook(row ordered) bool {
	return rowSays(row, "renamed") || rowSays(row, "isAbsent")
}

func rowSays(row ordered, key string) bool {
	return slices.ContainsFunc(row, func(field kv) bool { return field.key == key && field.value == true })
}

// one sync a session: an exclusive lock on a file beside the store, which its holder removes before it lets go, so none is
// left behind. a waiter that opened the file just before that removal holds a dead one, so each try checks the path still
// names the file it locked, and tries again when it does not. a file that cannot open runs unlocked
func lockThreadSync(path string) (held bool, release func()) {
	for range 3 {
		lock, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o644)
		if err != nil {
			return true, func() {}
		}
		if syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB) != nil {
			_ = lock.Close()
			return false, func() {}
		}
		locked, lockedErr := lock.Stat()
		named, namedErr := os.Stat(path)
		if lockedErr == nil && namedErr == nil && os.SameFile(locked, named) {
			return true, func() { _ = os.Remove(path); _ = lock.Close() }
		}
		_ = lock.Close()
	}
	return false, func() {}
}

// the live places of a recorded thread take the name its record draws now: the herdr tab, then cc's own name once the
// thread idles, re-read before each try; what a landing or a dispatch leaves behind runs here, detached. it writes no
// record and asks no thread to end its turn, so it needs no caller gate: a detached child outlives the coordinator that
// started it, and its ancestry no longer reads as one. one sync a session at a time; a second leaves it to the first
func threadSyncRun(r *Run, args []string, flags Flags) (any, error) {
	sid := args[0]
	if ticket := flagString(flags, "ticket"); ticket != "" {
		return threadSyncTicket(r, sid, ticket, flagString(flags, "dispatched-at"))
	}
	display := recordDisplay(sid)
	if display == "" {
		return nil, &Fail{Refused: true, Msg: sid + " has no record to sync from", Next: "x thread list"}
	}
	held, release := lockThreadSync(threadStorePath() + "." + sid + ".sync")
	defer release()
	if !held {
		return ordered{{"session", sid}, {"display", display}, {"following", "another sync holds it"}}, nil
	}
	wait := syncWait()
	// a record gone mid-wait keeps its last name: a rename to "" would draw nothing
	current := func() string { return cmp.Or(recordDisplay(sid), display) }
	tab := renameTabOf(sid, display)
	for start := time.Now(); rowSays(tab, "isSilent") && time.Since(start) < min(wait, herdrSilence()); {
		time.Sleep(5 * renamePoll())
		tab = renameTabOf(sid, current())
	}
	places := []ordered{tab}
	if !sameName(registeredSession(sid).Name, display) {
		// a slow poll: each try spawns hc several times. it never asks the thread to end its turn: that is due only at the wait's end
		places = append(places, renameThread(sid, current, wait, wait, herdrSilence(), 5*renamePoll()))
	}
	r.Done(sid+" is "+current(), "")
	for _, place := range places {
		if !placeTook(place) {
			return nil, &Fail{Msg: sid + " is " + current() + " in its record, not in every live place", Next: "x thread rename " + sid + " " + quote(current())}
		}
	}
	return ordered{{"session", sid}, {"display", current()}, {"places", places}}, nil
}

// a turn may run for hours, so a background sync ends with its thread, never on a clock
const asLongAsItLives = time.Duration(math.MaxInt64)

// X_SYNC_WAIT (seconds) bounds a sync under X_TEST only
func syncWait() time.Duration {
	if os.Getenv("X_TEST") != "" {
		if seconds, err := strconv.ParseFloat(os.Getenv("X_SYNC_WAIT"), 64); err == nil {
			return time.Duration(seconds * float64(time.Second))
		}
	}
	return asLongAsItLives
}

type sessionEntry struct {
	SessionID string `json:"sessionId"`
	Name      string `json:"name"`
	Pid       int    `json:"pid"`
	Status    string `json:"status"`
}

// a live session as cc's own registry holds it; empty when none reads
func registeredSession(sid string) sessionEntry {
	files, _ := filepath.Glob(filepath.Join(sessionsDir(), "*.json"))
	for _, file := range files {
		var entry sessionEntry
		if raw, err := os.ReadFile(file); err == nil && json.Unmarshal(raw, &entry) == nil && entry.SessionID == sid && pidAlive(entry.Pid) {
			return entry
		}
	}
	return sessionEntry{}
}

// clearThreadTicket takes a landed ticket off each thread record that names it, so its display drops the unit; a title that
// only spells the role name for a ticket goes with it, or the landed ticket would stay in the name. best effort, since a
// merged lane stands whatever its store says
func clearThreadTicket(id string) (string, error) {
	path := threadStorePath()
	if path == "" {
		return "no thread store", nil
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return "", err
	}
	store, err := readThreadStore(path)
	if err != nil {
		unlock()
		return "", err
	}
	var renamed []thread
	for i := range store.Threads {
		if store.Threads[i].Ticket == id {
			if _, unit, _ := strings.Cut(store.Threads[i].Title, " | "); unit == id && isRoleName(store.Threads[i], store.Threads[i].Title) {
				store.Threads[i].Title = ""
			}
			store.Threads[i].Ticket = ""
			drawNames(&store.Threads[i])
			renamed = append(renamed, store.Threads[i])
		}
	}
	if len(renamed) == 0 {
		unlock()
		return "no record names it", nil
	}
	err = writeThreadStore(path, time.Now(), store.Threads)
	// the store is free before any slow call: every refresh and hook waits on this lock
	unlock()
	if err != nil {
		return "", err
	}
	// a landing never holds for a busy thread: what does not take at once follows in the background
	followed := []string{}
	for _, t := range renamed {
		if followUntaken(t.SessionID, renamePlaces(t.SessionID, t.Display, 0, 0)) > 0 {
			followed = append(followed, t.SessionID)
		}
	}
	detail := plural(len(renamed), "record") + " cleared"
	if len(followed) > 0 {
		detail += ", the live names following once idle: x thread sync " + strings.Join(followed, ", ")
	}
	return detail, nil
}

// the record a rename means: a session id, else the one thread drawing that display; a display two threads draw is refused
func threadToRename(threads []thread, key string) (int, error) {
	isNamed := func(t thread) bool { return t.Role != "" && !t.Fallback }
	if i := slices.IndexFunc(threads, func(t thread) bool { return t.SessionID == key && isNamed(t) }); i >= 0 {
		return i, nil
	}
	var held []int
	for i, t := range threads {
		if isNamed(t) && threadDisplay(t) == key {
			held = append(held, i)
		}
	}
	switch len(held) {
	case 0:
		return -1, &Fail{Refused: true, Msg: key + " is no session id or display with a record to rename: x brief summon gives one", Next: "x thread list"}
	case 1:
		return held[0], nil
	}
	ids := []string{}
	for _, i := range held {
		ids = append(ids, threads[i].SessionID)
	}
	return -1, &Fail{Refused: true, Msg: "«" + key + "» is the display of " + plural(len(ids), "thread") + ": " + strings.Join(ids, ", ") + ". rename one by its session id", Next: "x thread rename " + ids[0] + " " + quote("<name>")}
}

// a rename on dima's word, by session id or display: the record's title, behind summon's caller gate, then the herdr tab
// and the live thread's own /rename; a later refresh keeps the title, since the record carries it. every place is said,
// and any place that did not take the name fails the verb with its exact command
func threadRenameRun(r *Run, args []string, flags Flags) (any, error) {
	if role := flagString(flags, "role"); role != "" {
		if len(args) > 1 {
			return nil, usageFail("--role moves the main seat and takes no new name", "x thread rename <thread> --role main|wing:<n>")
		}
		if err := coordinatorOnly("x thread rename --role"); err != nil {
			return nil, err
		}
		return threadRoleSwitch(r, args[0], role)
	}
	if len(args) < 2 {
		return nil, usageFail("a rename takes the new name, or --role", "x thread rename <sid or display> '<name>'")
	}
	key, title := args[0], strings.TrimSpace(args[1])
	if title == "" {
		return nil, usageFail("an empty name draws nothing", "x thread rename <sid or display> '<name>'")
	}
	// a newline would end the /rename typed into the thread and send the rest as a prompt
	if strings.ContainsFunc(title, unicode.IsControl) {
		return nil, usageFail("a name holds no newline or control character", "x thread rename <sid or display> '<name>'")
	}
	if err := coordinatorOnly("x thread rename"); err != nil {
		return nil, err
	}
	path := threadStorePath()
	if path == "" {
		return nil, &Fail{Msg: "no thread store to write", Next: "x thread list"}
	}
	r.Open("the thread store")
	unlock, err := lockThreadStore(path)
	if err != nil {
		return nil, err
	}
	store, err := readThreadStore(path)
	if err != nil {
		unlock()
		return nil, &Fail{Msg: err.Error(), Next: "jq . " + quote(path)}
	}
	i, err := threadToRename(store.Threads, key)
	if err != nil {
		unlock()
		return nil, err
	}
	sid := store.Threads[i].SessionID
	// a rename to the name the record draws anyway pins nothing, so the next chunk's ticket and a landing still redraw it
	untitled := store.Threads[i]
	untitled.Title = ""
	store.Threads[i].Title = title
	if sameName(threadDisplay(untitled), title) {
		store.Threads[i].Title = ""
	}
	drawNames(&store.Threads[i])
	// every place takes the record's own string, so a name typed with a stray space still reads as one name everywhere
	title = store.Threads[i].Display
	err = writeThreadStore(path, time.Now(), store.Threads)
	unlock()
	if err != nil {
		return nil, &Fail{Msg: "the thread store was not written: " + err.Error(), Next: "x thread list"}
	}
	wait, nudge := renameWait()
	places := renamePlaces(sid, title, wait, nudge)
	followUntaken(sid, places[1:])
	taken, left, next := []string{}, []string{}, ""
	for _, row := range places {
		place, command, why, resumeCommand, isRenamed, isAbsent, isPending := "", "", "", "", false, false, false
		for _, field := range row {
			switch field.key {
			case "place":
				place, _ = field.value.(string)
			case "command":
				command, _ = field.value.(string)
			case "renamed":
				isRenamed, _ = field.value.(bool)
			case "isAbsent":
				isAbsent, _ = field.value.(bool)
			case "why":
				why, _ = field.value.(string)
			case "resumeCommand":
				resumeCommand, _ = field.value.(string)
			case "pending":
				isPending, _ = field.value.(bool)
			}
		}
		// a nudged thread whose «resume» met a draft in its box is left for the caller to send
		if resumeCommand != "" {
			left = append(left, "«resume» left to send: "+resumeCommand)
			next = cmp.Or(next, resumeCommand)
		}
		switch {
		case isRenamed:
			taken = append(taken, cmp.Or(place, "cc name"))
		case isAbsent:
		default:
			label := cmp.Or(place, "cc name")
			if isPending {
				label += " (pending: busy past the wait)"
			}
			entry := label + ": " + command
			if why != "" {
				entry += " — " + why
			}
			left = append(left, entry)
			next = cmp.Or(next, command)
		}
	}
	r.Done(sid+" is "+title, "")
	// the claude apps' card is not read from here: if it still shows the old name, dima renames it by hand to this one
	card := "the claude apps' card, if it still shows the old name: rename it there to the name in the block"
	if r.human {
		fmt.Printf("%s\n\n📋 **copy → claude app card** 📋\n\n```\n%s\n```\n\n✂️ **end** ✂️\n", card, title)
	}
	if len(left) > 0 {
		return nil, &Fail{Msg: sid + " is " + title + " in " + strings.Join(taken, ", ") + ", not yet in " + strings.Join(left, "; "), Next: next}
	}
	return ordered{{"session", sid}, {"display", title}, {"places", places}, {"card", ordered{{"say", card}, {"name", title}}}}, nil
}

// cc's input box on a terminal's screen: the lines between its last two rules, the first led by ❯; true only when that
// box reads and holds nothing past the ❯
func isInputBoxEmpty(terminal string) (bool, error) {
	screen, err := herdrCall(hcBin(), nil, "read", terminal, "--lines", "0")
	if err != nil {
		return false, err
	}
	var rules []int
	lines := strings.Split(string(screen), "\n")
	for i, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), strings.Repeat("─", 10)) {
			rules = append(rules, i)
		}
	}
	if len(rules) < 2 {
		return false, nil
	}
	box := lines[rules[len(rules)-2]+1 : rules[len(rules)-1]]
	first, isPrompt := strings.CutPrefix(strings.TrimSpace(strings.Join(box, "\n")), "❯")
	return isPrompt && strings.TrimSpace(first) == "", nil
}

// the herdr terminal a session runs in, and whether its claude is between turns; "" when herdr holds none. a turn that ended
// with background shells running reads as working in herdr, as shell in cc's registry. an error is a herdr that did not answer, so
// whether it holds the session is not known; a machine with no herdr holds none
func herdrTerminalOf(session sessionEntry) (address string, isIdle bool, err error) {
	bin := hcBin()
	if session.Pid == 0 || bin == "" {
		return "", false, nil
	}
	listed, err := herdrCall(bin, nil, "ls", "--json")
	if hasNoHerdr(err) {
		return "", false, nil
	}
	var all struct {
		Terminals []struct {
			Address string `json:"address"`
			Agent   string `json:"agent"`
		} `json:"terminals"`
	}
	if err := errors.Join(err, json.Unmarshal(listed, &all)); err != nil {
		return "", false, fmt.Errorf("herdr did not answer hc ls: %s", oneLine(err.Error()))
	}
	var unread error
	for _, t := range all.Terminals {
		if t.Agent != "claude-code" {
			continue
		}
		got, err := herdrCall(bin, nil, "get", t.Address, "--json")
		var one struct {
			Pid    int `json:"pid"`
			Status struct {
				State string `json:"state"`
			} `json:"status"`
		}
		if err := errors.Join(err, json.Unmarshal(got, &one)); err != nil {
			unread = fmt.Errorf("herdr did not answer hc get %s: %s", t.Address, oneLine(err.Error()))
			if errors.Is(err, errHerdrLate) {
				break
			}
			continue
		}
		if one.Pid == session.Pid {
			return t.Address, one.Status.State == "done" || one.Status.State == "idle" || one.Status.State == "working" && session.Status == "shell", nil
		}
	}
	return "", false, unread
}
