package main

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
)

func card(id string, current, steps int, linked map[string]string) laneCard {
	return laneCard{ID: id, Title: "mods — " + id, Current: current, Items: make([]json.RawMessage, steps),
		Members: map[string]string{"codie": "⚡ 🔧 mods", "sixth-sense": "⚡ 🔎 mods"}, LinkedIDs: linked}
}

var pairOn = map[string]string{"codie": "s1", "sixth-sense": "s2"}

// a lane's thread at minute m: idle since `idle`, or in a turn since `busy`, whichever is later; -1 for never
func laneThread(sid, role string, m, idle, busy int64) hangSeen {
	s := hangSeen{SID: sid, Pid: 7, Status: "idle", StatusAt: t0 + idle*minuteMs, Alive: true,
		Record: &thread{SessionID: sid, Role: role, Coordinator: "clio-main", Display: sid}, Tail: hangTail{LastWrite: t0 + idle*minuteMs}}
	if busy > idle && m >= busy {
		s.Status, s.StatusAt, s.Tail.LastWrite = "busy", t0+busy*minuteMs, t0+m*minuteMs
	}
	return s
}

// every line of the ticks from t0 on, as «minute kind→clio», the status carried between them
func laneTicks(minutes int64, at func(m int64) ([]hangSeen, laneFacts)) string {
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var lines []string
	for m := range minutes + 1 {
		seen, facts := at(m)
		facts.quiet = slices.DeleteFunc(slices.Clone(facts.quiet), func(l quietLogLine) bool { return l.At > t0+m*minuteMs })
		var events []hangEvent
		status, events = hangStep(status, seen, facts, t0+m*minuteMs, 1, testKnobs)
		for _, e := range events {
			lines = append(lines, fmt.Sprintf("%d %s→%s", m, e.Kind, e.To))
		}
	}
	return strings.Join(lines, ", ")
}

