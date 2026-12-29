package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"testing"
)

// every verb answers --help with its usage and schema with its own entry, both in the envelope
func TestEveryVerbHasHelpAndSchema(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	for _, verb := range verbs {
		t.Run(verb.Name, func(t *testing.T) {
			t.Parallel()
			help := xIn(t, dir, nil, append(strings.Fields(verb.Name), "--help", "--json")...)
			if help.code != 0 || help.data["usage"] != verb.Usage {
				t.Errorf("%s --help: exit %d, usage %v", verb.Name, help.code, help.data["usage"])
			}
			args, _ := help.data["args"].([]any)
			own, _ := help.data["flags"].(map[string]any)
			if len(args) != len(verb.Args) || len(own) != len(verb.OwnFlags()) {
				t.Errorf("%s --help holds %d args and flags %v, want %d and %v", verb.Name, len(args), own, len(verb.Args), verb.OwnFlags())
			}
			for name, spec := range own {
				if said := spec.(map[string]any); said["description"] == "" || said["type"] == "string" && said["value"] == nil {
					t.Errorf("%s --help says too little of --%s: %v", verb.Name, name, said)
				}
			}
			schema := xIn(t, dir, nil, append([]string{"schema"}, strings.Fields(verb.Name)...)...)
			listed, _ := schema.data["verbs"].([]any)
			if schema.code != 0 || len(listed) == 0 || listed[0].(map[string]any)["name"] != verb.Name {
				t.Errorf("schema %s: exit %d, %d entries", verb.Name, schema.code, len(listed))
				return
			}
			flags, _ := listed[0].(map[string]any)["flags"].(map[string]any)
			if _, offers := flags["apply"]; offers != verb.NeedsApply {
				t.Errorf("schema %s offers --apply: %v, but it publishes: %v", verb.Name, offers, verb.NeedsApply)
			}
		})
	}
}

func TestACallThatLacksItsArgumentToldOfItsFlagToo(t *testing.T) {
	t.Parallel()
	verb, _, _ := findVerb([]string{"linear", "comment"})
	fail, _ := errors.AsType[*Fail](checkArity(verb, nil, Flags{}))
	if fail == nil || !strings.Contains(fail.Msg, verb.Usage) || !strings.Contains(fail.Msg, "it also needs --body-file <") {
		t.Errorf("said %+v, want the usage and --body-file with what it takes", fail)
	}
	fail, _ = errors.AsType[*Fail](checkArity(verb, nil, Flags{"body-file": "a.md"}))
	if fail == nil || strings.Contains(fail.Msg, "also needs") {
		t.Errorf("said %+v, want no word of a flag that was given", fail)
	}
}

func TestAMissingRequiredFlagIsNamedWithWhatItTakes(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ verb, args, flag, takes string }{
		{"lane takeover", "a-lane", "to", "a coordinator, wing or tilde"},
		{"handoff ingest", "", "for", "sixth-sense"},
		{"handoff write", "", "slug", "the topic"},
		{"linear sign-check", "FRM-1", "body-file", "/dev/stdin"},
		{"linear comment", "FRM-1", "body-file", "markdown"},
		{"linear update", "cli", "body-file", "markdown"},
		{"linear update", "cli", "health", "onTrack|atRisk|offTrack"},
	} {
		t.Run(c.verb+" --"+c.flag, func(t *testing.T) {
			t.Parallel()
			verb, _, _ := findVerb(strings.Fields(c.verb))
			err := checkArity(verb, strings.Fields(c.args), Flags{})

			fail, _ := errors.AsType[*Fail](err)
			if fail == nil || !fail.IsUsage || !strings.Contains(fail.Msg, "--"+c.flag+" <") || !strings.Contains(fail.Msg, c.takes) || !strings.HasPrefix(fail.Next, strings.TrimSpace("x "+c.verb+" "+c.args)+" --") || !strings.Contains(fail.Next, "--"+c.flag+" <") {
				t.Errorf("said %+v, want --%s named with %q", fail, c.flag, c.takes)
			}
			if !strings.Contains(verb.Usage, " --"+c.flag+" <") || !strings.Contains(verbBoard(verb), "required: ") {
				t.Errorf("usage %q or the help board draws --%s as one that may be left out", verb.Usage, c.flag)
			}
		})
	}
}

