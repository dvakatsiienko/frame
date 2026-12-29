package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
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

// every line of the ticks from t0 on, as «minute kind→clio», the status carried between them; each lane's one park a day is left out,
// so a row shows its episodes
func laneTicks(minutes int64, at func(m int64) ([]hangSeen, laneFacts)) string {
	return laneTicksKeeping(minutes, at, func(key string) bool { return !strings.HasPrefix(key, "day|") })
}

func laneTicksKeeping(minutes int64, at func(m int64) ([]hangSeen, laneFacts), keeps func(key string) bool) string {
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	var lines []string
	for m := range minutes + 1 {
		seen, facts := at(m)
		facts.quiet = slices.DeleteFunc(slices.Clone(facts.quiet), func(l quietLogLine) bool { return l.At > t0+m*minuteMs })
		var events []hangEvent
		status, events = hangStep(status, seen, facts, t0+m*minuteMs, 1, testKnobs)
		// the next tick knows what the file keeps
		raw, _ := json.Marshal(status)
		status = hangStatus{}
		_ = json.Unmarshal(raw, &status)
		status.ToldRules = slices.DeleteFunc(status.ToldRules, func(key string) bool { return !keeps(key) })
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
	done, over, clean, askTilde := ask, ask, ask, ask
	askTilde.To = "tilde"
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
	// the codie on step 1 of l1, told at 10, then a turn of half a minute after minute 12
	shortTurnAt12 := func(m int64) []hangSeen {
		if m >= 13 {
			return []hangSeen{shortTurn(12)}
		}
		return idleCodie(m)
	}
	// one call from minute 12 on that writes nothing until it ends
	silentCall := func(end int64) func(m int64) []hangSeen {
		return func(m int64) []hangSeen {
			switch {
			case m < 12:
				return idleCodie(m)
			case m >= end:
				return []hangSeen{laneThread("s1", "codie", m, end, -1)}
			}
			s := laneThread("s1", "codie", m, 0, 12)
			s.Tail.LastWrite, s.Tail.OpenTool, s.Tail.OpenSince = t0+12*minuteMs, "Bash", t0+12*minuteMs
			return []hangSeen{s}
		}
	}
	from13 := func(before, after laneCard) func(m int64) laneFacts {
		return func(m int64) laneFacts {
			if m >= 13 {
				return laneFacts{cards: []laneCard{after}}
			}
			return laneFacts{cards: []laneCard{before}}
		}
	}
	// the rows whose cards move while they run, by name
	factsAt := map[string]func(m int64) laneFacts{
		"parked, its card stepped on by hand while it sits": func(m int64) laneFacts {
			return laneFacts{cards: []laneCard{card("l1", int(m/20), 3, pairOn)}}
		},
		"parked, a keep-hot ping, its card stepped by hand long after": func(m int64) laneFacts {
			return laneFacts{cards: []laneCard{card("l1", 1+int(m/30), 3, pairOn)}}
		},
		"parked, a new card taken in a turn too short for a tick": from13(open[0], card("l2", 0, 2, pairOn)),
		"parked, a step done in a turn too short for a tick":      from13(open[0], card("l1", 2, 3, pairOn)),
	}
	newCardAt20 := func(m int64) laneFacts {
		if m >= 20 {
			return laneFacts{cards: []laneCard{finished[0], card("l2", 0, 2, pairOn)}}
		}
		return laneFacts{cards: finished}
	}
	for _, name := range []string{"told finished, a new card, its turn five ticks later", "told finished, a new card, no turn yet"} {
		factsAt[name] = newCardAt20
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
		{"a codie its coordinator parked, told once the park ended", idleCodie, laneFacts{cards: open, threads: map[string]threadSays{"s1": {ParkedUntil: t0 + 15*minuteMs}}}, "25 parked→clio-main"},
		{"a codie whose park was lifted before", idleCodie, laneFacts{cards: open, threads: map[string]threadSays{"s1": {ParkedUntil: t0 - minuteMs}}}, "10 parked→clio-main"},
		{"a parked codie's own [ask]", idleCodie, laneFacts{cards: open, quiet: []quietLogLine{ask}, threads: map[string]threadSays{"s1": {ParkedUntil: t0 + 15*minuteMs}}}, "10 parked→clio-main"},

		{"an [ask] nobody answered, on no card", idleCodie, laneFacts{quiet: []quietLogLine{ask}}, "10 parked→clio-main"},
		{"an [ask] its coordinator answered with no turn started (event 181)", idleCodie,
			laneFacts{quiet: []quietLogLine{ask}, spokeTo: map[string]map[string]int64{"s1": {"clio-main": t0 + 10_000}}}, ""},
		{"an [ask] sent to tilde by main's member, tilde's word after", idleCodie,
			laneFacts{quiet: []quietLogLine{askTilde}, spokeTo: map[string]map[string]int64{"s1": {"tilde": t0 + 10_000}}}, ""},
		{"an [ask] after its coordinator's last word", idleCodie,
			laneFacts{quiet: []quietLogLine{ask}, spokeTo: map[string]map[string]int64{"s1": {"clio-main": t0 - 10_000}}}, "10 parked→clio-main"},
		{"an [ask] another lane's coordinator spoke past", idleCodie,
			laneFacts{quiet: []quietLogLine{ask}, spokeTo: map[string]map[string]int64{"s1": {"clio-wing-2": t0 + 10_000}}}, "10 parked→clio-main"},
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
		{"parked, then a turn silent for 30 min: told once more, as silent", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, 12)
			if m >= 12 {
				s.Tail.LastWrite, s.Tail.OpenTool, s.Tail.OpenSince = t0+12*minuteMs, "Bash", t0+12*minuteMs
			}
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main, 42 tool→clio-main, 42 quiet→clio-main"},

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
		{"an idle member with a held ping: its park said nothing of it", idleCodie, laneFacts{cards: open, quiet: []quietLogLine{held}}, "10 parked→clio-main, 12 held-ping→clio-main"},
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
		{"parked, a new card taken in a turn too short for a tick", shortTurnAt12, laneFacts{}, "10 parked→clio-main, 23 parked→clio-main"},
		{"told finished, a new card, its turn five ticks later", func(m int64) []hangSeen {
			if m >= 26 {
				return []hangSeen{shortTurn(25)}
			}
			return idleCodie(m)
		}, laneFacts{}, "10 parked→clio-main, 36 parked→clio-main"},
		{"told finished, a new card, no turn yet", idleCodie, laneFacts{}, "10 parked→clio-main"},
		{"parked, a step done in a turn too short for a tick", shortTurnAt12, laneFacts{}, "10 parked→clio-main, 23 parked→clio-main"},
		{"parked, a keep-hot ping, its card stepped by hand long after", shortTurnAt12, laneFacts{}, "10 parked→clio-main"},
		{"parked, a dialog met between two ticks and answered, parked again", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, -1)
			switch {
			case m >= 13 && m < 21:
				s.Status, s.StatusAt, s.WaitingFor, s.Tail.LastWrite = "waiting", t0+12*minuteMs+30_000, "permission prompt", t0+12*minuteMs+30_000
			case m >= 21:
				s = laneThread("s1", "codie", m, 21, -1)
			}
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main, 16 dialog→clio-main, 31 parked→clio-main"},
		{"an [ask] answered by a turn that met a dialog between two ticks", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, -1)
			switch {
			case m == 3:
				s.Status, s.StatusAt, s.WaitingFor = "waiting", t0+3*minuteMs-30_000, "permission prompt"
			case m > 3:
				s = laneThread("s1", "codie", m, 4, -1)
			}
			return []hangSeen{s}
		}, laneFacts{quiet: []quietLogLine{ask}}, ""},
		{"parked, its row missed as its work began, parked again", func(m int64) []hangSeen {
			switch {
			case m == 13:
				return nil
			case m >= 12 && m < 25:
				return []hangSeen{laneThread("s1", "codie", m, 0, 12)}
			case m >= 25:
				return []hangSeen{laneThread("s1", "codie", m, 25, -1)}
			}
			return idleCodie(m)
		}, laneFacts{cards: open}, "10 parked→clio-main, 35 parked→clio-main"},
		{"parked, gone and resumed with no work done", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, -1)
			s.Alive = m != 12
			if m > 12 {
				s = laneThread("s1", "codie", m, 14, -1)
			}
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main, 12 crash→clio-main"},
		{"an [ask] sent before the dialog of its own turn, two ticks of it after", func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, -1, 0)
			switch {
			case m == 2:
				s.Status, s.WaitingFor = "waiting", "permission prompt"
			case m > 2 && m < 6:
				s.StatusAt = t0 + 3*minuteMs
			case m >= 6:
				s = laneThread("s1", "codie", m, 6, -1)
			}
			return []hangSeen{s}
		}, laneFacts{quiet: []quietLogLine{askAt(minuteMs)}}, "16 parked→clio-main"},
		{"parked, answered by one call silent 9 min, parked again", silentCall(21), laneFacts{cards: open}, "10 parked→clio-main, 31 parked→clio-main"},
		{"a [done] handed over, an order done in one silent call, parked", silentCall(21), laneFacts{cards: open, quiet: []quietLogLine{over}}, "31 parked→clio-main"},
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
				if at := factsAt[c.name]; at != nil {
					return c.seen(m), at(m)
				}
				return c.seen(m), c.facts
			}); got != c.want {
				t.Fatalf("told %q, want %q", got, c.want)
			}
		})
	}
}

