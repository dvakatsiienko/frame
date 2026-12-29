package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// exit line 2: a red clean run, an anchor not found exactly once, or a clean run of no test refuse before any mutant runs
func TestVerifyRedRefusesBeforeAnyMutant(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, anchor, run, says string
		breakClean, twice       bool
		code, runs              int
	}{
		{name: "a red clean run", anchor: "Limit = 3", breakClean: true, code: 1, runs: 1, says: "TestLimit"},
		{name: "an anchor not found", anchor: "Limit = 9", code: 2, says: "found 0 times"},
		{name: "an anchor of blanks alone", anchor: " ", code: 2, says: "no test reads a blank"},
		{name: "an anchor found twice", anchor: "= 3", twice: true, code: 2, says: "found 2 times"},
		{name: "a clean run of no test", anchor: "Limit = 3", run: "TestNone", code: 1, says: "ran no test"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			f := goRedFixture(t)
			if c.breakClean {
				write(t, filepath.Join(f.dir, "lib_test.go"), strings.Replace(readOr(filepath.Join(f.dir, "lib_test.go"), ""), "Limit != 3", "Limit != 5", 1))
			}
			if c.twice {
				write(t, filepath.Join(f.dir, "lib.go"), "package p\n\nconst Limit = 3\n\nconst Other = 3\n")
			}
			args := []string{f.file, c.anchor, "Limit = 4", f.test}
			if c.run != "" {
				args = append(args, "--run", c.run)
			}

			got, log := verifyRedIn(t, f, nil, args...)

			if got.code != c.code || !strings.Contains(got.stdout, c.says) {
				t.Fatalf("exit %d, want %d naming %q:\n%s", got.code, c.code, c.says, got.stdout)
			}
			if runs := strings.Count(log, "\n"); runs != c.runs {
				t.Fatalf("the test ran %d times, want %d: no mutant after a refusal", runs, c.runs)
			}
		})
	}
}

// one answer holds what the next call needs: every anchor that misses, in every set, with the lines that settle it
func TestVerifyRedNamesEveryMissingAnchorAtOnce(t *testing.T) {
	t.Parallel()
	f := goRedFixture(t)
	write(t, filepath.Join(f.dir, "lib.go"), "package p\n\nconst Limit = 3\n\nconst Other = 3\n\nfunc  spaced( a int ) {}\n")
	pairs := pairsFile(t, "@ lib.go lib_test.go", "Limit = 9\tx", "Limit = 3\tLimit = 4", "func spaced(a int)\tx", "@ lib.go lib_test.go", "= 3\tx", "@ gone.go lib_test.go", "a\tb")

	got, log := verifyRedIn(t, f, nil, "--pairs", pairs)

	if got.code != 2 || log != "" {
		t.Fatalf("exit %d after runs %q, want 2 before any run:\n%s", got.code, log, got.stdout)
	}
	for _, want := range []string{"«Limit = 9» found 0 times in lib.go", "«func spaced(a int)» found 0 times in lib.go, needs exactly 1; but for blanks line 7 holds it: «func  spaced( a int ) {}»", "«= 3» found 2 times in lib.go, needs exactly 1: lines 3, 5", "no file gone.go"} {
		if !strings.Contains(got.stdout, want) {
			t.Errorf("the answer lacks %q:\n%s", want, got.stdout)
		}
	}
	if strings.Contains(got.stdout, "«Limit = 3»") || !strings.Contains(got.next, "copy the anchor from lib.go") || !strings.Contains(got.next, "pick a longer anchor, unique in lib.go") {
		t.Errorf("next %q, want the way on for each kind and no word of the anchor that holds:\n%s", got.next, got.stdout)
	}
}

// review round: a cwd outside the repo would run the command on the real tree, so it refuses
func TestVerifyRedRefusesACwdOutsideTheRepo(t *testing.T) {
	t.Parallel()
	f := vitestRedFixture(t)
	outside := t.TempDir()

	got := xIn(t, outside, []string{"VERIFY_LOG=" + filepath.Join(outside, "log")}, "verify", "red", filepath.Join(f.dir, f.file), f.anchor, f.replacement, filepath.Join(f.dir, f.test))

	if got.code != 2 || !strings.Contains(got.stdout, "outside") {
		t.Fatalf("exit %d, want a usage refusal naming the cwd outside the repo:\n%s", got.code, got.stdout)
	}
}

