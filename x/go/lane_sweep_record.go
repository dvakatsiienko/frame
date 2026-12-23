package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// an ignored file nobody named may hold a finished tree 3 days before the record turns red with its path; the hours less are
// for a daily run that starts a little sooner than the first one did
const heldFence = 70 * time.Hour

// the daily job's last run, one row a repo, read at a boot: its main checkout → what the run did
type sweepRecord map[string]sweepRun

type sweepRun struct {
	At      string `json:"at"`
	IsGreen bool   `json:"isGreen"`
	// why the row is red, one line each
	Reds []string `json:"reds"`
	// what a read that failed left without a verdict: it stayed, and nobody knows if it is finished
	Unjudged int      `json:"unjudged"`
	Gone     []string `json:"gone"`
	Stays    []string `json:"stays"`
	// a finished tree only ignored files hold → since when the runs have seen it so
	HeldSince map[string]string `json:"heldSince"`
}

func sweepRecordPath() string { return filepath.Join(stateDir(), "lane-sweep.json") }

// recordSweep writes this repo's row and keeps the others'. a record that does not parse is an error, never written over
func recordSweep(main string, rows sweepRows, unjudged int, sweepErr error) error {
	record := sweepRecord{}
	raw, err := os.ReadFile(sweepRecordPath())
	if err == nil {
		err = json.Unmarshal(raw, &record)
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("%s did not read: %w", home(sweepRecordPath()), err)
	}
	record[main] = sweepRunOf(rows, record[main].HeldSince, unjudged, sweepErr)
	encoded, err := json.MarshalIndent(record, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(stateDir(), 0o755); err != nil {
		return err
	}
	// a rename is whole or not at all, so a reader never meets half a record
	next := sweepRecordPath() + ".next"
	if err := os.WriteFile(next, append(encoded, '\n'), 0o644); err != nil {
		return err
	}
	return os.Rename(next, sweepRecordPath())
}

func sweepRunOf(rows sweepRows, heldBefore map[string]string, unjudged int, sweepErr error) sweepRun {
	now := clock().UTC()
	run := sweepRun{At: now.Format(time.RFC3339), Reds: []string{}, Unjudged: unjudged, Gone: []string{}, Stays: []string{}, HeldSince: map[string]string{}}
	if sweepErr != nil {
		run.Reds = append(run.Reds, oneLine(sweepErr.Error()))
	}
	for _, tree := range rows.trees {
		if isUnread(tree.reason) {
			run.Unjudged++
			// a read that failed today says nothing of what the runs before saw
			if since := heldBefore[tree.path]; since != "" && !tree.isIgnoredAlone {
				run.HeldSince[tree.path] = since
			}
		}
		if !tree.isIgnoredAlone {
			continue
		}
		since, err := time.Parse(time.RFC3339, heldBefore[tree.path])
		if err != nil {
			since = now
		}
		run.HeldSince[tree.path] = since.Format(time.RFC3339)
		if now.Sub(since) >= heldFence {
			run.Reds = append(run.Reds, fmt.Sprintf("%s is finished and stays since %s: %s; name them in %s, or settle them by hand", home(tree.path), since.Format("2006-01-02"), tree.reason, remadeFile))
		}
	}
	for _, branch := range rows.branches {
		if isUnread(branch.reason) {
			run.Unjudged++
		}
	}
	if run.Unjudged > 0 {
		run.Reds = append(run.Reds, fmt.Sprintf("%d not judged: a read failed", run.Unjudged))
	}
	// a run that read nothing says nothing of a tree the runs before saw held
	if sweepErr != nil && len(rows.trees) == 0 && heldBefore != nil {
		run.HeldSince = heldBefore
	}
	run.Gone, run.Stays = rows.split("gone")
	run.IsGreen = len(run.Reds) == 0
	return run
}

// the trees and branches a sweep that could not start left without a verdict
func unreadRows(main string) (count int) {
	listed, _ := treesOf(main)
	for _, e := range listed {
		if isSwept(main, e) {
			count++
		}
	}
	return count + unreadBranches(main)
}

func unreadBranches(main string) int {
	refs, _ := sweptRefs(main)
	return len(refs)
}

// the plan's failure and the record's, both said
func recordedFail(main string, rows sweepRows, unjudged int, err error) error {
	if unwritten := recordSweep(main, rows, unjudged, err); unwritten != nil {
		return &Fail{Msg: err.Error() + "\n" + unwritten.Error(), Next: "x lane decamp --sweep"}
	}
	return err
}

// git's words run over lines
func oneLine(text string) string { return strings.Join(strings.Fields(text), " ") }

// each reader says «did not read» or «failed» for its own silence, and nothing else says either
func isUnread(reason string) bool {
	return slices.ContainsFunc([]string{"did not read", "git status failed", "git rev-list failed", "no session registry is known"}, func(silence string) bool {
		return strings.Contains(reason, silence)
	})
}