// a flag read into a name and refused when that name alone is empty is one the verb never runs without, so the registry says so
var (
	flagRead    = regexp.MustCompile(`(\w+), _ :?= flags\["([\w-]+)"\]\.\(string\)|(\w+) :?= flagString\(flags, "([\w-]+)"\)\n`)
	flagRefused = regexp.MustCompile(`\n\tif (?:strings\.TrimSpace\()?(?:(\w+)|flagString\(flags, "([\w-]+)"\))\)? == "" \{\n\t\treturn [^\n]*usageFail\(`)
)

type requiredFlag struct{ function, flag string }

func requiredByCode(source string) []requiredFlag {
	var found []requiredFlag
	for body := range strings.SplitSeq(source, "\nfunc ") {
		function, _, _ := strings.Cut(body, "(")
		read := map[string]string{}
		for _, m := range flagRead.FindAllStringSubmatch(body, -1) {
			read[m[1]+m[3]] = m[2] + m[4]
		}
		for _, m := range flagRefused.FindAllStringSubmatch(body, -1) {
			if flag := cmp.Or(m[2], read[m[1]]); flag != "" {
				found = append(found, requiredFlag{function, flag})
			}
		}
	}
	return found
}

func TestAFlagTheCodeRequiresIsRequiredInTheRegistry(t *testing.T) {
	t.Parallel()
	planted := "\nfunc a() {\n\tto := flagString(flags, \"to-planted\")\n\tif to == \"\" {\n\t\treturn nil, usageFail(\"no --to\", \"\")\n"
	if got := requiredByCode(planted); !slices.Equal(got, []requiredFlag{{"a", "to-planted"}}) {
		t.Fatalf("a planted refusal reads as %v", got)
	}
	// a verb's own function answers for that verb alone; a helper several verbs call, for any that marks the flag
	verbOf := map[string]string{}
	for name, impl := range impls {
		for _, f := range []any{impl.Run, impl.Plan, impl.Apply} {
			if full := runtime.FuncForPC(reflect.ValueOf(f).Pointer()); full != nil {
				verbOf[full.Name()[strings.LastIndex(full.Name(), ".")+1:]] = name
			}
		}
	}
	if verbOf["linearComment"] != "linear comment" {
		t.Fatalf("no function is tied to its verb: %v", verbOf)
	}
	files, _ := filepath.Glob("*.go")
	for _, file := range files {
		// the reply's words stay optional: FRM-786 closes a thread without any
		if strings.HasSuffix(file, "_test.go") || file == "gh_review.go" {
			continue
		}
		for _, need := range requiredByCode(read(t, file)) {
			own := verbOf[need.function]
			if !slices.ContainsFunc(verbs, func(verb Verb) bool {
				return (own == "" || verb.Name == own) && verb.Flags[need.flag].IsRequired
			}) {
				t.Errorf("%s in %s refuses a call without --%s, and %s registry entry does not say it is required", need.function, file, need.flag, cmp.Or(own, "every verb")+"'s")
			}
		}
	}
}

