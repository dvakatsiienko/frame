package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// the output blocks are real runs: vitest 5.0.5, claude plugin test, go test, bun test 1.5.0
const (
	wordsVitestRed = ` ❯ a.test.ts (3 tests | 2 failed) 4ms
   ❯ group (3)
     × asserts 3ms
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  a.test.ts > group > asserts
AssertionError: expected 1 to be 2 // Object.is equality
⎯⎯⎯[1/2]⎯

 FAIL  a.test.ts > group > calls a lacked export
TypeError: lacked is not a function
 ❯ a.test.ts:5:52

 Test Files  1 failed (1)
      Tests  2 failed | 1 passed (3)
`
	wordsVitestLoad = ` ❯ b.test.ts (0 test)
⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  b.test.ts [ b.test.ts ]
Error: Cannot find module './gone.ts' imported from b.test.ts
 Test Files  1 failed (1)
      Tests  no tests
`
	wordsVitestSuiteThrow = ` FAIL  b.test.ts [ b.test.ts ]
TypeError: read is not a function
      Tests  no tests
`
	wordsVitestNone = "No test files found, exiting with code 1\nfilter: none.test.ts\n"
	wordsPluginRed  = `tests/zz.test.ts:
(fail) zz asserts [2.11ms]
  AssertionError: expect(received).toBe()
(fail) zz calls a lacked export [0.15ms]
  TypeError: lib.lacked is not a function. (In 'lib.lacked()', 'lib.lacked' is undefined)
(fail) zz reads a lacked variable [0.10ms]
  ReferenceError: lackedVar is not defined

 24 pass
 3 fail
Ran 27 tests across 3 files. [5.55s]
`
	wordsPluginLoad = `tests/zy.test.ts:
(fail) the file did not load
  Export named 'lackedNamed' not found in module 'hooks/zzlib.ts'.
`
	wordsBunRed = `bun test v1.5.0 (9749a871a) 14x PARALLEL

red.test.ts:
5 |   test('asserts', () => { expect(lib.limit).toBe(2); });
                                                ^
error: expect(received).toBe(expected)

Expected: 2
Received: 3

      at <anonymous> (/w/red.test.ts:5:79)
(fail) group > asserts [0.17ms]
5 |   // a SyntaxError: Cannot find module, in the source above
6 |   test('calls a lacked export', () => { lib.lacked(); });
                                                ^
TypeError: lib.lacked is not a function. (In 'lib.lacked()', 'lib.lacked' is undefined)
      at <anonymous> (/w/red.test.ts:6:54)
(fail) group > calls a lacked export [0.06ms]
8 |   test('says a message', () => { expect(1, 'the words').toBe(2); });
                                                            ^
error: the words

Expected: 2
Received: 1

      at <anonymous> (/w/red.test.ts:8:57)
(fail) group > says a message [0.04ms]
(fail) group > hangs [101.21ms]
  ^ this test timed out after 100ms.
AssertionError: expected 1 assertion, but test ended with 0 assertions
(fail) group > counts
15 |   test('throws text', () => { throw new Error('expect(received) is my text'); });
                                                                                ^
error: expect(received) is my text
      at <anonymous> (/w/red.test.ts:15:76)
(fail) group > throws text [0.03ms]
(fail) group > waits on its hook [50.14ms]
  ^ a beforeEach/afterEach hook timed out for this test.

 1 pass
 1 skip
 7 fail
 4 expect() calls
Ran 9 tests across 1 file. [115.00ms]
`
	wordsBunLoad = `bun test v1.5.0 (9749a871a) 14x PARALLEL

load.test.ts:

# Unhandled error between tests
-------------------------------
1 | import { gone } from './gone.ts';
error: Cannot find module './gone.ts' from '/w/load.test.ts'
-------------------------------


 0 pass
 1 fail
 1 error
Ran 1 test across 1 file. [6.00ms]
`
	// many files at once: the rows come after the words of the next tests, and another file's cut in
	wordsBunLate = `bun test v1.5.0 (9749a871a) 14x PARALLEL

red.test.ts:
TypeError: lib.lacked is not a function. (In 'lib.lacked()', 'lib.lacked' is undefined)
      at <anonymous> (/w/red.test.ts:6:54)

msg.test.ts:
error: expect(received).toBe(expected)

Expected: 2
Received: 1

(fail) elsewhere [51.22ms]

red.test.ts:
error: the words

Expected: 2
Received: 1

(fail) group > calls a lacked export [0.04ms]
(fail) group > says a message [0.03ms]
(fail) group > hangs [101.17ms]
  ^ this test timed out after 100ms.

 0 pass
 4 fail
Ran 4 tests across 2 files. [115.00ms]
`
	wordsBunNoMatch = `bun test v1.5.0 (9749a871a) 14x PARALLEL

error: regex "no such" matched 0 tests. Searched 1 file (skipping 1 test) [5.00ms]
`
	wordsGoRed = `--- FAIL: TestNew (0.00s)
    --- FAIL: TestNew/a_case (0.00s)
        x_test.go:9: got 1
FAIL
FAIL	x	0.2s
`
	wordsGoBuild = "# x [x.test]\n./x_test.go:3:2: undefined: helper\nFAIL\tx [build failed]\n"
	wordsGoNone  = "ok  \tx\t0.1s [no tests to run]\n"
)

