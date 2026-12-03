package main

import (
	"slices"
	"strings"
	"testing"
)

// the seal check (FRM-551, dima's o25): the ticket's done test is read against the lane spec's exit lines; the spec's own lines sit
// from line 13 (preflightSpecOf), the ticket's first done-test line on its line 7
func TestPreflightHoldsTheDoneTestsNumbersAgainstTheExitLines(t *testing.T) {
	t.Parallel()
	done := func(lines ...string) string {
		return "## want\n\na thing worth 7 days\n\n## 🎯 done test\n\n" + strings.Join(lines, "\n") + "\n\n## signed\n\n✍️ signed\n"
	}
	exit := func(line string) string {
		return "## FRM-1 — this chunk\n\n### exit lines\n\n1. given a tree, when `x lane unlock` runs, then it prints ok " + line + "\n"
	}
	cases := []struct {
		name, ticket, section string
		want                  []string
	}{
		{"a done test saying 30 seconds against an exit line saying 45 s",
			done("* given a tree, then it prints ok within 30 seconds"), exit("within 45 s"),
			[]string{"line 13: done test exit line (spec)", "within 45 s", "line 7", "within 30 seconds"}},
		{"the same number in another unit", done("* given a tree, then it prints ok within 30 seconds"), exit("within 30 s"), nil},
		{"the same duration in minutes", done("* given a tree, then it prints ok within 30 seconds"), exit("within 0.5 min"), nil},
		{"a done test with no number", done("* given a tree, then it prints ok"), exit("within 45 s"), nil},
		{"a ticket with no done test", "## want\n\na thing worth 7 days\n\n## signed\n\n✍️ signed\n", exit("within 45 s"), nil},
		{"a number no exit line says", done("* given a tree, then it prints ok at least 35 % faster"), exit("within 45 s"),
			[]string{"line 7: done test «35 %» (ticket)", "is in no exit line"}},
		{"a percent said differently", done("* given a tree, then it is at least 35 % faster"), exit("at least 40 % faster"),
			[]string{"line 13: done test exit line (spec)", "says 40 %", "says 35 %"}},
		{"a count said differently", done("* given 3 runs, then each prints ok"), exit("for 4 runs"),
			[]string{"line 13: done test exit line (spec)", "says 4", "says 3"}},
		{"the agent run stamp, the size line and a dispatch line below the done test are no bar",
			"## want\n\na thing worth 7 days\n\n## 🎯 done test\n\n* it prints ok within 45 s\n\n🚀 dispatched 2026-11-24 — lane, codie 65e44f7c-1d3a-43cd-ab5a-a43e4525a905, main:abc1234\n\nsize: XS, 3 days\n\n⸻ 🪪 cc·20261113·wing-1 · Opus 5.5 · agent run stamp\n\n## signed\n\n✍️ signed\n",
			exit("within 45 s"), nil},
		{"a hyphenated unit is the same number", done("* given a tree, then it prints ok within a 30-second wait"), exit("within 30 s"), nil},
		{"a fraction is not its rounding", done("* given a tree, then it is at most 1.5 % slower"), exit("at most 2 % slower"),
			[]string{"line 13: done test exit line (spec)", "says 2 %", "says 1.5 %"}},
		{"an exit line's parenthetical holds no number", done("* given a tree, then it prints ok within 30 s"), exit("within 45 s (was 30 s)"),
			[]string{"line 13: done test exit line (spec)", "says 45 s"}},
		{"a re-sign note in parentheses is no bar", done("* given a tree, then it prints ok within 45 s (re-signed 2026-11-18: was 30 s)"), exit("within 45 s"), nil},
		{"a code span, an id and a date are no number", done("* given a tree, then `x lane unlock --jobs 8` prints ok for FRM-551 on 2026-11-18, o10 steer"), exit("at once"), nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			got := preflightSpecOf(t, c.section, c.ticket)

			if red := got.code != 0; red != (c.want != nil) {
				t.Fatalf("exit %d, want red %v\n%s%s", got.code, c.want != nil, got.stdout, got.stderr)
			}
			for _, want := range c.want {
				if !strings.Contains(got.stdout, want) {
					t.Errorf("the refusal never says %q\n%s", want, got.stdout)
				}
			}
		})
	}
}

func TestPreflightReadsADoneTestOfTheTicketsOwnExitLines(t *testing.T) {
	t.Parallel()
	body := "## want\n\na thing\n\n## 🎯 done test\n\n* it prints ok within 30 seconds\n\n## exit\n\n1. `x lane unlock` prints ok within 45 s\n"

	_, got := runPreflight(t, body, "FRM-1")

	if got.code != 1 || !strings.Contains(got.stdout, "line 11: done test exit line — ") || strings.Contains(got.stdout, "(spec)") {
		t.Fatalf("exit %d, want a refusal naming the ticket's own exit line\n%s", got.code, got.stdout)
	}
}

func TestMeasuresReadsDurationsCountsSizesAndPercentsOnly(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, line string
		want       []measure
	}{
		{"seconds in words and letters are one number", "within 30 seconds, or 30 s", []measure{{"time", 30_000, "30 seconds"}, {"time", 30_000, "30 s"}}},
		{"minutes scale to the same base", "in 2 min", []measure{{"time", 120_000, "2 min"}}},
		{"a thousands comma is one number", "all 1,064 tests", []measure{{"count", 1064, "1,064 tests"}}},
		{"a size and a cpu time keep their kinds", "6 GiB and 130 cpu-s", []measure{{"size", 6 << 30, "6 GiB"}, {"cpu time", 130_000, "130 cpu-s"}}},
		{"a percent with a space", "at least 35 % under", []measure{{"percent", 35, "35 %"}}},
		{"a list marker is no number", "2. given a tree", nil},
		{"ids, dates, stamps, versions and refs are no number", "FRM-551 on 2026-11-18 at 15:30, v1.2.3, o10, W12", nil},
		{"a month date, a go version and a model's version are no number", "his o25, 3 Dec, Nov 13, go 1.27, go1.26+, v1, Opus 5.5", nil},
		{"an ordinal is no number", "given chunk 6 lands, after step 3 and slice 2, then exit 4 holds, Chunk 7", nil},
		{"a digit inside a word or a hash is no number", "base64 pem, sha256, x86, main:3a4558ca7202", nil},
		{"a hyphen joins a number to its unit", "a 30-second wait, a 2-minute budget", []measure{{"time", 30_000, "30-second"}, {"time", 120_000, "2-minute"}}},
		{"a fraction keeps its value", "under 1.5 % or 2 %", []measure{{"percent", 1.5, "1.5 %"}, {"percent", 2, "2 %"}}},
		{"a parenthetical is no number, nor is a list marker on a later line", "ok (was 30 s)\n   2. then 5 runs", []measure{{"count", 5, "5 runs"}}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			if got := measures(c.line); !slices.Equal(got, c.want) {
				t.Errorf("measures(%q) = %v, want %v", c.line, got, c.want)
			}
		})
	}
}