// the rows above tell an episode; this one a lane's day (FRM-812): 179 of 220 alarms said nothing but «parked»
func TestHangLaneTellsItsParkOnceALocalDay(t *testing.T) {
	t.Parallel()
	open := []laneCard{card("l1", 1, 3, pairOn)}
	works := func(sid, role string, m, from, until int64) hangSeen {
		if m >= from && m < until {
			return laneThread(sid, role, m, 0, from)
		}
		if m >= until {
			return laneThread(sid, role, m, until, -1)
		}
		return laneThread(sid, role, m, 0, -1)
	}
	// the codie parks at 0, works from 30 to 40 and parks again
	twice := func(m int64) []hangSeen { return []hangSeen{works("s1", "codie", m, 30, 40)} }
	midnight := time.UnixMilli(t0).AddDate(0, 0, 1)
	midnight = time.Date(midnight.Year(), midnight.Month(), midnight.Day(), 0, 0, 0, 0, midnight.Location())
	toMidnight := (midnight.UnixMilli() - t0) / minuteMs
	// t0's own day may end inside a short row
	if toMidnight < 120 {
		t.Fatalf("t0 stands %d min before midnight here", toMidnight)
	}
	at := func(minute int64, tag, verdict string, needsHer bool) quietLogLine {
		return quietLogLine{At: t0 + minute*minuteMs + 1000, From: "s1", SID: "s1", Tag: tag, Verdict: verdict, NeedsHer: needsHer}
	}
	for _, c := range []struct {
		name    string
		minutes int64
		seen    func(m int64) []hangSeen
		facts   laneFacts
		want    string
	}{
		{"one member twice", 60, twice, laneFacts{cards: open}, "10 parked→clio-main"},
		{"two members, each alone in turn", 60, func(m int64) []hangSeen {
			if m < 20 {
				return []hangSeen{works("s1", "codie", m, 100, 100)}
			}
			return []hangSeen{works("s2", "sixth-sense", m, 25, 30)}
		}, laneFacts{cards: open}, "10 parked→clio-main"},
		{"the next day", toMidnight + 40, func(m int64) []hangSeen {
			return []hangSeen{works("s1", "codie", m, toMidnight+10, toMidnight+20)}
		}, laneFacts{cards: open}, fmt.Sprintf("10 parked→clio-main, %d parked→clio-main", toMidnight+1)},
		{"two members parked over midnight", toMidnight + 40, func(m int64) []hangSeen {
			return []hangSeen{laneThread("s1", "codie", m, 0, -1), laneThread("s2", "sixth-sense", m, 0, -1)}
		}, laneFacts{cards: open}, fmt.Sprintf("10 parked→clio-main, %d parked→clio-main", toMidnight+1)},
		{"its codie's round unanswered after it", 60, func(m int64) []hangSeen {
			if m < 20 {
				return twice(m)
			}
			return append(twice(m), laneThread("s2", "sixth-sense", m, 20, -1))
		}, laneFacts{cards: open, threads: map[string]threadSays{"s1": {Round: "s2"}}}, "10 parked→clio-main, 40 parked→clio-main"},
		{"another lane", 60, func(m int64) []hangSeen {
			other := laneThread("s3", "codie", m, 0, -1)
			return append(twice(m), other)
		}, laneFacts{cards: append(slices.Clone(open), card("l2", 1, 3, map[string]string{"codie": "s3"}))}, "10 parked→clio-main, 10 parked→clio-main"},
		{"an [ask] after it", 60, twice, laneFacts{cards: open, quiet: []quietLogLine{at(40, "ask", "passed", false)}}, "10 parked→clio-main, 50 parked→clio-main"},
		{"a [done] after it", 60, twice, laneFacts{cards: open, quiet: []quietLogLine{at(40, "done", "passed", false)}}, "10 parked→clio-main, 50 parked→clio-main"},
		{"a lost ping after it", 60, twice, laneFacts{cards: open, quiet: []quietLogLine{at(39, "escalate", "held", true)}}, "10 parked→clio-main, 52 held-ping→clio-main"},
		{"a hang after it", 60, func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, 30)
			s.Tail.LastWrite = min(s.Tail.LastWrite, t0+30*minuteMs)
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main, 40 hang→clio-main"},
		{"a crash after it", 60, func(m int64) []hangSeen {
			s := laneThread("s1", "codie", m, 0, -1)
			s.Alive = m < 30
			return []hangSeen{s}
		}, laneFacts{cards: open}, "10 parked→clio-main, 30 crash→clio-main"},
		{"an [ask] before it", 60, func(m int64) []hangSeen { return []hangSeen{works("s1", "codie", m, 30, 40)} },
			laneFacts{cards: open, quiet: []quietLogLine{at(0, "ask", "passed", false)}}, "10 parked→clio-main, 50 parked→clio-main"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := laneTicksKeeping(c.minutes, func(m int64) ([]hangSeen, laneFacts) { return c.seen(m), c.facts }, func(string) bool { return true }); got != c.want {
				t.Errorf("told %q, want %q", got, c.want)
			}
		})
	}
}