func TestJudgeRunReadsEachRunnersWords(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name     string
		log      string
		exitedOK bool
		newTests []string
		verdict  string
		rows     map[string]string
	}{
		{"vitest: a row under a describe, a lacked export", wordsVitestRed, false, []string{"asserts", "calls a lacked export"}, verdictBroken,
			map[string]string{"asserts": verdictRed, "calls a lacked export": verdictBroken}},
		{"vitest: a new test that passed", wordsVitestRed, false, []string{"asserts", "holds"}, verdictStillGreen,
			map[string]string{"asserts": verdictRed, "holds": verdictStillGreen}},
		{"vitest: a missing module", wordsVitestLoad, false, []string{"never"}, verdictBroken, map[string]string{"never": verdictBroken}},
		{"vitest: a suite that threw reads no test as red, with no new name to hold it", wordsVitestSuiteThrow, false, nil, verdictBroken, nil},
		{"vitest: no test file", wordsVitestNone, false, []string{"never"}, verdictBroken, map[string]string{"never": verdictBroken}},
		{"bun: a row takes the words above it, a timeout the line below", wordsBunRed, false,
			[]string{"asserts", "calls a lacked export", "says a message", "hangs", "counts", "throws text", "waits on its hook"}, verdictBroken,
			map[string]string{"asserts": verdictRed, "calls a lacked export": verdictBroken, "says a message": verdictRed, "hangs": verdictBroken, "counts": verdictRed, "throws text": verdictBroken, "waits on its hook": verdictBroken}},
		{"bun: a missing module", wordsBunLoad, false, []string{"never"}, verdictBroken, map[string]string{"never": verdictBroken}},
		{"bun: rows that lag behind their words pair by order in their own file", wordsBunLate, false, []string{"calls a lacked export", "says a message", "hangs", "elsewhere"}, verdictBroken,
			map[string]string{"calls a lacked export": verdictBroken, "says a message": verdictRed, "hangs": verdictBroken, "elsewhere": verdictRed}},
		{"bun: a name that matched no test", wordsBunNoMatch, false, []string{"never"}, verdictBroken, map[string]string{"never": verdictBroken}},
		{"plugin test: a dotted name and a variable", wordsPluginRed, false, []string{"zz asserts", "zz calls a lacked export", "zz reads a lacked variable"}, verdictBroken,
			map[string]string{"zz asserts": verdictRed, "zz calls a lacked export": verdictBroken, "zz reads a lacked variable": verdictBroken}},
		{"plugin test: a file that did not load", wordsPluginLoad, false, []string{"zy"}, verdictBroken, map[string]string{"zy": verdictBroken}},
		{"mods:test: a failing row and its tally", "x-mod-a:\ntests/a.test.ts:\n(fail) a row\n  AssertionError: no\n\nmods:test: red in x-mod-a, 3 pass, 1 fail\n", false, []string{"a row"}, verdictRed,
			map[string]string{"a row": verdictRed}},
		{"mods:test: a green tally leaves the new test still green", "mods:test: 1 mods green, 3 pass, 0 fail\n", true, []string{"a row"}, verdictStillGreen,
			map[string]string{"a row": verdictStillGreen}},
		{"mods:test: no tally", "mods:test: red in x-mod-a (no tally), 0 pass, 0 fail\n", false, []string{"a row"}, verdictBroken, map[string]string{"a row": verdictBroken}},
		{"go: a parent and its subtest", wordsGoRed, false, []string{"TestNew"}, verdictRed, map[string]string{"TestNew": verdictRed}},
		{"go: a build break", wordsGoBuild, false, []string{"TestNew"}, verdictBroken, map[string]string{"TestNew": verdictBroken}},
		{"go: no test matched", wordsGoNone, true, []string{"TestNew"}, verdictBroken, map[string]string{"TestNew": verdictBroken}},
		{"a test edited in place adds no name, so it proves nothing alone", wordsGoRed, false, nil, verdictBroken, map[string]string{"TestNew": verdictRed, "TestNew/a_case": verdictRed}},
		{"a name that only starts the same is another test", wordsGoRed, false, []string{"TestNewer"}, verdictStillGreen, map[string]string{"TestNewer": verdictStillGreen}},
		{"plugin test: a timeout is load, no proof", "(fail) slow [5002.31ms]\n  Error: timed out after 5000 ms\n(fail) fast [1.0ms]\n  AssertionError: no\nRan 2 tests across 1 file.\n", false, []string{"slow", "fast"}, verdictBroken,
			map[string]string{"slow": verdictBroken, "fast": verdictRed}},
		{"vitest: a timeout is load, no proof", " FAIL  a.test.ts > slow\nError: Test timed out in 5000ms.\n", false, []string{"slow"}, verdictBroken, map[string]string{"slow": verdictBroken}},
		{"a template name holds each row it expanded to", "(fail) a door: gh pr merge 12\n  AssertionError: no\n(fail) a door: x as codie\n  AssertionError: no\n(fail) other row\n  AssertionError: no\n", false, []string{"a door: ${typed}", "no hint: ${typed}"}, verdictRed,
			map[string]string{"a door: gh pr merge 12": verdictRed, "a door: x as codie": verdictRed, "a door: ${typed}": verdictUnread, "no hint: ${typed}": verdictUnread, "other row": verdictRed}},
		{"a load word in a passing title", "(pass) names a file that did not load\n(fail) one\n  AssertionError: no\nRan 2 tests across 1 file.\n", false, []string{"one"}, verdictRed, map[string]string{"one": verdictRed}},
		{"a load word in a failing title", "(fail) names a file that did not load\n  AssertionError: no\n", false, []string{"names a file that did not load"}, verdictRed, map[string]string{"names a file that did not load": verdictRed}},
		{"a plugin title holding the vitest arrow", "tests/w.test.ts:\n(fail) a > after a write\n  AssertionError: no\n", false, []string{"a > after a write"}, verdictRed, map[string]string{"a > after a write": verdictRed}},
		{"a throw from json parse is its own row, no load break", " FAIL  a.test.ts > one\nSyntaxError: Unexpected token o in JSON at position 1\n FAIL  a.test.ts > two\nAssertionError: no\n", false, []string{"one", "two"}, verdictBroken, map[string]string{"one": verdictBroken, "two": verdictRed}},
		{"color codes around a row", "\x1b[31m FAIL  a.test.ts > one\x1b[39m\nAssertionError: no\n", false, []string{"one"}, verdictRed, map[string]string{"one": verdictRed}},
		{"an empty run that exits 0", "", true, []string{"a"}, verdictBroken, map[string]string{"a": verdictBroken}},
		{"an empty run that exits red", "", false, []string{"a"}, verdictFailed, map[string]string{"a": verdictFailed}},
		{"a tally and a red exit, nothing named", "Ran 3 tests across 1 file. [1ms]\n", false, []string{"a"}, verdictFailed, map[string]string{"a": verdictFailed}},
		{"no new test and a green run", "ok  \tx\t0.1s\n", true, nil, verdictBroken, nil},
		{"an old test red beside no new test is no proof", "(fail) old row\n  AssertionError: no\nRan 2 tests across 1 file.\n", false, nil, verdictBroken, map[string]string{"old row": verdictRed}},
		{"an old test red beside a green new test is no proof", "(fail) old row\n  AssertionError: no\n", false, []string{"new row"}, verdictStillGreen,
			map[string]string{"old row": verdictRed, "new row": verdictStillGreen}},
		{"a real TypeError on existing code reads broken, a false no-proof on the safe side", " FAIL  a.test.ts > one\nTypeError: Cannot read properties of undefined (reading 'length')\n", false, []string{"one"}, verdictBroken, map[string]string{"one": verdictBroken}},
		{"a constant asserted is a red: an assertion by the word set", " FAIL  a.test.ts > limit is three\nAssertionError: expected undefined to be 3\n", false, []string{"limit is three"}, verdictRed, map[string]string{"limit is three": verdictRed}},
		{"a passing row with no tally says a test ran", "(pass) one\n", true, []string{"one"}, verdictStillGreen, map[string]string{"one": verdictStillGreen}},
		{"a js row in no words reads as a throw", "(fail) one\nRan 1 test across 1 file.\n", false, []string{"one"}, verdictBroken, map[string]string{"one": verdictBroken}},
		{"a passing row's title lends no assertion to the throw above it", "(fail) one\n  Error: boom\n(pass) AssertionError holds\nRan 2 tests across 1 file.\n", false, []string{"one"}, verdictBroken, map[string]string{"one": verdictBroken}},
		{"a throw's message lends no assertion to itself", "(fail) one\n  Error: AssertionError is not defined\nRan 1 test across 1 file.\n", false, []string{"one"}, verdictBroken, map[string]string{"one": verdictBroken}},
		{"a go panic reads broken", "--- FAIL: TestNew (0.00s)\npanic: boom [recovered]\n\tpanic: boom\n\ngoroutine 7 [running]:\n", false, []string{"TestNew"}, verdictBroken, map[string]string{"TestNew": verdictBroken}},
		{"a go row with no output is a failed check", "--- FAIL: TestNew (0.00s)\nFAIL\n", false, []string{"TestNew"}, verdictRed, map[string]string{"TestNew": verdictRed}},
		{"a literal dollar is a title, no hole", " FAIL  a.test.ts > costs $5\nAssertionError: no\n", false, []string{"costs $5"}, verdictRed, map[string]string{"costs $5": verdictRed}},
		{"a literal percent is a title, no hole", " FAIL  a.test.ts > took 5%d\nAssertionError: no\n", false, []string{"took 5%d"}, verdictRed, map[string]string{"took 5%d": verdictRed}},
		{"a title of holes alone claims no row", " FAIL  a.test.ts > old row\nAssertionError: no\n", false, []string{"${typed}"}, verdictBroken, map[string]string{"${typed}": verdictUnread, "a.test.ts > old row": verdictRed}},
		{"vitest's one error under an each table's rows", " FAIL  a.test.ts > row 1\n FAIL  a.test.ts > row 2\nAssertionError: expected 1 to be 2 // Object.is equality\n", false, []string{"row 1", "row 2"}, verdictRed, map[string]string{"row 1": verdictRed, "row 2": verdictRed}},
		{"vitest's one throw under two rows", " FAIL  a.test.ts > row 1\n FAIL  a.test.ts > row 2\nError: boom\n", false, []string{"row 1", "row 2"}, verdictBroken, map[string]string{"row 1": verdictBroken, "row 2": verdictBroken}},
		{"vitest's snapshot mismatch is an assertion", " FAIL  a.test.ts > snap\nError: Snapshot `snap 1` mismatched\n", false, []string{"snap"}, verdictRed, map[string]string{"snap": verdictRed}},
		{"a custom matcher's words read as a throw", " FAIL  a.test.ts > odd\nError: not odd\n", false, []string{"odd"}, verdictBroken, map[string]string{"odd": verdictBroken}},
		{"an old test's break does not outvote a red new test", "(fail) old row\n  Error: timed out after 5000 ms\n(fail) new row\n  AssertionError: no\n", false, []string{"new row"}, verdictRed,
			map[string]string{"old row": verdictBroken, "new row": verdictRed}},
		{"a failed row on a command that exited 0", "--- FAIL: TestNew (0.00s)\n", true, []string{"TestNew"}, verdictFailed, map[string]string{"TestNew": verdictFailed}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()

			verdict, rows := judgeRun(c.log, c.exitedOK, namedAnywhere(c.newTests), testOutput{})

			if verdict != c.verdict {
				t.Errorf("the run reads %q, want %q: %+v", verdict, c.verdict, rows)
			}
			got := map[string]string{}
			for _, row := range rows {
				got[row.Name] = row.Verdict
			}
			for name, want := range c.rows {
				if got[name] != want {
					t.Errorf("%q reads %q, want %q: %+v", name, got[name], want, rows)
				}
			}
		})
	}
}

