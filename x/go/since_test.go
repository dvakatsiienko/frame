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
