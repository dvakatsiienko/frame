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
