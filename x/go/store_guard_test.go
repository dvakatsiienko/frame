package main

import (
	"path/filepath"
	"testing"
)

// a planted home stands in for the account's own, so no case reaches the real store
func TestStoreRootRefusesTheAccountsStoreUnderATest(t *testing.T) {
	// serial: t.Setenv, and passwdHome swapped for the run
	home := t.TempDir()
	was := passwdHome
	passwdHome = func() string { return home }
	t.Cleanup(func() { passwdHome = was })
	t.Setenv("X_TEST", "1")
	planted := filepath.Join(home, ".claude", "shelf", "handoffs")
	for _, c := range []struct {
		name, home, root string
		refused          bool
	}{
		{"the default root under the account's home", home, "", true},
		{"the account's store named outright", t.TempDir(), planted, true},
		{"the same store through a trailing slash", t.TempDir(), planted + "/", true},
		{"a temp root", home, filepath.Join(t.TempDir(), "store"), false},
		{"a temp home", t.TempDir(), "", false},
	} {
		t.Run(c.name, func(t *testing.T) {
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
