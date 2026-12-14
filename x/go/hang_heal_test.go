package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

var testKnobs = hangKnobs{DialogMin: 3, HangMin: 10, HoldsStaleMin: 5, LoopRepeat: 5, SleepGapMin: 3, ToolHintMin: 30, ParkedMin: 10, QuietMin: 30, HeldStuckMin: 12}

const t0 = int64(1_796_000_000_000)

func member(status string) hangSeen {
	return hangSeen{SID: "s1", Pid: 7, Status: status, StatusAt: t0, Alive: true,
		Record: &thread{SessionID: "s1", Role: "codie", Coordinator: "clio-main", Display: "⚡ 🔧 mods | FRM-1", Ticket: "FRM-1"},
		Tail:   hangTail{LastWrite: t0}}
}

// ticks the same sessions every minute from t0 to t0+minutes, the status carried between ticks, and returns every event
func tickFor(t *testing.T, minutes int, seen func(now int64) []hangSeen) []hangEvent {
	t.Helper()
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	for m := 0; m <= minutes; m++ {
		now := t0 + int64(m)*minuteMs
		var events []hangEvent
		status, events = hangStep(status, seen(now), nil, now, 1, testKnobs)
		all = append(all, events...)
	}
	return all
}

func kinds(events []hangEvent) string {
	var out []string
	for _, e := range events {
		out = append(out, e.Kind+"→"+e.To)
	}
	return strings.Join(out, " ")
}

func TestHangStepTellsEachStuckStateOnce(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name    string
		minutes int
		seen    func(now int64) hangSeen
		want    string
	}{
		{"a dialog past 3 min is told once, to the coordinator", 8, func(int64) hangSeen {
			s := member("waiting")
			s.WaitingFor = "permission prompt"
			return s
		}, "dialog→clio-main"},
		{"a dialog answered inside 3 min tells nobody", 2, func(int64) hangSeen {
			s := member("waiting")
			s.WaitingFor = "permission prompt"
			return s
		}, ""},
		{"a picker someone opened by hand is no dialog", 8, func(int64) hangSeen {
			s := member("waiting")
			s.WaitingFor = "dialog open"
			return s
		}, ""},
		{"busy with no write for 10 min is a hang, told once", 20, func(int64) hangSeen { return member("busy") }, "hang→clio-main"},
		{"busy and writing is no hang", 20, func(now int64) hangSeen {
			s := member("busy")
			s.Tail.LastWrite = now - minuteMs
			return s
		}, ""},
		{"a background shell after the turn is no hang", 20, func(int64) hangSeen { return member("shell") }, ""},
		{"one call open 30 min is a hint, never a hang", 40, func(int64) hangSeen {
			s := member("busy")
			s.Tail.OpenTool, s.Tail.OpenSince = "Bash", t0
			return s
		}, "tool→clio-main"},
		{"five same calls in a row are one hint", 3, func(int64) hangSeen {
			s := member("busy")
			s.Tail.LastWrite = t0 + 4*minuteMs
			s.Tail.LoopCall, s.Tail.LoopID, s.Tail.LoopCount = "Bash", "toolu_1", 5
			return s
		}, "loop→clio-main"},
		{"main clio on a dialog is told to dima", 4, func(int64) hangSeen {
			s := member("waiting")
			s.WaitingFor = "input needed"
			s.Record = &thread{SessionID: "s1", Role: "coordinator", Display: "🦉 clio"}
			return s
		}, "dialog→dima"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			got := kinds(tickFor(t, c.minutes, func(now int64) []hangSeen { return []hangSeen{c.seen(now)} }))
			if got != c.want {
				t.Fatalf("events %q, want %q", got, c.want)
			}
		})
	}
}

func TestHangStepDialogNamesWhatItAsks(t *testing.T) {
	t.Parallel()
	events := tickFor(t, 3, func(int64) []hangSeen {
		s := member("waiting")
		s.WaitingFor = "permission prompt"
		s.Words = func() herdrDialog { return herdrDialog{Words: "approve Bash: touch x"} }
		return []hangSeen{s}
	})
	if len(events) != 1 || !strings.Contains(events[0].Text, "permission dialog for 3 min: «approve Bash: touch x»") {
		t.Fatalf("events %+v", events)
	}
}

