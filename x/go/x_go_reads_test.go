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

func xGoReadsJob(t *testing.T) string { t.Helper(); return commitJob(t, "x-go-reads") }

func xGoReadsWorld(t *testing.T, goExit string) (dir string, env []string, goCalls func() string) {
	t.Helper()
	return commitJobWorld(t, "x-go-reads", goExit)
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

// one go call, the whole module, -count=1; the budget script adds its own -parallel
func uncachedWholeRun(calls string) bool {
	return !strings.Contains(calls, "\n") && strings.HasPrefix(calls, "test -count=1 ./...")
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

func TestCommitRunsXGoTestsUncachedWhenAPathTheyReadIsStaged(t *testing.T) {
	t.Parallel()
	// x lane commit on main runs its own ci job for a staged .ts, so the .ts row rides the plain door
	doors := map[string][]string{
		"lane commit": {"script/research-lanes.sh", "script/lib/a.sh"},
		"git commit":  {"script/research-lanes.sh", "script/lib/a.sh", modsDir + "test.ts"},
	}
	for door, paths := range doors {
		for _, path := range paths {
			t.Run(door+" "+path, func(t *testing.T) {
				t.Parallel()
				dir, env, goCalls := xGoReadsWorld(t, "1")
				before := gitT(t, dir, "rev-parse", "HEAD")
				write(t, filepath.Join(dir, path), "# a change x/go's tests read\n")

				code := commitThrough(t, door, dir, env, path)

				if code == 0 || gitT(t, dir, "rev-parse", "HEAD") != before {
					t.Errorf("exit %d: a red go run must refuse the commit", code)
				}
				if got := goCalls(); !uncachedWholeRun(got) {
					t.Errorf("go ran %q, want one uncached run of the whole module", got)
				}
			})
		}
	}
}

func TestCommitRunsXGoTestsForAPathTheListGains(t *testing.T) {
	t.Parallel()
	dir, env, goCalls := xGoReadsWorld(t, "0")
	write(t, filepath.Join(dir, xGoReadsFile), readFile(t, filepath.Join(dir, xGoReadsFile))+"docs/read.md\n")
	gitT(t, dir, "add", xGoReadsFile)
	gitT(t, dir, "commit", "-q", "--no-verify", "-m", "list")
	write(t, filepath.Join(dir, "docs/read.md"), "a\n")

	if code := commitThrough(t, "lane commit", dir, env, "docs/read.md"); code != 0 {
		t.Fatalf("exit %d, want a green go run to let it land", code)
	}
	if got := goCalls(); !uncachedWholeRun(got) {
		t.Errorf("go ran %q, want the job to read the list", got)
	}
}

// docs/knowledge: the shelf's tests read a fixture shelf, so a shelf edit runs no go suite and logs no cold row
func TestCommitRunsNoXGoTestsForAPathOffTheList(t *testing.T) {
	t.Parallel()
	for _, path := range []string{"docs/other.md", "docs/knowledge/a.md"} {
		t.Run(path, func(t *testing.T) {
			t.Parallel()
			dir, env, goCalls := xGoReadsWorld(t, "1")
			write(t, filepath.Join(dir, path), "a\n")

			if code := commitThrough(t, "lane commit", dir, env, path); code != 0 {
				t.Fatalf("exit %d, want the commit to land with no go run", code)
			}
			if got := goCalls(); got != "" {
				t.Errorf("go ran %q, want none", got)
			}
			if rows := readOr(filepath.Join(envValue(env, "X_STATE"), "gate-steps.log"), ""); rows != "" {
				t.Errorf("the check ran on a copy it never needed: %s", rows)
			}
		})
	}
}

// a staged read that fails gives the job no list to judge by: it runs the tests, as a list it cannot read does.
// git puts its own exec dir first on a hook's PATH, so no stub git reaches the job there; outside any repo the read fails by itself
func TestXGoReadsJobRunsTheTestsWhenTheStagedReadFails(t *testing.T) {
	t.Parallel()
	dir, bin, calls := t.TempDir(), t.TempDir(), filepath.Join(t.TempDir(), "go-calls")
	write(t, filepath.Join(dir, "script/index-run.sh"), "#!/bin/sh\nexec \"$@\"\n")
	write(t, filepath.Join(dir, gateQueueScript), "#!/bin/sh\nshift\nexec \"$@\"\n")
	write(t, filepath.Join(dir, "script/test-cpu-budget.sh"), "#!/bin/sh\nshift 2\nexec \"$@\"\n")
	write(t, filepath.Join(dir, xGoReadsFile), readFile(t, filepath.Join("../..", xGoReadsFile)))
	write(t, filepath.Join(dir, "x/go/go.mod"), "module x\n\ngo 1.21\n")
	write(t, filepath.Join(bin, "go"), "#!/bin/sh\necho \"$*\" >> "+calls+"\n")
	env := append(cleanEnv(), "PATH="+bin+":"+envValue(cleanEnv(), "PATH"), "GIT_CEILING_DIRECTORIES="+filepath.Dir(dir))
	read := exec.Command("git", "diff", "--cached", "--name-only", "--no-renames")
	read.Dir, read.Env = dir, env
	if read.Run() == nil {
		t.Fatal("control: the staged read passed outside a repo, so the row proves nothing")
	}

	job := exec.Command("sh", "-c", xGoReadsJob(t))
	job.Dir, job.Env = dir, env
	out, err := job.CombinedOutput()

	if got := strings.TrimSpace(readOr(calls, "")); err != nil || !uncachedWholeRun(got) {
		t.Errorf("%v, go ran %q, want one whole run when the staged read failed:\n%s", err, got, out)
	}
}

func TestCommitRunsXGoTestsForAPathUnderADirTheListNames(t *testing.T) {
	t.Parallel()
	dir, env, goCalls := xGoReadsWorld(t, "0")
	write(t, filepath.Join(dir, xGoReadsFile), readFile(t, filepath.Join(dir, xGoReadsFile))+"docs/shelf/\n")
	gitT(t, dir, "add", xGoReadsFile)
	gitT(t, dir, "commit", "-q", "--no-verify", "-m", "list")
	write(t, filepath.Join(dir, "docs/shelf/deep/a.md"), "a\n")

	if code := commitThrough(t, "lane commit", dir, env, "docs/shelf/deep/a.md"); code != 0 {
		t.Fatalf("exit %d, want a green go run to let it land", code)
	}
	if got := goCalls(); !uncachedWholeRun(got) {
		t.Errorf("go ran %q, want a dir entry to cover a path under it", got)
	}
}

func TestCommitRunsXGoTestsWhenTheListItselfIsDeleted(t *testing.T) {
	t.Parallel()
	dir, env, goCalls := xGoReadsWorld(t, "1")
	gitT(t, dir, "rm", "-q", xGoReadsFile)
	c := exec.Command("git", "commit", "-q", "-m", "fixture commit")
	c.Dir, c.Env = dir, append(cleanEnv(), env...)

	if out, err := c.CombinedOutput(); err == nil {
		t.Errorf("the commit landed, want a red go run to refuse it:\n%s", out)
	}
	if got := goCalls(); !uncachedWholeRun(got) {
		t.Errorf("go ran %q, want a list awk cannot read to run the tests", got)
	}
}

func TestCommitRunsXGoTestsWhenAListedPathGoes(t *testing.T) {
	t.Parallel()
	for name, args := range map[string][]string{
		"deleted": {"rm", "-q", "script/research-lanes.sh"},
		"renamed": {"mv", "script/research-lanes.sh", "lanes.sh"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			dir, env, goCalls := xGoReadsWorld(t, "1")
			gitT(t, dir, args...)
			c := exec.Command("git", "commit", "-q", "-m", "fixture commit")
			c.Dir, c.Env = dir, append(cleanEnv(), env...)

			if out, err := c.CombinedOutput(); err == nil {
				t.Errorf("the commit landed, want a red go run to refuse it:\n%s", out)
			}
			if got := goCalls(); !uncachedWholeRun(got) {
				t.Errorf("go ran %q, want one run", got)
			}
		})
	}
}

// the check asks the index first, and still proves its tree: the commit after a green dry run starts no second suite
func TestCommitAfterAGreenDryRunsNoSecondXGoSuite(t *testing.T) {
	t.Parallel()
	dir, env, goCalls := xGoReadsWorld(t, "0")
	write(t, filepath.Join(dir, "script/lib/a.sh"), "# a change x/go's tests read\n")
	msg := message(t)

	for _, args := range [][]string{{"lane", "commit", "--dry", msg}, {"lane", "commit", msg}} {
		if got := xIn(t, dir, env, append(args, "--", "script/lib/a.sh")...); got.code != 0 {
			t.Fatalf("%v: exit %d\n%s", args, got.code, got.stdout)
		}
	}
	if got := goCalls(); !uncachedWholeRun(got) {
		t.Errorf("go ran %q, want the dry run's one suite", got)
	}
}

// a list saved with no last newline once ran into the separator, and every staged path read as a listed one
func TestCommitRunsXGoTestsWhenTheListEndsWithNoNewline(t *testing.T) {
	t.Parallel()
	dir, env, goCalls := xGoReadsWorld(t, "0")
	write(t, filepath.Join(dir, xGoReadsFile), strings.TrimSpace(readFile(t, filepath.Join(dir, xGoReadsFile))))
	gitT(t, dir, "add", xGoReadsFile)
	gitT(t, dir, "commit", "-q", "--no-verify", "-m", "list")
	write(t, filepath.Join(dir, "script/research-lanes.sh"), "# a change\n")

	if code := commitThrough(t, "lane commit", dir, env, "script/research-lanes.sh"); code != 0 {
		t.Fatalf("exit %d, want a green go run to let it land", code)
	}
	if got := goCalls(); !uncachedWholeRun(got) {
		t.Errorf("go ran %q, want one run", got)
	}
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
	if want := "typecheck test x-go-reads mods mods-vitest"; strings.Join(proven, " ") != want {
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
