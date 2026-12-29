package main

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

// the check before a lane refuses what `x lane dispatch` then refuses, in its words, and prints the line that would pass
func TestPreflightRefusesATicketWhoseSpecIsNotSealed(t *testing.T) {
	t.Parallel()
	const exits = "\n### exit lines\n\n1. given a tree, when `x lane unlock` runs, then it prints ok\n"
	const text = "## want\n\na thing\n\n## exit\n\n1. `x lane unlock` prints ok\n\n"
	seal := func(ticket string) string { return "`wish: FRM-1 · body " + bodySignHash(ticket) + "`" }
	start := "🚀 dispatched 2026-11-24 — l, codie s1\n"
	section := "## FRM-1 — this chunk\n\nwish: FRM-1 · the contract\n" + exits
	for _, c := range []struct {
		name, section, ticket string
		// the refusal's words and its next; none means it passes
		says, next string
	}{
		{"no section", "", text, "line 1: seal spec — FRM-1 has no spec section", "write «## FRM-1 — …» in .scratch/<feature>/spec.md, its exit lines and the line " + seal(text)},
		{"a section with no hash", section, text, "line 3: seal spec — FRM-1's spec section has no seal hash", "spec.md § FRM-1"},
		{"a section with the line it asked for", strings.Replace(section, "FRM-1 · the contract", "FRM-1 · body "+bodySignHash(text), 1), text, "", ""},
		{"a clio step", "", "lane: main\n\n" + text, "", ""},
		{"a ticket sent to its lane", "", text + start, "", ""},
		{"a ticket sent to its lane, a section with no hash", section, text + start, "", ""},
		{"a ticket taken back", "", text + start + "↩️ back to Todo 2026-11-24\n", "no spec section", "write «## FRM-1"},
		{"a 🚀 inside a sentence", "", text + "see " + start, "no spec section", "write «## FRM-1"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := preflightRepo(t)
			if c.section != "" {
				write(t, filepath.Join(dir, ".scratch/lane-1/spec.md"), "# lane 1\n\n"+c.section+"\n## Problem Statement\n")
			}
			raw, _ := json.Marshal(c.ticket)
			server := newFakeLinear(t, func(gqlCall) string {
				return `{"data":{"issue":{"id":"uuid-9","description":` + string(raw) + `,"updatedAt":"2026-10-09T00:00:00.000Z"}}}`
			})

			envelope, got := runLinear(t, server, nil, "brief", "preflight", "FRM-1", "--repo", dir)

			if c.says == "" {
				if got.code != 0 {
					t.Fatalf("exit %d, want a pass:\n%s", got.code, got.stdout)
				}
				return
			}
			next, _ := envelope["next"].(string)
			if got.code != 1 || !strings.Contains(got.stdout, c.says) || !strings.Contains(next, c.next) || !strings.Contains(next, seal(c.ticket)) {
				t.Fatalf("exit %d, next %q, want %q and a next with %q and the line to write:\n%s", got.code, next, c.says, c.next, got.stdout)
			}
		})
	}
}