// 14 Dec 12:56: «🩺 unknown: dialog» named no thread and no place, so dima could not find the dialog
func TestHangStepDialogSaysWhereItStands(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, where, want string
	}{
		{"a tab", "frame / 🧪 probe", "probe06 has stood on a permission dialog for 3 min in herdr's tab frame / 🧪 probe (hc read t1k3): «approve Bash: touch x»"},
		{"no tab", "", "probe06 has stood on a permission dialog for 3 min in a herdr pane with no tab (hc read t1k3): «approve Bash: touch x»"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			events := tickFor(t, 3, func(int64) []hangSeen {
				s := member("waiting")
				s.Record.Display = "unknown"
				s.WaitingFor = "permission prompt"
				s.Words = func() herdrDialog {
					return herdrDialog{Words: "approve Bash: touch x", Address: "t1k3", Name: "probe06", Where: c.where}
				}
				return []hangSeen{s}
			})
			if len(events) != 1 || events[0].Text != c.want || events[0].Name != "probe06" {
				t.Fatalf("events %+v", events)
			}
		})
	}
}

// 14 Dec 13:08: a SIGTERM'd codie exits clean and takes its registry entry with it, so the watcher saw nothing at all
func TestHangStepCountsAVanishedEntryAsGone(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name    string
		isAlive bool
		want    string
	}{
		{"its pid dead", false, "crash→clio-main resume-due→clio-main"},
		{"its pid alive, a read that missed it", true, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			status, _ := hangStep(hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}, []hangSeen{member("idle")}, nil, t0, 1, testKnobs)
			var all []hangEvent
			for m := int64(1); m <= 3; m++ {
				var events []hangEvent
				seen := hangVanished(status, nil, func(int) bool { return c.isAlive })
				status, events = hangStep(status, seen, nil, t0+m*minuteMs, 1, testKnobs)
				all = append(all, events...)
			}
			if kinds(all) != c.want {
				t.Fatalf("events %q, want %q", kinds(all), c.want)
			}
		})
	}
}

// sixth sense, round 1: a member clio stops after its lane landed keeps its lane, never its ticket, and is no stall
func TestHangStepAsksNoResumeForAMemberWhoseChunkLanded(t *testing.T) {
	t.Parallel()
	s := member("idle")
	s.Record.Ticket, s.Record.Lane = "", "mods"
	status, _ := hangStep(hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}, []hangSeen{s}, nil, t0, 1, testKnobs)
	if _, events := hangStep(status, hangVanished(status, nil, func(int) bool { return false }), nil, t0+minuteMs, 1, testKnobs); kinds(events) != "crash→clio-main" {
		t.Fatalf("a landed member's exit told %q, want its crash alone", kinds(events))
	}
}

func TestHangStepSendsAGoneWingsMemberToMain(t *testing.T) {
	t.Parallel()
	tilde := &thread{SessionID: "w1", Role: "tilde"}
	for _, c := range []struct {
		name     string
		owner    *thread
		isWingUp bool
		want     string
	}{
		{"its wing gone", nil, false, "crash→clio-main resume-due→clio-main"},
		{"its wing alive", nil, true, "crash→clio-wing-1 resume-due→clio-wing-1"},
		{"its tilde gone", tilde, false, "crash→clio-main resume-due→clio-main"},
		{"its tilde alive", tilde, true, "crash→tilde resume-due→tilde"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			got := kinds(tickFor(t, 3, func(now int64) []hangSeen {
				owner := c.owner
				if owner == nil {
					owner = &thread{SessionID: "w1", Role: "wing", Wing: 1}
				}
				s := member("idle")
				s.Record.Coordinator = ownerLabel(*owner)
				s.Alive = now < t0+minuteMs
				wing := hangSeen{SID: "w1", Pid: 9, Status: "idle", Alive: c.isWingUp, Record: owner}
				return []hangSeen{s, wing}
			}))
			if got != c.want {
				t.Fatalf("events %q, want %q", got, c.want)
			}
		})
	}
}

func TestHangStepLetsAThreadWithNoCoordinatorLeaveQuietly(t *testing.T) {
	t.Parallel()
	s := member("idle")
	s.Record.Coordinator = ""
	status, _ := hangStep(hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}, []hangSeen{s}, nil, t0, 1, testKnobs)
	if _, events := hangStep(status, hangVanished(status, nil, func(int) bool { return false }), nil, t0+minuteMs, 1, testKnobs); len(events) != 0 {
		t.Fatalf("a wing's clean exit told %+v", events)
	}
}

