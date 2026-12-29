package main

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// FRM-792 exits 1 to 3 and 6: when a lane nobody works on is told, by the minute from the moment both of its members stopped
func TestALaneAtRestIsToldUntilSomebodyWorks(t *testing.T) {
	t.Parallel()
	says := func(s threadSays) map[string]threadSays { return map[string]threadSays{"s1": s} }
	for _, c := range []struct {
		name string
		says map[string]threadSays
		// what the builder does at a minute, "" for idle
		at   func(m int64) string
		want string
	}{
		{"nothing named", nil, nil, "20 140 260"},
		{"a park with an end", says(threadSays{ParkedUntil: t0 + 60*minuteMs}), nil, "80 200 320"},
		{"a park that ended before it stopped", says(threadSays{ParkedUntil: t0 - minuteMs}), nil, "20 140 260"},
		{"a ci run", says(threadSays{Wait: "waiting on **ci**"}), nil, "40 160 280"},
		{"its own job", says(threadSays{Wait: "waiting on a background run +2"}), nil, "90 210 330"},
		{"its own job, begun 50 minutes before it stopped", says(threadSays{Wait: "waiting on a background run", JobSince: t0 - 50*minuteMs}), nil, "40 160 280"},
		{"a round sent 80 minutes before it stopped", says(threadSays{Round: "s2", RoundSince: t0 - 80*minuteMs}), nil, "20 140 260"},
		{"a round nobody reads", says(threadSays{Round: "s2"}), nil, "90 210 330"},
		{"a job a 🔭 line does not name", says(threadSays{Wait: "waiting on **🙋‍♂️ dima**", JobSince: t0 - 10*minuteMs}), nil, "80→clio-main"},
		{"dima and one who can act", says(threadSays{Wait: "waiting on **🪼 tilde**, **🙋‍♂️ dima**"}), nil, "20 140 260"},
		{"dima, how it is meant naming others", says(threadSays{Wait: "waiting on dima — merge, ci is green by tilde"}), nil, "20→clio-main"},
		{"a park that ended, a job begun since", says(threadSays{ParkedUntil: t0 + 5*minuteMs, JobSince: t0 + 5*minuteMs}), nil, "95 215 335"},
		{"an old job, a young round", says(threadSays{JobSince: t0 - 3*hourMs, Round: "s2", RoundSince: t0 - 10*minuteMs}), nil, "80 200 320"},
		{"dima alone", says(threadSays{Wait: "waiting on **🙋‍♂️ dima**"}), nil, "20→clio-main"},
		{"its coordinator", says(threadSays{Wait: "waiting on 🪼 tilde"}), nil, "20 140 260"},
		{"dima, real work from 60 to 70, dima again", nil, func(m int64) string { return map[bool]string{true: "work", false: "dima"}[m >= 60 && m < 70] }, "20→clio-main"},
		{"dima, real work from 60 to 70, then nothing named", nil, func(m int64) string {
			if m < 60 {
				return "dima"
			}
			return map[bool]string{true: "work"}[m < 70]
		}, "20→clio-main 90 210 330"},
		{"dima, then after a short turn nothing named", nil, func(m int64) string { return map[bool]string{true: "dima"}[m < 60] }, "20→clio-main 140 260"},
		{"a ci run it names after a short turn", nil, func(m int64) string { return map[bool]string{true: "ci"}[m >= 135] }, "20 175 295"},
		{"a keep-hot turn at 100", nil, func(m int64) string { return map[bool]string{true: "blip"}[m == 100] }, "20 140 260"},
		{"real work from 100 to 130", nil, func(m int64) string { return map[bool]string{true: "work"}[m >= 100 && m < 130] }, "20 150 270"},
		{"its file torn at 20", nil, func(m int64) string { return map[bool]string{true: "torn"}[m == 20] }, "21 141 261"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			prev, stopped := hangStatus{Awake: t0 - hourMs}, t0
			var told []string
			for m := int64(0); m <= 340; m++ {
				now, does := t0+m*minuteMs, ""
				if c.at != nil {
					does = c.at(m)
				}
				builder := hangRow{SID: "s1", Name: "🔧 one", Role: "codie", Lane: "one", Coordinator: "tilde", State: "idle", Since: stopped}
				checker := hangRow{SID: "s2", Name: "🔎 one", Role: "sixth-sense", Lane: "one", Coordinator: "tilde", State: "idle", Since: t0 - 5*minuteMs}
				switch does {
				case "blip":
					builder.State, stopped = "working", now+minuteMs
				case "work":
					builder.State, builder.hasWorked, stopped = "working", true, now+minuteMs
				case "torn":
					builder.isTorn = true
				}
				said := c.says
				if does == "dima" || does == "ci" {
					said = says(threadSays{Wait: "waiting on " + does})
				}
				next := hangStatus{Awake: prev.Awake, Rows: []hangRow{builder, checker}}
				hangTellRests(prev, &next, laneFacts{threads: said}, now, func(_ string, _ bool, r hangRow, text string) {
					line := fmt.Sprint(m)
					if hangTo(r) != "tilde" {
						line += "→" + hangTo(r)
					}
					if !strings.HasPrefix(text, "one: nobody has worked on it for ") {
						t.Errorf("the line names no lane: %s", text)
					}
					told = append(told, line)
				})
				prev = next
			}
			if got := strings.Join(told, " "); got != c.want {
				t.Errorf("told at %s, want %s", got, c.want)
			}
		})
	}
}

