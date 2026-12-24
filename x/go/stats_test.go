package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type planted struct {
	name, caller, kind string
	ms                 int
}

// plant writes trace lines into the day file `ago` days back
func plant(t *testing.T, state string, ago int, lines ...planted) string {
	t.Helper()
	day := time.Now().AddDate(0, 0, -ago).Format(time.DateOnly)
	var body strings.Builder
	for _, l := range lines {
		fmt.Fprintf(&body, `{"name":%q,"duration_ms":%d,"x.caller":%q,"error.type":%q}`+"\n", l.name, l.ms, l.caller, l.kind)
	}
	path := filepath.Join(state, "traces", day+".jsonl")
	write(t, path, body.String())
	return path
}

func TestStatsGivesEachVerbItsP50AndP95(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	var lines []planted
	for ms := 1; ms <= 20; ms++ {
		lines = append(lines, planted{"schema", "cc", "", ms})
	}
	plant(t, state, 0, append(lines, planted{"lane push", "cc", "external", 900})...)

	got := xIn(t, repo(t), tracing(state), "stats")

	want := `[{"calls":20,"failures":{},"name":"schema","p50_ms":10,"p95_ms":19},{"calls":1,"failures":{"external":1},"name":"lane push","p50_ms":900,"p95_ms":900}]`
	if marshal(got.data["verbs"]) != want {
		t.Errorf("verbs = %s\nwant    %s", marshal(got.data["verbs"]), want)
	}
}

func TestStatsNamesTheVerbsWithNoCalls(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plant(t, state, 0, planted{"schema", "cc", "", 3}, planted{"lane commit", "cc", "", 3})

	got := xIn(t, repo(t), tracing(state), "stats")

	unused := marshal(got.data["unused"])
	for _, name := range []string{"lane push", "knowledge read"} {
		if !strings.Contains(unused, `"`+name+`"`) {
			t.Errorf("unused %s lacks %s", unused, name)
		}
	}
	for _, name := range []string{"schema", "lane commit"} {
		if strings.Contains(unused, `"`+name+`"`) {
			t.Errorf("unused %s names %s, which was called", unused, name)
		}
	}
}

func TestStatsTrashesDaysOlderThan90(t *testing.T) {
	t.Parallel()
	state, bin, bin2 := t.TempDir(), t.TempDir(), t.TempDir()
	write(t, filepath.Join(bin, "trash"), "#!/bin/sh\nmv \"$@\" "+bin2+"/\n")
	old := plant(t, state, 91, planted{"schema", "cc", "", 3})
	kept := plant(t, state, 89, planted{"schema", "cc", "", 3})

	got := xIn(t, repo(t), tracing(state, "PATH="+bin+":/usr/bin:/bin"), "stats")

	if marshal(got.data["trashed"]) != marshal([]string{filepath.Base(old)}) {
		t.Errorf("trashed %s, want the 91-day file", marshal(got.data["trashed"]))
	}
	if _, err := os.Stat(filepath.Join(bin2, filepath.Base(old))); err != nil {
		t.Errorf("the 91-day file never reached the trash: %v", err)
	}
	if _, err := os.Stat(kept); err != nil {
		t.Errorf("the 89-day file is gone: %v", err)
	}
}

func TestStatsRefusesAWindowPastTheKeptDays(t *testing.T) {
	t.Parallel()
	got := xIn(t, repo(t), nil, "stats", "--days", "120")
	if got.code != 2 || got.next != "x stats --days 90" {
		t.Errorf("exit %d, next %q: %s", got.code, got.next, got.stdout)
	}
}

func TestStatsSkipsALineWithABlankName(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plant(t, state, 0, planted{" ", "cc", "", 3}, planted{"schema", "cc", "", 3})
	if got := xIn(t, repo(t), tracing(state), "stats"); got.code != 0 || marshal(got.data["calls"]) != "1" {
		t.Errorf("exit %d, calls %s", got.code, marshal(got.data["calls"]))
	}
}

func TestStatsCountsALineWithNoCallerAsUnknown(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plant(t, state, 0, planted{"schema", "", "", 3})
	if got := xIn(t, repo(t), tracing(state), "stats"); marshal(got.data["callers"]) != `{"unknown":1}` {
		t.Errorf("callers %s", marshal(got.data["callers"]))
	}
}

