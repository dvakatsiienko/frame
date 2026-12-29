package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func commitLog(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("testdata/commit-logs", name))
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// FRM-786 exits 1, 2 and 13: two refused commits of 23 Dec, and one planted print of each kind of red the runner has
func TestARefusedCommitNamesItsRedChecksAlone(t *testing.T) {
	t.Parallel()
	const again = "x lane commit m -- a.md"
	for _, c := range []struct {
		log, names string
		says       []string
	}{
		{"x-commit-6374.log", "memory-lint", []string{"✗ memory-lint › exit status 1", "_clio/memory/_reminders.md: it grew 135 B"}},
		{"x-commit-25189.log", "memory-lint, mods-test", []string{"x-mod-stash/AGENTS.md: it grew 78 B", "x-mod-stash: no tested stamp on these bytes"}},
		{"runner-every-red.log", "killed, missing, told, grp › in-a, loud, silent red, grp › echo unnamed; exit 2", []string{
			"✗ killed › signal: killed", "nosuchcommand: command not found", "✗ told › exit status 1, do this instead", "  Error: bad", "✗ silent red › exit status 3", "  unnamed"}},
		{"runner-timeout-no-script.log", "slow, script", []string{"✗ slow › signal: killed, timeout (1s)", "✗ script › script does not exist: nofile.sh"}},
	} {
		got := hookFail(commitLog(t, c.log), again)

		said := strings.Join(got.Log, "\n")
		if !strings.Contains(got.Msg, "refused by "+c.names+" — ") || got.Next != "fix "+c.names+", then "+again {
			t.Errorf("%s: %q, next %q; want the checks %s", c.log, got.Msg, got.Next, c.names)
		}
		for _, want := range c.says {
			if !strings.Contains(said, want) {
				t.Errorf("%s: no %q in\n%s", c.log, want, said)
			}
		}
		// the capped test step's own words, and lines green checks printed
		for _, never := range []string{"exited (124)", "Remote caching", "crew-dna-cloud", "0 fail", "not a red", "fake", "every place has its row"} {
			if strings.Contains(said, never) {
				t.Errorf("%s: holds a passed check's %q:\n%s", c.log, never, said)
			}
		}
	}
}

func TestARefusalWithNoRedCheckGuessesNoCause(t *testing.T) {
	t.Parallel()
	got := hookFail("› lefthook v2.3.3 · pre-commit\n\n│ lint\n  0 errors\n✓ 1 passed · 1ms\nerror: could not sign\nfatal: failed to write commit object\n", "x lane commit m -- a.md")

	if !strings.Contains(got.Msg, "no check named itself red") || got.Log[len(got.Log)-1] != "fatal: failed to write commit object" || !strings.HasPrefix(got.Next, "settle ") {
		t.Errorf("%q, next %q, log %q", got.Msg, got.Next, got.Log)
	}
}

// a long print is cut to the lines that read as a red with what stands under each, its count of no failure and the rest left out
func TestALongRedKeepsTheLinesThatSayWhy(t *testing.T) {
	t.Parallel()
	red := redCheck{lines: strings.Split(strings.Repeat("fine\n", 30)+"error: x\n- Expected\n+ Received\n"+strings.Repeat("after\n", 20)+" 0 fail\n"+strings.Repeat("fine\n", 30), "\n")}

	if got := strings.Join(red.why(), "|"); got != "error: x|- Expected|+ Received"+strings.Repeat("|after", redLinesAfter-2) {
		t.Errorf("kept %q", got)
	}
}

// FRM-786 exit 12: through the runner's indent and turbo's label the timeout rows are read, and only red checks count
func TestTimeoutOnlyReadsTheRunnersLog(t *testing.T) {
	t.Parallel()
	const (
		head    = "› lefthook v2.3.3 · pre-commit\n\n│ lint\n  error: a green check's word\n"
		timeout = "  //:test:commit: (fail) hangs [5001.21ms]\n  //:test:commit:   ^ this test timed out after 5000ms.\n"
		tally   = "\x1b[38;2;56;56;56m────\x1b[m\n"
	)
	for _, c := range []struct {
		name, log string
		only      bool
	}{
		{"one timed-out row", head + "│ test › exit status 1\n" + timeout + tally + "✗ 1 failed · 1 passed · 9s\n  ✓ lint · 1ms\n  ✗ test · 9s\n", true},
		{"both test gates timed out", head + "│ test › exit status 1\n" + timeout + "│ mods-test › exit status 1\n" + timeout + tally, true},
		{"a timed-out row beside a mod with no stamp", head + "│ test › exit status 1\n" + timeout + "│ mods-test › exit status 1\n  m: no tested stamp on these bytes\n" + tally, false},
		{"a green check's timeout row, nothing red", head + "│ test\n" + timeout, false},
	} {
		if got := timeoutOnly(c.log); got != c.only {
			t.Errorf("%s: timeouts only %v, want %v", c.name, got, c.only)
		}
	}
}

// a new version of the hook runner that words its marks another way reds here, never in a live refusal
func TestTheInstalledRunnerPrintsTheMarksWeRead(t *testing.T) {
	t.Parallel()
	runner, err := filepath.Abs("../../node_modules/.bin/lefthook")
	if err != nil || !exists(runner) {
		t.Skip("no lefthook installed here")
	}
	dir := repo(t)
	write(t, filepath.Join(dir, "lefthook.yml"), "pre-commit:\n  jobs:\n    - name: green\n      run: echo fine\n    - name: planted red\n      run: echo 'the planted reason' && exit 1\n")
	gitT(t, dir, "add", "lefthook.yml")
	cmd := exec.Command(runner, "run", "pre-commit")
	cmd.Dir, cmd.Env = dir, cleanEnv()
	out, _ := cmd.CombinedOutput()

	reds, isRunner := redChecks(string(out))

	if !isRunner || len(reds) != 1 || reds[0].name != "planted red" || strings.Join(reds[0].why(), "|") != "the planted reason" {
		t.Errorf("read %+v (its log %v) from\n%s", reds, isRunner, out)
	}
}