// FRM-792 exits 4 and 7: what crow's side of a standing lane reads, by the minute; her ledger is what reached main
func TestALaneAtRestAsksCrowAndMainHearsHerSilence(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name        string
		why         string
		coordinator string
		spokeAt     int64
		wait        string
		isMuted     bool
		// the minute the Mac woke from a sleep, 0 for none
		wokeAt int64
		want   string
	}{
		{"she says nothing", "", "tilde", 0, "", false, 0, "ask@20 20→tilde:asked 30→clio-main:silent ask@140 140→tilde:asked 150→clio-main:silent"},
		{"she answers main", "", "tilde", 23, "", false, 0, "ask@20 20→tilde:asked ask@140 140→tilde:asked 150→clio-main:silent"},
		{"her word is older than the question", "", "tilde", 19, "", false, 0, "ask@20 20→tilde:asked 30→clio-main:silent ask@140 140→tilde:asked 150→clio-main:silent"},
		{"she is paused", "crow is paused", "tilde", 0, "", false, 0, "ask@20 20→tilde:crow is paused 30→clio-main:silent ask@140 140→tilde:crow is paused 150→clio-main:silent"},
		{"main runs the lane", "", "clio-main", 0, "", false, 0, "ask@20 20→clio-main:asked ask@140 140→clio-main:asked"},
		{"it waits on dima", "", "tilde", 0, "waiting on dima", false, 0, "20→clio-main:"},
		{"nothing is delivered yet", "", "tilde", 0, "", true, 0, "20→tilde: 140→tilde:"},
		{"the Mac slept as the rest began", "", "tilde", 0, "", false, 10, "ask@30 30→tilde:asked 40→clio-main:silent ask@150 150→tilde:asked 160→clio-main:silent"},
		{"the Mac slept past the question", "", "tilde", 0, "", false, 25, "ask@20 20→tilde:asked 35→clio-main:silent ask@140 140→tilde:asked 150→clio-main:silent"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			prev := hangStatus{Awake: t0 - hourMs}
			var got []string
			for m := int64(0); m <= 200; m++ {
				facts := laneFacts{threads: map[string]threadSays{"s1": {Wait: c.wait}}, spokeTo: map[string]map[string]int64{}}
				if c.spokeAt > 0 && m >= c.spokeAt {
					facts.spokeTo["main"] = map[string]int64{speakerCrow: t0 + c.spokeAt*minuteMs}
				}
				facts.wakeCrow = func(lane, coordinator, event string) string {
					if lane != "one" || coordinator != c.coordinator || !strings.Contains(event, "nobody has worked on it") {
						t.Errorf("asked with %q %q %q", lane, coordinator, event)
					}
					got = append(got, fmt.Sprintf("ask@%d", m))
					return c.why
				}
				next := hangStatus{Awake: prev.Awake, Deliver: !c.isMuted, Rows: []hangRow{
					{SID: "s1", Name: "🔧 one", Role: "codie", Lane: "one", Coordinator: c.coordinator, State: "idle", Since: t0},
					{SID: "main", Name: "🦉 clio", Role: "coordinator", State: "idle", Since: t0},
				}}
				if c.wokeAt > 0 && m >= c.wokeAt {
					next.Awake = t0 + c.wokeAt*minuteMs
				}
				hangTellRests(prev, &next, facts, t0+m*minuteMs, func(_ string, _ bool, r hangRow, text string) {
					said := ""
					switch {
					case strings.HasSuffix(text, ". no word of crow's in 10 min"):
						said = "silent"
					case strings.HasSuffix(text, ". crow is asked who can feed it"):
						said = "asked"
					case strings.Contains(text, ". crow was not asked: "):
						_, said, _ = strings.Cut(text, ". crow was not asked: ")
					}
					got = append(got, fmt.Sprintf("%d→%s:%s", m, hangTo(r), said))
				})
				prev = next
			}
			if line := strings.Join(got, " "); line != c.want {
				t.Errorf("got  %s\nwant %s", line, c.want)
			}
		})
	}
}