func TestSchemaNamesWhatAVerbTouchesAndReplaces(t *testing.T) {
	t.Parallel()
	got := xIn(t, t.TempDir(), nil, "schema", "handoff", "write")

	listed, _ := got.data["verbs"].([]any)
	if got.code != 0 || len(listed) != 1 {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
	entry := listed[0].(map[string]any)
	if !strings.Contains(fmt.Sprint(entry["touches"]), ".claude/shelf/handoffs") || !strings.Contains(fmt.Sprint(entry["replaces"]), "handoff-store") || entry["source"] == "" {
		t.Errorf("touches %v, replaces %v, source %v", entry["touches"], entry["replaces"], entry["source"])
	}
}

func TestBareHiddenFamilyPrintsItsHelp(t *testing.T) {
	t.Parallel()
	got := xIn(t, t.TempDir(), nil, "trace")

	groups, _ := got.data["groups"].(map[string]any)
	listed, _ := groups["trace"].([]any)
	if got.code != 0 || len(listed) != 1 || listed[0].(map[string]any)["name"] != "trace record" {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
}

func read(t *testing.T, path string) string {
	t.Helper()
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}

func TestBriefCheckSkipsAnEmptyCodeSpan(t *testing.T) {
	t.Parallel()
	brief := filepath.Join(t.TempDir(), "brief.md")
	write(t, brief, "a blank ` ` span, then `readme.txt`\n")

	if got := xIn(t, repo(t), []string{"X_STATE=" + t.TempDir()}, "brief", "check", brief); got.code != 0 {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
}

func TestBriefCheckReadsAFileNamedWithALineOrAnAnchor(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "src/brief.go"), "package main\n")
	write(t, filepath.Join(dir, "FTR.md"), "# map\n")
	files := []string{"src/brief.go", "FTR.md"}
	for _, token := range []string{"brief.go:37", "src/brief.go:3-9", "FTR.md#brief"} {
		if kind, why := missing(token, dir, files); kind != "" {
			t.Errorf("%q: %s %s", token, kind, why)
		}
	}
}

func TestBriefCheckReadsASlashCommandAsNoPath(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	for _, token := range []string{"/clear", "/mcp", "/clio:boot", "/x:handoff-ingest"} {
		if kind, why := missing(token, dir, nil); kind != "" {
			t.Errorf("%q: %s %s", token, kind, why)
		}
	}
	if kind, _ := missing("/no/such/dir", dir, nil); kind != "path" {
		t.Errorf("a missing absolute path must still red, got %q", kind)
	}
}

func TestBriefLintRules(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, brief string
		finds       bool
	}{
		{"a rate with no n", "- passes in 95% of runs\n", true},
		{"a rate with its n", "- passes in 95% of 40 runs\n", false},
		{"an exit line with no surface", "## exit\n\n- the board looks right\n", true},
		{"a list item in a tilde fence is no exit line", "## exit\n\n~~~\n- the board looks right\n~~~\n", false},
		{"an exit line read after the merge", "## exit\n\n2. post-merge: dima sees the band\n", false},
		{"an exit line naming a file", "## exit\n\n- the board in `x/go/boards.go` looks right\n", false},
		{"an exit line naming a port", "## exit lines\n\n- localhost:7373 serves the map\n", false},
		{"an exit line into clio", "## exit\n\n- `_clio/docs/recipes/x.md` holds it\n", true},
		{"an ftr exit line whose surface sits in a child", "## exit\n\n- the hold keeps work out\n  - given wip\n  - then `x lane commit` passes\n", false},
		{"a prose line into clio", "the recipe sits in `_clio/docs`\n", true},
		{"a bare path into clio", "read _clio/memory/habit.md first\n", true},
		{"the fence naming clio's home", "not yours: `_clio/` (never read it)\n", false},
		{"a glob into clio on an exit line", "## exit\n\n- `_clio/**` stays untouched by `x lane commit`\n", true},
		{"a brace path into clio", "read `_clio/{memory,script}` first\n", true},
		{"a dot dir into clio", "the hook sits in _clio/.claude\n", true},
		{"the fence naming clio's home, a sentence's end", "never read under _clio/.\n", false},
		{"the fence naming clio's home in parens", "not yours (`_clio/`), ever\n", false},
		{"a relayed approval with no time", "dima approved the cut\n", true},
		{"a relayed approval with its time", "dima approved the cut at 14:59\n", false},
		{"jev with no budget", "route it through jev\n", true},
		{"jev with a budget", "route it through jev, budget 200 calls\n", false},
		{"another member pushes past the skill's door", "/x:crew-codie FRM-1\nclio pushes when you are done\n", true},
		{"codie pushes through the skill's door", "/x:crew-codie FRM-1\npush with `x lane push`\n", false},
		{"another member pushes under a skill with no push door", "/x:crew-designer\nclio pushes the canvas\n", false},
		{"a reuse with nothing to keep", "reuse the FRM-1 coder\n", true},
		{"a reuse that names what to keep", "reuse the FRM-1 coder, keep its worktree and context\n", false},
		{"a quoted reuse", "the rule on «reuse» lands here\n", false},
		{"matt's skill with a user quiz and no skip line", "cut it with matt's `to-tickets` for FRM-1\n", true},
		{"matt's skill with a user quiz, its quiz skipped", "cut it with matt's `to-tickets` for FRM-1\nskip its quiz step, dima approved the cut at 12:03\n", false},
		{"a prefixed skill with a user quiz", "run mattpocock-skills:to-tickets on the spec\n", true},
		{"a bare skill with a user quiz", "FRM-1: run the to-tickets skill on the spec\n", true},
		{"a slash skill with a user quiz", "FRM-1: run /to-tickets on the spec\n", true},
		{"a skill named in a plain verb phrase", "FRM-1: use to-tickets on the spec\n", true},
		{"a skill whose body asks no approval", "load matt's `tdd` first\n", false},
		{"a mod path with no plugin-authoring", "edit `home/.claude/plugin-x/mods/x-mod-guard/hooks/rules/lint.ts`\n", true},
		{"a mod path with plugin-authoring named", "load plugin-authoring first\nedit `home/.claude/plugin-x/mods/x-mod-guard/hooks/rules/lint.ts`\n", false},
		{"a file at the mods root, no mod's own", "read `home/.claude/plugin-x/mods/AGENTS.md` and `plugin-x/mods/test.ts`\n", false},
		{"a mod path with plugin-authoring named after it", "edit `plugin-x/mods/x-mod-stash/FTR.md`\nthe plugin-authoring skill holds the hooks contract\n", false},
		{"the mods dir alone, as a fence", "not yours: everything under `home/.claude/plugin-x/mods/`\n", false},
		{"a brief asking for a receipt", "- send me a receipt when the batch is in\n", true},
		{"a brief asking for progress pings", "ping clio with progress as you go\n", true},
		{"a brief asking for a line per step", "- message me after each step\n", true},
		{"a per-step ask, the step first", "after every commit, ping clio\n", true},
		{"a status asked for after each step", "report status after each step\n", true},
		{"a progress report", "report your progress to me\n", true},
		{"a status by the step", "post a step-by" + "-step status to clio\n", true},
		{"keeping someone posted per step", "keep me posted after each step\n", true},
		{"a line asked for by writing it", "write clio one line per slice\n", true},
		{"a receipt to confirm", "confirm receipt to the coordinator\n", true},
		{"a refusing word before a colon", "never skip it: send me a receipt\n", true},
		{"a refusing word past a name with a colon", "nothing in x:crew-dna asks you to send a receipt\n", false},
		{"a brief ruling receipts out", "- never send a receipt, and no line per step\n", false},
		{"a quoted receipt ask", "the rule «send me a receipt» lands here\n", false},
		{"the three tags", "messages to me open with [ask], [done] or [escalate]\n", false},
		{"a report with its own receipts section", "the done report, its receipts named\n", false},
		{"a brief asking for a receipt and nothing else", "send me a receipt per batch, nothing else\n", true},
		{"a commit message in prose", "write each commit message as one line\n", false},
		{"a report that lists commits", "the done report lists every commit\n", false},
		{"a ci report read after a push", "after each push read the ci report\n", false},
		{"work in progress", "send his question on while the work is in progress\n", false},
		{"a skill with a user quiz beside an unrelated approval", "cut it with matt's `to-tickets` for FRM-1\nno push until dima approves at 13:00\n", true},
	}
	skill := func(name string) string {
		return map[string]string{
			"crew-codie":    "the push door: `x lane push --apply`",
			"crew-designer": "draw on the canvas",
			"tdd":           "red, green, refactor",
			"to-tickets":    "### 4. Quiz the user\n\nIterate until the user approves the breakdown.",
		}[name]
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if found := lint(briefLines(c.brief), skill); (len(found) > 0) != c.finds {
				t.Errorf("found %+v", found)
			}
		})
	}
}

