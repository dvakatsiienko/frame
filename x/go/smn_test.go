package main

import (
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
)

// a zsh that starts nothing: it writes each argument it got as a line of its own, and says how many trace lines stood by then
func smnStub(t *testing.T) (env map[string]string, calls string) {
	t.Helper()
	bin := t.TempDir()
	calls = filepath.Join(bin, "calls")
	write(t, filepath.Join(bin, "zsh"), `#!/bin/sh
echo "traces $(cat "$X_STATE"/traces/* 2>/dev/null | grep -c '"smn"')" >> `+calls+`
printf '<%s>\n' "$@" >> `+calls+`
echo "a first line"
[ -z "$SMN_LEAVES" ] || sleep 20 &
[ -z "$SMN_KILLS" ] || { kill -TERM $PPID; sleep 2; }
[ -z "$SMN_FAILS" ] || { echo "clio-start: no herdr" >&2; exit 1; }
echo "it is open in herdr as t9"
`)
	if err := os.Chmod(filepath.Join(bin, "zsh"), 0o755); err != nil {
		t.Fatal(err)
	}
	return map[string]string{"PATH": bin + ":" + os.Getenv("PATH"), "X_TRACE": "1"}, calls
}

// what the stub got after `-ic`, its script and $0
func smnWords(t *testing.T, calls string) (words []string, traces string) {
	t.Helper()
	raw, _ := os.ReadFile(calls)
	lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
	if len(lines) < 4 || !slices.Equal(lines[1:4], []string{"<-ic>", `<smn "$@">`, "<smn>"}) {
		t.Fatalf("the shell was not called once with smn's hand-off: %q", raw)
	}
	for _, line := range lines[4:] {
		words = append(words, strings.TrimSuffix(strings.TrimPrefix(line, "<"), ">"))
	}
	return words, lines[0]
}

const hostileName = `🔥 fire "link" $(id) 'q'`

