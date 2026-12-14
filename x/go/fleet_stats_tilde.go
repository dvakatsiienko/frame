package main

import (
	"bufio"
	"encoding/json"
	"os"
	"time"
)

// tilde's watch-mode «would do» log (FRM-368:W516, W519), one line a move it would make while clio still makes it:
// `{"at": <ms>, "kind": "merge|land|wake|dispatch|…", "lane": "…", "handoff": true}` when the move passes work between
// tilde and clio; the kill measure is about 30 handoffs a day
func tildeWouldPath() string { return storePath("X_TILDE_WOULD", ".local/state/x/tilde/would.jsonl") }

type statsTilde struct {
	Lines int            `json:"lines"`
	Kinds map[string]int `json:"kinds"`
	// clio–tilde handoffs by local day
	Handoffs map[string]int `json:"handoffs"`
}

// the window's would-do lines by kind and its handoffs by day; nil with no log, so a fleet with no tilde prints nothing
func statsTildeWould(path string, from, now time.Time) *statsTilde {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	t := &statsTilde{Kinds: map[string]int{}, Handoffs: map[string]int{}}
	scan := bufio.NewScanner(f)
	for scan.Scan() {
		var line struct {
			At      int64  `json:"at"`
			Kind    string `json:"kind"`
			Handoff bool   `json:"handoff"`
		}
		if json.Unmarshal(scan.Bytes(), &line) != nil || line.Kind == "" || line.At < from.UnixMilli() || line.At > now.UnixMilli() {
			continue
		}
		t.Lines++
		t.Kinds[line.Kind]++
		if line.Handoff {
			t.Handoffs[time.UnixMilli(line.At).Format("2006-01-02")]++
		}
	}
	return t
}