// the sample both other readers of claude plugin test's words are held to (`mods/plugin-test.sample.txt`)
func TestJudgeRunReadsThePluginTestSample(t *testing.T) {
	t.Parallel()
	raw, err := os.ReadFile("../../home/.claude/plugin-x/mods/plugin-test.sample.txt")
	if err != nil {
		t.Fatal(err)
	}

	verdict, rows := judgeRun(string(raw), false, namedAnywhere([]string{"a breaks"}), testOutput{})

	if verdict != verdictBroken || !strings.Contains(rows[0].Why, "did not load") {
		t.Fatalf("the sample holds a file that did not load: %s, %+v", verdict, rows)
	}
}

func namedAnywhere(names []string) []newTest {
	tests := make([]newTest, len(names))
	for i, name := range names {
		tests[i] = newTest{Name: name}
	}
	return tests
}

func TestJudgeRunReadsGoCasesAndTables(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, log string
		test      newTest
		want      string
	}{
		{"a go case that failed", "--- FAIL: TestOld (0.00s)\n    --- FAIL: TestOld/new_case (0.00s)\nFAIL\n", newTest{Name: "new case", File: "a_test.go"}, verdictRed},
		{"a go case that passed", "--- FAIL: TestOld (0.00s)\n    --- FAIL: TestOld/other (0.00s)\nFAIL\n", newTest{Name: "new case", File: "a_test.go"}, verdictStillGreen},
		{"a suite method that failed", "--- FAIL: TestSuite (0.00s)\n    --- FAIL: TestSuite/TestMethod (0.00s)\nFAIL\n", newTest{Name: "TestMethod", File: "a_test.go"}, verdictRed},
		{"a js title is no go case", " FAIL  a.test.ts > dir/name\nAssertionError: no\n", newTest{Name: "name", File: "a.test.ts"}, verdictStillGreen},
		{"a table with no hole in its title", " FAIL  a.test.ts > rows\nAssertionError: no\n", newTest{Name: "rows", File: "a.test.ts", IsTable: true}, verdictRed},
		{"a hole title leaves an old test's row alone", " FAIL  a.test.ts > parse returns\nAssertionError: no\n", newTest{Name: "${n} returns", File: "a.test.ts", OldTitles: []newTest{{Name: "parse returns", File: "a.test.ts"}}}, verdictBroken},
		{"a table's hole matches its row", " FAIL  a.test.ts > green each 1\nAssertionError: no\n", newTest{Name: "green each %s", File: "a.test.ts", IsTable: true}, verdictRed},
		{"a table whose rows stayed green proves nothing", " FAIL  a.test.ts > other\nAssertionError: no\n", newTest{Name: "green each %s", File: "a.test.ts", IsTable: true}, verdictBroken},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()

			verdict, rows := judgeRun(c.log, false, []newTest{c.test}, testOutput{})

			if verdict != c.want {
				t.Fatalf("reads %q, want %q: %+v", verdict, c.want, rows)
			}
		})
	}
}