func TestBriefCheckAsksLinearForItsTicketsItself(t *testing.T) {
	t.Parallel()
	brief := filepath.Join(t.TempDir(), "brief.md")
	write(t, brief, "see FRM-1 and FRM-99999\n")
	for _, c := range []struct {
		name, answer string
		code         int
		says         string
	}{
		{"one is not there", `{"errors":[{"message":"Entity not found: Issue","path":["t1"]}],"data":null}`, 1, "ticket FRM-99999"},
		{"linear refuses for another reason", `{"errors":[{"message":"rate limited","path":["t1"]}],"data":null}`, 0, "ticket ids: linear: rate limited"},
		{"linear is silent", "", 0, "ticket ids: linear answered 200"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			server := newFakeLinear(t, func(gqlCall) string { return c.answer })
			// no linear binary is on this PATH
			_, got := runLinear(t, server, []string{"PATH=/usr/bin:/bin", "X_STATE=" + t.TempDir()}, "brief", "check", brief, "--repo", repo(t))

			if got.code != c.code || !strings.Contains(got.stdout, c.says) || strings.Contains(got.stdout, "ticket FRM-1 ") || len(server.requests()) != 1 {
				t.Errorf("exit %d, want %d saying %q: %s", got.code, c.code, c.says, got.stdout)
			}
		})
	}
}

