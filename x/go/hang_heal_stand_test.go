package main

import (
	"fmt"
	"strings"
	"testing"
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
		{"dima alone", says(threadSays{Wait: "waiting on **🙋‍♂️ dima**"}), nil, "20→clio-main"},
		{"its coordinator", says(threadSays{Wait: "waiting on 🪼 tilde"}), nil, "20 140 260"},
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
				next := hangStatus{Awake: prev.Awake, Rows: []hangRow{builder, checker}}
				hangTellRests(prev, &next, laneFacts{threads: c.says}, now, func(_ string, _ bool, r hangRow, text string) {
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
