package main

import (
	"testing"
	"time"
)

func TestSinceTimeReadsWhatAPersonTypes(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 24, 4, 0, 0, 0, time.Local)
	local := func(day, hour, minute, second int) time.Time {
		return time.Date(2026, 12, day, hour, minute, second, 0, time.Local)
	}
	for raw, want := range map[string]time.Time{
		"90m":                       local(24, 2, 30, 0),
		"2h":                        local(24, 2, 0, 0),
		"3d":                        local(21, 4, 0, 0),
		"2026-12-23":                local(23, 0, 0, 0),
		"2026-12-23T21:04":          local(23, 21, 4, 0),
		"2026-12-23 21:04":          local(23, 21, 4, 0),
		"2026-12-23T21:04:05":       local(23, 21, 4, 5),
		"2026-12-23T21:04:05Z":      time.Date(2026, 12, 23, 21, 4, 5, 0, time.UTC),
		"2026-12-23T21:04Z":         time.Date(2026, 12, 23, 21, 4, 0, 0, time.UTC),
		"2026-12-23 21:04+05:00":    time.Date(2026, 12, 23, 16, 4, 0, 0, time.UTC),
		"2026-12-23 21:04:05Z":      time.Date(2026, 12, 23, 21, 4, 5, 0, time.UTC),
		"2026-12-23T21:04:05+0500":  time.Date(2026, 12, 23, 16, 4, 5, 0, time.UTC),
		"2026-12-23T21:04:05+05:00": time.Date(2026, 12, 23, 16, 4, 5, 0, time.UTC),
	} {
		if got, ok := sinceTime(raw, now); !ok || !got.Equal(want) {
			t.Errorf("%s reads as %s (%v), want %s", raw, got, ok, want)
		}
	}
	for _, raw := range []string{"", "yesterday", "2", "-2h", "2w", "2026-13-01", "an hour ago", "21:04"} {
		if got, ok := sinceTime(raw, now); ok {
			t.Errorf("%q reads as %s, want a refusal", raw, got)
		}
	}
}

// not parallel: it moves the process to a zone whose clocks go back
func TestSinceStampReadsBackInTheHourTheClocksRunTwice(t *testing.T) {
	kyiv, err := time.LoadLocation("Europe/Kyiv")
	if err != nil {
		t.Skip(err)
	}
	was := time.Local
	time.Local = kyiv
	defer func() { time.Local = was }()
	for _, at := range []time.Time{
		time.Date(2026, 10, 25, 0, 30, 0, 0, time.UTC), time.Date(2026, 10, 25, 1, 30, 0, 0, time.UTC), time.Date(2026, 12, 23, 21, 4, 5, 0, time.UTC),
	} {
		if back, ok := sinceTime(sinceStamp(at), at); !ok || !back.Equal(at) {
			t.Errorf("%s prints as %s, which reads back as %s", at, sinceStamp(at), back.UTC())
		}
	}
	if got := sinceStamp(time.Date(2026, 12, 23, 21, 4, 5, 999, time.UTC)); got != "2026-12-23T23:04:05" {
		t.Errorf("a plain hour prints as %s, want the local stamp with no zone", got)
	}
}
