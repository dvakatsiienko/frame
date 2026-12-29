package main

import (
	"strings"
	"testing"
)

// x-mod-guard finds a brake release by the verb after `lane`; whatever it would miss, x refuses
func TestIsLandNamedFirst(t *testing.T) {
	t.Parallel()
	for words, want := range map[string]bool{
		"lane land-on-main 5 --release-brake --dima-ok 5":    true,
		"--json lane --board land-on-main 5 --release-brake": true,
		"lane --dima-ok 5 land-on-main 5 --release-brake":    false,
		"--dima-ok 5 lane land-on-main 5 --release-brake":    false,
		"--release-brake": false,
	} {
		if got := isLandNamedFirst(strings.Fields(words)); got != want {
			t.Errorf("%s: %v, want %v", words, got, want)
		}
	}
}

func TestABrakeReleaseHidesNoWordBeforeItsVerb(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	got := xIn(t, w.clone, w.env, "lane", "--dima-ok", "7", "land-on-main", "7", "--release-brake", "--apply")
	if got.code != 2 || len(w.hub.sent("DELETE ")) != 0 {
		t.Errorf("exit %d, the brake must stay:\n%s", got.code, got.stdout)
	}
}

func TestPrintable(t *testing.T) {
	t.Parallel()
	if got := printable("a\x1b[2K\tb\nї"); got != `a\x1b[2K\x09b`+"\nї" {
		t.Errorf("%q", got)
	}
}
