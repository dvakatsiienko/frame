package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// FRM-788: the daily job's record says for each repo when it ran, what went, and red for what a boot must see
func TestDecampSweepRecordsItsRun(t *testing.T) {
	t.Parallel()
	const takes, refuses = "mv \"$2\" \"$TRASHED/\"", "exit 0"
	since := func(days int) string { return time.Now().UTC().AddDate(0, 0, -days).Format(time.RFC3339) }
	for _, c := range []struct {
		name, file, trash, heldSince string
		isOriginGone, isRegistryGone bool
		gone                         int
		unjudged                     int
		red                          string // "" for a green run
	}{
		{name: "a finished tree goes", trash: takes, gone: 1},
		{name: "a tree held 2 days by a file nobody named", file: "key.json", trash: takes, heldSince: since(2)},
		{name: "a tree held 4 days by a file nobody named", file: "key.json", trash: takes, heldSince: since(4), red: "worktrees/done is finished and stays since"},
		{name: "a trash that refuses", file: "run.log", trash: refuses, red: "the Trash did not take 1 file"},
		{name: "origin out of reach", file: "key.json", trash: takes, heldSince: since(4), isOriginGone: true, unjudged: 2, red: "git fetch failed"},
		{name: "3 days less a minute, the run a little early", file: "key.json", trash: takes, heldSince: time.Now().UTC().Add(-72*time.Hour + time.Minute).Format(time.RFC3339), red: "worktrees/done is finished and stays since"},
		{name: "a session registry that did not read", file: "key.json", trash: takes, heldSince: since(2), isRegistryGone: true, unjudged: 1, red: "1 not judged: a read failed"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := sweepWorld(t)
			write(t, filepath.Join(main, ".git/info/exclude"), "*.log\nkey.json\n")
			if c.file != "" {
				write(t, filepath.Join(tree, c.file), "made\n")
			}
			ageTree(t, tree)
			sessions := t.TempDir()
			if c.isRegistryGone {
				sessions = filepath.Join(sessions, "gone")
			}
			if c.isOriginGone {
				gitT(t, main, "branch", "codie/left")
				gitT(t, main, "remote", "add", "origin", filepath.Join(main, "gone.git"))
			}
			state, bin := t.TempDir(), t.TempDir()
			path := filepath.Join(state, "lane-sweep.json")
			before := sweepRecord{"/other": {At: "then", IsGreen: true}, main: {HeldSince: map[string]string{}}}
			if c.heldSince != "" {
				before[main].HeldSince[tree] = c.heldSince
			}
			write(t, path, marshal(before))
			write(t, filepath.Join(bin, "trash"), "#!/bin/sh\n"+c.trash+"\n")

			got := xIn(t, main, []string{strings.Replace(stubPackageManager(t), "PATH=", "PATH="+bin+":", 1), "TRASHED=" + t.TempDir(), "X_STATE=" + state, "X_SESSIONS=" + sessions}, "lane", "decamp", "--sweep", "--apply", "--record")

			var record sweepRecord
			if err := json.Unmarshal([]byte(readOr(path, "")), &record); err != nil {
				t.Fatalf("the record did not parse: %v\n%s", err, got.stdout)
			}
			run := record[main]
			if run.IsGreen != (c.red == "") || !strings.Contains(strings.Join(run.Reds, "\n"), c.red) || len(run.Gone) != c.gone || run.Unjudged != c.unjudged {
				t.Errorf("want red «%s», %d gone, %d unjudged: %+v\n%s", c.red, c.gone, c.unjudged, run, got.stdout)
			}
			if at, err := time.Parse(time.RFC3339, run.At); err != nil || time.Since(at) > time.Minute {
				t.Errorf("the run's time reads %q", run.At)
			}
			if c.heldSince != "" && run.HeldSince[tree] != c.heldSince {
				t.Errorf("held since %q, want the first run's %q", run.HeldSince[tree], c.heldSince)
			}
			if record["/other"].At != "then" {
				t.Error("the other repo's row was lost")
			}
		})
	}
}

// a finished codie/x that no tree holds, with one commit its lane reset away
func resetAwayBranch(t *testing.T, main string) (kept, lost string) {
	t.Helper()
	gitT(t, main, "switch", "-q", "-c", "codie/x")
	made := func(name string) string {
		write(t, filepath.Join(main, name+".txt"), name+"\n")
		gitT(t, main, "add", name+".txt")
		gitT(t, main, "commit", "-q", "-m", name)
		return gitT(t, main, "rev-parse", "HEAD")
	}
	lost = made("lost")
	gitT(t, main, "reset", "-q", "--hard", "HEAD~1")
	kept = made("kept")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
	gitT(t, main, "switch", "-q", "--detach")
	return kept, lost
}

// a plain sweep removes nothing: it names what would go, a reset-away commit with it
func TestDecampSweepPlansAndTakesNothing(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	_, lost := resetAwayBranch(t, main)

	got := xIn(t, main, []string{stubPackageManager(t), "X_SESSIONS=" + t.TempDir()}, "lane", "decamp", "--sweep")

	branch, _ := gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/codie/x")
	if !exists(tree) || !branch.ok {
		t.Fatalf("a plan took something: the tree stands %v, the branch %v, exit %d\n%s", exists(tree), branch.ok, got.code, got.stdout)
	}
	if named := ", with it 1 commit it had reset away: " + short(lost); !strings.Contains(got.stdout, home(tree)) || !strings.Contains(got.stdout, named) {
		t.Errorf("want the tree and «%s» in the plan, exit %d\n%s", named, got.code, got.stdout)
	}
}

