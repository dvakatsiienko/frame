package main

import (
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
)

// stand-ins for everything a start runs, in a made-up home: each writes its name, folder and arguments, and how many trace
// lines stood by then. `my dir` waits in that home, a link to it beside
func smnStub(t *testing.T) (env map[string]string, userHome, calls string) {
	t.Helper()
	userHome, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	calls = filepath.Join(userHome, "calls")
	write(t, filepath.Join(userHome, "my dir", ".keep"), "")
	write(t, filepath.Join(userHome, "frame/_clio", ".keep"), "")
	if err := os.Symlink("my dir", filepath.Join(userHome, "link")); err != nil {
		t.Fatal(err)
	}
	for path, says := range map[string]string{
		"bin/claude": "", "bin/bun": "", "bin/hc": `{"address":"t9"}`,
		"frame/_clio/script/clio-start.sh": "it is open in herdr as t9", "frame/_tilde/script/tilde-start.sh": "it is open in herdr as t9",
	} {
		path = filepath.Join(userHome, path)
		write(t, path, `#!/bin/sh
me=$(basename "$0")
echo "$me in $PWD, traces $(cat "$X_STATE"/traces/* 2>/dev/null | grep -c '"smn"')" >> "`+calls+`"
printf '<%s>\n' "$@" >> "`+calls+`"
[ "$me" = hc ] || echo "a first line"
[ -z "$SMN_WARNS" ] || [ "$me" != bun ] || echo "the tab took no name" >&2
[ -z "$SMN_LEAVES" ] || sleep 20 &
[ -z "$SMN_KILLS" ] || { kill -TERM $PPID; sleep 2; }
[ "$SMN_FAILS" != "$me" ] || { echo "$me: no herdr" >&2; exit 1; }
echo '`+says+`'
`)
		if err := os.Chmod(path, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	return map[string]string{"PATH": filepath.Join(userHome, "bin") + ":" + os.Getenv("PATH"), "HOME": userHome, "X_SMN_STANDINS": userHome, "X_TRACE": "1", "HC_TERMINAL_ID": "", "HC_TERMINAL_SOCKET": filepath.Join(userHome, "no.sock"), "HC_SCOPE": ""}, userHome, calls
}

var paneTime = regexp.MustCompile(`<cc-\d{6}>`)

const hostileName = `🔥 fire "link" $(id) 'q'`

func TestSmnStartsWhatTheAnswersName(t *testing.T) {
	t.Parallel()
	args := func(words ...string) string { return "<" + strings.Join(words, ">\n<") + ">\n" }
	named := func(name string, flags ...string) []string {
		return append([]string{"-n", name, "--remote-control", name}, flags...)
	}
	inHerdr := func(folder, name string, flags ...string) string {
		return "hc in {cwd}, traces 0\n" + args(append([]string{"run", "--bg", "--no-parent", "--no-notify", "--keep", "--json", "--name", "cc-{time}", "--cwd", folder, "--", "env", "HERDR_RESUME_FLAGS=--remote-control", "claude"}, named(name, flags...)...)...) +
			"bun in {cwd}, traces 0\n" + args("{home}/frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts", "t9", name)
	}
	for _, c := range []struct {
		name  string
		keys  []string
		words []string
		want  string
	}{
		// this terminal's thread runs for hours, so its call is traced before it starts
		{"clio in this terminal", []string{"c", "t"}, []string{"c", "t"}, "claude in {home}/frame/_clio, traces 1\n" + args(named("🦉 clio")...)},
		{"clio in herdr", []string{"c", "h"}, []string{"c", "h"}, "clio-start.sh in {cwd}, traces 0"},
		{"both keys at once", []string{"ch"}, nil, "clio-start.sh in {cwd}"},
		{"a wrong key first", []string{"z", "C", "h"}, nil, "clio-start.sh in {cwd}"},
		{"tilde, whose where is never asked", []string{"t"}, []string{"t"}, "tilde-start.sh in {cwd}"},
		{"cc in this terminal", []string{"k", "t", hostileName, "Enter", "~/my dir", "Enter"}, []string{"k", "t", hostileName, "~/my dir"}, "claude in {home}/my dir, traces 1\n" + args(named(hostileName)...)},
		{"cc with every default", []string{"k", "h", "Enter", "Enter"}, nil, inHerdr("{cwd}", "💻 cc")},
		{"a typed name skips the folder", nil, []string{"k", "h", hostileName}, inHerdr("{cwd}", hostileName)},
		{"a folder behind a link", nil, []string{"k", "h", "x", "~/link"}, inHerdr("{home}/my dir", "x")},
		{"lean in this terminal", nil, []string{"l", "t", "x", "~/my dir"}, "claude in {home}/my dir, traces 1\n" + args("--safe-mode", "--strict-mcp-config")},
		{"lean in herdr", nil, []string{"l", "h", "x", "~/my dir"}, inHerdr("{home}/my dir", "🫧 lean", "--safe-mode", "--strict-mcp-config")},
		{"lean with no folder said", []string{"l", "h", "Enter"}, nil, "/tmp."},
	} {
		for how, asked := range map[string]call{"by keys": {Argv: []string{"smn"}, Keys: c.keys}, "by words": {Argv: append([]string{"smn"}, c.words...)}} {
			if how == "by words" && c.words == nil || how == "by keys" && c.keys == nil {
				continue
			}
			t.Run(c.name+" "+how, func(t *testing.T) {
				t.Parallel()
				dir, _ := filepath.EvalSymlinks(world(t))
				var userHome, calls string
				asked.Env, userHome, calls = smnStub(t)

				screen, code := runTTY(t, xbin, dir, asked)

				got := paneTime.ReplaceAllString(readOr(calls, ""), "<cc-{time}>")
				want := strings.NewReplacer("{home}", userHome, "{cwd}", filepath.Join(dir, "repo")).Replace(c.want)
				if code != 0 || !strings.Contains(got, want) {
					t.Errorf("exit %d, the stand-ins got\n%s\nwant\n%s\n%s", code, got, want, screen)
				}
				if !strings.HasPrefix(got, "claude") && !strings.Contains(screen, "is open in herdr as t9") {
					t.Errorf("the thread's address is not on the screen:\n%s", screen)
				}
			})
		}
	}
}

func TestSmnStartsNothing(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name string
		call call
		pipe bool
		code int
		says string
	}{
		{name: "an unknown who", call: call{Argv: []string{"smn", "z"}}, code: 2, says: "c 🦉 clio"},
		{name: "an unknown where", call: call{Argv: []string{"smn", "c", "z"}}, code: 2, says: "h herdr"},
		{name: "a folder that is not there", call: call{Argv: []string{"smn", "k", "h", "x", "~/none"}}, code: 1, says: "no folder «~/none»"},
		{name: "no terminal", call: call{Argv: []string{"smn", "c", "h"}}, pipe: true, code: 2, says: "at a terminal"},
		{name: "an agent's terminal", call: call{Argv: []string{"smn", "c", "h"}, Env: map[string]string{"CLAUDECODE": "1"}}, code: 2, says: "at a terminal"},
		{name: "esc at who", call: call{Argv: []string{"smn"}, Keys: []string{"Escape"}}, says: "nothing started"},
		{name: "esc at where", call: call{Argv: []string{"smn"}, Keys: []string{"k", "Escape"}}, says: "nothing started"},
		{name: "esc at the name", call: call{Argv: []string{"smn"}, Keys: []string{"k", "h", "Escape"}}, says: "nothing started"},
		{name: "esc at the folder", call: call{Argv: []string{"smn"}, Keys: []string{"k", "h", "Enter", "Escape"}}, says: "nothing started"},
		{name: "a kill at where", call: call{Argv: []string{"smn"}, Keys: []string{"k", "SIGTERM"}}, says: "nothing started"},
		{name: "ctrl-c", call: call{Argv: []string{"smn"}, Keys: []string{"k", "\x03"}}, says: "nothing started"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := world(t)
			env, _, calls := smnStub(t)
			maps.Copy(env, c.call.Env)
			c.call.Env = env

			var screen string
			var code int
			if c.pipe {
				_, screen, code = runCall(t, xbin, dir, c.call)
			} else {
				screen, code = runTTY(t, xbin, dir, c.call)
			}

			if code != c.code || !strings.Contains(screen, c.says) || exists(calls) {
				t.Errorf("exit %d, want %d saying «%s»; the shell ran: %v\n%s", code, c.code, c.says, exists(calls), screen)
			}
		})
	}
}

