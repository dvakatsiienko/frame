package main

import (
	"encoding/json"
	"path/filepath"
	"slices"
	"strconv"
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
			waiting, err := unreadOf(ledger, events, unreadRead{sid: "sid-m", reader: "sid-m"}, nil, time.UnixMilli(unreadAt+60_000))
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
		if _, err := unreadOf(ledger, t.TempDir(), unreadRead{sid: "sid-m", reader: "sid-m"}, nil, time.Now()); err == nil || !strings.Contains(err.Error(), "no delivery ledger") {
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
	if waiting, err := unreadOf(ledger, events, reads[1], nil, now); err != nil || len(waiting) != 1 {
		t.Fatalf("waiting %v, err %v; want the held warning unread for main", waiting, err)
	}
	turnRowIn(t, events, "sid-main", "answer", unreadAt+500)
	if waiting, _ := unreadOf(ledger, events, reads[1], nil, now); len(waiting) != 1 {
		t.Errorf("a turn before the takeover read it: %v", waiting)
	}
	turnRowIn(t, events, "sid-main", "answer", unreadAt+2000)
	if waiting, _ := unreadOf(ledger, events, reads[1], nil, now); len(waiting) != 0 {
		t.Errorf("main's turn after the takeover left %v unread", waiting)
	}
}

// FRM-572: what the old coordinator's own turn read stays read, whoever runs the lane now and whether or not it still lives
func TestUnreadKeepsWhatTheOldCoordinatorReadItself(t *testing.T) {
	t.Parallel()
	const takenAt = unreadAt + 10_000
	delivered := `{"at":` + itoa64(unreadAt+500) + `,"from":"🔧 codie","heldAt":` + itoa64(unreadAt) + `,"tag":"[ask]","verdict":"delivered"}`
	passedToOldID := `{"at":` + itoa64(unreadAt) + `,"from":"🔧 codie","tag":"[ask]","verdict":"passed","to":"sid-before-clear","toName":"🪼 tilde"}`
	type turn struct {
		sid string
		end int64
	}
	for _, c := range []struct {
		name    string
		lines   []string
		old     string // a line in the file of the id it had before a /clear
		turn    turn
		waiting int
	}{
		{"its turn before the takeover", []string{heldLine(unreadAt), delivered}, "", turn{"sid-tilde", takenAt - 5000}, 0},
		{"its turn after the takeover", []string{heldLine(unreadAt), delivered}, "", turn{"sid-tilde", takenAt + 5000}, 0},
		{"a message that came after its last turn", []string{heldLine(unreadAt), delivered}, "", turn{"sid-tilde", unreadAt + 400}, 1},
		{"a held message was never shown to it", []string{heldLine(unreadAt)}, "", turn{"sid-tilde", takenAt + 5000}, 1},
		{"the new coordinator's turn before the takeover", []string{heldLine(unreadAt), delivered}, "", turn{"sid-main", takenAt - 5000}, 1},
		{"the new coordinator's turn after the takeover", []string{heldLine(unreadAt), delivered}, "", turn{"sid-main", takenAt + 5000}, 0},
		{"shown to its id before a /clear, whose turn never ended", nil, passedToOldID, turn{"sid-tilde", takenAt - 5000}, 1},
		{"shown to its id before a /clear, which answered", nil, passedToOldID, turn{"sid-before-clear", takenAt - 5000}, 0},
	} {
		for _, isAlive := range []bool{true, false} {
			t.Run(c.name+", alive "+strconv.FormatBool(isAlive), func(t *testing.T) {
				t.Parallel()
				tilde := thread{SessionID: "sid-tilde", Name: "🪼 tilde", Role: "tilde"}
				threads := []thread{
					{SessionID: "sid-codie", Role: "codie", Ticket: "FRM-1", Coordinator: "clio-main", CoordinatorFrom: "sid-tilde", CoordinatorTakenAt: takenAt},
					{SessionID: "sid-main", Role: "coordinator"},
				}
				records := append(slices.Clone(threads), tilde)
				if isAlive {
					threads = records
				}
				reads, _ := unreadSessions("sid-main", "FRM-1", records, threads)
				old := reads[slices.IndexFunc(reads, func(u unreadRead) bool { return u.sid == "sid-tilde" })]
				ledger, events := ledgerOf(t, "sid-tilde", c.lines...), t.TempDir()
				if c.old != "" {
					write(t, filepath.Join(ledger, "sid-before-clear.jsonl"), c.old+"\n")
				}
				turnRowIn(t, events, c.turn.sid, "answer", c.turn.end)

				waiting, err := unreadOf(ledger, events, old, nil, time.UnixMilli(takenAt+60_000))

				if err != nil || len(waiting) != c.waiting {
					t.Errorf("waiting %v, err %v; want %d", waiting, err, c.waiting)
				}
			})
		}
	}
}

// exits 1, 2 and 5: land-on-main refuses past an unread message or with no session id, and override skips neither
func TestMergeAutoWaitsOnAnUnreadMessageEvenUnderOverride(t *testing.T) {
	t.Parallel()
	w, _ := overrideWorld(t, prsOn(), "script/foo.ts")
	ledger := ledgerOf(t, "sid-merger", heldLine(time.Now().UnixMilli()-60_000))

	got := xIn(t, w.clone, append(w.env, "X_DELIVERY_LEDGER="+ledger), "lane", "land-on-main", "7", "--apply")
	if merges := w.hub.sent("PUT "); got.code != 1 || len(merges) != 0 || !strings.Contains(got.stdout, "[ask] from 🔧 codie at") {
		t.Errorf("exit %d, %d merge calls, want a refusal naming the ask:\n%s", got.code, len(merges), got.stdout)
	}

	got = xIn(t, w.clone, append(w.env, "CLAUDE_CODE_SESSION_ID="), "lane", "land-on-main", "7", "--apply")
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

// FRM-792 exits 11 and 12: only mail that may hold this lane back stops it, the rest is named; a hold ends by an answer, not by a read
func TestOnlyALanesOwnNewMailOrAnOpenHoldStopsItsMerge(t *testing.T) {
	t.Parallel()
	const now = unreadAt + 3_600_000
	const start = unreadAt
	line := func(at int64, fromSid, from, tag, verdict, to, toName string) string {
		lane, role := "one", map[string]string{"sid-main": "coordinator", "sid-old": "tilde", "sid-wing": "wing", "sid-codie": "codie"}[fromSid]
		if fromSid == "sid-far" {
			lane = "far"
		}
		if role != "" && to == "sid-main" {
			lane = ""
		}
		return `{"at":` + itoa64(at) + `,"from":"` + from + `","fromSid":"` + fromSid + `","lane":"` + lane + `","role":"` + role + `","tag":"` + tag + `","verdict":"` + verdict + `","to":"` + to + `","toName":"` + toName + `"}`
	}
	const codie, checker, main = "🔧 codie", "🔎 checker", "🦉 clio"
	fresh := start + 60_000
	mail := func(tag, verdict string, at int64) string {
		return line(at, "sid-check", checker, tag, verdict, "sid-main", main)
	}
	hold := mail("hold", "passed", fresh)
	// nobody of the lane holds a designer's role; its last turn ends 2 s after its hold
	emptySeat := strings.Replace(line(fresh, "sid-left", "🎨 left", "hold", "passed", "sid-main", main), `"role":""`, `"role":"designer"`, 1)
	onTicket := func(raw, lane, ticket string) string {
		return strings.Replace(raw, `"lane":"one"`, `"lane":"`+lane+`","ticket":"`+ticket+`"`, 1)
	}
	answerTo := func(sid, name string, at int64) string {
		return line(at, "sid-main", main, "answer", "passed", sid, name)
	}
	for _, c := range []struct {
		name, merger, ticket string
		// the files of the ledger, each by its receiver
		files map[string][]string
		read  bool
		want  string
		stops bool
	}{
		{"an ask of the lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {mail("ask", "held", fresh)}}, false, "ask from " + checker, true},
		{"a warning with no tag", "sid-main", "FRM-1", map[string][]string{"sid-main": {mail("", "held", fresh)}}, false, "a message from " + checker, true},
		{"work done, or on its way", "sid-main", "FRM-1", map[string][]string{"sid-main": {mail("done", "held", fresh), mail("progress", "held", fresh)}}, false, "still unread: done from " + checker, false},
		{"an ask of a member on the lane's other ticket", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-next", "🔎 next", "ask", "held", "sid-main", main)}}, false, "ask from 🔎 next", true},
		{"an ask older than the lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {mail("ask", "held", start-60_000)}}, false, "still unread: ask from " + checker, false},
		{"a branch of a ticket the lane has moved on from", "sid-codie", "FRM-9", map[string][]string{"sid-codie": {line(fresh, "sid-check", checker, "ask", "held", "sid-codie", codie), line(fresh, "sid-far", "🔧 far", "ask", "held", "sid-codie", codie)}}, false, "ask from " + checker, true},
		{"mail of another lane alone", "sid-codie", "FRM-9", map[string][]string{"sid-codie": {line(fresh, "sid-far", "🔧 far", "ask", "held", "sid-codie", codie)}}, false, "no unread message", false},
		{"a coordinator lands a ticket none of its lanes stands on", "sid-main", "FRM-9", map[string][]string{"sid-main": {mail("ask", "held", fresh)}}, false, "ask from " + checker, true},
		{"mail older than every lane of that coordinator", "sid-main", "FRM-9", map[string][]string{"sid-main": {mail("ask", "held", start-60_000), line(start-60_000, "sid-far", "🔧 far", "ask", "held", "sid-main", main)}}, false, "still unread: ask from " + checker, false},
		{"a hold that was read", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}}, true, "it ends by an answer", true},
		{"a hold sent to a coordinator long gone", "sid-main", "FRM-1", map[string][]string{"sid-gone": {strings.ReplaceAll(hold, "sid-main", "sid-gone")}}, false, "[answer] to " + checker, true},
		{"a hold answered to the one who holds", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {answerTo("sid-check", checker, fresh+1000)}}, true, "no unread message", false},
		{"a hold answered to somebody else", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}}, true, "it ends by an answer", true},
		{"an answer from before the hold", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {answerTo("sid-check", checker, fresh-1000)}}, true, "it ends by an answer", true},
		{"a hold from before the last dispatch", "sid-main", "FRM-1", map[string][]string{"sid-main": {mail("hold", "passed", start-60_000)}}, true, "it ends by an answer", true},
		{"a hold whose sender left the lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-gone", "🔎 gone", "hold", "passed", "sid-main", main)}}, true, "[answer] to 🔎 gone", true},
		{"a hold whose sender is gone, its role unknown, answered to one of its lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-gone", "🔎 gone", "hold", "passed", "sid-main", main)}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}}, true, "it ends by an answer", true},
		{"a hold whose sender is gone, its role unknown, answered to each of its lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-gone", "🔎 gone", "hold", "passed", "sid-main", main)}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}, "sid-check": {answerTo("sid-check", checker, fresh+1000)}}, true, "no unread message", false},
		{"a builder's own answer to the one who holds", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {line(fresh+1000, "sid-codie", codie, "answer", "passed", "sid-check", checker)}}, true, "it ends by an answer", true},
		{"a coordinator's hold on another lane she runs", "sid-main", "FRM-1", map[string][]string{"sid-far": {strings.Replace(line(fresh, "sid-main", main, "hold", "passed", "sid-far", "🔧 far"), `"one"`, `"far"`, 1)}}, true, "no unread message", false},
		{"a coordinator's hold she lifts herself", "sid-codie", "FRM-1", map[string][]string{"sid-codie": {line(fresh, "sid-main", main, "hold", "passed", "sid-codie", codie), answerTo("sid-codie", codie, fresh+1000)}}, true, "no unread message", false},
		{"her hold on a builder gone since, answered to the lane", "sid-main", "FRM-1", map[string][]string{"sid-gone": {line(fresh, "sid-main", main, "hold", "passed", "sid-gone", "🔧 gone")}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}}, true, "no unread message", false},
		{"a hold sent on the ticket that lands, its lane gone from the record", "sid-main", "FRM-7", map[string][]string{"sid-main": {onTicket(line(fresh, "sid-gone", "🔎 gone", "hold", "passed", "sid-main", main), "past", "FRM-7")}}, true, "[answer] to 🔎 gone", true},
		{"a hold sent on a ticket of the past, another landing", "sid-main", "FRM-1", map[string][]string{"sid-main": {onTicket(line(fresh, "sid-gone", "🔎 gone", "hold", "passed", "sid-main", main), "past", "FRM-7")}}, true, "no unread message", false},
		{"an unread hold of a member whose line names another lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {onTicket(mail("hold", "held", fresh), "past", "FRM-7")}}, false, "unread: hold from " + checker, true},
		{"a hold answered by a wing", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {line(fresh+1000, "sid-wing", "🦉🪽 clio: wing 2", "answer", "passed", "sid-check", checker)}}, true, "no unread message", false},
		{"a hold answered by a tilde", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {line(fresh+1000, "sid-old", "🪼 tilde", "answer", "passed", "sid-check", checker)}}, true, "no unread message", false},
		{"an answer whose line names no role, by a coordinator on record", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {strings.Replace(answerTo("sid-check", checker, fresh+1000), `"role":"coordinator"`, `"role":""`, 1)}}, true, "no unread message", false},
		{"an answer whose line names no role, by a builder", "sid-main", "FRM-1", map[string][]string{"sid-main": {hold}, "sid-check": {strings.Replace(line(fresh+1000, "sid-codie", codie, "answer", "passed", "sid-check", checker), `"role":"codie"`, `"role":""`, 1)}}, true, "it ends by an answer", true},
		{"a hold of a coordinator gone since, answered by the one it was sent to", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-old", "🪼 tilde", "hold", "passed", "sid-main", main)}, "sid-far": {strings.Replace(answerTo("sid-far", "🔧 far", fresh+1000), `"one"`, `"far"`, 1)}}, true, "no unread message", false},
		{"a hold of a member that ran /clear since, answered to its lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-before", checker, "hold", "passed", "sid-main", main)}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}}, true, "it ends by an answer", true},
		{"a hold of a member renamed and cleared since, answered to its lane", "sid-main", "FRM-1", map[string][]string{"sid-main": {strings.Replace(line(fresh, "sid-before", "🔎 old name", "hold", "passed", "sid-main", main), `"role":""`, `"role":"sixth-sense"`, 1)}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}}, true, "it ends by an answer", true},
		{"a hold of a member renamed and cleared since, answered to the one in its seat", "sid-main", "FRM-1", map[string][]string{"sid-main": {strings.Replace(line(fresh, "sid-before", "🔎 old name", "hold", "passed", "sid-main", main), `"role":""`, `"role":"sixth-sense"`, 1)}, "sid-check": {answerTo("sid-check", checker, fresh+1000)}}, true, "no unread message", false},
		{"a hold of a member renamed and cleared since, answered to the other pair's verifier", "sid-main", "FRM-1", map[string][]string{"sid-main": {strings.Replace(line(fresh, "sid-before", "🔎 old name", "hold", "passed", "sid-main", main), `"role":""`, `"role":"sixth-sense"`, 1)}, "sid-next": {answerTo("sid-next", "🔎 next", fresh+1000)}}, true, "it ends by an answer", true},
		{"a hold and its answer with no sender id", "sid-main", "FRM-1", map[string][]string{"sid-main": {strings.Replace(hold, `"fromSid":"sid-check"`, `"fromSid":""`, 1)}, "sid-check": {strings.Replace(answerTo("sid-check", checker, fresh+1000), `"fromSid":"sid-main"`, `"fromSid":""`, 1)}}, true, "no unread message", false},
		{"a hold with no sender id, another coordinator's answer to its reader", "sid-main", "FRM-1", map[string][]string{"sid-main": {strings.Replace(hold, `"fromSid":"sid-check"`, `"fromSid":""`, 1), strings.Replace(line(fresh+1000, "sid-old", "🪼 tilde", "answer", "passed", "sid-main", main), `"fromSid":"sid-old"`, `"fromSid":""`, 1)}}, true, "it ends by an answer", true},
		{"her hold on a builder that ran /clear since, answered to the lane", "sid-main", "FRM-1", map[string][]string{"sid-before": {line(fresh, "sid-main", main, "hold", "passed", "sid-before", codie)}, "sid-check": {answerTo("sid-check", checker, fresh+1000)}}, true, "it ends by an answer", true},
		{"her hold on a builder gone since, answered to another lane", "sid-main", "FRM-1", map[string][]string{"sid-gone": {line(fresh, "sid-main", main, "hold", "passed", "sid-gone", "🔧 gone")}, "sid-far": {strings.Replace(answerTo("sid-far", "🔧 far", fresh+1000), `"one"`, `"far"`, 1)}}, true, "it ends by an answer", true},
		{"a hold that came in while its answer to an ask was written", "sid-main", "FRM-1", map[string][]string{"sid-main": {mail("hold", "held", fresh)}, "sid-check": {answerTo("sid-check", checker, fresh+1000)}}, false, "unread: hold from " + checker, true},
		{"a hold whose seat is empty, answered to the lane while its sender still worked", "sid-main", "FRM-1", map[string][]string{"sid-main": {emptySeat}, "sid-codie": {answerTo("sid-codie", codie, fresh+1000)}}, true, "it ends by an answer", true},
		{"a hold whose seat is empty, answered to the lane since", "sid-main", "FRM-1", map[string][]string{"sid-main": {emptySeat}, "sid-codie": {answerTo("sid-codie", codie, fresh+3000)}}, true, "no unread message", false},
		{"a hold from one coordinator to the next", "sid-main", "FRM-1", map[string][]string{"sid-main": {line(fresh, "sid-old", "🪼 tilde", "hold", "passed", "sid-main", main)}}, true, "[answer] to 🪼 tilde", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			ledger, events := t.TempDir(), t.TempDir()
			for sid, lines := range c.files {
				write(t, filepath.Join(ledger, sid+".jsonl"), strings.Join(lines, "\n")+"\n")
			}
			if c.read {
				turnRowIn(t, events, "sid-main", "answer", now-1000)
				turnRowIn(t, events, "sid-codie", "answer", now-1000)
			}
			turnRowIn(t, events, "sid-left", "answer", fresh+2000)
			threads := []thread{{SessionID: "sid-main", Name: main, Role: "coordinator"}}
			for sid, name := range map[string]string{"sid-codie": codie, "sid-check": checker} {
				threads = append(threads, thread{SessionID: sid, Name: name, Role: map[string]string{codie: "codie", checker: "sixth-sense"}[name], Lane: "one", Ticket: "FRM-1", Coordinator: "clio-main", DispatchedAt: start})
			}
			threads = append(threads, thread{SessionID: "sid-next", Name: "🔎 next", Role: "sixth-sense", Lane: "one", Ticket: "FRM-2", Coordinator: "clio-main", DispatchedAt: start})

			got := unreadIn(ledger, events, c.merger, c.ticket, isMergeCheck, threads, threads, time.UnixMilli(now))

			if got.OK == c.stops || !strings.Contains(got.Detail, c.want) || strings.Contains(got.Detail, "🔧 far") {
				t.Errorf("ok %v, detail %q; want stops %v and %q", got.OK, got.Detail, c.stops, c.want)
			}
		})
	}
}