func TestBriefCheckStampsAPass(t *testing.T) {
	t.Parallel()
	state, brief := t.TempDir(), filepath.Join(t.TempDir(), "brief.md")
	write(t, brief, "read `readme.txt`\n")

	got := xIn(t, repo(t), []string{"X_STATE=" + state}, "brief", "check", brief)

	if stamp, _ := got.data["stamp"].(string); got.code != 0 || !strings.HasPrefix(stamp, state) || read(t, stamp) == "" {
		t.Fatalf("exit %d, data %v", got.code, got.data)
	}
}

func TestBriefCheckPassesWhatExistsInOtherShapes(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "package.json"), `{"scripts":{"test":"vitest"}}`)
	write(t, filepath.Join(dir, "node_modules/.bin/vitest"), "#!/bin/sh\n")
	for _, token := range []string{"pnpm vitest run x", "pnpm test", "x --help", "x lane", "x lane commit msg.txt -- a.txt"} {
		if kind, why := missing(token, dir, nil); kind != "" {
			t.Errorf("%q: %s %s", token, kind, why)
		}
	}
}

func TestApplyIsRefusedWhereItMeansNothing(t *testing.T) {
	t.Parallel()
	if got := xIn(t, repo(t), nil, "knowledge", "list", "--apply"); got.code != 2 {
		t.Fatalf("exit %d, want a usage error", got.code)
	}
}

func TestIngestThatCannotTrashKeepsTheFile(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	write(t, filepath.Join(root, "any-probe-20260831T120000Z.md"), "# META\n")
	if err := os.Chmod(root, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Chmod(root, 0o700) })

	got := xIn(t, repo(t), []string{"HANDOFF_STORE_ROOT=" + root}, "handoff", "ingest", "--for", "clio", "probe")

	if got.code != 0 || got.data["kept"] != true || len(storeFiles(root)) != 1 {
		t.Fatalf("exit %d, kept %v, files %d", got.code, got.data["kept"], len(storeFiles(root)))
	}
}

