package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	polishBin    = "node_modules/.bin/oxc-polish"
	polishConfig = "oxfmt.config.ts"
)

var modDir = regexp.MustCompile(`^home/\.claude/plugin-x/mods/[^/]+/`)

// the commit hook only reports (lefthook must never rewrite files it holds aside), so the
// format runs here, before staging, on the named paths alone; a failure is left for the hook to name
func format(tree string, paths []string) string {
	if len(paths) == 0 || !exists(filepath.Join(tree, polishConfig)) || !exists(filepath.Join(tree, polishBin)) {
		return "no oxc-polish here, skipped"
	}
	// `bun x --bun` reaches the oxfmt it starts, whose shebang names node; the bin run by its path does not
	_, _ = run(tree, nil, "", "bun", append([]string{"x", "--bun", "--no-install", "oxc-polish"}, paths...)...)
	return "oxc-polish on " + plural(len(paths), "path")
}

// a mod a named path sits in must pass the engine's own validator, checked before anything is staged:
// a mod round chained `validate && commit` by hand and still committed past a red (FRM-307)
func validateMods(tree string, paths []string) (string, error) {
	seen := map[string]bool{}
	for _, path := range paths {
		abs, _ := filepath.Abs(path)
		rel, _ := filepath.Rel(tree, abs)
		dir := strings.TrimSuffix(modDir.FindString(filepath.ToSlash(rel)), "/")
		if dir == "" || seen[dir] || !exists(filepath.Join(tree, dir, ".claude-plugin/plugin.json")) {
			continue
		}
		seen[dir] = true
		if checked, _ := run(tree, nil, "", "claude", "plugin", "validate", dir); !checked.ok {
			return "", &Fail{Refused: true, Msg: "claude plugin validate refused " + dir + " — its output is above; nothing was staged",
				Next: "claude plugin validate " + dir, Log: nonBlank(checked.log)}
		}
	}
	if len(seen) == 0 {
		return "no mod among the paths", nil
	}
	return plural(len(seen), "mod") + " valid", nil
}

type ciJob struct {
	dir  string
	env  []string
	argv []string
	// runs around argv, never named in what the caller reads
	wrap []string
}

// a direct commit on main reaches ci only after the push, so the jobs ci.yml runs for the
// touched paths run here first: main went red twice on 10-07 from commits ci never saw
func runCI(tree string, paths, indexEnv []string) (string, error) {
	// a folder or a glob owes the suites of the files it takes; a path is read as named too
	changed, err := gitBytes(tree, append([]string{"diff", "--cached", "--name-only", "--no-renames", "-z", "--"}, gitSpecs(tree, paths...)...)...)
	if err != nil {
		return "", &Fail{Msg: "git could not list the staged files, so the suites they owe are not known: " + err.Error(), Next: "git status"}
	}
	taken := strings.FieldsFunc(string(changed), func(r rune) bool { return r == 0 })
	jobs := ciJobs(tree, append(taken, paths...))
	if len(jobs) == 0 {
		return "no suite at commit for these paths; a go module a piece task reads runs at the piece's end", nil
	}
	// the jobs read HEAD plus the paths, never the live tree: a peer's half edit in the shared checkout redded
	// another session's commit on main (starry, 30 Nov, FRM-572); a repo with no index copy runs them in place
	indexRun := filepath.Join(tree, gateCopyRun)
	if indexEnv == nil && exists(indexRun) {
		env, done, err := pathsIndex(tree, paths)
		if err != nil {
			return "", err
		}
		defer done()
		indexEnv = env
	}
	var ran []string
	for _, job := range jobs {
		command := strings.Join(job.argv, " ")
		if job.dir != tree {
			command = "(" + home(job.dir) + ") " + command
		}
		argv := append(slices.Clone(job.wrap), job.argv...)
		env := job.env
		if indexEnv != nil {
			rel, _ := filepath.Rel(tree, job.dir)
			argv = append([]string{indexRun, "sh", "-c", `cd "$1" && shift && exec "$@"`, "sh", rel}, argv...)
			env = append(slices.Clone(job.env), indexEnv...)
		}
		// two go suites at once fill this mac; a typecheck is light
		if job.argv[0] == "go" {
			argv = inGateTurn(argv)
		}
		if done, _ := run(job.dir, env, "", argv[0], argv[1:]...); !done.ok {
			lines := nonBlank(done.log)
			if strings.Contains(done.log, gateQueueLate) {
				return "", &Fail{Msg: command + " waited for the gate turn past its deadline, nothing ran and nothing was committed; the holder is named above",
					Next: "the same x lane commit, once the holder is done", Log: lines[max(0, len(lines)-3):]}
			}
			return "", &Fail{Refused: true, Msg: command + " is red — its output is above; nothing was committed",
				Next: command, Log: lines[max(0, len(lines)-40):]}
		}
		ran = append(ran, command)
	}
	return strings.Join(ran, ", ") + " green", nil
}