// a message held for a stopped earlier session of the reader's name refuses only a lane with a member on record: with none
// (its members moved on to the next ticket) nobody can read it, so the check passes and names it; a live receiver always refuses
func TestUnreadCheckLeavesAMessageForAStoppedSessionOfAnEndedLane(t *testing.T) {
	// serial: t.Setenv, the ledger, the events and the store are the check's env
	const name = "🦉 clio"
	member := `,{"sessionId":"sid-codie","name":"🔧 codie","role":"codie","ticket":"FRM-1"}`
	held := func(fromSid, to string) string {
		return `{"at":` + itoa64(time.Now().UnixMilli()-60_000) + `,"from":"⚡ 🔎 herdr","fromSid":"` + fromSid + `","tag":"answer","verdict":"held","to":"` + to + `","toName":"` + name + `"}`
	}
	for _, c := range []struct {
		name, records, line string
		ok                  bool
		want                string
	}{
		{"no member record, held for a stopped earlier session", "", held("sid-x", "9738aea2-old"), true, "no unread message; left for a stopped session: answer from ⚡ 🔎 herdr at "},
		{"no member record, held for the live reader", "", held("sid-x", "sid-reader"), false, "unread: answer from ⚡ 🔎 herdr at "},
		{"a known member's message held for a stopped session", member, held("sid-codie", "9738aea2-old"), false, "unread: answer from ⚡ 🔎 herdr at "},
	} {
		t.Run(c.name, func(t *testing.T) {
			ledger := ledgerOf(t, "sid-reader")
			write(t, filepath.Join(ledger, "sid-old.jsonl"), c.line+"\n")
			store := filepath.Join(t.TempDir(), "threads.json")
			records := `{"v":1,"threads":[{"sessionId":"sid-reader","name":"` + name + `","role":"coordinator"}` + c.records + `]}`
			write(t, store, records)
			t.Setenv("X_DELIVERY_LEDGER", ledger)
			t.Setenv("X_EVENTS", t.TempDir())
			t.Setenv("X_THREADS", store)

			got := unreadCheck("sid-reader", "FRM-1", isLandedCheck, time.Now())
			// the check's own refresh drops these made-up sessions from the store
			write(t, store, records)
			if merge := unreadCheck("sid-reader", "FRM-1", isMergeCheck, time.Now()); merge.OK || !strings.Contains(merge.Detail, "unread: answer from ⚡ 🔎 herdr at ") {
				t.Errorf("before a merge: ok %v, detail %q; want every waiting message to refuse", merge.OK, merge.Detail)
			}

			if got.OK != c.ok || !strings.Contains(got.Detail, c.want) {
				t.Errorf("ok %v, detail %q; want ok %v and %q", got.OK, got.Detail, c.ok, c.want)
			}
			if c.ok && !strings.HasSuffix(got.Detail, " to 9738aea2") {
				t.Errorf("detail %q does not end with the stopped session's first 8 chars", got.Detail)
			}
		})
	}
}