// the same title in two files: a failure holds only the test in its own file
func TestJudgeRunTellsTwoFilesApart(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, log, file, want string
	}{
		{"vitest, another file", " FAIL  old.test.ts > handles empty\nAssertionError: no\n", "new.test.ts", verdictStillGreen},
		{"vitest, its file", " FAIL  lib/new.test.ts > group > handles empty\nAssertionError: no\n", "script/lib/new.test.ts", verdictRed},
		{"plugin test, another file", "tests/old.test.ts:\n(fail) handles empty\n  AssertionError: no\n", "mods/m/tests/new.test.ts", verdictStillGreen},
		{"plugin test, its file", "tests/new.test.ts:\n(fail) handles empty\n  AssertionError: no\n", "mods/m/tests/new.test.ts", verdictRed},
		{"a suffix that is no path segment", " FAIL  new.test.ts > handles empty\nAssertionError: no\n", "renew.test.ts", verdictStillGreen},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()

			verdict, rows := judgeRun(c.log, false, []newTest{{Name: "handles empty", File: c.file}}, testOutput{})

			if verdict != c.want {
				t.Fatalf("reads %q, want %q: %+v", verdict, c.want, rows)
			}
		})
	}
}

func TestAddedTestNamesReadsEachShape(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, added string
		want        []string
		computed    []string
	}{
		{"a plain name", "    it('a plain name', () => {", []string{"a plain name"}, nil},
		{"a double quote holding an apostrophe", `test("head's red", () => {`, []string{"head's red"}, nil},
		{"a template with a quote in its hole", "    test(`a door: ${typed.split(' ')[0]}`, () => {", []string{"a door: ${typed.split(' ')[0]}"}, nil},
		{"an escaped quote", `    it.only('it\'s escaped', () => {`, []string{`it's escaped`}, nil},
		{"each with a table", "it.each([1])('green each %s', (n) => {", []string{"green each %s"}, nil},
		{"a title on its own line", "it(\n  'green multiline',\n  () => {", []string{"green multiline"}, nil},
		{"after a loop on one line", "for (const n of ['a']) { it('in a loop', () => {}); }", []string{"in a loop"}, nil},
		{"a computed title", "for (const n of ['a']) { it(n + ' green', () => {}); }", nil, []string{"n + ' green'"}},
		{"a variable title", "test(title, () => {", nil, []string{"title"}},
		{"two on one line", "it('one', f); it('two', f);", []string{"one", "two"}, nil},
		{"a go test", "func TestNewOne(t *testing.T) {", []string{"TestNewOne"}, nil},
		{"a go helper", "func helper(t *testing.T) {", nil, nil},
		{"a go suite method", "func (s *S) TestMethod(t *testing.T) {", []string{"TestMethod"}, nil},
		{"a go case", `	t.Run("new case", func(t *testing.T) {`, []string{"new case"}, nil},
		{"a go case with a computed name", "	t.Run(c.name, func(t *testing.T) {", nil, nil},
		{"a tagged each table", "it.each`a | b`('rows $a', f);", []string{"rows $a"}, nil},
		{"a go call named test", `test(t, "x")`, nil, nil},
		{"a js helper named test", "function test(name, fn) {", nil, nil},
		{"a regex's test method", "expect(/a/.test('abc')).toBe(true);", nil, nil},
		{"a commented test", "// it('gone', f);", nil, nil},
		{"a word ending in it", "submit('x');", nil, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			var names, computed []string
			file := "a.test.ts"
			if strings.Contains(c.name, "go ") {
				file = "a_test.go"
			}
			for _, test := range addedTestNames(c.added, file) {
				if test.IsUnread {
					computed = append(computed, test.Name)
				} else {
					names = append(names, test.Name)
				}
			}

			if strings.Join(names, "|") != strings.Join(c.want, "|") || strings.Join(computed, "|") != strings.Join(c.computed, "|") {
				t.Fatalf("read %q and computed %q, want %q and %q", names, computed, c.want, c.computed)
			}
		})
	}
}