// 29 Dec: a test with no stand-ins opened three real threads in dima's herdr
func TestSmnUnderATestRunsNothingButStandIns(t *testing.T) {
	t.Parallel()
	for _, words := range [][]string{{"c", "t"}, {"c", "h"}, {"k", "h", "x"}, {"t"}} {
		t.Run(strings.Join(words, " "), func(t *testing.T) {
			t.Parallel()
			env, _, calls := smnStub(t)
			env["X_SMN_STANDINS"] = t.TempDir()

			screen, code := runTTY(t, xbin, world(t), call{Argv: append([]string{"smn"}, words...), Env: env})

			if code != 1 || !strings.Contains(screen, "a test reached a real start") || exists(calls) {
				t.Errorf("exit %d, want 1; the program ran: %v\n%s", code, exists(calls), screen)
			}
		})
	}
}

func TestSmnSaysWhyAHerdrStartFailed(t *testing.T) {
	t.Parallel()
	for fails, c := range map[string]struct {
		words []string
		says  string
	}{
		"clio-start.sh": {[]string{"c", "h"}, "clio-start.sh: no herdr"},
		"hc":            {[]string{"k", "h", "x"}, "hc run gave no terminal"},
		"bun":           {[]string{"k", "h", "x"}, "t9 runs but got no herdr tab"},
	} {
		t.Run(fails, func(t *testing.T) {
			t.Parallel()
			env, _, _ := smnStub(t)
			env["SMN_FAILS"] = fails

			screen, code := runTTY(t, xbin, world(t), call{Argv: append([]string{"smn"}, c.words...), Env: env})

			// a start can fail after its thread began, so no second start is offered
			if code != 1 || !strings.Contains(screen, c.says) || !strings.Contains(screen, "a thread it did start still runs") || !strings.Contains(screen, "hc ls") {
				t.Errorf("exit %d, want 1 with «%s» and the way to look:\n%s", code, c.says, screen)
			}
		})
	}
}