// a gone wing's file stays on the shelf stale, its told hold with it: main finding the same member's hold still tells it
func TestHangStepTellsMainAHoldAGoneWingToldBefore(t *testing.T) {
	t.Parallel()
	var wing, main parkedHolds
	if err := json.Unmarshal([]byte(`{"at":1796000000000,"owner":"clio-wing-1","holds":[{"reason":"done","sids":["s1"],"text":"⚡ 🔧 mods | FRM-1 sent its [done] 10 min ago, unanswered"}]}`), &wing); err != nil {
		t.Fatal(err)
	}
	status, first := hangStep(hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}, []hangSeen{member("idle")}, []parkedHolds{wing}, t0, 1, testKnobs)
	main = wing
	main.Owner, main.At = "clio-main", t0+10*minuteMs
	_, later := hangStep(status, []hangSeen{member("idle")}, []parkedHolds{wing, main}, t0+10*minuteMs, 1, testKnobs)
	if kinds(first) != "parked→clio-wing-1" || kinds(later) != "parked→clio-main" {
		t.Fatalf("first %q, later %q", kinds(first), kinds(later))
	}
}

func TestHangStepCountsAVanishedMembersResumesInsideTheHour(t *testing.T) {
	t.Parallel()
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	// alive, gone, resumed under the same session id, gone again: three times, then an hour of nothing
	for m := range int64(9) {
		var seen []hangSeen
		if m%3 == 0 {
			seen = []hangSeen{member("idle")}
		}
		var events []hangEvent
		status, events = hangStep(status, hangVanished(status, seen, func(int) bool { return false }), nil, t0+m*minuteMs, 1, testKnobs)
		all = append(all, events...)
	}
	var to []string
	for _, e := range all {
		if e.Kind == "resume-due" {
			to = append(to, e.To)
		}
	}
	if strings.Join(to, " ") != "clio-main clio-main dima" {
		t.Fatalf("resumes went to %v, want two to clio then dima", to)
	}
	for _, m := range []int64{70, 71} {
		status, _ = hangStep(status, hangVanished(status, nil, func(int) bool { return false }), nil, t0+m*minuteMs, 1, testKnobs)
	}
	if len(status.Rows) != 0 {
		t.Fatalf("a gone member's row outlived its hour: %+v", status.Rows)
	}
}

func TestHangStepCrashIsAMemberSeenAliveThenGone(t *testing.T) {
	t.Parallel()
	got := kinds(tickFor(t, 5, func(now int64) []hangSeen {
		s := member("idle")
		s.Alive = now < t0+2*minuteMs
		return []hangSeen{s}
	}))
	if got != "crash→clio-main resume-due→clio-main" {
		t.Fatalf("events %q, want one crash and its resume", got)
	}
	never := kinds(tickFor(t, 5, func(int64) []hangSeen {
		s := member("idle")
		s.Alive = false
		return []hangSeen{s}
	}))
	if never != "" {
		t.Fatalf("a registry entry never seen alive told %q", never)
	}
}

func TestHangStepRebootResumesNothingAndTellsDimaOnce(t *testing.T) {
	t.Parallel()
	prev := hangStatus{Stamp: t0, Awake: t0, Boot: 1, Rows: []hangRow{{SID: "s1", Name: "⚡ 🔧 mods | FRM-1", Coordinator: "clio-main", Ticket: "FRM-1", State: "working"}}}
	dead := member("busy")
	dead.Alive = false
	next, events := hangStep(prev, []hangSeen{dead}, nil, t0+30*minuteMs, t0+10*minuteMs, testKnobs)
	if kinds(events) != "reboot→dima" || !strings.Contains(events[0].Text, "FRM-1") || len(next.Rows) != 0 {
		t.Fatalf("events %+v, rows %+v", events, next.Rows)
	}
}

func TestHangStepCountsNoAgeAcrossASleep(t *testing.T) {
	t.Parallel()
	prev := hangStatus{Stamp: t0, Awake: t0 - 60*minuteMs, Boot: 1, LastID: 4}
	asleep := member("busy")
	asleep.Tail.LastWrite = t0 - 30*minuteMs
	next, events := hangStep(prev, []hangSeen{asleep}, nil, t0+40*minuteMs, 1, testKnobs)
	if len(events) != 0 || next.Awake != t0+40*minuteMs || next.LastID != 4 {
		t.Fatalf("after a sleep gap: events %+v, awake %d", events, next.Awake)
	}
}