func TestReleaseKeepsAClaimNamingFiles(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		claim treeClaim
		kept  bool
	}{
		{"a clean run", treeClaim{Pid: 1}, false},
		{"a failed restore", treeClaim{Pid: 1, Files: []string{"gone.txt"}}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			path := filepath.Join(t.TempDir(), "claim.json")
			raw, _ := json.Marshal(c.claim)
			write(t, path, string(raw))

			releaseClaim(path)

			if exists(path) != c.kept {
				t.Fatalf("the claim exists %v, want %v", exists(path), c.kept)
			}
		})
	}
}

// exit line 2: a test x cannot read is named, and exit 0 stays possible beside it
func TestAnUnreadTestHasNoVote(t *testing.T) {
	t.Parallel()
	unread := newTest{Name: "title", IsUnread: true, Why: "a computed title"}
	cases := []struct {
		name  string
		tests []newTest
		want  string
	}{
		{"beside a red", []newTest{{Name: "real"}, unread}, verdictRed},
		{"alone", []newTest{unread}, verdictBroken},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()

			verdict, rows := judgeRun(" FAIL  a.test.ts > real\nAssertionError: no\n", false, c.tests, testOutput{})

			if verdict != c.want || !slices.ContainsFunc(rows, func(row testRow) bool { return row.Name == "title" && row.Verdict == verdictUnread }) {
				t.Fatalf("reads %q: %+v, want %q and an unread row", verdict, rows, c.want)
			}
		})
	}
}

