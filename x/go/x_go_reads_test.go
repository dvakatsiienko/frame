package main

import (
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// frame's own pre-commit job of that name, as its lefthook.yaml holds it
func commitJob(t *testing.T, name string) string {
	t.Helper()
	gates, err := readHookGates("../..", "pre-commit")
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range gates {
		if g.name == name {
			return g.run
		}
	}
	t.Fatalf("frame's lefthook.yaml holds no %s job", name)
	return ""
}

// one of frame's own pre-commit go jobs behind a stub go that logs its args; the door is `x lane commit` or a plain git commit through lefthook
func commitJobWorld(t *testing.T, name, goExit string) (dir string, env []string, goCalls func() string) {
	t.Helper()
	job := commitJob(t, name)
	dir, env = gateFixture(t, "pre-commit:\n  commands:\n    "+name+":\n      run: '"+strings.ReplaceAll(job, "'", "''")+"'\n")
	write(t, filepath.Join(dir, "x/go/go.mod"), "module x\n\ngo 1.21\n")
	write(t, filepath.Join(dir, "script/test-cpu-budget.tsv"), "x-go\t99999\t2026-11-09\tfixture\n")
	lefthook, err := filepath.Abs("../../node_modules/.bin/lefthook")
	if err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, ".git/hooks/pre-commit"), "#!/bin/sh\nexec "+lefthook+" run pre-commit --no-auto-install \"$@\"\n")
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "--no-verify", "-m", "go job")
	bin, calls := t.TempDir(), filepath.Join(t.TempDir(), "go-calls")
	write(t, filepath.Join(bin, "go"), "#!/bin/sh\necho \"$*\" >> "+calls+"\nexit "+goExit+"\n")
	return dir, append(env, "PATH="+bin+":"+envValue(cleanEnv(), "PATH")), func() string {
		return strings.TrimSpace(readOr(calls, ""))
	}
}

func commitThrough(t *testing.T, door, dir string, env []string, path string) int {
	t.Helper()
	if door == "lane commit" {
		return xIn(t, dir, env, "lane", "commit", message(t), "--", path).code
	}
	gitT(t, dir, "add", "--", path)
	c := exec.Command("git", "commit", "-q", "-m", "fixture commit")
	c.Dir = dir
	c.Env = append(cleanEnv(), env...)
	out, err := c.CombinedOutput()
	if err == nil {
		return 0
	}
	t.Logf("git commit: %s", out)
	return 1
}

// of frame's own hook, a dry run proves only the gates that read nothing but the commit
func TestOnlyGatesThatReadTheCommitAloneAreProven(t *testing.T) {
	t.Parallel()
	gates, err := readHookGates("../..", "pre-commit")
	if err != nil {
		t.Fatal(err)
	}
	var proven []string
	for _, g := range gates {
		if g.provesItsTree() {
			proven = append(proven, g.name)
		}
		if strings.Contains(g.run, gateCopyRun) && !g.copiesTheIndex() {
			t.Errorf("%s makes a copy x does not see, so a dry run would copy the repo inside a copy", g.name)
		}
	}
	if want := "typecheck test mods"; strings.Join(proven, " ") != want {
		t.Errorf("proven by a dry run: %q, want %q", strings.Join(proven, " "), want)
	}
}

func TestTwoGreensAtOnceKeepBothLines(t *testing.T) {
	// serial: t.Setenv gives the record its own state dir
	t.Setenv("X_STATE", t.TempDir())
	done := make(chan struct{})
	const writers = 40
	for i := range writers {
		go func() {
			recordGreen("mod "+strconv.Itoa(i), "sha", nil)
			done <- struct{}{}
		}()
	}
	for range writers {
		<-done
	}
	if lines := nonBlank(readFile(t, filepath.Join(stateDir(), gatesGreenFile))); len(lines) != writers {
		t.Errorf("%d lines kept of %d", len(lines), writers)
	}
}