func TestHangStepTellsAParkedHoldOnceToTheClioThatFoundIt(t *testing.T) {
	t.Parallel()
	var file parkedHolds
	if err := json.Unmarshal([]byte(`{"at":1796000000000,"owner":"clio-wing-1","holds":[{"reason":"l1:builder","sids":["s1"],"text":"⚡ 🔧 mods | FRM-1 idle 12 min with 2 steps left"}]}`), &file); err != nil {
		t.Fatal(err)
	}
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	for m := range 3 {
		var events []hangEvent
		status, events = hangStep(status, []hangSeen{member("idle")}, []parkedHolds{file}, t0+int64(m)*minuteMs, 1, testKnobs)
		all = append(all, events...)
	}
	if kinds(all) != "parked→clio-wing-1" || all[0].Text != file.Holds[0].Text {
		t.Fatalf("events %+v", all)
	}
	stale := file
	stale.At = t0 - 6*minuteMs
	if _, events := hangStep(hangStatus{Stamp: t0 - minuteMs, Boot: 1}, []hangSeen{member("idle")}, []parkedHolds{stale}, t0, 1, testKnobs); len(events) != 0 {
		t.Fatalf("a file its clio stopped writing told %+v", events)
	}
}

func TestHangStepKeepsAParkedHoldToldAcrossAStateFlip(t *testing.T) {
	t.Parallel()
	var file parkedHolds
	if err := json.Unmarshal([]byte(`{"at":1796000000000,"owner":"clio-main","holds":[{"reason":"l1:reviewer","sids":["s1"],"text":"⚡ 🔎 mods | FRM-1 idle 93 min"}]}`), &file); err != nil {
		t.Fatal(err)
	}
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	for m, state := range []string{"idle", "busy", "idle", "idle"} {
		var events []hangEvent
		file.At = t0 + int64(m)*minuteMs
		status, events = hangStep(status, []hangSeen{member(state)}, []parkedHolds{file}, file.At, 1, testKnobs)
		all = append(all, events...)
	}
	if kinds(all) != "parked→clio-main" {
		t.Fatalf("a turn between ticks told the standing hold again: %+v", all)
	}
	file.Holds = nil
	status, _ = hangStep(status, []hangSeen{member("idle")}, []parkedHolds{file}, t0+4*minuteMs, 1, testKnobs)
	if len(status.ToldHolds) != 0 {
		t.Fatalf("a hold that left the file stays told: %+v", status.ToldHolds)
	}
}

// the 11 Dec 16:46 double: told on its member's row, then told again rowless when one tick did not see the row
func TestHangStepKeepsAHoldToldWhileItsRowMissesATick(t *testing.T) {
	t.Parallel()
	var file parkedHolds
	if err := json.Unmarshal([]byte(`{"at":1796000000000,"owner":"clio-main","holds":[{"reason":"done","sids":["s1"],"text":"⚡ 🔧 herdr | FRM-591 sent its [done] 11 min ago, unanswered"}]}`), &file); err != nil {
		t.Fatal(err)
	}
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	for m, seen := range [][]hangSeen{{member("idle")}, nil, {member("idle")}} {
		var events []hangEvent
		file.At = t0 + int64(m)*minuteMs
		status, events = hangStep(status, seen, []parkedHolds{file}, file.At, 1, testKnobs)
		all = append(all, events...)
	}
	if kinds(all) != "parked→clio-main" {
		t.Fatalf("a row missing one tick told its standing hold again: %+v", all)
	}
}

// 14 Dec 11:54: clio's long turn left her holds file stale, the told key went with it, and her next file told it again
func TestHangStepKeepsAHoldToldWhileItsFileGoesStale(t *testing.T) {
	t.Parallel()
	var file parkedHolds
	if err := json.Unmarshal([]byte(`{"at":1796000000000,"owner":"clio-main","holds":[{"reason":"l1:reviewer","sids":["s1"],"text":"⚡ 🔎 mods | FRM-1 idle 31 min"}]}`), &file); err != nil {
		t.Fatal(err)
	}
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	for _, m := range []int64{0, 6, 7, 10} {
		var events []hangEvent
		if m != 6 && m != 7 {
			file.At = t0 + m*minuteMs
		}
		status, events = hangStep(status, []hangSeen{member("idle")}, []parkedHolds{file}, t0+m*minuteMs, 1, testKnobs)
		all = append(all, events...)
	}
	if kinds(all) != "parked→clio-main" {
		t.Fatalf("a stale stretch of the holds file told the standing hold again: %+v", all)
	}
}

