package main

import (
	"path/filepath"
	"testing"
	"time"
)

// FRM-368 exit 8: fleet stats counts tilde's would-do lines in the window by kind, and its clio–tilde handoffs by day
func TestStatsTildeWouldCountsKindsAndHandoffs(t *testing.T) {
	t.Parallel()
	now := time.UnixMilli(unreadAt)
	in, old := itoa64(unreadAt-60_000), itoa64(unreadAt-48*3_600_000)
	path := filepath.Join(t.TempDir(), "would.jsonl")
	write(t, path, `{"at":`+in+`,"kind":"merge","lane":"a","handoff":true}
{"at":`+in+`,"kind":"wake","lane":"a"}
{"at":`+in+`,"kind":"merge","lane":"b"}
{"at":`+old+`,"kind":"merge","handoff":true}
not json
`)
	got := statsTildeWould(path, now.Add(-24*time.Hour), now)
	day := now.Add(-time.Minute).Format("2006-01-02")
	if got == nil || got.Lines != 3 || got.Kinds["merge"] != 2 || got.Kinds["wake"] != 1 || len(got.Handoffs) != 1 || got.Handoffs[day] != 1 {
		t.Errorf("tilde %+v, want 3 lines: merge 2, wake 1, one handoff on %s", got, day)
	}
	if statsTildeWould(filepath.Join(t.TempDir(), "none.jsonl"), now.Add(-time.Hour), now) != nil {
		t.Error("a fleet with no would-do log reads a tilde section")
	}
}
