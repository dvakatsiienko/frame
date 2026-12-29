package main

import (
	"cmp"
	"encoding/json"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

// dima's pick (o22): a lane member starts with cc's prompt suggestions off, in the one --settings json its argv carries
func TestBriefSummonSwitchesPromptSuggestionsOffForALaneMember(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, settings string
		want           map[string]any
	}{
		{"no --settings of its own", "", map[string]any{"promptSuggestionEnabled": false}},
		{"a quick lane's worktree setting gets the key merged in", ` --settings '{"worktree":{"bgIsolation":"none"}}'`, map[string]any{"worktree": map[string]any{"bgIsolation": "none"}, "promptSuggestionEnabled": false}},
		{"a value the command gave stays", ` --settings '{"promptSuggestionEnabled":true}'`, map[string]any{"promptSuggestionEnabled": true}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newSummonWorld(t)
			command := strings.Replace(codieArgv(w.repo, w.brief(t, goodBrief, true)), "--model opus", "--model opus"+c.settings, 1)

			got := w.summon(t, command, "X_THREADS="+filepath.Join(t.TempDir(), "threads.json"), "X_SESSIONS="+t.TempDir())

			argv, _ := got.data["argv"].(string)
			flags := regexp.MustCompile(`--settings '([^']*)'`).FindAllStringSubmatch(argv, -1)
			var settings map[string]any
			if len(flags) == 1 {
				_ = json.Unmarshal([]byte(flags[0][1]), &settings)
			}
			if got.code != 0 || len(flags) != 1 || !reflect.DeepEqual(settings, c.want) {
				t.Errorf("exit %d, %d --settings flags, json %v, want one flag holding %v:\n%s", got.code, len(flags), settings, c.want, argv)
			}
		})
	}
}

// a --settings value that is a file is read and merged into the one inline flag that replaces it; one that does not read or parse refuses
func TestBriefSummonMergesASettingsFileIntoOneInlineFlag(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, file, content, quote string
		want                       map[string]any
		isRefused                  bool
	}{
		{"a file path", "lane-settings.json", `{"worktree":{"bgIsolation":"none"}}`, "", map[string]any{"worktree": map[string]any{"bgIsolation": "none"}, "promptSuggestionEnabled": false}, false},
		{"a quoted path with a space", "lane settings.json", `{"worktree":{"bgIsolation":"none"}}`, "'", map[string]any{"worktree": map[string]any{"bgIsolation": "none"}, "promptSuggestionEnabled": false}, false},
		{"a file the command gave the key in stays", "lane-settings.json", `{"promptSuggestionEnabled":true}`, "", map[string]any{"promptSuggestionEnabled": true}, false},
		{"a file that is no json", "lane-settings.json", `not json`, "", nil, true},
		{"a file that is not there", "", "", "", nil, true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newSummonWorld(t)
			file := filepath.Join(t.TempDir(), cmp.Or(c.file, "gone.json"))
			if c.file != "" {
				write(t, file, c.content)
			}
			command := strings.Replace(codieArgv(w.repo, w.brief(t, goodBrief, true)), "--model opus", "--model opus --settings "+c.quote+file+c.quote, 1)

			got := w.summon(t, command, "X_THREADS="+filepath.Join(t.TempDir(), "threads.json"), "X_SESSIONS="+t.TempDir())

			if c.isRefused {
				if got.code != 2 || !strings.Contains(jsonOf(got.data["error"])+got.stdout, file) {
					t.Errorf("exit %d, want a usage refusal naming %s:\n%s", got.code, file, got.stdout)
				}
				return
			}
			argv, _ := got.data["argv"].(string)
			flags := regexp.MustCompile(`--settings '([^']*)'`).FindAllStringSubmatch(argv, -1)
			var settings map[string]any
			if len(flags) == 1 {
				_ = json.Unmarshal([]byte(flags[0][1]), &settings)
			}
			if got.code != 0 || len(flags) != 1 || strings.Count(argv, "--settings") != 1 || !reflect.DeepEqual(settings, c.want) {
				t.Errorf("exit %d, %d inline flags, json %v, want one flag holding %v:\n%s", got.code, len(flags), settings, c.want, argv)
			}
		})
	}
}

// inline json that is broken still refuses, never read as a file
func TestBriefSummonRefusesBrokenInlineSettingsJson(t *testing.T) {
	t.Parallel()
	w := newSummonWorld(t)
	command := strings.Replace(codieArgv(w.repo, w.brief(t, goodBrief, true)), "--model opus", `--model opus --settings '{"worktree":'`, 1)

	got := w.summon(t, command, "X_THREADS="+filepath.Join(t.TempDir(), "threads.json"), "X_SESSIONS="+t.TempDir())

	if got.code != 2 || !strings.Contains(got.stdout, "does not parse") {
		t.Errorf("exit %d, want a usage refusal saying the json does not parse:\n%s", got.code, got.stdout)
	}
}

