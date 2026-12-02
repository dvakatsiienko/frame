package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// a planted home stands in for the account's own, so no case reaches the real store
func TestStoreRootRefusesTheAccountsStoreUnderATest(t *testing.T) {
	// serial: t.Setenv, t.Chdir, and passwdHome swapped for the run
	home := t.TempDir()
	was := passwdHome
	passwdHome = func() string { return home }
	t.Cleanup(func() { passwdHome = was })
	t.Setenv("X_TEST", "1")
	planted := filepath.Join(home, ".claude", "shelf", "handoffs")
	// the live layout: ~/.claude/shelf is a symlink into the repo, the store made under its target
	target := filepath.Join(t.TempDir(), "repo-shelf")
	if err := os.MkdirAll(filepath.Join(target, "handoffs"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(home, ".claude"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, filepath.Join(home, ".claude", "shelf")); err != nil {
		t.Fatal(err)
	}
	t.Chdir(filepath.Dir(target))
	for _, c := range []struct {
		name, home, root string
		refused          bool
	}{
		{"the default root under the account's home", home, "", true},
		{"the account's store named outright", t.TempDir(), planted, true},
		{"the same store through a trailing slash", t.TempDir(), planted + "/", true},
		{"the symlink's target named outright", t.TempDir(), filepath.Join(target, "handoffs"), true},
		{"the target named relative to the cwd", t.TempDir(), "repo-shelf/handoffs", true},
		{"the store in another case", t.TempDir(), strings.ToUpper(planted), true},
		{"the shelf above the store", t.TempDir(), filepath.Join(home, ".claude", "shelf"), true},
		{"the account's home above the store", t.TempDir(), home, true},
		{"the symlink target's parent", t.TempDir(), filepath.Dir(target), true},
		{"a sibling named like the store", t.TempDir(), planted + "-old", false},
		{"a dir under the store not made yet", t.TempDir(), filepath.Join(planted, "later"), false},
		{"a temp root", home, filepath.Join(t.TempDir(), "store"), false},
		{"a temp home", t.TempDir(), "", false},
		{"an unknown account home", t.TempDir(), filepath.Join(t.TempDir(), "store"), true},
	} {
		t.Run(c.name, func(t *testing.T) {
			if c.name == "an unknown account home" {
				passwdHome = func() string { return "" }
				t.Cleanup(func() { passwdHome = func() string { return home } })
			}
			// a case-sensitive disk (the vm's) holds two dirs there; the mac's folds them into one
			if c.root == strings.ToUpper(planted) && runtime.GOOS != "darwin" {
				t.Skip("only a case-folding disk opens the store in another case")
			}
			t.Setenv("HOME", c.home)
			t.Setenv("HANDOFF_STORE_ROOT", c.root)
			refused := func() (panicked bool) {
				defer func() { panicked = recover() != nil }()
				storeRoot()
				return false
			}()
			if refused != c.refused {
				t.Errorf("refused %v, want %v", refused, c.refused)
			}
		})
	}
}