func TestHangStepTellsAHoldOnSessionsWithNoRowOnce(t *testing.T) {
	t.Parallel()
	file := parkedHolds{At: t0, Owner: "clio-main"}
	file.Holds = append(file.Holds, struct {
		Reason string   `json:"reason"`
		Sids   []string `json:"sids"`
		Text   string   `json:"text"`
	}{Reason: "l9:builder", Sids: []string{"gone"}, Text: "🌗 🔧 speak | FRM-281 idle 10 min with 1 step left"})
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var all []hangEvent
	for m := range 3 {
		var events []hangEvent
		file.At = t0 + int64(m)*minuteMs
		status, events = hangStep(status, []hangSeen{member("idle")}, []parkedHolds{file}, file.At, 1, testKnobs)
		all = append(all, events...)
	}
	if kinds(all) != "parked→clio-main" || all[0].Text != file.Holds[0].Text {
		t.Fatalf("events %+v", all)
	}
}

func TestHangStepCrashOutlivesItsRecordAndItsResume(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		seen func(now int64) []hangSeen
		want string
	}{
		{"x's refresh drops the dead thread's record: the crash is still named", func(now int64) []hangSeen {
			s := member("idle")
			if now >= t0+2*minuteMs {
				s.Alive, s.Record = false, nil
			}
			return []hangSeen{s}
		}, "crash→clio-main resume-due→clio-main"},
		{"a resume under a new pid leaves the old entry: no crash, every tick", func(now int64) []hangSeen {
			old := member("idle")
			old.Alive = now < t0+2*minuteMs
			if old.Alive {
				return []hangSeen{old}
			}
			resumed := member("idle")
			resumed.Pid = 8
			return []hangSeen{resumed, old}
		}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := kinds(tickFor(t, 5, c.seen)); got != c.want {
				t.Fatalf("events %q, want %q", got, c.want)
			}
		})
	}
}

// FRM-696 exit 2: a lane member's crash asks its coordinator for one resume, twice an hour; the third goes to dima
func TestHangStepAsksAResumeTwiceAnHourThenDima(t *testing.T) {
	t.Parallel()
	// alive, then gone for 3 minutes, its coordinator resuming it under the same id, every `every` minutes
	crashing := func(every int64, laneOpen bool) func(now int64) []hangSeen {
		return func(now int64) []hangSeen {
			s := member("idle")
			if !laneOpen {
				s.Record.Ticket = ""
			}
			s.Alive = (now-t0)/minuteMs%every < every-3
			return []hangSeen{s}
		}
	}
	const resumed = "crash→clio-main resume-due→clio-main"
	cases := []struct {
		name    string
		minutes int
		seen    func(now int64) []hangSeen
		want    string
	}{
		{"three crashes inside the hour: two resumes, the third to dima", 35, crashing(12, true),
			resumed + " " + resumed + " crash→clio-main resume-due→dima"},
		{"crashes an hour apart: each one resumed", 210, crashing(70, true), resumed + " " + resumed + " " + resumed},
		{"a member with no lane open: the crash alone", 15, crashing(12, false), "crash→clio-main"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := kinds(tickFor(t, c.minutes, c.seen)); got != c.want {
				t.Fatalf("events %q, want %q", got, c.want)
			}
		})
	}
}

// FRM-696 slice A: the cutover switch reaches the status file a delivery reads, never the knob file
func TestHangStepCarriesTheDeliverSwitch(t *testing.T) {
	t.Parallel()
	for _, on := range []bool{false, true} {
		k := testKnobs
		k.Deliver = on
		if got, _ := hangStep(hangStatus{}, nil, nil, t0, 1, k); got.Deliver != on {
			t.Fatalf("knob %v, status %v", on, got.Deliver)
		}
	}
}

