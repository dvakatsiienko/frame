package main

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const unreadAt = int64(1_765_000_000_000)

func ledgerOf(t *testing.T, sid string, lines ...string) string {
	t.Helper()
	dir := t.TempDir()
	if len(lines) > 0 {
		write(t, filepath.Join(dir, sid+".jsonl"), strings.Join(lines, "\n")+"\n")
	}
	return dir
}

func turnRowIn(t *testing.T, events, sid, ended string, end int64) {
	t.Helper()
	day := time.UnixMilli(end).UTC().Format("2006-01-02")
	raw, _ := json.Marshal(turnRow{Sid: sid, Start: end - 1000, End: end, Ended: ended})
	write(t, filepath.Join(events, day, sid+"."+time.UnixMilli(end).Format("150405")+".json"), string(raw))
}

func heldLine(at int64) string {
	return `{"at":` + itoa64(at) + `,"from":"🔧 codie","tag":"[ask]","verdict":"held","to":"sid-m"}`
}

// exits 2 and 3: a message waits until a turn of its receiver answers after it reached one; a logged note never waits
func TestUnreadOfCountsOnlyWhatNoTurnRead(t *testing.T) {
	t.Parallel()
	delivered := `{"at":` + itoa64(unreadAt+500) + `,"from":"🔧 codie","heldAt":` + itoa64(unreadAt) + `,"tag":"[ask]","verdict":"delivered"}`
	passed := `{"at":` + itoa64(unreadAt) + `,"from":"🦉 clio","tag":"","verdict":"passed"}`
	for _, c := range []struct {
		name    string
		lines   []string
		turn    string // a turn's ended word, landing 2 s after the message
		waiting int
	}{
		{"held and never delivered", []string{heldLine(unreadAt)}, "answer", 1},
		{"delivered with no turn after", []string{heldLine(unreadAt), delivered}, "", 1},
		{"delivered, then an answered turn", []string{heldLine(unreadAt), delivered}, "answer", 0},
		{"passed, then an aborted turn", []string{passed}, "aborted", 1},
		{"passed, then a refusal turn", []string{passed}, "refusal", 0},
		{"a logged turn-end note", []string{`{"at":` + itoa64(unreadAt) + `,"from":"🔧 codie","tag":"[done]","verdict":"logged"}`}, "", 0},
		{"no file for the session", nil, "", 0},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			ledger, events := ledgerOf(t, "sid-m", c.lines...), t.TempDir()
			if c.turn != "" {
				turnRowIn(t, events, "sid-m", c.turn, unreadAt+2000)
				turnRowIn(t, events, "sid-other", "answer", unreadAt+3000)
			}
			waiting, err := unreadOf(ledger, events, unreadRead{sid: "sid-m", reader: "sid-m"}, time.UnixMilli(unreadAt+60_000))
			if err != nil || len(waiting) != c.waiting {
				t.Errorf("waiting %v, err %v; want %d", waiting, err, c.waiting)
			}
		})
	}
}

// exit 1: no ledger is a refusal naming it, never a pass
func TestUnreadOfFailsClosedWithNoLedger(t *testing.T) {
	t.Parallel()
	for _, ledger := range []string{"", filepath.Join(t.TempDir(), "gone")} {
		if _, err := unreadOf(ledger, t.TempDir(), unreadRead{sid: "sid-m", reader: "sid-m"}, time.Now()); err == nil || !strings.Contains(err.Error(), "no delivery ledger") {
			t.Errorf("%q: err %v, want «no delivery ledger»", ledger, err)
		}
	}
}

// exit 4: the lane coordinator's session is read beside the merger's
func TestUnreadSessionsAddsTheLaneCoordinator(t *testing.T) {
	t.Parallel()
	threads := []thread{
		{SessionID: "sid-codie", Role: "codie", Ticket: "FRM-1", Coordinator: "clio-wing-2"},
		{SessionID: "sid-main", Role: "coordinator"},
		{SessionID: "sid-wing", Role: "wing", Wing: 2},
	}
	if got := sidsOf(unreadSessions("sid-tilde", "FRM-1", threads, threads)); got != "sid-tilde,sid-wing" {
		t.Errorf("sessions %v, want the merger and wing 2", got)
	}
	if got := sidsOf(unreadSessions("sid-tilde", "FRM-9", threads, threads)); got != "sid-tilde" {
		t.Errorf("another ticket's coordinator joined: %v", got)
	}
	stopped := []thread{{SessionID: "sid-codie", Role: "codie", Ticket: "FRM-1", Coordinator: "tilde"}}
	if got := sidsOf(unreadSessions("sid-main", "FRM-1", stopped, stopped)); got != "gone tilde" {
		t.Errorf("sessions %v, want the stopped tilde named, never a pass", got)
	}
}