// x would print the value in single quotes, so claude would get the shell's own word as text
func TestASettingsValueTheShellReplacesIsRefused(t *testing.T) {
	t.Parallel()
	for value, isRefused := range map[string]bool{
		`"{\"a\":\"$HOME/x\"}"`: true, `"{\"a\":\"$(echo hi)\"}"`: true, "\"{\\\"a\\\":\\\"`echo hi`\\\"}\"": true, `$SETTINGS`: true, `~/s.json`: true, `$'{"a":1}'`: true,
		`'{"a":"$HOME/x"}'`: false, `"{\"a\":\"\$HOME\"}"`: false, `"{\"a\":\"5$ or ~\"}"`: false,
	} {
		got, err := withoutPromptSuggestions("claude --settings " + value + " P")
		if (err != nil) != isRefused || isRefused && !strings.Contains(err.Error(), "the shell replaces") {
			t.Errorf("%s: %q, %v; want refused %v", value, got, err, isRefused)
		}
	}
}

func TestBriefSummonSwitchesPromptSuggestionsOffForCrowOnly(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		role, name string
		isOff      bool
	}{
		{"adviser", "🐦‍⬛ crow", true},
		{"coordinator", "🦉 clio", false},
		{"wing:2", "🦉🪽 clio: wing 2", false},
	} {
		t.Run(c.role, func(t *testing.T) {
			t.Parallel()
			w := newSummonWorld(t)

			got := w.summonStanding(t, "coordinator", []string{"X_THREADS=" + filepath.Join(t.TempDir(), "threads.json"), "X_SESSIONS=" + t.TempDir()}, "--role", c.role, paneArgv(w, c.name))

			argv, _ := got.data["argv"].(string)
			if got.code != 0 || strings.Contains(argv, `--settings '{"promptSuggestionEnabled":false}'`) != c.isOff || strings.Count(argv, "--settings") > 1 {
				t.Errorf("exit %d, argv %q, want the suggestions switched off: %v", got.code, argv, c.isOff)
			}
		})
	}
}

func TestFlagValueAtReadsAFlagOnlyOutsideQuotes(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, command, flag, want string }{
		{"after a settings json that holds it", `--settings '{"run":"tail -n 5"}' -n 'a name' --model opus`, "-n", `'a name'`},
		{"inside a quoted prompt alone", `-n x "run tail -n 5 --settings y" --remote-control`, "--settings", ""},
		{"past a nested quote", `"$(cat "a -n b.md")" -n 'a name'`, "-n", `'a name'`},
		{"past a substitution", `$(cat a -n b) -n "a name"`, "-n", `"a name"`},
		{"past an escaped quote", `"say \"-n b" -n z`, "-n", "z"},
		{"an apostrophe in double quotes", `"it's -n b" -n z`, "-n", "z"},
		{"on a joined line", "--model opus \\\n-n z", "-n", "z"},
		{"a value glued of two quotes", `-n 'a '"b" --model opus`, "-n", `'a '"b"`},
		{"past a heredoc with an apostrophe", "\"$(cat <<'EOF'\nit's -n b\nEOF\n)\" -n z", "-n", "z"},
		{"past a here-string", "\"$(cat <<<foo\ncat b)\" -n z", "-n", "z"},
		{"past a here-string of its own", `<<<"-n b" -n z`, "-n", "z"},
		{"past a heredoc whose word holds a dash", "$(cat <<'END-OF'\nit's -n b\nEND-OF\n) -n z", "-n", "z"},
		{"past a tabbed heredoc", "$(cat <<-\\EOF\n\tit's\n\tEOF\n) -n z", "-n", "z"},
		{"past an escaped apostrophe", `$'it\'s -n b' -n z`, "-n", "z"},
		{"past a shift in arithmetic", `$((1<<2)) -n z`, "-n", "z"},
		{"past a shift in an arithmetic command", "$( ((a = 1<<2\n)); cat b) -n z", "-n", "z"},
		{"past a group in a substitution", `$( (cat a) -n b) -n z`, "-n", "z"},
		{"past a comment's apostrophe in a substitution", "$(cat a # it's\n) -n z", "-n", "z"},
		{"past a process substitution", `<(cat a -n b) -n z`, "-n", "z"},
		{"past an apostrophe in a quoted parameter", `"${NOTE:-it's}" -n z`, "-n", "z"},
		{"past a parameter with a flag of its own", `${(qq)name} -n z`, "-n", "z"},
		{"past a redirect", `2>&1 >log -n z`, "-n", "z"},
		{"glued to a separator", `-n z; echo`, "-n", "z"},
		{"glued to a closing parenthesis", `-n 'z')`, "-n", "'z'"},
		{"in the next command alone", `--model opus; tail -n 5`, "-n", ""},
		{"on the next line alone", "--model opus\ntail -n 5", "-n", ""},
		{"in a comment alone", `--model opus # -n 5`, "-n", ""},
		{"joined by an equals sign", `--model opus --settings='{"a":1}'`, "--settings", `'{"a":1}'`},
		{"no value", "--model opus -n", "-n", ""},
		{"a value that never closes", `-n 'a name`, "-n", "unclosed"},
	} {
		start, end := flagValueAt(c.command, 0, c.flag)
		got := ""
		if start >= 0 && end < 0 {
			got = "unclosed"
		} else if start >= 0 {
			got = c.command[start:end]
		}
		if got != c.want {
			t.Errorf("%s: read %q, want %q", c.name, got, c.want)
		}
	}
}