// FRM-750 exit 1: each rule gives one line an episode, and its near twin none
func TestHangLaneRulesTellEachEpisodeOnce(t *testing.T) {
	t.Parallel()
	open := []laneCard{card("l1", 1, 3, pairOn)}
	finished := []laneCard{card("l1", 3, 3, pairOn)}
	ask := quietLogLine{At: t0, From: "s1", SID: "s1", Tag: "ask", Verdict: "passed"}
	done, over, clean := ask, ask, ask
	done.Tag, over.Tag, over.HandedOver, clean.Tag, clean.SID = "done", "done", true, "done", "s2"
	held := quietLogLine{At: t0, From: "s1", SID: "s1", Tag: "progress", Verdict: "held", NeedsHer: true}
	plain, failed := held, quietLogLine{At: t0 + 5*minuteMs, From: "s1", Verdict: "push-failed", HeldAt: t0}
	plain.NeedsHer = false
	flushed := quietLogLine{At: t0 + 9*minuteMs, From: "s1", Verdict: "flushed"}
	heldAtTilde := held
	heldAtTilde.To, flushed.To = "tilde", "clio-main"
	askAt := func(at int64) quietLogLine { l := ask; l.At = t0 + at; return l }
	// idle again half a minute after minute m, a whole turn between two ticks
	shortTurn := func(m int64) hangSeen {
		s := laneThread("s1", "codie", m, m, -1)
		s.StatusAt += 30_000
		s.Tail.LastWrite = s.StatusAt
		return s
	}
	round := map[string]threadSays{"s1": {Round: "s2"}}
	idleCodie := func(m int64) []hangSeen { return []hangSeen{laneThread("s1", "codie", m, 0, -1)} }
	pair := func(codieBusy, sixthBusy int64) func(m int64) []hangSeen {
		return func(m int64) []hangSeen {
			return []hangSeen{laneThread("s1", "codie", m, 0, codieBusy), laneThread("s2", "sixth-sense", m, 0, sixthBusy)}
		}
	}
	for _, c := range []struct {
		name  string
		seen  func(m int64) []hangSeen
		facts laneFacts
		want  string
	}{
		{"a codie idle on an open card", idleCodie, laneFacts{cards: open}, "10 parked→clio-main"},
		{"a codie on no card, asking nothing", idleCodie, laneFacts{}, ""},
		{"a codie on an ended card", idleCodie, laneFacts{cards: []laneCard{{ID: "l1", EndedAt: 5, Items: open[0].Items, Members: open[0].Members, LinkedIDs: pairOn}}}, ""},
		{"a codie idle on a finished card", idleCodie, laneFacts{cards: finished}, "10 parked→clio-main"},
		{"a codie of a finished card at work on its next one", func(m int64) []hangSeen { return []hangSeen{laneThread("s1", "codie", m, 0, 1)} },
			laneFacts{cards: []laneCard{finished[0], card("l2", 0, 2, pairOn)}}, ""},
		{"a codie that says it waits on a run", idleCodie, laneFacts{cards: open, threads: map[string]threadSays{"s1": {Wait: "ci done"}}}, "30 parked→clio-main"},
		{"a codie that waits on its runner", idleCodie, laneFacts{cards: open, threads: map[string]threadSays{"s1": {Wait: "waiting on **🪼 tilde**"}}}, "10 parked→clio-main"},

		{"an [ask] nobody answered, on no card", idleCodie, laneFacts{quiet: []quietLogLine{ask}}, "10 parked→clio-main"},
		{"a starry's [done] nobody answered", idleCodie, laneFacts{quiet: []quietLogLine{done}}, "10 parked→clio-main"},
		{"a [done] handed over to a merge, its card open", idleCodie, laneFacts{cards: open, quiet: []quietLogLine{over}}, ""},
		{"a reviewer's [done], its clean", func(m int64) []hangSeen { return []hangSeen{laneThread("s2", "sixth-sense", m, 0, -1)} }, laneFacts{quiet: []quietLogLine{clean}}, ""},
		{"an [ask] answered by a turn of a minute, then idle", func(m int64) []hangSeen {
			if m >= 3 {
				return []hangSeen{laneThread("s1", "codie", m, 3, -1)}
			}
			return idleCodie(m)
		}, laneFacts{quiet: []quietLogLine{ask}}, ""},

		{"an [ask] sent in a turn too short for a tick to see", func(m int64) []hangSeen {
			if m >= 5 {
				return []hangSeen{shortTurn(4)}
			}
			return idleCodie(m)
		}, laneFacts{quiet: []quietLogLine{askAt(4*minuteMs + 20_000)}}, "15 parked→clio-main"},
		{"an [ask] whose background shell ended after it, no turn", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, -1)
			if m >= 3 {
				s.StatusAt = t0 + 3*minuteMs
			}
			return []hangSeen{s}
		}, laneFacts{quiet: []quietLogLine{ask}}, "13 parked→clio-main"},
		{"an [ask] sent before the dialog of its own turn", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, -1, 0)
			switch {
			case m == 2:
				s.Status, s.WaitingFor = "waiting", "permission prompt"
			case m == 3:
				s.StatusAt = t0 + 3*minuteMs
			case m > 3:
				s = laneThread("s1", "codie", m, 4, -1)
			}
			return []hangSeen{s}
		}, laneFacts{quiet: []quietLogLine{askAt(minuteMs)}}, "14 parked→clio-main"},
		{"a park told, then a nudge and a new [ask]", func(m int64) []hangSeen {
			if m >= 13 {
				return []hangSeen{shortTurn(12)}
			}
			return idleCodie(m)
		}, laneFacts{cards: open, quiet: []quietLogLine{askAt(12*minuteMs + 20_000)}}, "10 parked→clio-main, 23 parked→clio-main"},
		{"a [done] handed over, then a keep-hot ping", func(m int64) []hangSeen {
			if m >= 6 {
				return []hangSeen{shortTurn(5)}
			}
			return idleCodie(m)
		}, laneFacts{cards: open, quiet: []quietLogLine{over}}, ""},
		{"a [done] handed over, then real work", func(m int64) []hangSeen {
			if m >= 5 && m < 9 {
				return []hangSeen{laneThread("s1", "codie", m, 0, 5)}
			}
			if m >= 9 {
				return []hangSeen{laneThread("s1", "codie", m, 9, -1)}
			}
			return idleCodie(m)
		}, laneFacts{cards: open, quiet: []quietLogLine{over}}, "19 parked→clio-main"},
		{"an [ask] of before the watcher first saw its thread", idleCodie, laneFacts{quiet: []quietLogLine{askAt(-hourMs)}}, ""},
		{"a held ping, another clio's flush of the same sender", pair(1, -1), laneFacts{quiet: []quietLogLine{heldAtTilde, flushed}}, "12 held-ping→clio-main"},
		{"a held ping of the old log, flushed by a named clio", pair(1, -1), laneFacts{quiet: []quietLogLine{held, flushed}}, ""},
		{"parked, then a turn silent for 30 min: its hint alone", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, 12)
			if m >= 12 {
				s.Tail.LastWrite, s.Tail.OpenTool, s.Tail.OpenSince = t0+12*minuteMs, "Bash", t0+12*minuteMs
			}
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main, 42 tool→clio-main"},

		{"both idle, no round out: the codie alone", pair(-1, -1), laneFacts{cards: open}, "10 parked→clio-main"},
		{"both idle, the round out: the reviewer alone", pair(-1, -1), laneFacts{cards: open, threads: round}, "10 parked→clio-main"},
		{"the codie at work, no round out", pair(1, -1), laneFacts{cards: open}, ""},
		{"the codie at work, its round 30 min unanswered", pair(1, -1), laneFacts{cards: open, threads: round}, "30 parked→clio-main"},
		{"the reviewer at work on the round", pair(-1, 1), laneFacts{cards: open, threads: round}, ""},
		{"a finished card's pair: one line", pair(-1, -1), laneFacts{cards: finished}, "10 parked→clio-main"},

		{"a held ping that needs her", pair(1, -1), laneFacts{quiet: []quietLogLine{held}}, "12 held-ping→clio-main"},
		{"a held [progress] rides", pair(1, -1), laneFacts{quiet: []quietLogLine{plain}}, ""},
		{"a held [progress] whose push failed", pair(1, -1), laneFacts{quiet: []quietLogLine{plain, failed}}, "12 held-ping→clio-main"},
		{"a held ping her turn took in time", pair(1, -1), laneFacts{quiet: []quietLogLine{held, flushed}}, ""},
		{"an idle member with a held ping: one line", idleCodie, laneFacts{cards: open, quiet: []quietLogLine{held}}, "10 parked→clio-main"},
		{"a held ping first, its sender idle after: one line", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 5, -1)
			if m < 5 {
				s = laneThread("s1", "codie", m, -1, 0)
			}
			return []hangSeen{s}
		}, laneFacts{cards: open, quiet: []quietLogLine{held}}, "12 held-ping→clio-main"},

		{"a call silent 30 min", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, -1, 0)
			s.Tail.LastWrite, s.Tail.OpenTool, s.Tail.OpenSince = t0, "Bash", t0
			return []hangSeen{s}
		}, laneFacts{cards: open}, "30 tool→clio-main, 30 quiet→clio-main"},
		{"a hang is told once, never as silent too", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, -1, 0)
			s.Tail.LastWrite = t0
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 hang→clio-main"},

		{"parked, two minutes of work, parked again", func(m int64) []hangSeen {
			if m >= 12 && m < 15 {
				return []hangSeen{laneThread("s1", "codie", m, 0, 12)}
			}
			if m >= 15 {
				return []hangSeen{laneThread("s1", "codie", m, 15, -1)}
			}
			return idleCodie(m)
		}, laneFacts{cards: open}, "10 parked→clio-main, 25 parked→clio-main"},
		{"parked, a keep-hot ping, still parked", func(m int64) []hangSeen {
			if m == 12 {
				return []hangSeen{laneThread("s1", "codie", m, 0, 12)}
			}
			if m > 12 {
				return []hangSeen{laneThread("s1", "codie", m, 13, -1)}
			}
			return idleCodie(m)
		}, laneFacts{cards: open}, "10 parked→clio-main"},
		{"parked, its card stepped on by hand while it sits", idleCodie, laneFacts{}, "10 parked→clio-main"},
		{"parked, its row missed by one tick", func(m int64) []hangSeen {
			if m == 12 {
				return nil
			}
			return idleCodie(m)
		}, laneFacts{cards: open}, "10 parked→clio-main"},
		{"a gone wing's member", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, -1)
			s.Record.Coordinator = "clio-wing-1"
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main"},
		{"main clio idle between his messages, on a card", func(m int64) []hangSeen {
			s := laneThread("s1", "coordinator", m, 0, -1)
			s.Record.Coordinator = ""
			return []hangSeen{s}
		}, laneFacts{cards: open}, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := laneTicks(45, func(m int64) ([]hangSeen, laneFacts) {
				if strings.Contains(c.name, "stepped on by hand") {
					return c.seen(m), laneFacts{cards: []laneCard{card("l1", int(m/20), 3, pairOn)}}
				}
				return c.seen(m), c.facts
			}); got != c.want {
				t.Fatalf("told %q, want %q", got, c.want)
			}
		})
	}
}