func TestSmnSaysThatATabTookNoName(t *testing.T) {
	t.Parallel()
	env, _, _ := smnStub(t)
	env["SMN_WARNS"] = "1"

	screen, code := runTTY(t, xbin, world(t), call{Argv: []string{"smn", "k", "h", "x"}, Env: env})

	if code != 0 || !strings.Contains(screen, "x is open in herdr as t9, the tab took no name") {
		t.Errorf("exit %d, want 0 with the tab's warning:\n%s", code, screen)
	}
}

func TestSmnEndsThoughTheStartLeftAChildHoldingItsOutput(t *testing.T) {
	t.Parallel()
	env, _, _ := smnStub(t)
	env["SMN_LEAVES"] = "1"
	began := time.Now()

	screen, code := runTTY(t, xbin, world(t), call{Argv: []string{"smn", "c", "h"}, Env: env})

	if code != 0 || !strings.Contains(screen, "it is open in herdr as t9") || time.Since(began) > 10*time.Second {
		t.Errorf("exit %d after %s:\n%s", code, time.Since(began), screen)
	}
}

// killed while its start still runs, a step once ended as done
func TestAStepKilledMidWorkIsNoSuccess(t *testing.T) {
	t.Parallel()
	env, _, _ := smnStub(t)
	env["SMN_KILLS"] = "1"

	screen, code := runTTY(t, xbin, world(t), call{Argv: []string{"smn", "c", "h"}, Env: env})

	if code != 1 || !strings.Contains(screen, "cut off before it ended") {
		t.Errorf("exit %d, want 1 and the step named:\n%s", code, screen)
	}
}

func TestSmnFitsANarrowTerminal(t *testing.T) {
	t.Parallel()
	const cols = 44
	env, _, _ := smnStub(t)

	screen, _ := runTTY(t, xbin, world(t), call{Argv: []string{"smn"}, Cols: cols, Keys: []string{"k", "h", strings.Repeat("long name ", 8), "Enter", "Enter"}, Env: env})

	for _, choice := range []string{"🦉 clio", "💻 cc", "🫧 lean", "🪼 tilde"} {
		if !strings.Contains(screen, choice) {
			t.Errorf("%s is cut off", choice)
		}
	}
	for line := range strings.SplitSeq(ansi.Strip(screen), "\n") {
		if line = strings.TrimSpace(line); strings.Contains(line, "✓ name") && lipgloss.Width(line) > cols {
			t.Errorf("wider than the terminal: %q", line)
		}
	}
	if t.Failed() {
		t.Log(screen)
	}
}

// x asks the terminal for its colours as OSC 11; only where no key is waited for next
func TestSmnReadsTheTerminalsColoursWhereItWaitsForNoKey(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		words []string
		want  bool
	}{{nil, true}, {[]string{"c"}, true}, {[]string{"c", "t"}, true}, {[]string{"c", "h"}, false}, {[]string{"z"}, false}} {
		if got := smnReadsKeys(c.words); got != c.want {
			t.Errorf("%q: %v, want %v", c.words, got, c.want)
		}
	}
}