// red means failed on base and not on head, and the head run is what tells an old red from a new one
func TestJudgeRunReadsTheHeadRun(t *testing.T) {
	t.Parallel()
	const onBase = " FAIL  a.test.ts > one\nAssertionError: no\n"
	cases := []struct {
		name, head string
		tests      []newTest
		want       string
		rows       map[string]string
	}{
		{"green on head", "", []newTest{{Name: "one"}}, verdictRed, map[string]string{"one": verdictRed}},
		{"go's log on head quotes a load word", "=== RUN   TestTwo\n    x_test.go:9: Cannot find module\n--- PASS: one (0.00s)\nok  \tp\t0.1s\n", []newTest{{Name: "one"}}, verdictRed, map[string]string{"one": verdictRed}},
		{"red on both is no proof", onBase, []newTest{{Name: "one"}}, verdictRedOnHead, map[string]string{"one": verdictRedOnHead}},
		{"an old row of the same title, red on both", " FAIL  a.test.ts > old > one\nAssertionError: no\n", []newTest{{Name: "one"}}, verdictRedOnHead, map[string]string{"one": verdictRedOnHead}},
		{"a new test red on head exits non-zero beside a red", " ✓ a.test.ts > one 1ms\n FAIL  a.test.ts > two\nAssertionError: no\n", []newTest{{Name: "one"}, {Name: "two"}}, verdictRedOnHead, map[string]string{"one": verdictRed, "two": verdictRedOnHead}},
		{"plugin test's pass row says it passed", "(pass) one [1.0ms]\n(fail) two\n  AssertionError: no\n", []newTest{{Name: "one"}, {Name: "two"}}, verdictRedOnHead, map[string]string{"one": verdictRed}},
		{"go's pass row says it passed", "--- PASS: one (0.00s)\n--- FAIL: two (0.00s)\n", []newTest{{Name: "one"}, {Name: "two"}}, verdictRedOnHead, map[string]string{"one": verdictRed}},
		{"a failure on head and no line for this test: the run may not have reached it", " FAIL  a.test.ts > two\nAssertionError: no\n", []newTest{{Name: "one"}, {Name: "two"}}, verdictBroken, map[string]string{"one": verdictBroken, "two": verdictRedOnHead}},
		{"a pass line for another test says nothing of this one", " ✓ a.test.ts > other 1ms\n FAIL  a.test.ts > two\nAssertionError: no\n", []newTest{{Name: "one"}, {Name: "two"}}, verdictBroken, map[string]string{"one": verdictBroken}},
		{"a pass line for another row says nothing of this expanded one", " ✓ a.test.ts > other 1ms\n FAIL  a.test.ts > two\nAssertionError: no\n", []newTest{{Name: "${x}ne"}, {Name: "two"}}, verdictBroken, map[string]string{"a.test.ts > one": verdictBroken}},
		{"an expanded row head did not reach", " FAIL  a.test.ts > two\nAssertionError: no\n", []newTest{{Name: "${x}ne"}, {Name: "two"}}, verdictBroken, map[string]string{"a.test.ts > one": verdictBroken}},
		{"an expanded row head says passed", " ✓ a.test.ts > one 1ms\n FAIL  a.test.ts > two\nAssertionError: no\n", []newTest{{Name: "${x}ne"}, {Name: "two"}}, verdictRedOnHead, map[string]string{"a.test.ts > one": verdictRed}},
		{"a row a title expanded to, timed out on head", " FAIL  a.test.ts > one\nError: Test timed out in 5000ms.\n", []newTest{{Name: "o${x}"}}, verdictBroken, map[string]string{"a.test.ts > one": verdictBroken}},
		{"an expanded row whose name varies between runs", " FAIL  a.test.ts > other\nAssertionError: no\n", []newTest{{Name: "o${x}"}}, verdictRedOnHead, map[string]string{"a.test.ts > one": verdictRedOnHead}},
		{"an old test red on head alone gets a row and no vote", "(pass) one\n(fail) old\n  AssertionError: no\n", []newTest{{Name: "one"}}, verdictRed, map[string]string{"one": verdictRed, "old": verdictRedOnHead}},
		{"an expanded row red on head alone votes", " ✓ a.test.ts > one 1ms\n FAIL  a.test.ts > row a\nAssertionError: no\n", []newTest{{Name: "one"}, {Name: "row ${x}"}}, verdictRedOnHead, map[string]string{"one": verdictRed, "a.test.ts > row a": verdictRedOnHead, "row ${x}": verdictUnread}},
		{"a table row red on head alone votes", " ✓ a.test.ts > one 1ms\n FAIL  a.test.ts > row 1\nAssertionError: no\n", []newTest{{Name: "one"}, {Name: "row %d", IsTable: true}}, verdictRedOnHead, map[string]string{"a.test.ts > row 1": verdictRedOnHead}},
		{"an expanded row timed out on head alone is load", " ✓ a.test.ts > one 1ms\n FAIL  a.test.ts > row a\nError: Test timed out in 5000ms.\n", []newTest{{Name: "one"}, {Name: "row ${x}"}}, verdictBroken, map[string]string{"a.test.ts > row a": verdictBroken}},
		{"a skip on both sides reads unread", "--- PASS: one (0.00s)\n--- SKIP: two (0.00s)\nok  \tp\t0.1s\n", []newTest{{Name: "one"}, {Name: "two"}}, verdictRed, map[string]string{"one": verdictRed, "two": verdictUnread}},
		{"go's skip line on head", "--- SKIP: one (0.00s)\nok  \tp\t0.1s\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictUnread}},
		{"the kit's skip line on head", "(skip) one\nRan 1 test across 1 file.\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictUnread}},
		{"vitest's verbose skip on head", " ↓ a.test.ts > one\n ✓ a.test.ts > two 1ms\n      Tests  1 passed | 1 skipped (2)\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictUnread}},
		{"vitest's todo on head", " □ a.test.ts > one\n      Tests  1 todo (1)\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictUnread}},
		{"vitest's tally counts a skip it does not name", " ✓ a.test.ts (2 tests | 1 skipped) 1ms\n      Tests  1 passed | 1 skipped (2)\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictUnread}},
		{"bun's tally counts a skip it does not name", "bun test v1.5.0 (9749a871a)\n\n 1 pass\n 1 skip\n 0 fail\nRan 2 tests across 1 file. [5.00ms]\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictUnread}},
		{"a skip's tally beside this test's own pass line", " ✓ a.test.ts > one 1ms\n ↓ a.test.ts > other\n      Tests  1 passed | 1 skipped (2)\n", []newTest{{Name: "one"}}, verdictRed, map[string]string{"one": verdictRed}},
		{"a skip of another test says nothing of this one", " ↓ a.test.ts > other\nok  \tp\t0.1s\n", []newTest{{Name: "one"}}, verdictRed, map[string]string{"one": verdictRed}},
		{"an expanded row skipped on head", " ↓ a.test.ts > one\nRan 1 test across 1 file.\n", []newTest{{Name: "o${x}"}}, verdictBroken, map[string]string{"a.test.ts > one": verdictUnread}},
		{"a timeout on head is load, no proof", " FAIL  a.test.ts > one\nError: Test timed out in 5000ms.\n", []newTest{{Name: "one"}}, verdictBroken, map[string]string{"one": verdictBroken}},
		{"a row a title expanded to, red on both", onBase, []newTest{{Name: "o${x}"}}, verdictRedOnHead, map[string]string{"a.test.ts > one": verdictRedOnHead, "o${x}": verdictUnread}},
		{"an old row red on both", onBase, []newTest{{Name: "new"}}, verdictStillGreen, map[string]string{"a.test.ts > one": verdictRedOnHead, "new": verdictStillGreen}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()

			verdict, rows := judgeRun(onBase, false, c.tests, readTestOutput(c.head))

			if verdict != c.want {
				t.Errorf("reads %q, want %q: %+v", verdict, c.want, rows)
			}
			got := map[string]string{}
			for _, row := range rows {
				if _, isTwice := got[row.Name]; isTwice {
					t.Errorf("%q has two rows: %+v", row.Name, rows)
				}
				got[row.Name] = row.Verdict
			}
			for name, want := range c.rows {
				if got[name] != want {
					t.Errorf("%q reads %q, want %q: %+v", name, got[name], want, rows)
				}
			}
		})
	}
}

// a go test's own log may quote a load word; a package that did not build is broken, wherever its row stands, in both proofs
func TestAGoLogQuotingALoadWordIsRedAndAPackageThatDidNotBuildIsBroken(t *testing.T) {
	t.Parallel()
	const quotes = "--- FAIL: TestA (0.00s)\n    x_test.go:12: got \"Cannot find module\"\n        and SyntaxError on a line of its own\n"
	for _, c := range []struct{ name, log, want string }{
		{"a red row whose log quotes it", quotes + "FAIL\nFAIL\tp\t0.1s\n", verdictRed},
		{"a package after it that did not build", quotes + "FAIL\nFAIL\tp\t0.1s\nFAIL\tq [build failed]\n", verdictBroken},
		{"a package after it whose setup failed", quotes + "FAIL\nFAIL\tp\t0.1s\nFAIL\tq [setup failed]\n", verdictBroken},
		{"the compiler's own line", "# p\nx.go:3:1: SyntaxError\nFAIL\tp [build failed]\n", verdictBroken},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			onBase, _ := judgeRun(c.log, false, []newTest{{Name: "TestA", File: "x_test.go"}}, testOutput{})
			if mutant := judgeMutant(redRun{log: c.log}); onBase != c.want || mutant.Verdict != c.want {
				t.Errorf("on base %q, on the swap %q (%s), want %q", onBase, mutant.Verdict, mutant.Why, c.want)
			}
		})
	}
}

func TestHolderAliveReadsThePidAndItsStart(t *testing.T) {
	t.Parallel()
	gone := exec.Command("sh", "-c", "exit 0")
	if err := gone.Run(); err != nil {
		t.Fatal(err)
	}
	self := os.Getpid()
	cases := []struct {
		name  string
		claim treeClaim
		want  bool
	}{
		{"this process", treeClaim{Pid: self, Started: processStarted(self)}, true},
		{"a pid reused by a later process", treeClaim{Pid: self, Started: "Mon Jan  1 00:00:00 2001"}, false},
		{"a process that is gone", treeClaim{Pid: gone.Process.Pid, Started: "Mon Jan  1 00:00:00 2001"}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := holderAlive(c.claim); got != c.want {
				t.Fatalf("reads %v, want %v", got, c.want)
			}
		})
	}
}

func TestUsageNamesTheDash(t *testing.T) {
	t.Parallel()
	for _, verb := range verbs {
		if verb.Name == "lane verify-tree" && !strings.Contains(verb.Usage, "[-- <command…>]") {
			t.Fatalf("usage reads %q", verb.Usage)
		}
	}
}

func TestNewTestNamesReadsTheAddedLines(t *testing.T) {
	t.Parallel()
	main, head, _ := revertWorld(t)
	fork := gitT(t, main, "merge-base", "main", head)
	cases := []struct {
		name    string
		swapped []string
		want    string
	}{
		{"a test file outside the swap", nil, "TestNewOne TestNewTwo"},
		{"a test file inside the swap", []string{"probe_test.go"}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var names []string
			for _, test := range newTestNames(main, fork, head, c.swapped) {
				names = append(names, test.Name)
			}
			got := strings.Join(names, " ")

			if got != c.want {
				t.Fatalf("read %q, want %q", got, c.want)
			}
		})
	}
}

// a hole title needs what its file held at the fork, or it claims an old test edited in the same pr
func TestNewTestNamesKeepsTheForksTitles(t *testing.T) {
	t.Parallel()
	main := repo(t)
	write(t, filepath.Join(main, "a.test.ts"), "it('parse returns', f);\n")
	gitT(t, main, "add", ".")
	gitT(t, main, "commit", "-q", "-m", "base")
	fork := gitT(t, main, "rev-parse", "HEAD")
	write(t, filepath.Join(main, "a.test.ts"), "it('parse returns', f);\nit(`${n} returns`, f);\n")
	gitT(t, main, "add", ".")
	gitT(t, main, "commit", "-q", "-m", "head")

	tests := newTestNames(main, fork, gitT(t, main, "rev-parse", "HEAD"), nil)

	if len(tests) != 1 || len(tests[0].OldTitles) != 1 || tests[0].OldTitles[0].Name != "parse returns" {
		t.Fatalf("read %+v, want one new test holding the fork's title", tests)
	}
}

// a dirty tree refuses whatever its status line reads, so the status compare is a content compare
func TestTreeHoldsHeadReadsContent(t *testing.T) {
	t.Parallel()
	main := repo(t)
	write(t, filepath.Join(main, "src.txt"), "head\n")
	gitT(t, main, "add", ".")
	gitT(t, main, "commit", "-q", "-m", "head")
	if err := treeHoldsHead(main); err != nil {
		t.Fatalf("a clean tree refused: %v", err)
	}

	write(t, filepath.Join(main, "src.txt"), "a probe's\n")

	if err := treeHoldsHead(main); err == nil || !strings.Contains(err.Error(), "src.txt") {
		t.Fatalf("read %v, want a refusal naming src.txt", err)
	}
}

func TestAddedTestNamesTellsATableFromATitle(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, added string
		isTable     bool
		parts       int
	}{
		{"each", "it.each([1])('row %s', f);", true, 2},
		{"for", "it.for([1])('row %s', f);", true, 2},
		{"a plain title", "it('row %s', f);", false, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()

			tests := addedTestNames(c.added, "a.test.ts")

			if len(tests) != 1 || tests[0].IsTable != c.isTable || len(titleParts(tests[0])) != c.parts {
				t.Fatalf("read %+v, want table %v in %d parts", tests, c.isTable, c.parts)
			}
		})
	}
}