// the same message held for a stopped earlier session does not hold a stamp: it goes through and the output names it
func TestLandedStampsAQuickLaneAndNamesAMessageLeftForAStoppedSession(t *testing.T) {
	t.Parallel()
	w, head := quickWorld(t)
	*w.body = strings.ReplaceAll(*w.body, ", sixth sense s2", "")
	body, _ := json.Marshal("- **proven**: go test ok\n- **not checked**: his eyes\nverified: " + short(head))
	*w.comments = `[{"body":` + string(body) + `}]`
	write(t, filepath.Join(w.repo, "docs/test-drive/review-rounds.md"), "- FRM-1 · codie · 2 rounds\n")
	*w.body += lookSent
	ledger := ledgerOf(t, "sid-lander")
	write(t, filepath.Join(ledger, "sid-old.jsonl"), `{"at":`+itoa64(time.Now().UnixMilli()-60_000)+`,"from":"⚡ 🔎 herdr","tag":"answer","verdict":"held","to":"9738aea2-old","toName":"🦉 clio"}`+"\n")
	store := filepath.Join(t.TempDir(), "threads.json")
	write(t, store, `{"v":1,"threads":[{"sessionId":"sid-lander","name":"🦉 clio","role":"coordinator"}]}`)

	envelope, got := runLinear(t, w.server, []string{"X_STATE=" + w.state, "X_FRAME_ROOT=" + w.repo, stubTools(t, wishCoverGreen),
		"X_DELIVERY_LEDGER=" + ledger, "X_EVENTS=" + t.TempDir(), "X_THREADS=" + store, "CLAUDE_CODE_SESSION_ID=sid-lander"},
		"lane", "landed", "FRM-1", "--repo", w.repo, "--apply")

	if out := linesOf(envelope); got.code != 0 || !strings.Contains(out, "left for a stopped session: answer from ⚡ 🔎 herdr at ") || !strings.Contains(out, " to 9738aea2") {
		t.Fatalf("exit %d, want the stamp through, naming the left message:\n%s", got.code, out)
	}
	if exists(filepath.Join(w.repo, ".scratch/lane-1/spec.md")) {
		t.Error("the spec stayed unarchived")
	}
}