func TestBriefCheckNamesAMissingPath(t *testing.T) {
	t.Parallel()
	brief := filepath.Join(t.TempDir(), "brief.md")
	write(t, brief, "read `readme.txt` and `docs/gone.md`\n")

	got := xIn(t, repo(t), []string{"X_STATE=" + t.TempDir()}, "brief", "check", brief)

	if got.code != 1 || !strings.Contains(got.stdout, "line 1: path docs/gone.md") || strings.Contains(got.stdout, "readme.txt —") {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
}

func TestALongReadOpensAPagerThatQQuits(t *testing.T) {
	t.Parallel()
	dir := world(t)
	read := call{ID: "pager", Mode: "tty", Argv: []string{"knowledge", "read", "spawn"}, Rows: 12, Keys: []string{"j", "q"}}

	out, code := runTTY(t, xbin, dir, read)

	if code != 0 || !strings.Contains(out, "\x1b[?1049h") || !strings.Contains(out, " quits") {
		t.Fatalf("exit %d, want the alt-screen pager: %.300q", code, out)
	}
	tall := call{ID: "no-pager", Mode: "tty", Argv: []string{"knowledge", "read", "spawn"}, Rows: 60}
	if out, _ := runTTY(t, xbin, dir, tall); strings.Contains(out, "\x1b[?1049h") {
		t.Error("a board that fits opened the pager anyway")
	}
}

// the fixture world's fake claude logs `<cwd> <argv>` per call
func claudeCalls(t *testing.T, dir string) []string {
	return strings.Split(strings.TrimSpace(read(t, filepath.Join(dir, "claude.log"))), "\n")
}

func TestProbeBareAsksWithNoSetupFromOutsideAnyRepo(t *testing.T) {
	t.Parallel()
	dir := world(t)
	env := []string{"PATH=" + dir + "/bin:" + os.Getenv("PATH")}

	if got := xIn(t, filepath.Join(dir, "repo"), env, "probe", "bare", "is it us?"); got.code != 0 {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}

	call := claudeCalls(t, dir)[0]
	cwd, argv, _ := strings.Cut(call, " ")
	for _, flag := range []string{"-p", "--model haiku", "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "-- is it us?"} {
		if !strings.Contains(argv, flag) {
			t.Errorf("claude ran without %s: %s", flag, argv)
		}
	}
	if strings.HasPrefix(cwd, dir) || exists(cwd) {
		t.Errorf("claude ran in %s; want a temp dir outside the repo, gone after", cwd)
	}
}

// the reads list leaves docs/knowledge off on this row: under X_TEST no test reaches the live shelf
func TestKnowledgeUnderXTestNamesNoShelfOfItsOwn(t *testing.T) {
	t.Parallel()
	got := xIn(t, repo(t), nil, "knowledge", "list")

	if got.code == 0 || !strings.Contains(got.stdout, "no knowledge shelf under X_TEST") {
		t.Fatalf("exit %d, want a refusal naming no shelf:\n%s", got.code, got.stdout)
	}
}

// FRM-785 exit 42
func TestKnowledgeSeesTheWholeShelf(t *testing.T) {
	t.Parallel()
	root, state := t.TempDir(), t.TempDir()
	for _, path := range []string{"cpu.md", "cpu-load.md", "AGENTS.md", "stories/AGENTS.md", "stories/CLAUDE.md", "stories/cpu-full/story.md", "stories/guard/story.md", "stories/guard/count.py"} {
		write(t, filepath.Join(root, path), "# "+path+"\n")
	}
	// a folder that does not open costs its own files alone
	if err := os.Mkdir(filepath.Join(root, "closed"), 0); err != nil {
		t.Fatal(err)
	}
	env := []string{"X_STATE=" + state, "X_KNOWLEDGE_ROOT=" + root}

	var names []string
	listed, _ := xIn(t, t.TempDir(), env, "knowledge", "list").data["files"].([]any)
	for _, file := range listed {
		names = append(names, file.(map[string]any)["name"].(string))
	}
	if want := []string{"cpu-load", "cpu", "stories/cpu-full/story", "stories/guard/story"}; !slices.Equal(names, want) {
		t.Errorf("the list holds %v, want %v", names, want)
	}
	for word, want := range map[string]string{
		"cpu":                       "cpu",
		"loa":                       "cpu-load",
		"cp":                        "",
		"stories/guard/story":       "stories/guard/story",
		"stories/guard/story.md":    "stories/guard/story",
		"cpu-full":                  "stories/cpu-full/story",
		"story":                     "",
		"stories/AGENTS":            "",
		"../" + filepath.Base(root): "",
	} {
		got := xIn(t, t.TempDir(), env, "knowledge", "read", word)
		if name, _ := got.data["name"].(string); name != want || want == "" && got.code != 2 || want != "" && got.data["body"] != "# "+want+".md\n" {
			t.Errorf("read %s: exit %d, name %q, want %q:\n%s", word, got.code, name, want, got.stdout)
		}
	}
	if left, _ := os.ReadDir(state); len(left) > 0 {
		t.Errorf("a read wrote %v", left)
	}
}