// an old test's throw has no vote beside a red new test, and the verdict line still names it
func TestTheVerdictLineNamesAnOldTestsThrow(t *testing.T) {
	t.Parallel()

	verdict, rows := judgeRun(" FAIL  a.test.ts > old\nTypeError: boom\n FAIL  a.test.ts > new\nAssertionError: no\n", false, []newTest{{Name: "new"}}, testOutput{})

	if line := rowsLine(rows); verdict != verdictRed || !strings.Contains(line, "1 broken: a.test.ts > old") {
		t.Fatalf("reads %q, the line %q, want red and the old throw named", verdict, line)
	}
}

// what the diff adds with no name of its own is named unread, by its file and first line
func TestNewTestNamesNamesAnUnclaimedAddedLine(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, file, base, head, want string
	}{
		{"a call to an older helper", "a.test.ts", "check('old');\n", "check('old');\ncheck('new green');\n", "a.test.ts:2 check('new green');"},
		{"a new go table row", "a_test.go", "var rows = []row{\n\t{\"old\", 1},\n}\n", "var rows = []row{\n\t{\"old\", 1},\n\t{\"new\", 2},\n}\n", "a_test.go:3 {\"new\", 2},"},
		{"an import alone", "a.test.ts", "check('old');\n", "import { x } from 'y';\ncheck('old');\n", ""},
		{"a blank line and a brace", "a.test.ts", "check('old');\n", "check('old');\n\n});\n", ""},
		{"a hunk holding a name", "a.test.ts", "check('old');\n", "check('old');\nit('named', f);\n", "named"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main := repo(t)
			write(t, filepath.Join(main, c.file), c.base)
			gitT(t, main, "add", ".")
			gitT(t, main, "commit", "-q", "-m", "base")
			fork := gitT(t, main, "rev-parse", "HEAD")
			write(t, filepath.Join(main, c.file), c.head)
			gitT(t, main, "add", ".")
			gitT(t, main, "commit", "-q", "-m", "head")

			var names []string
			for _, test := range newTestNames(main, fork, gitT(t, main, "rev-parse", "HEAD"), nil) {
				names = append(names, test.Name)
			}

			if got := strings.Join(names, "|"); got != c.want {
				t.Fatalf("read %q, want %q", got, c.want)
			}
		})
	}
}