func sidsOf(reads []unreadRead, gone string) string {
	if gone != "" {
		return "gone " + gone
	}
	var sids []string
	for _, u := range reads {
		sids = append(sids, u.sid)
	}
	return strings.Join(sids, ",")
}

// exit 7: after a takeover, a held warning to the stopped tilde is unread for the new coordinator until its next turn
func TestUnreadCarriesAStoppedCoordinatorsHeldWarningToItsSuccessor(t *testing.T) {
	t.Parallel()
	threads := []thread{
		{SessionID: "sid-a-sixth", Role: "sixth-sense", Ticket: "FRM-1", Coordinator: "clio-main"},
		{SessionID: "sid-codie", Role: "codie", Ticket: "FRM-1", Coordinator: "clio-main", CoordinatorFrom: "sid-tilde", CoordinatorTakenAt: unreadAt + 1000},
		{SessionID: "sid-main", Role: "coordinator"},
	}
	reads, gone := unreadSessions("sid-main", "FRM-1", threads, threads[2:])
	if got := sidsOf(reads, gone); got != "sid-main,sid-tilde" {
		t.Fatalf("sessions %v, want main and the stopped tilde", got)
	}
	ledger, events := ledgerOf(t, "sid-tilde", heldLine(unreadAt)), t.TempDir()
	now := time.UnixMilli(unreadAt + 60_000)
	if waiting, err := unreadOf(ledger, events, reads[1], now); err != nil || len(waiting) != 1 {
		t.Fatalf("waiting %v, err %v; want the held warning unread for main", waiting, err)
	}
	turnRowIn(t, events, "sid-main", "answer", unreadAt+500)
	if waiting, _ := unreadOf(ledger, events, reads[1], now); len(waiting) != 1 {
		t.Errorf("a turn before the takeover read it: %v", waiting)
	}
	turnRowIn(t, events, "sid-main", "answer", unreadAt+2000)
	if waiting, _ := unreadOf(ledger, events, reads[1], now); len(waiting) != 0 {
		t.Errorf("main's turn after the takeover left %v unread", waiting)
	}
}

// exits 1, 2 and 5: merge-auto refuses past an unread message or with no session id, and override skips neither
func TestMergeAutoWaitsOnAnUnreadMessageEvenUnderOverride(t *testing.T) {
	t.Parallel()
	w, _ := overrideWorld(t, prsOn(), "script/foo.ts")
	ledger := ledgerOf(t, "sid-merger", heldLine(time.Now().UnixMilli()-60_000))

	got := xIn(t, w.clone, append(w.env, "X_DELIVERY_LEDGER="+ledger), "lane", "merge-auto", "7", "--apply")
	if merges := w.hub.sent("PUT "); got.code != 1 || len(merges) != 0 || !strings.Contains(got.stdout, "[ask] from 🔧 codie at") {
		t.Errorf("exit %d, %d merge calls, want a refusal naming the ask:\n%s", got.code, len(merges), got.stdout)
	}

	got = xIn(t, w.clone, append(w.env, "CLAUDE_CODE_SESSION_ID="), "lane", "merge-auto", "7", "--apply")
	if merges := w.hub.sent("PUT "); got.code != 1 || len(merges) != 0 || !strings.Contains(got.stdout, "CLAUDE_CODE_SESSION_ID is unset") {
		t.Errorf("exit %d, %d merge calls, want a refusal naming the missing session id:\n%s", got.code, len(merges), got.stdout)
	}
}

// exit 5: a quick lane's land refuses before any stamp while a message waits
func TestLandedRefusesAQuickLaneWithAnUnreadMessage(t *testing.T) {
	t.Parallel()
	w, head := quickWorld(t)
	*w.body = strings.ReplaceAll(*w.body, ", sixth sense s2", "")
	body, _ := json.Marshal("- **proven**: go test ok\n- **not checked**: his eyes\nverified: " + short(head))
	*w.comments = `[{"body":` + string(body) + `}]`
	ledger := ledgerOf(t, "sid-lander", heldLine(time.Now().UnixMilli()-60_000))

	envelope, got := runLinear(t, w.server, []string{"X_STATE=" + w.state, "X_FRAME_ROOT=" + w.repo, stubTools(t, wishCoverGreen),
		"X_DELIVERY_LEDGER=" + ledger, "X_EVENTS=" + t.TempDir(), "X_THREADS=" + filepath.Join(t.TempDir(), "threads.json"), "CLAUDE_CODE_SESSION_ID=sid-lander"},
		"lane", "landed", "FRM-1", "--repo", w.repo, "--apply")

	if out := linesOf(envelope); got.code != 1 || !strings.Contains(out, "nothing was stamped") || !strings.Contains(out, "[ask] from 🔧 codie") {
		t.Fatalf("exit %d, want a refusal naming the ask:\n%s", got.code, out)
	}
	if !exists(filepath.Join(w.repo, ".scratch/lane-1/spec.md")) {
		t.Error("the spec was archived past an unread message")
	}
}
