package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// registryWorld points the registry and the thread store at fixtures, so its tests are serial
func registryWorld(t *testing.T, store string, files map[string]string) {
	t.Helper()
	sessions, threads := t.TempDir(), filepath.Join(t.TempDir(), "threads.json")
	for name, body := range files {
		write(t, filepath.Join(sessions, name), body)
	}
	write(t, threads, `{"v":1,"threads":[`+store+`]}`)
	t.Setenv("X_SESSIONS", sessions)
	t.Setenv("X_THREADS", threads)
	t.Setenv("X_PROJECTS", t.TempDir())
}

// FRM-785 C6: this mac hands a dead session's pid to another process, so its file reads dead in every verb that asks
func TestEveryVerbReadsAReusedPidAsADeadSession(t *testing.T) {
	const reused = "Mon Jan  1 00:00:00 2001"
	pid := os.Getpid()
	registryWorld(t, "", map[string]string{
		"1.json": fmt.Sprintf(`{"sessionId":"gone","pid":%d,"procStart":%q,"name":"⚡ 🔧 cli | FRM-1","status":"busy"}`, pid, reused),
		"2.json": fmt.Sprintf(`{"sessionId":"here","pid":%d,"procStart":%q,"name":"a thread","status":7}`, pid, ownProcStart(t)),
		"3.json": fmt.Sprintf(`{"sessionId":"no-start","pid":%d}`, pid),
	})

	listed := map[string]bool{}
	for _, row := range joinThreads(time.Now(), nil) {
		listed[row.SessionID] = true
	}
	live, _ := statsLive(os.Getenv("X_SESSIONS"))
	names := liveNames()
	older := fmt.Sprint(olderCopies(t.TempDir(), "9.9.9"))
	for sid, want := range map[string]bool{"gone": false, "here": true, "no-start": true} {
		_, isNamed := names[sid]
		for verb, got := range map[string]bool{
			"thread list":           listed[sid],
			"thread rename":         registeredSession(sid).Pid == pid,
			"lane dispatch, a role": threadRoleRefusal(nil, sid, "codie") == nil,
			"lane dispatch, names":  isNamed,
			"fleet stats":           live[sid] == pid,
		} {
			if got != want {
				t.Errorf("%s reads %s as alive %v, want %v", verb, sid, got, want)
			}
		}
	}
	if strings.Contains(older, "FRM-1") || !strings.Contains(older, "a thread") {
		t.Errorf("plugin names %s, want the live thread alone", older)
	}
	if !(thread{Pid: pid, ProcStart: "Mon Jan 1 00:00:00 2001"}).isGone() || (thread{Pid: pid, ProcStart: ownProcStart(t)}).isGone() || (thread{Pid: pid}).isGone() {
		t.Error("a record is gone once its pid started at another time, and only then")
	}
}

// a resume leaves the old file behind: one session, its live file, the later one of two
func TestASessionInTwoFilesIsOneAndItsLiveFileAnswers(t *testing.T) {
	pid, start := os.Getpid(), ownProcStart(t)
	registryWorld(t, `{"sessionId":"twice","role":"codie","coordinator":"clio-main","display":"n"}`, map[string]string{
		"1.json": `{"sessionId":"twice","pid":99999999,"startedAt":9,"status":"idle"}`,
		"2.json": fmt.Sprintf(`{"sessionId":"twice","pid":%d,"procStart":%q,"startedAt":1,"status":"idle"}`, pid, start),
		"3.json": fmt.Sprintf(`{"sessionId":"twice","pid":%d,"procStart":%q,"startedAt":2,"status":"busy"}`, pid, start),
		"4.json": `{"sessionId":"twice","pid":99999999,"startedAt":8,"status":"idle"}`,
	})
	if got := registeredSession("twice"); got.Pid != pid || got.Status != "busy" {
		t.Errorf("the rename reads %+v, want the later live file", got)
	}
	seen, err := hangSeeAll()
	if rows := joinThreads(time.Now(), nil); len(rows) != 1 || err != nil || len(seen) != 1 || !seen[0].Alive {
		t.Errorf("thread list %+v, the hang tick %+v (%v), want one live row each", rows, seen, err)
	}
}

// a file caught halfway through its write says nothing: the row, and what was told of it, stand to the next tick
func TestATornSessionFileTellsNoAlarmTwice(t *testing.T) {
	pid := os.Getpid()
	registryWorld(t, fmt.Sprintf(`{"sessionId":"s1","pid":%d,"role":"codie","coordinator":"clio-main","display":"⚡ 🔧 mods | FRM-9"}`, pid), nil)
	file := filepath.Join(os.Getenv("X_SESSIONS"), fmt.Sprint(pid)+".json")
	whole := fmt.Sprintf(`{"sessionId":"s1","pid":%d,"status":"waiting","waitingFor":"permission prompt","statusUpdatedAt":%d}`, pid, t0)
	status, told := hangStatus{Stamp: t0, Awake: t0 - 60*minuteMs, Boot: 1}, ""
	for m, body := range []string{whole, whole, whole, whole, whole[:40], whole, whole} {
		write(t, file, body)
		seen, err := hangSeeAll()
		if err != nil {
			t.Fatal(err)
		}
		for i := range seen {
			seen[i].Words = func() herdrDialog { return herdrDialog{} }
		}
		next, events := hangStep(status, hangVanished(status, seen, pidAlive), laneFacts{}, t0+int64(m+1)*minuteMs, 1, testKnobs)
		status, told = next, told+kinds(events)
	}
	if told != "dialog→clio-main" {
		t.Errorf("told %q over a torn read, want the dialog once", told)
	}
}