// FRM-792, found on 29 Dec: a lane parked on purpose names its rest in lane.md, and a forgotten line silences nobody
func TestALaneFileNamesItsRest(t *testing.T) {
	t.Parallel()
	at := func(m int64) string { return time.UnixMilli(t0 + m*minuteMs).Format("2 Jan 15:04") }
	past, unread, far := "is past", "no day and hour", "over 14 days"
	for _, c := range []struct {
		name, body string
		want       string
	}{
		{"no line", "# lane one\ncrew: two\n", "20: 140: 260:"},
		{"a time ahead, then past", "crew: two\nrests until: " + at(60) + ", fl's «done» at the latest\n", "60:" + past + " 180:" + past + " 300:" + past},
		{"the time behind the words", "- **rests until:** both screens are on, " + at(60), "60:" + past + " 180:" + past + " 300:" + past},
		{"a time long past", "rests until: " + at(-3*24*60), "20:" + past + " 140:" + past + " 260:" + past},
		{"no time", "rests until: both screens are on", "20:" + unread + " 140:" + unread + " 260:" + unread},
		{"nothing after it, a time on the next line", "rests until:\n" + at(300), "20:" + unread + " 140:" + unread + " 260:" + unread},
		{"an hour with no day", "rests until: " + time.UnixMilli(t0+300*minuteMs).Format("15:04"), "20:" + unread + " 140:" + unread + " 260:" + unread},
		{"a day that is none", "rests until: 32 Dec 06:30", "20:" + unread + " 140:" + unread + " 260:" + unread},
		{"an emoji and bold before the colon", "🅿️ **rests until**: " + at(60), "60:" + past + " 180:" + past + " 300:" + past},
		{"thirteen days ahead", "rests until: " + at(13*24*60), ""},
		{"a hundred days ahead", "rests until: " + at(100*24*60), "20:" + far + " 140:" + far + " 260:" + far},
		{"struck, as a lifted limit is", "~~rests until: " + at(300) + ", fl~~ lifted", "20: 140: 260:"},
		{"told in passing", "📌 the alarm reads `rests until: " + at(300) + "` from here", "20: 140: 260:"},
		{"a forgotten line above a new one", "rests until: " + at(-600) + "\nrests until: " + at(200), "200:" + past + " 320:" + past},
		{"a new line under one that names a later day", "rests until: " + at(3*24*60) + "\nrests until: " + at(60), "60:" + past + " 180:" + past + " 300:" + past},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			prev := hangStatus{Awake: t0 - hourMs}
			var one, two []string
			for m := int64(0); m <= 340; m++ {
				next := hangStatus{Awake: prev.Awake}
				for _, lane := range []string{"one", "two"} {
					next.Rows = append(next.Rows, hangRow{SID: lane, Name: "🔧 " + lane, Role: "codie", Lane: lane, Coordinator: "tilde", State: "idle", Since: t0})
				}
				facts := laneFacts{laneFile: func(lane string) string { return map[string]string{"one": c.body}[lane] }}
				hangTellRests(prev, &next, facts, t0+m*minuteMs, func(_ string, _ bool, r hangRow, text string) {
					said := ""
					for _, why := range []string{past, unread, far} {
						if strings.Contains(text, why) {
							said = why
						}
					}
					if r.Lane == "two" {
						two = append(two, fmt.Sprintf("%d:%s", m, said))
						return
					}
					one = append(one, fmt.Sprintf("%d:%s", m, said))
				})
				prev = next
			}
			if got := strings.Join(one, " "); got != c.want {
				t.Errorf("told at %s, want %s", got, c.want)
			}
			if got := strings.Join(two, " "); got != "20: 140: 260:" {
				t.Errorf("the other lane told at %s", got)
			}
		})
	}
}

