package main

import (
	"fmt"
	"strings"
	"testing"
)

// FRM-786 exit 5: a big suite's passing rows speak of errors too, and none of them may push the failed row out
func TestABigRedPrintKeepsItsFailedRows(t *testing.T) {
	t.Parallel()
	many := func(n int, row string) string { return strings.Repeat(row+"\n", n) }
	bunRow := "(fail) the board > says it [51.39ms]"
	for name, c := range map[string]struct {
		log        string
		says, last string
	}{
		"bun, its error above the row": {
			many(60, "(pass) a refused call fails with an error [1ms]") + "expect(got).toBe(1)\nerror: expect(received).toBe(expected)\nExpected: 1\nReceived: 2\n" + bunRow + "\n" +
				many(60, "(pass) a lane not found is refused [1ms]") + "1 tests failed:\n" + bunRow + "\n 3 pass\n 1 fail\nerror: Process completed with exit code 1.",
			"expect(got).toBe(1)\nerror: expect(received).toBe(expected)\nExpected: 1\nReceived: 2\n" + bunRow, "error: Process completed with exit code 1.",
		},
		"go -v": {
			many(60, "--- PASS: TestARefusedCommitFails (0.00s)") + "--- FAIL: TestB (0.01s)\n    b_test.go:9: got 2, want 1\nFAIL\nFAIL\tx\t0.2s\n" + many(60, "ok  \tx/errors\t0.1s"),
			"--- FAIL: TestB (0.01s)\n    b_test.go:9: got 2, want 1\nFAIL\nFAIL\tx\t0.2s", "FAIL\tx\t0.2s",
		},
		"go that does not build": {
			many(60, "ok  \tx/errors\t0.1s") + "# x\n./b.go:3:4: undefined: y\nFAIL\tx [build failed]\n" + many(60, "ok  \tx/fail\t0.1s"),
			"./b.go:3:4: undefined: y\nFAIL\tx [build failed]", "FAIL\tx [build failed]",
		},
		"vitest, under turbo's label": {
			many(60, "//:test:   ✓ an error is refused 5ms") + "//:test:  FAIL  a.test.ts > b\n//:test: AssertionError: no\n" + many(60, "//:test:   ✓ ✗ is a red mark 5ms"),
			"//:test:  FAIL  a.test.ts > b\n//:test: AssertionError: no", "//:test: AssertionError: no",
		},
		"signs a passing test printed, beside a real row": {
			many(60, "✗ mods-test · 1ms") + strings.Join(manyRows("✗ planted %d", 60), "\n") + "\n" + bunRow + "\n",
			bunRow, bunRow,
		},
		"a tool's own sign, no runner's row": {
			many(60, "✓ no error in a.ts") + "✗ b.ts holds a secret\n  line 4\n" + many(60, "✓ refused c.ts"),
			"✗ b.ts holds a secret\n  line 4", "  line 4",
		},
		"typescript": {many(60, "✓ error-page") + "src/a.ts(3,4): error TS2322: no\n" + many(60, "✓ fail-page"), "src/a.ts(3,4): error TS2322: no", "src/a.ts(3,4): error TS2322: no"},
		"no row and no sign": {
			many(60, "(pass) a refused call fails [1ms]") + "it ended with exit status 3\nafter\n" + many(60, "(pass) an error is told [1ms]"),
			"it ended with exit status 3\nafter", "(pass) an error is told [1ms]",
		},
		"more failed rows than fit": {
			strings.Join(manyRows("--- FAIL: Test%d (0.00s)", 50), "\n"), "--- FAIL: Test0 (0.00s)\n--- FAIL: Test1 (0.00s)", "… and 11 more failed rows",
		},
	} {
		said := redCheck{lines: strings.Split(c.log, "\n")}.why()
		if got := strings.Join(said, "\n"); strings.Count(got, c.says) != 1 || strings.Count(got, bunRow) > 1 || said[len(said)-1] != c.last || len(said) > 2*redLinesKept {
			t.Errorf("%s: %d lines\n%s\nwant in it\n%s\nand last %q", name, len(said), got, c.says, c.last)
		}
	}
	// each of many rows keeps its first line before any keeps a second
	said := strings.Join(redCheck{lines: manyRows("--- FAIL: Test%d (0.00s)\n    why %[1]d\n    more %[1]d", 18)}.why(), "\n")
	if !strings.Contains(said, "    why 17") || strings.Contains(said, "    more 17") {
		t.Errorf("the room is not shared:\n%s", said)
	}
}

func manyRows(row string, n int) (rows []string) {
	for i := range n {
		rows = append(rows, strings.Split(fmt.Sprintf(row, i), "\n")...)
	}
	return rows
}