// the name is the one check that must hold: a command x can't read to its -n is refused, never passed with the name unread
func TestASummonsNameNeverPassesUnread(t *testing.T) {
	t.Parallel()
	const good = "unknown"
	for command, isTaken := range map[string]bool{
		`claude -n unknown P`: true, `claude --name unknown P`: true, `claude "-n" unknown P`: true, `claude -n $'unknown' P`: true, "claude -n 'un'\\\nknown P": true,
		"# start claude for the lane\nclaude -n unknown P":                                     true,
		"cat <<'EOF' > /tmp/b.md && claude -n unknown P\nit's\nEOF":                            true,
		"cat <<'A' <<B\nit's claude -n b\nA\nit's\nB\nclaude -n unknown P":                     true,
		`(( 1<<2 )); claude -n unknown P`:                                                      true,
		"claude --append-system-prompt \"$(cat <<'A' <<'B'\nit's\nA\nb's\nB\n)\" -n unknown P": true,
		`claude --append-system-prompt "${NOTE:-"a -n b"}" -n unknown P`:                       true,
		`claude --session-id 4453dea7-e13c-4b2c-9820-4cd22a06a89a -n unknown P`:                true, `claude --session-id 4453dea7 -n unknown P`: false, `claude --session-id "$SID" -n unknown P`: false,
		`claude P`: false, `claude "-n" WRONG P`: false, `claude \-n WRONG P`: false, `claude -n unknown -n WRONG P`: false, `claude -n unknown P --name WRONG`: false,
		`claude --add-dir ../*(N) -n WRONG P`: false, `claude --settings =(echo '{}') -n WRONG P`: false, "claude 2> \\\n log -n WRONG P": false,
		"claude --append-system-prompt \"$(cat a;# it's\n)\" -n WRONG P":                false,
		"claude --append-system-prompt \"$(cat <<'EOF')\nx\nEOF\n\" -n WRONG P":         false,
		`claude --append-system-prompt "$(case x in x) echo "it's";; esac)" -n WRONG P`: false,
		"claude --append-system-prompt \"$(cat <<E\\OF\nit's\nEOF\n)\" -n WRONG P":      false,
		"claude --append-system-prompt \"${A:-\"a -n 'unknown' \"}\" -n WRONG P":        false,
		"# start claude for the lane\nclaude -n WRONG P":                                false,
		"claude -n 'unknown'\\\nWRONG P":                                                false, "claude --model opus\\\n-n unknown": false,
	} {
		got, _, err := summonArgv(command, thread{Display: good})
		if (err == nil) != isTaken || isTaken && strings.Contains(got, "start claude --session-id") {
			t.Errorf("%q: taken %v, want %v: %s %v", command, err == nil, isTaken, got, err)
		}
	}
}

func TestUnquotedReadsAWordAsTheProgramGetsIt(t *testing.T) {
	t.Parallel()
	for word, want := range map[string]string{
		`'{"a":1}'`: `{"a":1}`, `"{\"a\":1}"`: `{"a":1}`, `'{"a":"it'\''s"}'`: `{"a":"it's"}`, `'a\b'`: `a\b`, `"a\b"`: `a\b`, `a\ b`: "a b", `plain`: "plain", `$'it\'s \\ \n'`: `it's \ \n`, `$'open`: "open", ``: "", `'open`: "open",
	} {
		if got := unquoted(word); got != want {
			t.Errorf("%s reads as %q, want %q", word, got, want)
		}
	}
}

// FRM-785 B9: « -n » in the json was read as the name, so the summon was refused with a cut command as its next
func TestBriefSummonReadsTheNamePastASettingsJsonThatHoldsTheFlag(t *testing.T) {
	t.Parallel()
	w := newSummonWorld(t)
	command := strings.Replace(codieArgv(w.repo, w.brief(t, goodBrief, true)), "claude ", `claude --settings '{"statusLine":{"command":"tail -n 5 x"}}' `, 1)

	got := w.summon(t, command, "X_THREADS="+filepath.Join(t.TempDir(), "threads.json"), "X_SESSIONS="+t.TempDir())

	if argv, _ := got.data["argv"].(string); got.code != 0 || !strings.Contains(argv, "tail -n 5 x") || !strings.Contains(argv, `"promptSuggestionEnabled":false`) {
		t.Errorf("exit %d, want the summon planned with both settings:\n%s", got.code, got.stdout)
	}
}