// a commit its lane reset away has its last name in the branch's reflog: a watched run says it as it goes, the daily run, which
// nobody reads as it runs, keeps the branch
func TestDecampSweepKeepsABranchWithAResetAwayCommitOnlyUnattended(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name  string
		flags []string
		stays bool
	}{{"the daily run", []string{"--record"}, true}, {"a run by hand", nil, false}} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, _ := sweepWorld(t)
			kept, lost := resetAwayBranch(t, main)
			want := "codie/x gone, its tip " + short(kept) + ", with it 1 commit it had reset away: " + short(lost)
			if c.stays {
				want = "codie/x stays: 1 commit it had reset away: " + short(lost)
			}

			got := xIn(t, main, []string{stubPackageManager(t), "X_STATE=" + t.TempDir(), "X_SESSIONS=" + t.TempDir()}, append([]string{"lane", "decamp", "--sweep", "--apply"}, c.flags...)...)

			there, _ := gitIn(main, "rev-parse", "--verify", "-q", "refs/heads/codie/x")
			if there.ok != c.stays || !strings.Contains(got.stdout, want) {
				t.Errorf("there %v, want %v and «%s»:\n%s", there.ok, c.stays, want, got.stdout)
			}
		})
	}
}

// a sweep that can't read says so on its own line and never holds the landing
func TestLandedStaysGreenAndSaysWhyItsSweepFailed(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	w.done(t)
	before, first := w.landed(t, "--apply")
	gitT(t, w.repo, "remote", "add", "origin", filepath.Join(w.repo, "gone.git"))

	envelope, got := w.landed(t, "--apply")

	if out := linesOf(envelope); got.code != first.code || !strings.Contains(out, "✅ sweep — ⚠ other lanes' trees were not swept: git fetch failed") || strings.Contains(linesOf(before), "not swept") {
		t.Errorf("exit %d, was %d with a sweep that reads:\n%s", got.code, first.code, out)
	}
}

// an origin that never answers ends as a failed fetch, so the daily run writes its red row
func TestFetchWithinEndsAtItsDeadline(t *testing.T) {
	t.Parallel()
	main := repo(t)
	gitT(t, main, "remote", "add", "origin", "ext::sleep 30")
	gitT(t, main, "config", "protocol.ext.allow", "always")

	began := time.Now()
	err := fetchWithin(main, 300*time.Millisecond)

	if err == nil || !strings.Contains(err.Error(), "no answer from origin") || time.Since(began) > 10*time.Second {
		t.Errorf("after %s: %v", time.Since(began), err)
	}
}

// a write that fails leaves the record as it was: a torn one would never be read again
func TestRecordSweepKeepsTheOldRecordWhenTheWriteFails(t *testing.T) {
	// serial: t.Setenv(X_STATE)
	state := t.TempDir()
	t.Setenv("X_STATE", state)
	path := filepath.Join(state, "lane-sweep.json")
	write(t, path, `{"/other":{"at":"then"}}`)
	if !exists("/dev/full") {
		t.Skip("no full disk to write to on a mac")
	}
	if err := os.Symlink("/dev/full", path+".next"); err != nil {
		t.Fatal(err)
	}

	if err := recordSweep("/r", sweepRows{}, 0, nil); err == nil || readOr(path, "") != `{"/other":{"at":"then"}}` {
		t.Errorf("err %v, the record: %s", err, readOr(path, ""))
	}
}

// a half-written record is nobody's to write over: it names what the runs before saw held
func TestRecordSweepRefusesARecordThatDoesNotParse(t *testing.T) {
	// serial: t.Setenv(X_STATE)
	state := t.TempDir()
	t.Setenv("X_STATE", state)
	path := filepath.Join(state, "lane-sweep.json")
	write(t, path, `{"/other":`)

	if err := recordSweep("/r", sweepRows{}, 0, nil); err == nil || readOr(path, "") != `{"/other":` {
		t.Errorf("err %v, the record: %s", err, readOr(path, ""))
	}
}

func TestSweepRunCountsABranchThatDidNotRead(t *testing.T) {
	t.Parallel()

	run := sweepRunOf(sweepRows{branches: []laneBranch{{ref: "codie/a", reason: "origin did not read"}}}, nil, 0, nil)

	if run.Unjudged != 1 || run.IsGreen {
		t.Errorf("want 1 unjudged and red: %+v", run)
	}
}

func TestSweptTreesAsksASilentOriginOnce(t *testing.T) {
	t.Parallel()
	main := repo(t)
	asked := filepath.Join(t.TempDir(), "asked")
	script := asked + ".sh"
	write(t, script, "echo x >> "+asked+"\nexit 1\n")
	gitT(t, main, "remote", "add", "origin", "ext::sh "+script)
	gitT(t, main, "config", "protocol.ext.allow", "always")

	_, first := sweptTrees(main)
	_, second := sweptTrees(main)

	if first == nil || second == nil || strings.Count(readOr(asked, ""), "x") != 1 {
		t.Errorf("asked %d times: %v, %v", strings.Count(readOr(asked, ""), "x"), first, second)
	}
}