func TestSmnHandsEachAnswerToTheShellAsItsOwnArgument(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name  string
		keys  []string
		words []string
		want  []string
	}{
		{"clio in herdr", []string{"c", "h"}, []string{"c", "h"}, []string{"c", "h"}},
		{"both keys at once", []string{"ch"}, nil, []string{"c", "h"}},
		{"cc in this terminal", []string{"k", "t", hostileName, "Enter", "~/my dir", "Enter"}, []string{"k", "t", hostileName, "~/my dir"}, []string{"k", "t", hostileName, "~/my dir"}},
		{"cc with every default", []string{"k", "h", "Enter", "Enter"}, nil, []string{"k", "h", "💻 cc", ""}},
		{"a typed name skips the folder", nil, []string{"k", "h", "x"}, []string{"k", "h", "x", ""}},
		{"lean in herdr", []string{"l", "h", "Enter"}, nil, []string{"l", "h", "💻 cc", ""}},
		{"tilde, whose where is never asked", []string{"t"}, []string{"t"}, []string{"t", "h"}},
		{"a wrong key first", []string{"z", "C", "h"}, nil, []string{"c", "h"}},
	} {
		for how, asked := range map[string]call{"by keys": {Argv: []string{"smn"}, Keys: c.keys}, "by words": {Argv: append([]string{"smn"}, c.words...)}} {
			if how == "by words" && c.words == nil || how == "by keys" && c.keys == nil {
				continue
			}
			t.Run(c.name+" "+how, func(t *testing.T) {
				t.Parallel()
				dir := world(t)
				var calls string
				asked.Env, calls = smnStub(t)

				screen, code := runTTY(t, xbin, dir, asked)

				got, traces := smnWords(t, calls)
				if code != 0 || !slices.Equal(got, c.want) {
					t.Errorf("exit %d, the shell got %q, want %q\n%s", code, got, c.want, screen)
				}
				// this terminal's thread runs for hours, so the call is written before it starts
				if isHere := c.want[1] == "t"; isHere && traces != "traces 1" {
					t.Errorf("%s stood when the thread started, want 1", traces)
				}
				if c.want[1] == "h" && !strings.Contains(screen, "it is open in herdr as t9") {
					t.Errorf("the start script's last line is not on the screen:\n%s", screen)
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
			env, calls := smnStub(t)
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

func TestSmnSaysWhyAHerdrStartFailed(t *testing.T) {
	t.Parallel()
	env, _ := smnStub(t)
	env["SMN_FAILS"] = "1"

	screen, code := runTTY(t, xbin, world(t), call{Argv: []string{"smn", "c", "h"}, Env: env})

	// a start can fail after its thread began, so no second start is offered
	if code != 1 || !strings.Contains(screen, "clio-start: no herdr") || !strings.Contains(screen, "a thread it did start still runs") || !strings.Contains(screen, "hc ls") {
		t.Errorf("exit %d, want 1 with the start's own last line and the way to look:\n%s", code, screen)
	}
}

func TestSmnEndsThoughTheStartLeftAChildHoldingItsOutput(t *testing.T) {
	t.Parallel()
	env, _ := smnStub(t)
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
	env, _ := smnStub(t)
	env["SMN_KILLS"] = "1"

	screen, code := runTTY(t, xbin, world(t), call{Argv: []string{"smn", "c", "h"}, Env: env})

	if code != 1 || !strings.Contains(screen, "cut off before it ended") {
		t.Errorf("exit %d, want 1 and the step named:\n%s", code, screen)
	}
}

func TestSmnFitsANarrowTerminal(t *testing.T) {
	t.Parallel()
	const cols = 44
	env, _ := smnStub(t)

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

// the whole hand-off: a real interactive zsh, dima's own aliases.zsh, stubs only where a thread would start
func TestSmnReachesTheThreadThroughTheRealShell(t *testing.T) {
	t.Parallel()
	if _, err := exec.LookPath("zsh"); err != nil {
		t.Skip("no zsh here")
	}
	aliases, _ := filepath.Abs("../../home/.config/zsh-custom/aliases.zsh")
	for _, c := range []struct {
		name  string
		words []string
		want  []string
		// the folder is the thread's working folder here, an argument of hc in herdr
		isHere bool
	}{
		{"cc here", []string{"k", "t", hostileName, "{world}/my dir"}, []string{"-n", hostileName, "--remote-control", hostileName}, true},
		{"lean in herdr", []string{"l", "h", "🫧", "{world}/my dir"}, []string{"--cwd", "{world}/my dir"}, false},
		{"cc in herdr, no folder said", []string{"k", "h", "🔥 link"}, []string{"--cwd", "{world}/repo"}, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := world(t)
			dir, _ = filepath.EvalSymlinks(dir)
			bin := t.TempDir()
			calls := filepath.Join(bin, "calls")
			write(t, filepath.Join(dir, "my dir", ".keep"), "")
			write(t, filepath.Join(bin, ".zshrc"), "source "+aliases+"\n")
			// ubuntu's own zshrc runs compinit first, which stops to ask on a runner whose zsh folders are group-writable
			write(t, filepath.Join(bin, ".zshenv"), "skip_global_compinit=1\n")
			for _, name := range []string{"claude", "hc", "bun", "herdr-app"} {
				write(t, filepath.Join(bin, name), "#!/bin/sh\necho "+name+" in \"$PWD\" >> "+calls+"\nprintf '<%s>\\n' \"$@\" >> "+calls+"\necho '{\"address\":\"t9\"}'\n")
				if err := os.Chmod(filepath.Join(bin, name), 0o755); err != nil {
					t.Fatal(err)
				}
			}

			screen, code := runTTY(t, xbin, dir, call{Argv: append([]string{"smn"}, c.words...),
				Env: map[string]string{"PATH": bin + ":" + os.Getenv("PATH"), "ZDOTDIR": bin, "HOME": dir}})

			got := readOr(calls, "")
			want := ""
			for _, word := range c.want {
				want += "<" + strings.ReplaceAll(word, "{world}", dir) + ">\n"
			}
			if code != 0 || !strings.Contains(got, want) || (c.isHere && !strings.Contains(got, "claude in "+dir+"/my dir\n")) {
				t.Errorf("exit %d, the stubs got\n%s\nwant %s\n%s", code, got, want, screen)
			}
		})
	}
}