func TestStatsCountsTheCallsInTheWindow(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plant(t, state, 0,
		planted{"schema", "cc", "", 10}, planted{"schema", "cc", "", 20},
		planted{"lane commit", "dima", "refused", 100}, planted{"pnpm x-go:test", "dima", "", 3000})
	plant(t, state, 5, planted{"lane commit", "cc", "", 200})
	plant(t, state, 40, planted{"schema", "cc", "", 5})

	got := xIn(t, repo(t), tracing(state), "stats", "--days", "30")

	if got.code != 0 {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
	want := map[string]string{
		"calls":    `5`,
		"callers":  `{"cc":3,"dima":2}`,
		"failures": `{"refused":1}`,
		"families": `[{"calls":2,"name":"lane","raw":[]},{"calls":2,"name":"schema","raw":[]},{"calls":1,"name":"pnpm","raw":[]}]`,
	}
	for key, value := range want {
		if marshal(got.data[key]) != value {
			t.Errorf("%s = %s, want %s", key, marshal(got.data[key]), value)
		}
	}
}

func TestATraceLineSaysADevBuildWroteIt(t *testing.T) {
	// serial: devBuild is the package's own global
	devBuild = "1"
	t.Cleanup(func() { devBuild = "" })
	if line := marshal(newSpan([]string{"schema"})); !strings.Contains(line, `"x.dev":true`) {
		t.Errorf("a dev build's line lacks x.dev: %s", line)
	}

	state := t.TempDir()
	xIn(t, t.TempDir(), tracing(state), "schema")
	if lines := traces(t, state); len(lines) != 1 || lines[0]["x.dev"] == true {
		t.Errorf("a build of origin/main's code wrote %v, want one line with no x.dev", lines)
	}
}

func TestStatsVerbPrintsOneVerbsCount(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plant(t, state, 0, planted{name: "lane landed", ms: 10, caller: "cc"}, planted{name: "lane landed", ms: 900, caller: "cc", kind: "refused"}, planted{name: "lane push", ms: 1, caller: "cc"})

	got := xIn(t, t.TempDir(), []string{"X_STATE=" + state}, "stats", "--verb", "lane landed")

	if want := `{"calls":2,"days":30,"failures":{"refused":1},"p50_ms":10,"p95_ms":900,"verb":"lane landed"}`; got.code != 0 || marshal(got.data) != want {
		t.Fatalf("exit %d, data %v\n%s", got.code, got.data, got.stdout)
	}
}

func TestStatsVerbOfAVerbNobodyCalledSaysZero(t *testing.T) {
	t.Parallel()
	got := xIn(t, t.TempDir(), []string{"X_STATE=" + t.TempDir()}, "stats", "--verb", "lane landed")

	if calls, _ := got.data["calls"].(float64); got.code != 0 || calls != 0 {
		t.Errorf("exit %d, want 0 calls\n%s", got.code, got.stdout)
	}
}

func TestStatsVerbRefusesAFlagItDoesNotRead(t *testing.T) {
	t.Parallel()
	for _, flag := range []string{"--outside", "--dev"} {
		got := xIn(t, t.TempDir(), []string{"X_STATE=" + t.TempDir()}, "stats", "--verb", "lane landed", flag)
		if got.code != 2 {
			t.Errorf("%s: exit %d, want a usage refusal\n%s", flag, got.code, got.stdout)
		}
	}
}

func TestStatsVerbRefusesAVerbXDoesNotHave(t *testing.T) {
	t.Parallel()

	got := xIn(t, t.TempDir(), []string{"X_STATE=" + t.TempDir()}, "stats", "--verb", "lane nothing")

	if got.code != 2 {
		t.Fatalf("exit %d, want a usage refusal\n%s", got.code, got.stdout)
	}
}

func TestStatsDaysIsTheSpanOfTheTraces(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	plant(t, state, 1, planted{"schema", "cc", "", 3})
	plant(t, state, 0, planted{"schema", "cc", "", 3})

	got := xIn(t, repo(t), tracing(state), "stats", "--days", "30")

	day := func(ago int) string { return `"` + time.Now().AddDate(0, 0, -ago).Format(time.DateOnly) + `"` }
	want := map[string]string{"days": `2`, "first": day(1), "last": day(0)}
	for key, value := range want {
		if marshal(got.data[key]) != value {
			t.Errorf("%s = %s, want %s", key, marshal(got.data[key]), value)
		}
	}
}

func TestStatsListsAVerbOnlyADevBuildCalledApartFromUnused(t *testing.T) {
	t.Parallel()
	devLine := func(name string) string {
		return fmt.Sprintf(`{"name":%q,"duration_ms":3,"x.caller":"cc","x.dev":true}`+"\n", name)
	}
	for _, argv := range [][]string{{"stats"}, {"stats", "--dev"}} {
		t.Run(strings.Join(argv, " "), func(t *testing.T) {
			t.Parallel()
			state := t.TempDir()
			plant(t, state, 0, planted{"schema", "cc", "", 3})
			write(t, filepath.Join(state, "traces", time.Now().AddDate(0, 0, -2).Format(time.DateOnly)+".jsonl"),
				devLine("probe bare")+devLine("mods edit pull")+devLine("mods edit pull")+devLine("schema"))

			got := xIn(t, repo(t), tracing(state), argv...)

			if want := `[{"calls":2,"name":"mods edit pull"},{"calls":1,"name":"probe bare"}]`; marshal(got.data["devOnly"]) != want {
				t.Errorf("devOnly = %s, want %s", marshal(got.data["devOnly"]), want)
			}
			unused := marshal(got.data["unused"])
			for _, name := range []string{"probe bare", "mods edit pull", "schema"} {
				if strings.Contains(unused, `"`+name+`"`) {
					t.Errorf("unused %s names %s, which a build called", unused, name)
				}
			}
			if !strings.Contains(unused, `"lane push"`) {
				t.Errorf("unused %s lacks lane push, which nothing called", unused)
			}
		})
	}
}

func TestStatsLeavesDevBuildsOutUnlessAsked(t *testing.T) {
	t.Parallel()
	dev := `{"name":"schema","duration_ms":3,"x.caller":"cc","service.version":"v1-go+abc1234","x.dev":true}` + "\n"
	cases := []struct {
		name, calls, days string
		argv              []string
	}{
		{"by default", `1`, `1`, []string{"stats"}},
		{"with --dev", `3`, `4`, []string{"stats", "--dev"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			state := t.TempDir()
			plant(t, state, 0, planted{"schema", "cc", "", 3})
			write(t, filepath.Join(state, "traces", time.Now().AddDate(0, 0, -3).Format(time.DateOnly)+".jsonl"), dev+dev)

			got := xIn(t, repo(t), tracing(state), c.argv...)
			for key, value := range map[string]string{"calls": c.calls, "days": c.days, "dev": `2`} {
				if marshal(got.data[key]) != value {
					t.Errorf("%s = %s, want %s", key, marshal(got.data[key]), value)
				}
			}
		})
	}
}