func TestARestWrittenAfterTheAlarmEndsTheQuestion(t *testing.T) {
	t.Parallel()
	prev, body := hangStatus{Awake: t0 - hourMs}, ""
	var got []string
	facts := laneFacts{laneFile: func(string) string { return body }, wakeCrow: func(string, string, string) string { return "" }}
	for m := int64(0); m <= 305; m++ {
		if m == 25 {
			body = "rests until: " + time.UnixMilli(t0+300*minuteMs).Format("2 Jan 15:04")
		}
		next := hangStatus{Awake: prev.Awake, Deliver: true, Rows: []hangRow{{SID: "s1", Name: "🔧 one", Role: "codie", Lane: "one", Coordinator: "tilde", State: "idle", Since: t0}}}
		if m >= 100 {
			next.Rows[0].Since = t0 + 100*minuteMs // a keep-hot ping's turn
		}
		hangTellRests(prev, &next, facts, t0+m*minuteMs, func(_ string, _ bool, r hangRow, text string) {
			_, text, _ = strings.Cut(text, "nobody has worked on it for ")
			text, _, _ = strings.Cut(text, ",")
			got = append(got, fmt.Sprintf("%d→%s: %s", m, hangTo(r), text))
		})
		// x-mod-stash holds a line back for as long as `since` says the lane stands
		if stands := next.Rests[0].Since > 0; stands != (m < 25 || m >= 300) {
			t.Fatalf("minute %d: it stands: %v", m, stands)
		}
		prev = next
	}
	want := "20→tilde: 20 min 300→tilde: 5 h 00 min"
	if line := strings.Join(got, " "); line != want {
		t.Errorf("told at %s, want %s", line, want)
	}
}

func TestARestAcrossTheNewYear(t *testing.T) {
	t.Parallel()
	at := func(year int, month time.Month, day int) int64 {
		return time.Date(year, month, day, 6, 30, 0, 0, time.Local).UnixMilli()
	}
	if got, ok := restTimeIn("1 Jan 06:30", at(2026, time.December, 31)); !ok || got != at(2027, time.January, 1) {
		t.Errorf("read on 31 Dec as %s", time.UnixMilli(got))
	}
	if got, ok := restTimeIn("31 Dec 06:30", at(2027, time.January, 1)); !ok || got != at(2026, time.December, 31) {
		t.Errorf("read on 1 Jan as %s", time.UnixMilli(got))
	}
}

func TestCrowsWordsAreReadAsHers(t *testing.T) {
	// serial: t.Setenv
	ledger := t.TempDir()
	t.Setenv("X_DELIVERY_LEDGER", ledger)
	write(t, filepath.Join(ledger, "main.jsonl"), fmt.Sprintf(`{"at":%d,"from":"🐦‍⬛ crow","fromSid":"c","verdict":"delivered"}`+"\n", t0))

	got := readSpokeTo([]hangSeen{
		{SID: "main", Name: "🦉 clio", Record: &thread{SessionID: "main", Role: "coordinator"}},
		{SID: "c", Name: "🐦‍⬛ crow", Record: &thread{SessionID: "c", Role: "adviser"}},
	})

	if at := got["main"][speakerCrow]; at != t0 {
		t.Errorf("crow spoke at %d, want %d: %v", at, t0, got)
	}
}

func TestATryNeverWakesCrow(t *testing.T) {
	// serial: t.Setenv; an empty home keeps the live crow out of reach should the gate ever go
	t.Setenv("HOME", t.TempDir())
	t.Setenv("X_TEST", "1")
	t.Setenv("X_FRAME_ROOT", "")
	if got := wakeCrowOf("one", ownerTilde, "one: nobody has worked on it for 20 min"); got != "a test asks nobody" {
		t.Errorf("a try ran her wake: %q", got)
	}
}