// a thread cold for an hour is never offered a wake (dima, 23 Dec 11:49)
func TestHangLaneLineOfAColdThreadAsksDima(t *testing.T) {
	t.Parallel()
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var told []string
	for _, m := range []int64{10, 70} {
		facts := laneFacts{cards: []laneCard{card("l1", 1, 3, pairOn)}}
		status.ToldRules, status.Stamp = nil, t0+(m-1)*minuteMs
		var events []hangEvent
		status, events = hangStep(status, []hangSeen{laneThread("s1", "codie", m, 0, -1)}, facts, t0+m*minuteMs, 1, testKnobs)
		for _, e := range events {
			told = append(told, e.Text)
		}
	}
	gone := laneThread("s1", "codie", 71, 0, -1)
	gone.Alive, gone.Record.Ticket, status.Rows[0].Ticket = false, "FRM-1", "FRM-1"
	_, events := hangStep(status, []hangSeen{gone}, laneFacts{}, t0+71*minuteMs, 1, testKnobs)
	for _, e := range events {
		told = append(told, e.Text)
	}
	want := "s1 idle 10 min, with its lane «mods — l1» open\ns1 idle 70 min, with its lane «mods — l1» open; cold, ask dima first\n" +
		"s1 is gone: its process ended\ns1 is gone with FRM-1 open: cold, ask dima first"
	if got := strings.Join(told, "\n"); got != want {
		t.Fatalf("told\n%s\nwant\n%s", got, want)
	}
}

func TestHangStatusAlwaysWritesItsToldRules(t *testing.T) {
	t.Parallel()
	status, _ := hangStep(hangStatus{}, nil, laneFacts{}, t0, 1, testKnobs)
	if raw, _ := json.Marshal(status); !strings.Contains(string(raw), `"toldRules":[]`) {
		t.Fatalf("no toldRules in %s", raw)
	}
}