// clio's round-1 call b: only the lane's own members' messages count, matched by session id or, after their /clear, by
// name; with no lane or no member known, every sender counts
func TestUnreadOfCountsOnlyTheLanesOwnMembers(t *testing.T) {
	t.Parallel()
	records := []thread{
		{SessionID: "sid-codie", Name: "🌗 🔧 mods | FRM-1", Role: "codie", Ticket: "FRM-1", Coordinator: "clio-wing-2"},
		{SessionID: "sid-other", Name: "🌗 🔧 chords | FRM-2", Role: "codie", Ticket: "FRM-2", Coordinator: "clio-main"},
		{SessionID: "sid-wing", Name: "🦉🪽 clio: wing 2", Role: "wing", Wing: 2},
		{SessionID: "sid-main", Name: "🦉 clio", Role: "coordinator"},
	}
	held := func(fromSid, from string) string {
		return `{"at":` + itoa64(unreadAt) + `,"from":"` + from + `","fromSid":"` + fromSid + `","tag":"[ask]","verdict":"held"}`
	}
	outsideDelivered := `{"at":` + itoa64(unreadAt+500) + `,"from":"🌗 🔧 chords | FRM-2","heldAt":` + itoa64(unreadAt) + `,"tag":"[ask]","verdict":"delivered"}`
	for _, c := range []struct {
		name, ticket string
		lines        []string
		waiting      int
	}{
		{"a lane member's held ask", "FRM-1", []string{held("sid-codie", "🌗 🔧 mods | FRM-1")}, 1},
		{"a lane member's ask from an id before its /clear", "FRM-1", []string{held("sid-codie-old", "🌗 🔧 mods | FRM-1")}, 1},
		{"the lane coordinator's held stop", "FRM-1", []string{held("sid-wing", "🦉🪽 clio: wing 2")}, 1},
		{"another lane's held ping", "FRM-1", []string{held("sid-other", "🌗 🔧 chords | FRM-2")}, 0},
		{"another lane's coordinator", "FRM-1", []string{held("sid-main", "🦉 clio")}, 0},
		{"another lane's delivery at the same time releases no member's ask", "FRM-1", []string{held("sid-codie", "🌗 🔧 mods | FRM-1"), held("sid-other", "🌗 🔧 chords | FRM-2"), outsideDelivered}, 1},
		{"no lane known", "", []string{held("sid-other", "🌗 🔧 chords | FRM-2")}, 1},
		{"a lane with no member on record", "FRM-9", []string{held("sid-other", "🌗 🔧 chords | FRM-2")}, 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			ledger, events := ledgerOf(t, "sid-m", c.lines...), t.TempDir()
			turnRowIn(t, events, "sid-m", "answer", unreadAt+2000)
			waiting, err := unreadOf(ledger, events, unreadRead{sid: "sid-m", reader: "sid-m"}, laneMembers(c.ticket, records), time.UnixMilli(unreadAt+60_000))
			if err != nil || len(waiting) != c.waiting {
				t.Errorf("waiting %v, err %v; want %d", waiting, err, c.waiting)
			}
		})
	}
}

