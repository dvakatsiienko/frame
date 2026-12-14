package main

import (
	"encoding/json"
	"slices"
	"testing"
)

var shadowCards = []laneCard{
	{ID: "l1", Title: "mods — the tails", Current: 1, Items: make([]json.RawMessage, 3),
		Members: map[string]string{"codie": "⚡ 🔧 mods | FRM-750"}, LinkedIDs: map[string]string{"codie": "codie-sid"}},
	{ID: "l2", Title: "herdr — done", Current: 2, Items: make([]json.RawMessage, 2),
		Members: map[string]string{"codie": "⚡ 🔧 herdr | FRM-1"}},
	{ID: "l3", Title: "speak — ended", EndedAt: 5, Current: 0, Items: make([]json.RawMessage, 2),
		Members: map[string]string{"sixth-sense": "⚡ 🔎 speak | BYT-9"}},
}

// the shadow rules (FRM-750 exits 1–3): each against the mod's alarm it twins
func TestHangShadowTellsEachRuleOnce(t *testing.T) {
	t.Parallel()
	now := 100 * minuteMs
	row := func(name, sid, state string, since, wrote int64) hangRow {
		return hangRow{SID: sid, Name: name, Role: "codie", Coordinator: ownerMain, State: state, Since: since, LastWrite: wrote}
	}
	for _, c := range []struct {
		name  string
		rows  []hangRow
		quiet []quietLogLine
		kinds []string
	}{
		{"a lane member idle past the lane idle line is parked", []hangRow{row("x", "codie-sid", "idle", now-11*minuteMs, now-11*minuteMs)}, nil, []string{"parked"}},
		{"a card is found by its member's name too", []hangRow{row("⚡ 🔧 mods | FRM-750", "other", "idle", now-11*minuteMs, now-11*minuteMs)}, nil, []string{"parked"}},
		{"idle under the line is no park", []hangRow{row("x", "codie-sid", "idle", now-9*minuteMs, now-9*minuteMs)}, nil, nil},
		{"a member of a card at its end or ended is no park", []hangRow{
			row("⚡ 🔧 herdr | FRM-1", "h", "idle", now-40*minuteMs, now-40*minuteMs),
			row("⚡ 🔎 speak | BYT-9", "s", "idle", now-40*minuteMs, now-40*minuteMs),
		}, nil, nil},
		{"a session on no card is no park", []hangRow{row("plain", "p", "idle", now-40*minuteMs, now-40*minuteMs)}, nil, nil},
		{"silent 30 min with its lane open is quiet, and parked", []hangRow{row("x", "codie-sid", "idle", now-31*minuteMs, now-31*minuteMs)}, nil, []string{"parked", "quiet"}},
		{"a busy member silent 30 min is quiet only", []hangRow{row("x", "codie-sid", "working", now-40*minuteMs, now-31*minuteMs)}, nil, []string{"quiet"}},
		{"a member on a dialog is the dialog rule's, never quiet", []hangRow{row("x", "codie-sid", "dialog", now-40*minuteMs, now-31*minuteMs)}, nil, nil},
		{"a ping held past its wait is a held ping", nil, []quietLogLine{{At: now - 13*minuteMs, From: "a", Verdict: "held"}}, []string{"held-ping"}},
		{"a held ping its flush took is none", nil, []quietLogLine{
			{At: now - 20*minuteMs, From: "a", Verdict: "held"},
			{At: now - 19*minuteMs, From: "a", Verdict: "flushed"},
		}, nil},
		{"a flush takes the oldest held first, so the later one stands", nil, []quietLogLine{
			{At: now - 30*minuteMs, From: "a", Verdict: "held"},
			{At: now - 25*minuteMs, From: "a", Verdict: "held"},
			{At: now - 24*minuteMs, From: "a", Verdict: "flushed"},
		}, []string{"held-ping"}},
		{"a held ping inside its wait is none", nil, []quietLogLine{{At: now - 11*minuteMs, From: "a", Verdict: "held"}}, nil},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			told, events := hangShadow(nil, c.rows, shadowCards, c.quiet, now, testKnobs)
			var kinds []string
			for _, e := range events {
				kinds = append(kinds, e.Kind)
			}
			if !slices.Equal(kinds, c.kinds) {
				t.Fatalf("kinds %v, want %v", kinds, c.kinds)
			}
			if _, again := hangShadow(told, c.rows, shadowCards, c.quiet, now, testKnobs); len(again) != 0 {
				t.Fatalf("a second tick told %v again", again)
			}
		})
	}
}

// a park is told once a step of the card: a keep-hot ping's busy blip on the same step tells nothing, a step on tells again
func TestHangShadowTellsAParkOnceAStep(t *testing.T) {
	t.Parallel()
	now := 100 * minuteMs
	idle := hangRow{SID: "codie-sid", State: "idle", Since: now - 11*minuteMs, LastWrite: now - 11*minuteMs}
	told, _ := hangShadow(nil, []hangRow{idle}, shadowCards, nil, now, testKnobs)
	blip := idle
	blip.State, blip.Since, blip.LastWrite = "working", now+minuteMs, now+minuteMs
	told, _ = hangShadow(told, []hangRow{blip}, shadowCards, nil, now+minuteMs, testKnobs)
	again := idle
	again.Since, again.LastWrite = now+2*minuteMs, now+2*minuteMs
	_, sameStep := hangShadow(told, []hangRow{again}, shadowCards, nil, now+13*minuteMs, testKnobs)
	moved := slices.Clone(shadowCards)
	moved[0].Current = 2
	_, nextStep := hangShadow(told, []hangRow{again}, moved, nil, now+13*minuteMs, testKnobs)
	if len(sameStep) != 0 || len(nextStep) != 1 || nextStep[0].Kind != "parked" {
		t.Fatalf("same step %+v, next step %+v: want none, then one park", sameStep, nextStep)
	}
}

// the mod's stuck-ping alarm reads one held list: one row, for the oldest ping still held
func TestHangShadowTellsTheOldestHeldPingAlone(t *testing.T) {
	t.Parallel()
	now := 100 * minuteMs
	_, events := hangShadow(nil, nil, nil, []quietLogLine{
		{At: now - 20*minuteMs, From: "b", Verdict: "held"},
		{At: now - 30*minuteMs, From: "a", Verdict: "held"},
	}, now, testKnobs)
	if len(events) != 1 || events[0].Name != "a" {
		t.Fatalf("events %+v, want one row for a", events)
	}
}

// a flush takes a sender's oldest held ping first, so the one still held is the later
func TestHangShadowNamesTheHeldPingAFlushLeft(t *testing.T) {
	t.Parallel()
	now := 100 * minuteMs
	_, events := hangShadow(nil, nil, nil, []quietLogLine{
		{At: now - 30*minuteMs, From: "a", Verdict: "held"},
		{At: now - 25*minuteMs, From: "a", Verdict: "held"},
		{At: now - 24*minuteMs, From: "a", Verdict: "flushed"},
	}, now, testKnobs)
	if len(events) != 1 || events[0].Text != "a's ping held 25 min, never delivered" {
		t.Fatalf("events %+v, want the 25 min one", events)
	}
}