// a form with nothing to run, a word too many or a broken block exits 2
func TestVerifyRedArgsOutsideItsFormsExitUsage(t *testing.T) {
	t.Parallel()
	f := goRedFixture(t)
	pairs := pairsFile(t, "Limit = 3\tLimit = 4")
	set := func(lines ...string) string {
		return pairsFile(t, append([]string{"@ lib.go lib_test.go"}, lines...)...)
	}
	for _, c := range []struct {
		args []string
		says string
	}{
		{[]string{f.file, "--pairs", pairs}, ""},
		{[]string{f.file, f.anchor, f.replacement}, ""},
		{[]string{f.file, f.anchor, f.replacement, f.test, "more", "--", "go", "test", "."}, "<test> then optional"},
		{[]string{f.file, "--pairs", pairsFile(t, "<<<", "Limit = 3", "===", "Limit = 4"), f.test}, "never closes"},
		{[]string{f.file, "--pairs", pairsFile(t, "<<<", "Limit = 3", ">>>"), f.test}, "has no === line"},
		{[]string{f.file, "--pairs", pairsFile(t, "<<<", "Limit = 3", "===", "a", "===", "b", ">>>"), f.test}, "has two === lines"},
		{[]string{f.file, "--pairs", pairsFile(t, "<<<", "===", "Limit = 4", ">>>"), f.test}, "has an empty anchor"},
		{[]string{f.file, "--pairs", pairsFile(t, "gone = 1\tx", "<<<", "const Limit = 3", "gone = 2", "===", "x", ">>>"), f.test}, "«gone = 1» found 0 times in lib.go, needs exactly 1\\nanchor «const Limit = 3\\ngone = 2» found 0 times"},
		{[]string{f.file, "--pairs", pairsFile(t, "no tab here"), f.test}, ""},
		{[]string{f.file, f.anchor, f.replacement, "--"}, ""},
		{[]string{f.file, "--pairs", set("Limit = 3\tLimit = 4"), f.test}, "opens its sets with @ lines"},
		{[]string{f.file, "--pairs", pairsFile(t, "Limit = 3\tLimit = 4", "@ lib.go lib_test.go", "Limit = 3\tLimit = 5"), f.test}, "belong to none"},
		{[]string{"--pairs", pairsFile(t, "@ lib.go", "Limit = 3\tLimit = 4")}, "want @ <file> <test>"},
		{[]string{"--pairs", pairsFile(t, "@ lib.go lib_test.go other", "Limit = 3\tLimit = 4")}, "want @ <file> <test>"},
		{[]string{"--pairs", pairsFile(t, "@ lib.go lib_test.go other", "Limit = 3\tLimit = 4"), "--", "go", "test", "."}, "want @ <file> <test>"},
		{[]string{"--pairs", set("Limit = 3\tLimit = 4", "@ lib.go lib_test.go")}, "holds no pairs for lib.go"},
		{[]string{"--pairs", set("Limit = 3\tLimit = 4", "@ lib.go lib_test.go", "Limit = 9\tLimit = 4")}, "found 0 times"},
	} {
		if got, log := verifyRedIn(t, f, nil, c.args...); got.code != 2 || log != "" || !strings.Contains(got.stdout, c.says) {
			t.Fatalf("%v: exit %d after runs %q, want 2 before any run, saying %q:\n%s", c.args, got.code, log, c.says, got.stdout)
		}
	}
	// a mod's run is its one test file, so a name it cannot pass on refuses before any run
	m := modRedFixture(t)
	if got, _ := verifyRedIn(t, m, nil, m.file, m.anchor, m.replacement, m.test, "--run", "a name"); got.code != 2 {
		t.Fatalf("--run on a mod: exit %d, want 2:\n%s", got.code, got.stdout)
	}
}