// clio's round-1 call e: after a /clear, a message held under the old id and delivered under the new one pairs by the
// thread's registry name, and a turn of the new id reads it
func TestUnreadOfJoinsAThreadsFilesAcrossAClear(t *testing.T) {
	t.Parallel()
	const name = "🦉 clio"
	ledger := ledgerOf(t, "sid-old", `{"at":`+itoa64(unreadAt)+`,"from":"🔧 codie","tag":"[ask]","verdict":"held","to":"sid-old","toName":"`+name+`"}`)
	write(t, filepath.Join(ledger, "sid-new.jsonl"), `{"at":`+itoa64(unreadAt+500)+`,"from":"🔧 codie","heldAt":`+itoa64(unreadAt)+`,"tag":"[ask]","verdict":"delivered","to":"sid-new","toName":"`+name+`"}`+"\n")
	write(t, filepath.Join(ledger, "sid-stranger.jsonl"), `{"at":`+itoa64(unreadAt)+`,"from":"🔧 codie","tag":"[ask]","verdict":"held","to":"sid-stranger","toName":"⭐ starry"}`+"\n")
	events, now := t.TempDir(), time.UnixMilli(unreadAt+60_000)
	turnRowIn(t, events, "sid-new", "answer", unreadAt+2000)
	for _, c := range []struct {
		name    string
		read    unreadRead
		waiting int
	}{
		{"the old id's file joins by name", unreadRead{sid: "sid-new", reader: "sid-new", name: name}, 0},
		{"with no name the old file stays apart", unreadRead{sid: "sid-old", reader: "sid-old"}, 1},
		{"the old id read under its name pairs with the new file", unreadRead{sid: "sid-old", reader: "sid-old", name: name}, 0},
	} {
		if waiting, err := unreadOf(ledger, events, c.read, nil, now); err != nil || len(waiting) != c.waiting {
			t.Errorf("%s: waiting %v, err %v; want %d", c.name, waiting, err, c.waiting)
		}
	}
}