func ciJobs(tree string, paths []string) []ciJob {
	var jobs []ciJob
	seen := map[string]bool{}
	pushed := pieceTaskDirs(tree)
	ts := false
	for _, path := range paths {
		switch filepath.Ext(path) {
		case ".ts", ".tsx":
			ts = true
		}
		if module := goModule(tree, filepath.Dir(filepath.Join(tree, path))); module != "" && !seen[module] {
			seen[module] = true
			if rel, err := filepath.Rel(tree, module); err == nil && pushed[filepath.ToSlash(rel)] {
				continue
			}
			// the same isolation `bun run x-go:test` runs under: no global gitconfig reaches a fixture repo
			jobs = append(jobs, ciJob{module, []string{"GIT_CONFIG_GLOBAL=/dev/null"}, []string{"go", "test", "./..."}, cpuBudgetLog(tree, module)})
		}
	}
	if ts {
		scripts := packageScripts(tree)
		hooked := preCommitRuns(tree)
		for _, script := range []string{"typecheck", "test"} {
			if scripts[script] != "" && !hooked[script] {
				jobs = append(jobs, ciJob{dir: tree, argv: []string{packageManager(), "run", script}})
			}
		}
	}
	return jobs
}

// a repo that keeps a test-cpu-budget logs this run's cost; log only, since a commit never reds on cost
func cpuBudgetLog(tree, module string) []string {
	suite, err := filepath.Rel(tree, module)
	budget := filepath.Join(tree, "script/test-cpu-budget.sh")
	if err != nil || !exists(budget) {
		return nil
	}
	return []string{budget, "--log-only", strings.ReplaceAll(suite, "/", "-")}
}

var (
	memoryFile   = regexp.MustCompile(`(^|/)(rules|rules-lazy|skills|memory)/.*\.md$|(^|/)(SKILL|AGENTS|CLAUDE)\.md$`)
	quotesShown  = regexp.MustCompile(`(?m)^quotes: shown\s*$`)
	quoteSummary = regexp.MustCompile(`(?m)^(\d+) quote\(s\) gone`)
	// one gone quote as quote-diff prints it: `<file>: «<quote>»`
	goneQuote = regexp.MustCompile(`(?m)^(\S[^\n]*?): («[^\n]*»)$`)
)

// hisQuotes keeps the gone quotes that can be dima's: one inside a code span of HEAD's line is a pattern or a command, and on a branch a
// quote main never held was written on that branch; on main itself unpushed work stays his. the count is quote-diff's own when its lines do
// not all read, so a format change fails closed; with no origin/main to compare, a quote outside a code span stays his
func hisQuotes(out string, count int) (lines []string, kept int) {
	gone := goneQuote.FindAllStringSubmatch(out, -1)
	if len(gone) != count {
		return nil, count
	}
	branch, _ := gitIn("", "symbolic-ref", "-q", "--short", "HEAD")
	origin, _ := gitIn("", "rev-parse", "-q", "--verify", "origin/main")
	for _, at := range gone {
		head, _ := gitIn("", "show", "--textconv", "HEAD:"+at[1])
		if head.ok && quoteOnlyInCode(head.out, at[2]) {
			continue
		}
		if branch.out != "main" && origin.ok {
			if base, _ := gitIn("", "show", "--textconv", "origin/main:"+at[1]); !base.ok || !strings.Contains(base.out, at[2]) {
				continue
			}
		}
		lines = append(lines, at[0])
	}
	return lines, len(lines)
}

