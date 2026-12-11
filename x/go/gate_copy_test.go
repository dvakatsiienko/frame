package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// a main checkout whose commit runs a go ci job, two copy gates and a message gate; git's trace shows each checkout
func gateCopyWorld(t *testing.T, gate string) (dir string, env []string, msg string, checkouts func() int, left func() []string) {
	t.Helper()
	dir = ciCopyWorld(t)
	gitT(t, dir, "checkout", "-q", "-B", "main")
	write(t, filepath.Join(dir, "lefthook.yaml"), "pre-commit:\n  parallel: true\n  commands:\n"+
		"    one:\n      run: script/index-run.sh test -f m/mine.go\n"+
		"    two:\n      run: script/index-run.sh "+gate+"\n"+
		"commit-msg:\n  commands:\n    msg:\n      run: script/index-run.sh test -f m/mine.go\n")
	gitT(t, dir, "add", "lefthook.yaml")
	gitT(t, dir, "commit", "-q", "-m", "gates")
	lefthook, err := filepath.Abs("../../node_modules/.bin/lefthook")
	if err != nil {
		t.Fatal(err)
	}
	for _, hook := range []string{"pre-commit", "commit-msg"} {
		write(t, filepath.Join(dir, ".git/hooks", hook), "#!/bin/sh\nexec "+lefthook+" run "+hook+" --no-auto-install \"$@\"\n")
	}
	trace, temp := filepath.Join(t.TempDir(), "trace"), t.TempDir()
	return dir, []string{"X_STATE=" + t.TempDir(), "GIT_TRACE=" + trace, "TMPDIR=" + temp, gateCopyStage + "="}, message(t),
		func() int { return strings.Count(readOr(trace, ""), "built-in: git checkout-index") },
		func() []string {
			copies, _ := filepath.Glob(filepath.Join(temp, "index-run.*"))
			return copies
		}
}

func TestACommitChecksOutItsFilesOnce(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		gate string
		dry  []string
		code int
	}{
		{"the ci step, the hook and the message share it", "test ! -f peer", nil, 0},
		{"a refused commit leaves none", "false", nil, 1},
		{"a dry run", "test ! -f peer", []string{"--dry"}, 0},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir, env, msg, checkouts, left := gateCopyWorld(t, c.gate)

			got := xIn(t, dir, env, append(append([]string{"lane", "commit"}, c.dry...), msg, "--", "m/mine.go")...)

			if got.code != c.code {
				t.Fatalf("exit %d, want %d:\n%s", got.code, c.code, got.stdout)
			}
			if n := checkouts(); n != 1 {
				t.Errorf("%d checkouts, want 1", n)
			}
			if copies := left(); len(copies) > 0 {
				t.Errorf("left behind: %v", copies)
			}
		})
	}
}

func TestADeadXLeavesNoSharedCopy(t *testing.T) {
	t.Parallel()
	scratch := t.TempDir()
	started, release := filepath.Join(scratch, "started"), filepath.Join(scratch, "release")
	dir, env, msg, _, left := gateCopyWorld(t, "sh -c 'touch "+started+"; "+markerWait(release)+"'")
	x := xStart(t, dir, env, "lane", "commit", msg, "--", "m/mine.go")
	until(t, "the hook runs", func() bool { return exists(started) })

	if err := x.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	_ = x.Wait()

	write(t, release, "")
	until(t, "the copies are gone", func() bool { return len(left()) == 0 })
	// the orphaned git ends by itself before its temp dir goes
	until(t, "git let go of the lock", func() bool { return !exists(filepath.Join(dir, ".git/index.lock")) })
}

// the copy is a speed-up, never a condition
func TestNoSharedCopyNeverStopsACommit(t *testing.T) {
	t.Parallel()
	dir, env, msg, checkouts, _ := gateCopyWorld(t, "true")
	script := filepath.Join(dir, gateCopyRun)
	write(t, script, strings.Replace(readFile(t, script), "\n", "\n[ \"$1\" = --stage ] && exit 1\n", 1))

	got := xIn(t, dir, env, "lane", "commit", msg, "--", "m/mine.go")

	if got.code != 0 {
		t.Fatalf("exit %d:\n%s", got.code, got.stdout)
	}
	if n := checkouts(); n != 4 {
		t.Errorf("%d checkouts, want one a gate: the ci job, two in the hook, the message's", n)
	}
}
