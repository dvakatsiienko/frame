package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestMayWriteStoreReadsBunsRuntimeFlag(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		command []string
		writes  bool
	}{
		{[]string{"bun", "--bun", "x", "--no-install", "vitest", "run", "a.test.ts"}, false},
		{[]string{"bun", "--bun", "run", "test"}, false},
		{[]string{"bun", "--bun", "install"}, true},
		{[]string{"bun", "--bun", "add", "left-pad"}, true},
		{[]string{"bun", "--bun"}, true},
		{[]string{"bun", "--bun", "x", "sh", "-c", "bun install"}, true},
		// only bun's own flag, in bun's own place
		{[]string{"pnpm", "--bun", "exec", "vitest"}, true},
		{[]string{"bunx", "--bun", "bun", "install"}, true},
	} {
		if got := mayWriteStore(c.command); got != c.writes {
			t.Errorf("%v: may write %v, want %v", c.command, got, c.writes)
		}
	}
}

func TestBunGuardShimPassesItsRuntimeFlag(t *testing.T) {
	t.Parallel()
	if _, err := exec.LookPath("bun"); err != nil {
		t.Skip("no bun on the PATH")
	}
	dir := t.TempDir()
	if err := writeGuard(dir); err != nil {
		t.Fatal(err)
	}
	shim := filepath.Join(dir, "bun")
	for _, c := range []struct {
		args    []string
		refused bool
	}{
		{[]string{"--bun", "x", "--version"}, false},
		{[]string{"x", "--version"}, false},
		{[]string{"--bun", "install"}, true},
		{[]string{"install"}, true},
	} {
		out, err := exec.Command(shim, c.args...).CombinedOutput()
		refused := strings.Contains(string(out), guardRefused)
		if refused != c.refused || (err == nil) == c.refused {
			t.Errorf("bun %v: refused %v (err %v), want refused %v:\n%s", c.args, refused, err, c.refused, out)
		}
	}
}

func TestTestsOnBunReadsTheNearestTestScript(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, root, inner string
		onBun             bool
	}{
		{"frame's shape", `{"scripts":{"test":"bun script/test-bun.ts"}}`, "", true},
		{"bytes' shape", `{"scripts":{"test":"turbo run test"}}`, "", false},
		{"plain vitest", `{"scripts":{"test":"vitest run"}}`, "", false},
		{"a workspace with no test script reads the root", `{"scripts":{"test":"bun script/test-bun.ts"}}`, `{"name":"w"}`, true},
		{"a workspace's own test script wins", `{"scripts":{"test":"bun script/test-bun.ts"}}`, `{"scripts":{"test":"vitest"}}`, false},
		{"the runner named later is not the test's own", `{"scripts":{"test":"vitest run && bun script/test-bun.ts"}}`, "", false},
	} {
		root := t.TempDir()
		inner := filepath.Join(root, "pkg", "src")
		if err := os.MkdirAll(inner, 0o755); err != nil {
			t.Fatal(err)
		}
		write(t, filepath.Join(root, "package.json"), c.root)
		if c.inner != "" {
			write(t, filepath.Join(root, "pkg", "package.json"), c.inner)
		}
		if got := testsOnBun(inner); got != c.onBun {
			t.Errorf("%s: on bun %v, want %v", c.name, got, c.onBun)
		}
	}
}

// frame's own runner on a mutant: a failed expect and a throw are red, a load break and a timeout prove nothing
func TestVerifyRedRunsFramesRunnerOnBun(t *testing.T) {
	t.Parallel()
	if _, err := exec.LookPath("bun"); err != nil {
		t.Skip("no bun on the PATH")
	}
	f := vitestRedFixture(t)
	for path, real := range map[string]string{
		"bunfig.toml":                    "../../bunfig.toml",
		"script/test-bun.ts":             "../../script/test-bun.ts",
		"script/lib/test-bun-preload.ts": "../../script/lib/test-bun-preload.ts",
		"script/lib/test-files.ts":       "../../script/lib/test-files.ts",
		"script/lib/test-temp-dir.ts":    "../../script/lib/test-temp-dir.ts",
	} {
		body, err := os.ReadFile(real)
		if err != nil {
			t.Fatal(err)
		}
		write(t, filepath.Join(f.dir, path), string(body))
	}
	write(t, filepath.Join(f.dir, "package.json"), `{"name": "p", "type": "module", "scripts": {"test": "bun script/test-bun.ts"}}`+"\n")
	write(t, filepath.Join(f.dir, "lib.js"), "export const limit = () => 3;\n")
	write(t, filepath.Join(f.dir, "lib.test.js"), "import { expect, test } from \"vitest\";\nimport { limit } from \"./lib.js\";\n\ntest(\"limit is three\", async () => {\n\tif (limit() === 5) await new Promise(() => {});\n\texpect(limit()).toBe(3);\n}, 200);\n")
	// its path holds the other's, and it is red: a run that started it too would refuse the clean file
	write(t, filepath.Join(f.dir, "a.lib.test.js"), "import { test } from \"vitest\";\ntest(\"never started\", () => { throw new Error(\"started\"); });\n")
	commitAll(t, f.dir)

	got, _ := verifyRedIn(t, f, nil, f.file, "--pairs", pairsFile(t, "=> 3;\t=> 4;", "=> 3;\t=> { throw new Error('boom'); };", "=> 3;\t=> 3;;((", "=> 3;\t=> 5;"), f.test)

	verdicts := []string{}
	for _, row := range pairRows(t, got) {
		verdicts = append(verdicts, row["verdict"].(string))
	}
	if got.code != 1 || strings.Join(verdicts, ",") != "red,red,broken,broken" {
		t.Fatalf("exit %d, verdicts %v, want red, red, broken, broken:\n%s", got.code, verdicts, got.stdout)
	}

	got, _ = verifyRedIn(t, f, nil, f.file, "=> 3;", "=> 4;", f.test, "--run", "no such name")
	if got.code != 1 || !strings.Contains(got.stdout, "nothing mutated") {
		t.Fatalf("exit %d, want a refusal of a run that matched no test:\n%s", got.code, got.stdout)
	}
}

func TestTimeoutOnlyReadsBunsRows(t *testing.T) {
	t.Parallel()
	const timedOut = "(fail) hangs [5001.21ms]\n  ^ this test timed out after 5000ms.\n"
	for _, c := range []struct {
		name, log string
		only      bool
	}{
		{"a timeout alone", timedOut + "\n 0 pass\n 1 fail\n", true},
		{"two of them", timedOut + timedOut, true},
		{"a real red above it", "error: expect(received).toBe(expected)\n(fail) asserts [1.00ms]\n" + timedOut, false},
		{"a real red below it", timedOut + "error: expect(received).toBe(expected)\n(fail) asserts [1.00ms]\n", false},
		{"a file that did not load beside it", timedOut + "# Unhandled error between tests\n", false},
	} {
		if got := timeoutOnly(c.log); got != c.only {
			t.Errorf("%s: timeouts only %v, want %v", c.name, got, c.only)
		}
	}
}
