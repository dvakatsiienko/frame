package main

import (
	"regexp"
	"strconv"
	"time"
)

var spanBack = regexp.MustCompile(`^(\d{1,5})(m|h|d)$`)

const sinceForms = "a span back like 90m, 2h or 3d, a date, or a time like 2026-11-05T21:04, local unless it names its zone"

// sinceTime is the one reader of a --since that means a time. a stamp with no zone is local, a date its local midnight; one with a zone
// stays exact, since a watch passes the last answer's own stamp back
func sinceTime(raw string, now time.Time) (time.Time, bool) {
	if m := spanBack.FindStringSubmatch(raw); m != nil {
		n, _ := strconv.Atoi(m[1])
		if m[2] == "d" {
			return now.AddDate(0, 0, -n), true
		}
		return now.Add(-time.Duration(n) * map[string]time.Duration{"m": time.Minute, "h": time.Hour}[m[2]]), true
	}
	if at, err := time.Parse(time.RFC3339, raw); err == nil {
		return at, true
	}
	for _, layout := range []string{sinceLayout, "2006-01-02T15:04", time.DateTime, "2006-01-02 15:04", time.DateOnly} {
		if at, err := time.ParseInLocation(layout, raw, time.Local); err == nil {
			return at, true
		}
	}
	return time.Time{}, false
}