// Y8: an old test of a new test's name could claim its row, so that name reads unread
func TestNewTestNamesReadsASharedTitleAsUnread(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name         string
		base, head   map[string]string
		title        string
		wantIsUnread bool
	}{
		{"an old describe in the same file", map[string]string{"x.test.ts": "describe('old', () => {\n  it('empty', f);\n});\n"},
			map[string]string{"x.test.ts": "describe('old', () => {\n  it('empty', f);\n});\ndescribe('new', () => {\n  it('empty', f);\n});\n"}, "empty", true},
		{"an old file of its name in another dir", map[string]string{"x.test.ts": "it('empty', f);\n"}, map[string]string{"sub/x.test.ts": "it('empty', f);\n"}, "empty", true},
		{"another file's name", map[string]string{"y.test.ts": "it('empty', f);\n"}, map[string]string{"sub/x.test.ts": "it('empty', f);\n"}, "empty", false},
		{"a go case under another parent", map[string]string{"a_test.go": "func TestA(t *testing.T) {\n\tt.Run(\"empty\", f)\n}\n"}, map[string]string{"b_test.go": "func TestB(t *testing.T) {\n\tt.Run(\"empty\", f)\n}\n"}, "empty", true},
		{"a go case alone", map[string]string{"a_test.go": "func TestA(t *testing.T) {}\n"}, map[string]string{"b_test.go": "func TestB(t *testing.T) {\n\tt.Run(\"empty\", f)\n}\n"}, "empty", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main := repo(t)
			for path, body := range c.base {
				write(t, filepath.Join(main, path), body)
			}
			gitT(t, main, "add", ".")
			gitT(t, main, "commit", "-q", "-m", "base")
			fork := gitT(t, main, "rev-parse", "HEAD")
			for path, body := range c.head {
				write(t, filepath.Join(main, path), body)
			}
			gitT(t, main, "add", ".")
			gitT(t, main, "commit", "-q", "-m", "head")

			tests := newTestNames(main, fork, gitT(t, main, "rev-parse", "HEAD"), nil)

			i := slices.IndexFunc(tests, func(test newTest) bool { return test.Name == c.title })
			if i < 0 || tests[i].IsUnread != c.wantIsUnread {
				t.Fatalf("read %+v, want %q unread %v", tests, c.title, c.wantIsUnread)
			}
		})
	}
}