func TestHangStepHintsEachLongCallOnce(t *testing.T) {
	t.Parallel()
	got := kinds(tickFor(t, 70, func(now int64) []hangSeen {
		s := member("busy")
		s.Tail.OpenTool, s.Tail.OpenSince = "Bash", t0
		if now >= t0+35*minuteMs {
			s.Tail.OpenSince = t0 + 35*minuteMs
		}
		return []hangSeen{s}
	}))
	if got != "tool→clio-main tool→clio-main" {
		t.Fatalf("two long calls, one after the other: %q", got)
	}
}

func TestParseTranscriptTail(t *testing.T) {
	t.Parallel()
	use := func(id, input string) string {
		return `{"type":"assistant","timestamp":"2026-12-04T15:29:44.957Z","message":{"content":[{"type":"tool_use","id":"` + id + `","name":"Bash","input":` + input + `}]}}`
	}
	result := func(id string) string {
		return `{"type":"user","timestamp":"2026-12-04T15:29:45.084Z","message":{"content":[{"type":"tool_result","tool_use_id":"` + id + `","content":"ok"}]}}`
	}
	lines := []string{`ut":"a cut first line"}`, use("a", `{"command":"ls"}`), result("a")}
	for _, id := range []string{"b", "c", "d"} {
		lines = append(lines, use(id, `{"command":"x"}`), result(id))
	}
	lines = append(lines, `{"type":"user","message":{"content":"a plain prompt"}}`, use("e", `{"command":"x"}`))
	tail := parseTranscriptTail(strings.NewReader(strings.Join(lines, "\n")), hangTail{})
	if tail.OpenTool != "Bash" || tail.OpenSince != 1796398184957 {
		t.Fatalf("open call %q since %d", tail.OpenTool, tail.OpenSince)
	}
	if tail.LoopCount != 4 || tail.LoopID != "b" {
		t.Fatalf("loop %d from %q, want 4 from b", tail.LoopCount, tail.LoopID)
	}
}

// serial: t.Setenv points the registry, the records and the transcripts at fixtures
func TestHangSeeAllReadsAReusedPidAsDeadWithOrWithoutItsRecord(t *testing.T) {
	for _, hasRecord := range []bool{true, false} {
		sessions, projects := t.TempDir(), t.TempDir()
		store := filepath.Join(t.TempDir(), "threads.json")
		threads := `{"v":1,"threads":[]}`
		if hasRecord {
			threads = `{"v":1,"threads":[{"sessionId":"s9","role":"codie","coordinator":"clio-main","display":"⚡ 🔧 mods | FRM-9"}]}`
		}
		reg := fmt.Sprintf(`{"pid":%d,"sessionId":"s9","procStart":"Mon Jan  1 00:00:00 2001","status":"busy"}`, os.Getpid())
		for path, body := range map[string]string{store: threads, filepath.Join(sessions, "1.json"): reg} {
			if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		t.Setenv("X_SESSIONS", sessions)
		t.Setenv("X_THREADS", store)
		t.Setenv("X_PROJECTS", projects)
		seen, err := hangSeeAll()
		if err != nil || len(seen) != 1 || seen[0].Alive {
			t.Fatalf("record %v: seen %+v, err %v", hasRecord, seen, err)
		}
		prev := hangStatus{Stamp: t0 - minuteMs, Boot: 1, Rows: []hangRow{{SID: "s9", Name: "⚡ 🔧 mods | FRM-9", Role: "codie", Coordinator: "clio-main", State: "working"}}}
		if _, events := hangStep(prev, seen, nil, t0, 1, testKnobs); kinds(events) != "crash→clio-main" {
			t.Fatalf("record %v: events %+v", hasRecord, events)
		}
	}
}

func TestHangStepKeepsALongCallWithNoOpenTimeAsOneStretch(t *testing.T) {
	t.Parallel()
	got := kinds(tickFor(t, 35, func(int64) []hangSeen {
		s := member("busy")
		s.Tail.OpenTool = "Bash"
		return []hangSeen{s}
	}))
	if got != "tool→clio-main" {
		t.Fatalf("a call with no open time: %q", got)
	}
}

func TestLastHangEventIDReadsTheLogsEnd(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	if err := appendHangEvents(dir, []hangEvent{{ID: 6, Kind: "hang"}, {ID: 7, Kind: "dialog"}}); err != nil {
		t.Fatal(err)
	}
	if got := lastHangEventID(dir); got != 7 {
		t.Fatalf("last id %d, want 7", got)
	}
}
