package main

import (
	"strings"
	"testing"
)

// FRM-572's wisp, the cli sixth sense at FRM-708's clean: a tree with nothing edited ran no test and printed ok
func TestModsEditTestRefusesWhenNothingIsEdited(t *testing.T) {
	t.Parallel()
	for _, args := range [][]string{{"mods", "edit", "test"}, {"mods", "edit", "test", "--whole"}} {
		t.Run(strings.Join(args, " "), func(t *testing.T) {
			t.Parallel()
			dir, env := modsFixture(t)

			got := xIn(t, dir, env, args...)

			if got.code != 1 || !strings.Contains(got.stdout, "nothing edited") || !strings.Contains(got.stdout, "no test ran") {
				t.Errorf("exit %d, want a refusal saying nothing was edited and no test ran\n%s", got.code, got.stdout)
			}
		})
	}
}
