package main

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

// FRM-582's herdr half (clio, 3 Dec): a ticket whose first half landed on main names it in its spec section, `landed: <sha> …` or
// `landed: <from>…<to>`; a commit for the ticket that no such line names still refuses
func TestPreflightPassesATicketWhoseSpecSectionNamesItsLandedHalf(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		line func(ship, neighbour, root string) string
		red  bool
	}{
		{"a fresh ticket with a commit on main", func(_, _, _ string) string { return "" }, true},
		{"the landed commit named by its short hash", func(ship, _, _ string) string { return "landed: " + ship }, false},
		{"the landed commit between the ends of a named range", func(_, neighbour, root string) string { return "landed: " + root + "…" + neighbour }, false},
		{"a list of hashes", func(ship, neighbour, _ string) string { return "landed: " + neighbour + ", " + ship }, false},
		{"another ticket's commit named", func(_, neighbour, _ string) string { return "landed: " + neighbour }, true},
		{"a landed line naming no hash", func(_, _, _ string) string { return "landed: the mods half" }, true},
		{"a hash too short to name a commit", func(ship, _, _ string) string { return "landed: " + ship[:5] }, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir, ticket := preflightRepo(t), "## want\n\na thing\n\n## signed\n\n✍️ signed\n"
			ship, neighbour, root := gitT(t, dir, "rev-parse", "--short=8", "HEAD~1"), gitT(t, dir, "rev-parse", "--short=8", "HEAD"),
				gitT(t, dir, "rev-list", "--max-parents=0", "--abbrev-commit", "--abbrev=8", "HEAD")
			write(t, filepath.Join(dir, ".scratch/lane-9/spec.md"), "# lane 9\n\n## FRM-9 — the herdr half\n\n"+c.line(ship, neighbour, root)+
				"\n\n### exit lines\n\n1. given a tree, when `x lane unlock` runs, then it prints ok\n2. `docs/shipped.md` says done after `x lane unlock`\n\n"+wishOf("FRM-9", ticket)+"\n\n## Problem Statement\n")
			raw, _ := json.Marshal(ticket)
			server := newFakeLinear(t, func(gqlCall) string {
				return `{"data":{"issue":{"id":"uuid-9","description":` + string(raw) + `,"updatedAt":"2026-10-09T00:00:00.000Z"}}}`
			})

			_, got := runLinear(t, server, nil, "brief", "preflight", "FRM-9", "--repo", dir)

			if red := got.code != 0; red != c.red {
				t.Fatalf("exit %d, want red %v\n%s%s", got.code, c.red, got.stdout, got.stderr)
			}
			if c.red && !strings.Contains(got.stdout, "main already carries a commit for FRM-9") {
				t.Errorf("the refusal names no stray commit\n%s", got.stdout)
			}
		})
	}
}