// every place the quote stands in the text sits between a line's backticks
func quoteOnlyInCode(text, quote string) bool {
	found := false
	for line := range strings.SplitSeq(text, "\n") {
		for from := 0; ; {
			at := strings.Index(line[from:], quote)
			if at < 0 {
				break
			}
			found = true
			if strings.Count(line[:from+at], "`")%2 == 0 {
				return false
			}
			from += at + len(quote)
		}
	}
	return found
}

func quotesStep(r *Run, tree string, call commitCall, paths, dryIndex []string, again string) error {
	return r.Step("quotes", "dima's quoted lines in memory, skill and rules files", func() (string, error) {
		said, err := quotesKept(call.message, call.msgFile, again, paths)
		return said, withHookReds(err, tree, call.message, paths, dryIndex)
	})
}

// a «» line of dima's in a memory file twice went through as «not his» (2026-10-15), so a gone one stops the commit
func quotesKept(message, msgFile, again string, paths []string) (string, error) {
	// the named paths, never only those on disk: a moved file's old path carries the quotes HEAD holds
	staged, err := mustGit("quotes", append([]string{"diff", "--cached", "--name-only", "--"}, gitSpecs("", paths...)...)...)
	if err != nil {
		return "", err
	}
	var files []string
	for path := range strings.Lines(staged) {
		if path = strings.TrimSpace(path); memoryFile.MatchString(path) {
			files = append(files, path)
		}
	}
	if len(files) == 0 {
		return "no memory, skill or rules file", nil
	}
	script := filepath.Join(sourceDir(), "../../_clio/script/quote-diff.py")
	if !exists(script) {
		return "not checked: no " + home(script), nil
	}
	// the summary line, never the exit: a new file exits 2 («not checked») and loses no quote
	checked, _ := run("", nil, "", "python3", append([]string{script, "HEAD"}, files...)...)
	summary := quoteSummary.FindStringSubmatch(checked.out)
	switch {
	case summary == nil:
		return "", &Fail{Msg: "quote-diff printed no summary — its output is above", Next: "python3 " + home(script) + " HEAD <files>", Log: nonBlank(checked.log)}
	case summary[1] == "0":
		return plural(len(files), "file") + ", every quote kept", nil
	}
	count, _ := strconv.Atoi(summary[1])
	his, kept := hisQuotes(checked.out, count)
	if kept == 0 {
		return plural(len(files), "file") + ", " + plural(count, "gone quote") + " none of his (a code span, or written on this branch)", nil
	}
	if his != nil {
		checked.out = strings.Join(his, "\n")
	}
	if raw, _ := os.ReadFile(message); quotesShown.Match(raw) {
		return "quotes: shown — " + summary[1] + " gone quotes passed", nil
	}
	return "", &Fail{Refused: true, Msg: "a quote of dima's changed or went; show him each line, then add a line holding only quotes: shown to the message file:\n" + checked.out,
		Next: "printf '\\nquotes: shown\\n' >> " + quote(msgFile) + " && " + again}
}

// a bun, pnpm or turbo typecheck/test call on a run line, frame's `test:commit` its test; a comment or a `mods:test` never matches
var lefthookCall = regexp.MustCompile(`(?m)^\s*\S*lefthook\s+run\s+"?pre-commit"?`)

var hookJob = regexp.MustCompile(`(?:^|\s)(bun|bunx|pnpm|turbo)(\s+(?:run|turbo|exec\s+turbo|x\s+turbo))?\s+(typecheck|test)(?::commit)?(?:\s|'|$)`)

// the jobs the repo's own pre-commit runs, only while its hook is installed and calls lefthook
func preCommitRuns(tree string) map[string]bool {
	runs := map[string]bool{}
	// lefthook's own off switch: its hook then exits 0 and runs nothing
	if off := os.Getenv("LEFTHOOK"); off == "0" || off == "false" {
		return runs
	}
	hookPath, err := mustGitIn(tree, "hook", "rev-parse", "--path-format=absolute", "--git-path", "hooks/pre-commit")
	if err != nil {
		return runs
	}
	// git skips a hook without the exec bit, silently
	if info, err := os.Stat(hookPath); err != nil || info.Mode()&0o111 == 0 {
		return runs
	}
	if hook, err := os.ReadFile(hookPath); err != nil || !lefthookCall.Match(hook) {
		return runs
	}
	var config []byte
	for _, name := range []string{"lefthook.yaml", "lefthook.yml"} {
		if config, err = os.ReadFile(filepath.Join(tree, name)); err == nil {
			break
		}
	}
	inPreCommit := false
	for line := range strings.Lines(string(config)) {
		if line != "" && line[0] != ' ' && line[0] != '\t' && line[0] != '#' {
			inPreCommit = strings.HasPrefix(line, "pre-commit:")
			continue
		}
		if !inPreCommit || strings.HasPrefix(strings.TrimSpace(line), "#") {
			continue
		}
		for _, job := range hookJobs(line) {
			runs[job] = true
		}
	}
	return runs
}