// a held ping due on a torn tick waits for the next whole read: told there, it would count the sender's later park as told
func TestHangLaneAHeldPingDueOnATornTickMutesNoPark(t *testing.T) {
	t.Parallel()
	held := quietLogLine{At: t0, From: "s1", SID: "s1", Tag: "progress", Verdict: "held", NeedsHer: true}
	flushed := quietLogLine{At: t0 + 12*minuteMs + 40_000, From: "s1", Verdict: "flushed"}
	for _, c := range []struct {
		name string
		log  []quietLogLine
		// the torn tick, and the last minute of the sender's turn
		torn, busy int64
		want       string
	}{
		{"flushed right after", []quietLogLine{held, flushed}, 12, 4, "23 parked→clio-main"},
		{"still held", []quietLogLine{held}, 12, 4, "13 held-ping→clio-main"},
		{"told in its turn, before the torn tick", []quietLogLine{held}, 20, 40, "12 held-ping→clio-main"},
	} {
		got := laneTicks(40, func(m int64) ([]hangSeen, laneFacts) {
			s := laneThread("s1", "codie", m, 5, -1)
			switch {
			case m != c.torn && m <= c.busy:
				s.Status, s.StatusAt, s.Tail.LastWrite = "busy", t0-minuteMs, t0+m*minuteMs
			case m == c.torn:
				s = hangSeen{SID: "s1", Pid: 7, IsTorn: true, Record: s.Record}
			case m > 12:
				s.StatusAt, s.Tail.LastWrite = t0+12*minuteMs+30_000, t0+12*minuteMs+30_000
			}
			return []hangSeen{s}, laneFacts{cards: []laneCard{card("l1", 1, 3, pairOn)}, quiet: c.log}
		})
		if got != c.want {
			t.Errorf("%s: told %q, want %q", c.name, got, c.want)
		}
	}
}