// a live session under the same name is another thread: its file never joins, so its turn reads nothing for this one
func TestUnreadOfNeverJoinsALiveTwinsFile(t *testing.T) {
	t.Parallel()
	const name = "🦉 clio"
	line := func(at int64, verdict, to, extra string) string {
		return `{"at":` + itoa64(at) + `,"from":"🔧 codie","tag":"[ask]","verdict":"` + verdict + `","to":"` + to + `","toName":"` + name + `"` + extra + `}`
	}
	ledger := ledgerOf(t, "sid-new", line(unreadAt, "held", "sid-new", ""), line(unreadAt+500, "delivered", "sid-new", `,"heldAt":`+itoa64(unreadAt)))
	write(t, filepath.Join(ledger, "sid-twin.jsonl"), line(unreadAt, "passed", "sid-twin", "")+"\n")
	events, now := t.TempDir(), time.UnixMilli(unreadAt+60_000)
	turnRowIn(t, events, "sid-twin", "answer", unreadAt+2000)
	read := unreadRead{sid: "sid-new", reader: "sid-new", name: name, live: map[string]bool{"sid-new": true, "sid-twin": true}}
	if waiting, err := unreadOf(ledger, events, read, nil, now); err != nil || len(waiting) != 1 {
		t.Errorf("waiting %v, err %v; want the ask unread, the twin's turn reading nothing for it", waiting, err)
	}
}