// the typecheck and test jobs one lefthook run line calls
func hookJobs(line string) []string {
	var jobs []string
	for _, match := range hookJob.FindAllStringSubmatch(line, -1) {
		// a bare `bun test` is bun's own runner, never the repo's test script
		if match[1] == "bun" && match[2] == "" && match[3] == "test" {
			continue
		}
		jobs = append(jobs, match[3])
	}
	return jobs
}

// goModule is the nearest dir at or above dir, inside the tree, that holds a go.mod
func goModule(tree, dir string) string {
	for dir == tree || strings.HasPrefix(dir, tree+string(filepath.Separator)) {
		if exists(filepath.Join(dir, "go.mod")) {
			return dir
		}
		if dir == tree {
			break
		}
		dir = filepath.Dir(dir)
	}
	return ""
}

// the dirs whose whole tree a turbo push task of go tests reads (an input `<dir>/**`, its script `turbo-go.sh`): their go suite runs at
// the piece's end, or replays its green there, so the commit leaves it (FRM-780); no turbo.json, or one that fails to read, leaves every suite here
func pieceTaskDirs(tree string) map[string]bool {
	var turbo struct {
		Tasks map[string]struct {
			Inputs []string `json:"inputs"`
		} `json:"tasks"`
	}
	dirs := map[string]bool{}
	raw, err := os.ReadFile(filepath.Join(tree, "turbo.json"))
	if err != nil || json.Unmarshal(raw, &turbo) != nil {
		return dirs
	}
	scripts := packageScripts(tree)
	for id, task := range turbo.Tasks {
		if !strings.Contains(scripts[strings.TrimPrefix(id, "//#")], "turbo-go.sh") {
			continue
		}
		for _, input := range task.Inputs {
			if dir, ok := strings.CutSuffix(input, "/**"); ok && !strings.ContainsAny(dir, "*?{[!") {
				dirs[dir] = true
			}
		}
	}
	return dirs
}

func packageScripts(tree string) map[string]string {
	var manifest struct {
		Scripts map[string]string `json:"scripts"`
	}
	raw, _ := os.ReadFile(filepath.Join(tree, "package.json"))
	_ = json.Unmarshal(raw, &manifest)
	return manifest.Scripts
}

// the copy the commit reads in the message's place, when it stamps ftr: none; the caller removes it
func ftrMessage(r *Run, tree, message string, paths []string) (copied string, err error) {
	err = r.Step("ftr", "an app's code staged without its FTR.md", func() (said string, err error) {
		copied, said, err = ftrStamped(tree, message, paths)
		return said, err
	})
	return copied, err
}

func ftrStamped(tree, message string, paths []string) (copied, said string, err error) {
	raw, err := os.ReadFile(message)
	if err != nil {
		return "", "", err
	}
	missing := ftrMissing(tree, paths)
	if len(missing) == 0 || ftrNone.Match(raw) {
		return "", "nothing to add", nil
	}
	// the caller's file stays as written; the commit reads a copy beside the index
	gitDir, err := mustGitIn(tree, "rev-parse", "rev-parse", "--path-format=absolute", "--git-dir")
	if err != nil {
		return "", "", err
	}
	copied = filepath.Join(gitDir, fmt.Sprintf("x-msg-%d", os.Getpid()))
	if err := os.WriteFile(copied, []byte(withFtrNone(string(raw))), 0o600); err != nil {
		return "", "", err
	}
	return copied, "ftr: none added, " + strings.Join(missing, ", ") + " unchanged", nil
}