// an [ask] sent in a turn that a torn read hid still waits for its answer: the turn is dated from the last whole read
func TestHangLaneAnAskSentBeforeATornReadStillWaits(t *testing.T) {
	t.Parallel()
	const asked = t0 + 5*minuteMs + 40_000
	facts := laneFacts{quiet: []quietLogLine{{At: asked, From: "s1", SID: "s1", Tag: "ask", Verdict: "passed"}}}
	got := laneTicks(30, func(m int64) ([]hangSeen, laneFacts) {
		s := laneThread("s1", "codie", m, 0, -1)
		switch {
		case m == 6:
			s = hangSeen{SID: "s1", Pid: 7, IsTorn: true, Record: s.Record}
		case m > 6:
			s.StatusAt, s.Tail.LastWrite = asked+10_000, asked+10_000
		}
		return []hangSeen{s}, facts
	})
	if got != "16 parked→clio-main" {
		t.Fatalf("told %q, want the park once", got)
	}
}

// the codie's file read torn as its turn began says nothing of the codie, so its reviewer is not told as waiting on an idle one
func TestHangLaneReviewerOfATornCodieIsNotTold(t *testing.T) {
	t.Parallel()
	facts := laneFacts{cards: []laneCard{card("l1", 1, 3, pairOn)}, threads: map[string]threadSays{"s1": {Round: "s2"}}}
	got := laneTicks(15, func(m int64) ([]hangSeen, laneFacts) {
		codie := laneThread("s1", "codie", m, 0, 10)
		if m == 10 {
			codie = hangSeen{SID: "s1", Pid: 7, IsTorn: true, Record: codie.Record}
		}
		return []hangSeen{codie, laneThread("s2", "sixth-sense", m, 0, -1)}, facts
	})
	if got != "" {
		t.Fatalf("told %q, want nothing", got)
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

// the lane rules' twin of TestHangStepCountsNoAgeAcrossASleep: 40 min of a closed lid are nobody's silence
func TestHangLaneRulesCountNoAgeAcrossASleep(t *testing.T) {
	t.Parallel()
	open := []laneCard{card("l1", 1, 3, pairOn)}
	silent := laneThread("s1", "codie", 0, -1, 0)
	silent.Tail.OpenTool = "Bash"
	held := quietLogLine{At: t0, From: "s1", SID: "s1", Tag: "ask", Verdict: "held", NeedsHer: true}
	for name, c := range map[string]struct {
		seen  hangSeen
		facts laneFacts
	}{
		"idle on its card":    {laneThread("s1", "codie", 0, 0, -1), laneFacts{cards: open}},
		"silent in a call":    {silent, laneFacts{cards: open}},
		"a ping held at main": {laneThread("s1", "codie", 0, -1, 0), laneFacts{quiet: []quietLogLine{held}}},
	} {
		if _, events := hangStep(hangStatus{Stamp: t0, Awake: t0 - 60*minuteMs, Boot: 1}, []hangSeen{c.seen}, c.facts, t0+40*minuteMs, 1, testKnobs); len(events) != 0 {
			t.Errorf("%s: %+v", name, events)
		}
	}
}

// a park told before the key held its time, and one a keep-hot ping crossed as the lid closed, each stay told
func TestHangLaneToldParkOutlivesAnOldKeyAndASleep(t *testing.T) {
	t.Parallel()
	facts := laneFacts{cards: []laneCard{card("l1", 1, 3, pairOn)}}
	status := hangStatus{Stamp: t0 + 11*minuteMs, Awake: t0 - 60*minuteMs, Boot: 1, ToldRules: []string{"parked|s1"},
		Rows: []hangRow{{SID: "s1", State: "idle", Since: t0, LastWrite: t0, Began: t0 - minuteMs, Worked: t0 - minuteMs}}}
	for _, m := range []int64{12, 50, 60, 61} {
		s := laneThread("s1", "codie", m, 50, -1)
		if m == 12 {
			s = laneThread("s1", "codie", m, 0, 12)
		}
		// the lid closes once, between 12 and 50
		if m > 50 {
			status.Stamp = t0 + (m-1)*minuteMs
		}
		var events []hangEvent
		status, events = hangStep(status, []hangSeen{s}, facts, t0+m*minuteMs, 1, testKnobs)
		if len(events) != 0 {
			t.Fatalf("minute %d: %+v", m, events)
		}
	}
}

// what only a whole tick reads: his settings row, yesterday's log, the stop note, cards that do not parse
// serial: t.Setenv points every store at a fixture
func TestHangHealTickReadsItsStores(t *testing.T) {
	dir := t.TempDir()
	at := func(name string) string { return filepath.Join(dir, name) }
	write := func(name, body string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(at(name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(at(name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for env, name := range map[string]string{"X_HANG_HEAL": "hang", "X_SESSIONS": "sessions", "X_THREADS": "threads.json", "X_PROJECTS": "projects",
		"X_LANES": "lanes.json", "X_DELIVERY_LEDGER": "ledger", "X_QUIET_LOG": "quiet", "X_HERDR_STATE": "herdr", "X_HERDR_SETTINGS": "settings.json", "X_STATE": "state"} {
		t.Setenv(env, at(name))
	}
	t.Setenv("X_TEST", "1")
	t.Setenv("X_BOOT_TIME", "1000")
	t.Setenv("X_FRAME_ROOT", at("frame"))
	write("frame/schedule/jobs/x-hang-heal/knobs.json", `{"dialogMin":2,"hangMin":10,"loopRepeat":5,"sleepGapMin":5,"toolHintMin":30,"parkedMin":10,"reviewerMin":30,"quietMin":30,"heldStuckMin":12}`)
	// 3 min past a UTC midnight: the ping is held in the file of the day before
	now := time.Date(2026, 12, 23, 0, 3, 0, 0, time.UTC).UnixMilli()
	ago := func(minutes int64) int64 { return now - minutes*minuteMs }
	tick := func() (string, error) {
		t.Setenv("X_NOW", strconv.FormatInt(now, 10))
		out, err := hangHealTick(nil, nil, nil)
		if err != nil {
			return "", err
		}
		return kinds(out.(map[string]any)["events"].([]hangEvent)), nil
	}
	write("threads.json", `{"v":1,"threads":[{"sessionId":"s1","role":"codie","coordinator":"clio-main","display":"idle"},{"sessionId":"s9","role":"codie","coordinator":"clio-main","display":"stopped"}]}`)
	write("sessions/1.json", fmt.Sprintf(`{"pid":%d,"sessionId":"s1","status":"idle","statusUpdatedAt":%d}`, os.Getpid(), ago(20)))
	write("lanes.json", `{"lanes":[{"id":"l1","title":"mods","current":0,"items":[{}],"members":{"codie":"idle"}}]}`)
	write("settings.json", `{"rows":{"stash.park.after":"21"}}`)
	write("quiet/2026-12-22.jsonl", fmt.Sprintf(`{"at":%d,"from":"away","sid":"s7","tag":"ask","verdict":"held","needsHer":true}`+"\n", ago(15)))
	write("hang/stopped.jsonl", fmt.Sprintf(`{"at":%d,"sid":"s9"}`+"\n", ago(1)))
	write("hang/status.json", fmt.Sprintf(`{"v":1,"stamp":%d,"awake":%d,"boot":1000,"rows":[{"sid":"s9","pid":99999999,"name":"stopped","coordinator":"clio-main","state":"idle","since":%d}]}`, ago(1), ago(90), ago(20)))
	if got, err := tick(); err != nil || got != "held-ping→clio-main" {
		t.Fatalf("idle 20 min under a limit of 21, one stopped on purpose, a ping held yesterday: %q, %v", got, err)
	}
	now += minuteMs
	if got, err := tick(); err != nil || got != "parked→clio-main" {
		t.Fatalf("idle 21 min: %q, %v", got, err)
	}
	now += minuteMs
	write("lanes.json", "")
	if _, err := tick(); err == nil {
		t.Fatal("cards that do not parse changed what was told")
	}
	now += minuteMs
	write("lanes.json", `{"lanes":[{"id":"l1","title":"mods","current":0,"items":[{}],"members":{"codie":"idle"}}]}`)
	if got, err := tick(); err != nil || got != "" {
		t.Fatalf("the park told again once the cards read: %q, %v", got, err)
	}
	// event 181's own lines: tilde's [answer] reached the asker 10 s later and started no turn
	write("threads.json", `{"v":1,"threads":[{"sessionId":"s1","role":"sixth-sense","coordinator":"tilde","display":"idle"},{"sessionId":"t1","role":"tilde","coordinator":"clio-main","display":"🪼 tilde"},{"sessionId":"m1","role":"coordinator","display":"🦉 clio"}]}`)
	write("sessions/3.json", fmt.Sprintf(`{"pid":%d,"sessionId":"m1","status":"busy","statusUpdatedAt":%d}`, os.Getpid(), now))
	write("sessions/2.json", fmt.Sprintf(`{"pid":%d,"sessionId":"t1","status":"busy","statusUpdatedAt":%d}`, os.Getpid(), now))
	write("lanes.json", `{"lanes":[]}`)
	write("quiet/2026-12-22.jsonl", "")
	asked, answered := now, now+10_000
	write("quiet/2026-12-23.jsonl", fmt.Sprintf(`{"arm":"on","at":%d,"from":"idle","tag":"ask","sid":"s1","startedTurn":true,"verdict":"passed","why":"tag","to":"tilde"}`+"\n", asked))
	// the asker's turn ends after its ask, as the watcher last saw it
	said := func(from, sid, tag, verdict string) string {
		return fmt.Sprintf(`{"at":%d,"from":%q,"fromSid":%q,"tag":%q,"verdict":%q,"to":"s1","toName":"idle"}`, answered, from, sid, tag, verdict)
	}
	for answer, want := range map[string]string{
		"": "parked→tilde",
		said("🪼 tilde", "t0", "answer", "passed"): "",
		said("🦉 clio", "m1", "none", "passed"):    "",
		said("🪼 tilde", "t1", "answer", "held"):   "parked→tilde",
		said("🪼 tilde", "t1", "notice", "passed"): "parked→tilde",
	} {
		write("ledger/s1.jsonl", answer)
		write("hang/status.json", fmt.Sprintf(`{"v":1,"stamp":%d,"awake":%d,"boot":1000,"rows":[{"sid":"s1","pid":%d,"name":"idle","role":"sixth-sense","coordinator":"tilde","state":"idle","since":%d,"began":%d,"worked":%d}]}`,
			asked+21*minuteMs, ago(90), os.Getpid(), asked, asked-minuteMs, asked-minuteMs))
		write("sessions/1.json", fmt.Sprintf(`{"pid":%d,"sessionId":"s1","status":"idle","statusUpdatedAt":%d}`, os.Getpid(), asked))
		now = asked + 22*minuteMs
		if got, err := tick(); err != nil || got != want {
			t.Fatalf("answer %q: told %q, want %q, %v", answer, got, want, err)
		}
	}
	// a lane at rest for 22 min, its own file read by its name
	write("quiet/2026-12-23.jsonl", "")
	write("threads.json", `{"v":1,"threads":[{"sessionId":"s1","role":"codie","coordinator":"tilde","display":"idle","lane":"one"}]}`)
	for _, c := range []struct{ line, want string }{
		{"rests until: " + time.UnixMilli(now+hourMs).Format("2 Jan 15:04"), ""},
		{"rests until: " + time.UnixMilli(now-hourMs).Format("2 Jan 15:04"), "lane-rests→clio-main"},
	} {
		write("state/lanes/one/lane.md", c.line+"\n")
		write("hang/status.json", fmt.Sprintf(`{"v":1,"stamp":%d,"awake":%d,"boot":1000,"rows":[{"sid":"s1","pid":%d,"name":"idle","role":"codie","lane":"one","coordinator":"tilde","state":"idle","since":%d,"began":%d,"worked":%d}]}`,
			now-minuteMs, ago(90), os.Getpid(), asked, asked-minuteMs, asked-minuteMs))
		if got, err := tick(); err != nil || got != c.want {
			t.Fatalf("%s: told %q, want %q, %v", c.line, got, c.want, err)
		}
	}
}

func TestHangStatusAlwaysWritesItsToldRules(t *testing.T) {
	t.Parallel()
	status, _ := hangStep(hangStatus{}, nil, laneFacts{}, t0, 1, testKnobs)
	if raw, _ := json.Marshal(status); !strings.Contains(string(raw), `"toldRules":[]`) {
		t.Fatalf("no toldRules in %s", raw)
	}
}

// a pace park holds the day's line as a note while its member works and parks again: with no key of it the mod would drop the note
func TestHangLaneAMutedParkStillStands(t *testing.T) {
	t.Parallel()
	status := hangStatus{Stamp: t0 - minuteMs, Awake: t0 - 60*minuteMs, Boot: 1}
	for m := range int64(61) {
		s := laneThread("s1", "codie", m, 0, 30)
		if m >= 40 {
			s = laneThread("s1", "codie", m, 40, -1)
		}
		seen := []hangSeen{s}
		if m == 59 {
			seen = nil
		}
		status, _ = hangStep(status, seen, laneFacts{cards: []laneCard{card("l1", 1, 3, pairOn)}}, t0+m*minuteMs, 1, testKnobs)
		isMuted, wants := slices.Contains(status.ToldRules, "muted|s1"), m >= 50
		if isMuted != wants {
			t.Fatalf("minute %d: %v, muted wanted %v", m, status.ToldRules, wants)
		}
	}
}
