package main

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// a signed start: the record waits in the store for a session of its id, days past a summon's launch wait
func TestReservedRecordWaitsForItsTimeThroughEveryRewrite(t *testing.T) {
	t.Parallel()
	now := time.Now()
	store := filepath.Join(t.TempDir(), "threads.json")
	waiting := reservedThread{thread{SessionID: "sid-job", Role: "coordinator", At: now.Add(-time.Hour).UnixMilli()}, now.UnixMilli(), now.Add(time.Hour).UnixMilli()}
	for _, c := range []struct {
		name string
		at   time.Time
		want int
	}{
		{"kept past the launch wait", now, 1},
		{"kept through the next rewrite", now.Add(30 * time.Minute), 1},
		{"dropped after its time", now.Add(2 * time.Hour), 0},
	} {
		if err := writeThreadStore(store, c.at, threadStore{Reserved: []reservedThread{waiting}}); err != nil {
			t.Fatal(err)
		}
		got, err := readThreadStore(store)
		if err != nil || len(got.Reserved) != c.want || len(got.Threads) != 0 {
			t.Errorf("%s: %+v, %v, want %d reserved and no thread", c.name, got, err, c.want)
		}
	}
}

func TestBriefSummonReservedRecordHasNoEffectUntilItsSessionIsLive(t *testing.T) {
	t.Parallel()
	w := newSummonWorld(t)
	sessions, store := t.TempDir(), filepath.Join(t.TempDir(), "threads.json")
	env := []string{"X_THREADS=" + store, "X_SESSIONS=" + sessions}
	reserve := func() string {
		got := w.summonStanding(t, "coordinator", env, append(reserveSpan(-time.Hour, 72*time.Hour), "--role", "coordinator", paneArgv(w, "🦉 clio"))...)
		sid, _ := got.data["sessionId"].(string)
		if got.code != 0 || sid == "" {
			t.Fatalf("exit %d:\n%s", got.code, got.stdout)
		}
		return sid
	}
	first, sid := reserve(), reserve()

	// a clio with no record keeps her name fallback while the reservation waits
	write(t, filepath.Join(sessions, "hand.json"), fmt.Sprintf(`{"sessionId":"sid-hand","pid":%d,"name":"🦉 clio"}`, os.Getpid()))
	hand := listedThread(t, env, "sid-hand")
	waiting := listedThread(t, env, sid)
	// her herdr layout still starts one: no live coordinator record
	pane := scriptX(t, append(env, "HOME="+w.home, "X_STATE="+w.state, "X_FRAME_ROOT="+w.frame, "HC_TERMINAL_ID=t1", "X_SESSIONS="+t.TempDir()), "brief", "summon", "--apply", "--role", "coordinator", paneArgv(w, "🦉 clio"))
	held, err := readThreadStore(store)

	if hand.data["role"] != "coordinator" || hand.data["fallback"] != true {
		t.Errorf("the clio with no record reads %v, want her name fallback", hand.data)
	}
	if waiting.code != 1 {
		t.Errorf("thread list shows the waiting record: %v", waiting.data)
	}
	if pane.code != 0 {
		t.Errorf("her herdr start: exit %d, the reservation counted as a live coordinator:\n%s", pane.code, pane.out)
	}
	if err != nil || len(held.Reserved) != 1 || held.Reserved[0].SessionID != sid || first == sid {
		t.Fatalf("reserved %+v, %v, want only the second, %s", held.Reserved, err, sid)
	}

	resumed := fmt.Sprintf(`{"sessionId":"%s","pid":%d,"name":"🦉 clio","procStart":"%s"}`, sid, os.Getpid(), ownProcStart(t))
	write(t, filepath.Join(sessions, "hand.json"), resumed)
	live := listedThread(t, env, sid)
	listedThread(t, env, sid)
	held, err = readThreadStore(store)
	isSid := func(t thread) bool { return t.SessionID == sid }
	count := len(slices.DeleteFunc(slices.Clone(held.Threads), func(t thread) bool { return !isSid(t) }))

	if live.data["role"] != "coordinator" || live.data["fallback"] == true || live.data["display"] != "🦉 clio" || live.data["dispatchedAt"] == nil {
		t.Errorf("the live session reads %v, want the coordinator's record", live.data)
	}
	i := slices.IndexFunc(held.Threads, isSid)
	if err != nil || len(held.Reserved) != 1 || count != 1 || ownerLabel(held.Threads[i]) != "clio-main" {
		t.Fatalf("the store holds %+v, %v, want the one record under threads and the reservation kept", held, err)
	}

	// the session dies, then resumes under its id: the reservation gives it the role again
	if err := os.Remove(filepath.Join(sessions, "hand.json")); err != nil {
		t.Fatal(err)
	}
	dead := listedThread(t, env, sid)
	write(t, filepath.Join(sessions, "hand.json"), resumed)
	again := listedThread(t, env, sid)

	if dead.code != 1 || again.data["role"] != "coordinator" {
		t.Errorf("dead %v, resumed %v, want it gone and then the coordinator again", dead.data, again.data)
	}
}

// the flags of a reservation from and until that far from now
func reserveSpan(from, until time.Duration) []string {
	at := func(d time.Duration) string { return time.Now().Add(d).Format(time.RFC3339) }
	return []string{"--reserve-from", at(from), "--reserve-until", at(until)}
}