// a second dispatch into a lane once moved its start, so mail from before it stopped nothing (FRM-792)
func TestALanesStartOutlivesALaterDispatch(t *testing.T) {
	// serial: t.Setenv, the store is the writer's env
	store := filepath.Join(t.TempDir(), "threads.json")
	t.Setenv("X_THREADS", store)
	at := func(minute int64) time.Time { return time.UnixMilli(unreadAt + minute*60_000) }
	for _, d := range []struct {
		sid, lane string
		minute    int64
	}{{"sid-a", "one", 1}, {"sid-a", "one", 5}, {"sid-b", "one", 9}, {"sid-c", "two", 12}} {
		if err := writeThreadRecord(thread{SessionID: d.sid, Role: "codie", Lane: d.lane, Ticket: "FRM-1"}, at(d.minute), true); err != nil {
			t.Fatal(err)
		}
	}

	got, err := readThreadStore(store)

	began := map[string]int64{}
	for _, one := range got.Threads {
		began[one.SessionID] = (one.LaneSince - unreadAt) / 60_000
	}
	if err != nil || began["sid-a"] != 1 || began["sid-b"] != 1 || began["sid-c"] != 12 {
		t.Errorf("err %v, lanes began at minutes %v; want one at 1 for both of its members, two at 12", err, began)
	}
}