func TestBriefSummonReservedIDStartedEarlyGetsNoRole(t *testing.T) {
	t.Parallel()
	w := newSummonWorld(t)
	sessions, store := t.TempDir(), filepath.Join(t.TempDir(), "threads.json")
	env := []string{"X_THREADS=" + store, "X_SESSIONS=" + sessions}

	got := w.summonStanding(t, "coordinator", env, append(reserveSpan(time.Hour, 72*time.Hour), "--role", "coordinator", paneArgv(w, "🦉 clio"))...)
	sid, _ := got.data["sessionId"].(string)
	raw, err := os.ReadFile(store)
	write(t, filepath.Join(sessions, "early.json"), fmt.Sprintf(`{"sessionId":"%s","pid":%d,"name":"a member"}`, sid, os.Getpid()))
	early := listedThread(t, env, sid)

	if got.code != 0 || early.code != 0 || early.data["role"] != nil {
		t.Errorf("exit %d, the early session reads %v, want no role:\n%s", got.code, early.data, got.stdout)
	}
	if err != nil || !strings.Contains(string(raw), `"threads":[]`) {
		t.Errorf("a first write into no store reads %s, %v, want an empty threads list", raw, err)
	}
}

func TestBriefSummonReserveCancel(t *testing.T) {
	t.Parallel()
	w := newSummonWorld(t)
	store := filepath.Join(t.TempDir(), "threads.json")
	env := []string{"X_THREADS=" + store, "X_SESSIONS=" + t.TempDir()}
	for _, role := range []string{"coordinator", "adviser"} {
		name := map[string]string{"coordinator": "🦉 clio", "adviser": "🐦‍⬛ crow"}[role]
		w.summonStanding(t, "coordinator", env, append(reserveSpan(0, time.Hour), "--role", role, paneArgv(w, name))...)
	}
	cancel := func(caller string) ran {
		return w.summonStanding(t, caller, env, "--role", "coordinator", "--reserve-cancel")
	}

	codie := cancel("codie")
	kept, _ := readThreadStore(store)
	first, second := cancel("coordinator"), cancel("coordinator")
	left, _ := readThreadStore(store)

	if codie.code != 1 || len(kept.Reserved) != 2 {
		t.Errorf("a codie's cancel: exit %d, %+v, want a refusal that drops nothing:\n%s", codie.code, kept.Reserved, codie.stdout)
	}
	if first.code != 0 || first.data["cancelled"] != true || len(left.Reserved) != 1 || left.Reserved[0].Role != "adviser" {
		t.Errorf("cancel: exit %d, %+v, want only the adviser left:\n%s", first.code, left.Reserved, first.stdout)
	}
	if second.code != 0 || second.data["cancelled"] != false {
		t.Errorf("none waiting: exit %d, want ok saying so:\n%s", second.code, second.stdout)
	}
}

func TestBriefSummonReserveUntilRefusals(t *testing.T) {
	t.Parallel()
	w := newSummonWorld(t)
	store := filepath.Join(t.TempDir(), "threads.json")
	env := []string{"X_THREADS=" + store, "X_SESSIONS=" + t.TempDir()}
	soon := time.Now().Add(time.Hour).Format(time.RFC3339)
	past := time.Now().Add(-time.Hour).Format(time.RFC3339)
	line := paneArgv(w, "🦉 clio")
	// a whole line but for the named value
	timed := func(from, until string) []string {
		return []string{"--role", "coordinator", "--reserve-from=" + from, "--reserve-until=" + until, line}
	}
	for _, c := range []struct {
		name, caller string
		code         int
		args         []string
	}{
		{"a codie", "codie", 1, timed(past, soon)},
		{"a past time", "coordinator", 2, timed("2020-01-01T00:00:00Z", past)},
		{"no time", "coordinator", 2, timed(past, "friday")},
		{"no zone", "coordinator", 2, timed(past, "2099-01-01T00:00:00")},
		{"past 8 days", "coordinator", 2, timed(past, time.Now().Add(9*24*time.Hour).Format(time.RFC3339))},
		{"an empty until", "coordinator", 2, timed(past, "")},
		{"an empty from", "coordinator", 2, timed("", soon)},
		{"an empty until alone", "coordinator", 2, []string{"--role", "coordinator", "--reserve-until=", line}},
		{"from after until", "coordinator", 2, timed(soon, soon)},
		{"until alone", "coordinator", 2, []string{"--role", "coordinator", "--reserve-until", soon, line}},
		{"from alone", "coordinator", 2, []string{"--role", "coordinator", "--reserve-from", past, line}},
		{"no role", "coordinator", 2, []string{"--reserve-from", past, "--reserve-until", soon, line}},
		{"a running session", "coordinator", 2, []string{"--role", "coordinator", "--reserve-from", past, "--reserve-until", soon, "--session", "sid-1"}},
		{"cancel with a command", "coordinator", 2, []string{"--role", "coordinator", "--reserve-cancel", line}},
		{"cancel with a time", "coordinator", 2, []string{"--role", "coordinator", "--reserve-cancel", "--reserve-until", soon}},
	} {
		if got := w.summonStanding(t, c.caller, env, c.args...); got.code != c.code {
			t.Errorf("%s: exit %d, want %d:\n%s", c.name, got.code, c.code, got.stdout)
		}
	}
	check := xIn(t, w.repo, asCaller(t, append(env, "HOME="+w.home), "coordinator"), "brief", "summon", "--role", "coordinator", "--reserve-from", past, "--reserve-until", soon, line)
	if check.code != 2 {
		t.Errorf("without --apply: exit %d, want 2:\n%s", check.code, check.stdout)
	}
	if got, _ := readThreadStore(store); len(got.Reserved) != 0 || len(got.Threads) != 0 {
		t.Errorf("a refused call wrote %+v", got)
	}
}
