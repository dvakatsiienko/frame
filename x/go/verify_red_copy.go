package main

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"syscall"
	"unicode"
)

// any other runner reads a copy of the repo: apfs clones of its files, each node_modules a real dir of links to the real
// entries, its shims and plain files the copy's own, so a cache a runner writes and a shim an install relinks land in the copy.
// the git-crypt set stays out: plain text never leaves the tree
type copyHarness struct {
	root, copy, file, cwd string
	// the dir of package manager shims put first on the command's PATH; empty for a runner x picked
	guard   string
	command []string
	// the clean run's type errors: a mutant is broken only by one it adds, so a repo already red on tsc still proves
	typeErrors []string
	typed      bool
	// the tsconfig whose program holds the file, found on the clean file; unchecked says why none does
	project, unchecked string
}

// each package manager's subcommands that only run a command or a script; bunx is `bun x`, a run as its own name
var managerRuns = map[string]map[string]bool{
	"bun":  {"run": true, "x": true},
	"pnpm": {"exec": true, "run": true, "run-script": true, "test": true, "t": true, "tst": true},
}

// the tools that install a package, each of which may write a store
var packageManagers = map[string]bool{"pnpm": true, "pnpx": true, "npm": true, "npx": true, "yarn": true, "corepack": true, "bun": true, "bunx": true}

// whether a command may write the store. what passes is a leading bun or pnpm with a plain run as its first word, since a list of
// pnpm's writes leaked one per read (`pnpm m install`, `pnpm with <version> install`, a flag's value that reads as a
// subcommand); past it no word, and no word of a shell line, may name a package manager (`env X=1 pnpm i`, `npx pnpm i`)
func mayWriteStore(command []string) bool {
	head := strings.ToLower(filepath.Base(command[0]))
	// bun's --bun only picks the runtime the bin starts on
	if head == "bun" && len(command) > 1 && command[1] == "--bun" {
		command = slices.Concat(command[:1], command[2:])
	}
	words := command
	if runs, ok := managerRuns[head]; ok {
		if len(command) < 2 || !runs[command[1]] {
			return true
		}
		words = command[2:]
	} else if head == "bunx" {
		words = command[1:]
	}
	for _, arg := range words {
		// a shell glues a word to an operator or a quote (`true;pnpm i`, `"pnpm"`), so a word ends at any of them
		for word := range strings.FieldsFuncSeq(arg, isShellBreak) {
			if packageManagers[strings.ToLower(filepath.Base(word))] {
				return true
			}
		}
	}
	return false
}

// a word a path or a package name may hold; anything else ends one
func isShellBreak(r rune) bool {
	return !unicode.IsLetter(r) && !unicode.IsDigit(r) && !strings.ContainsRune("/._-@+", r)
}

// runDir is where the command starts in the copy; empty, the cwd's twin. guarded puts the package manager shims first on
// its PATH: a command the caller wrote is guarded, a runner x picks for a test file is not
func newCopyHarness(file string, command []string, runDir string, guarded bool) (redHarness, error) {
	if mayWriteStore(command) {
		return nil, usageFail("«"+strings.Join(command, " ")+"» may write the store under node_modules, which the copy shares with the real tree: only a leading bun run, bun x or bunx (pnpm exec, run or test) may name a package manager",
			"run the test itself: x verify red <file> <anchor> <replacement> -- bun x <runner> <test>")
	}
	root, err := mustGitIn(filepath.Dir(file), "rev-parse", "rev-parse", "--show-toplevel")
	if err != nil {
		return nil, err
	}
	root, _ = filepath.EvalSymlinks(root)
	file, _ = filepath.EvalSymlinks(file)
	cwd := runDir
	if cwd == "" {
		cwd, _ = os.Getwd()
	}
	cwd, _ = filepath.EvalSymlinks(cwd)
	switch {
	case !inside(root, cwd):
		return nil, usageFail("the cwd "+cwd+" is outside the repo "+root+", so the command would read the real tree", "cd "+root+" and run it again")
	case !inside(root, file):
		return nil, usageFail(file+" resolves outside the repo "+root+", so its mutant would land on the real file", "name the file the link points at, from its own repo")
	}
	scratch, err := os.MkdirTemp("", "x-verify-copy-")
	if err != nil {
		return nil, err
	}
	h := &copyHarness{root: root, copy: filepath.Join(scratch, filepath.Base(root)), file: file, cwd: cwd, command: command}
	err = copyRepo(root, h.copy)
	if err == nil {
		err = seedGit(root, h.copy)
	}
	if guarded && err == nil {
		h.guard = filepath.Join(scratch, "guard")
		err = writeGuard(h.guard)
	}
	if err != nil {
		h.close()
		return nil, err
	}
	return h, nil
}

// the line a guard shim prints when it refuses
const guardRefused = "x verify red refused: "

// a shim per package manager, first on the command's PATH, so one a script calls is refused as it runs; bun's and pnpm's own
// plain runs, and bunx, pass on to the real one. a package manager called by its absolute path, by "$npm_execpath", or after a PATH= reset
// in a shell line is never seen
func writeGuard(dir string) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	refuse := `echo "` + guardRefused + `«$(basename "$0") $*» may write the store under node_modules, which the copy shares with the real tree" >&2; exit 97` + "\n"
	for name := range packageManagers {
		body := "#!/bin/sh\n" + refuse
		real, err := exec.LookPath(name)
		switch {
		case err != nil:
		case name == "bunx":
			body = "#!/bin/sh\nexec " + quote(real) + " \"$@\"\n"
		case managerRuns[name] != nil:
			runs := strings.Join(slices.Sorted(maps.Keys(managerRuns[name])), "|")
			// bun's --bun before the run word picks the runtime, nothing more
			word := `"${1-}"`
			if name == "bun" {
				word = `"$( [ "${1-}" = --bun ] && echo "${2-}" || echo "${1-}" )"`
			}
			body = "#!/bin/sh\ncase " + word + " in " + runs + ") exec " + quote(real) + " \"$@\" ;; esac\n" + refuse
		}
		if err := writeFile(filepath.Join(dir, name), []byte(body), 0o755); err != nil {
			return err
		}
	}
	return nil
}

// writeFile is os.WriteFile with no fork in flight: on linux a child forked by another goroutine holds this file's write
// descriptor until its exec, and running the written script then fails «text file busy» (golang/go#22315; the CI-only reds of
// 20 Nov, TestShimTurnsTheCollectorOffUnlessTheCallerSetOne and TestShimFiveShellsAtOnceStartOneBuild, and the guard shim's
// of 1 Dec). A fork takes syscall.ForkLock for reading, so the write holds it for writing; every test write goes through it too
func writeFile(path string, body []byte, mode os.FileMode) error {
	syscall.ForkLock.Lock()
	defer syscall.ForkLock.Unlock()
	return os.WriteFile(path, body, mode)
}

func (h *copyHarness) close() { _ = os.RemoveAll(filepath.Dir(h.copy)) }

func (h *copyHarness) inCopy(path string) string {
	if inside(h.root, path) {
		rel, _ := filepath.Rel(h.root, path)
		return filepath.Join(h.copy, rel)
	}
	return path
}

// a path under root, never one that only opens with `..` in its name
func inside(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, "../")
}

func (h *copyHarness) run(content []byte) (redRun, error) {
	// the baseline is the real file's errors, read first, so a resumed round's first mutant never stands in for the clean file
	if !h.typed && typedSource.MatchString(h.file) {
		original, err := os.ReadFile(h.file)
		if err == nil {
			err = os.WriteFile(h.inCopy(h.file), original, 0o644)
		}
		if err != nil {
			return redRun{}, err
		}
		h.typed, h.typeErrors = true, h.typeErrorsNow()
		// the clean run's own content is the baseline just read, so its check is already done
		if bytes.Equal(original, content) {
			return h.runCommand(), nil
		}
	}
	if err := os.WriteFile(h.inCopy(h.file), content, 0o644); err != nil {
		return redRun{}, err
	}
	if added := h.newTypeErrors(); added != "" {
		return redRun{broken: swapUncompiled + added}, nil
	}
	return h.runCommand(), nil
}

// the command on the copy as it holds the file now
func (h *copyHarness) runCommand() redRun {
	command := make([]string, len(h.command))
	for i, arg := range h.command {
		command[i] = arg
		// a path as its own arg or as a flag's value, `--root=/repo/x`, both read the copy
		if flag, value, isFlag := strings.Cut(arg, "="); isFlag && strings.HasPrefix(flag, "-") && filepath.IsAbs(value) {
			command[i] = flag + "=" + h.inCopy(value)
		} else if filepath.IsAbs(arg) {
			command[i] = h.inCopy(arg)
		}
	}
	dir := h.inCopy(h.cwd)
	// the copy's own bin, never npx: a copy missing its node_modules would fetch a runner from the registry
	if bin := nearestBin(dir, command[0]); bin != "" && !strings.Contains(command[0], "/") {
		command[0] = bin
	}
	c := exec.Command(command[0], command[1:]...)
	c.Dir = dir
	// pnpm installs before a run or an exec on a tree it reads as out of date, as it always reads frame's, and that install
	// would relink the store's own shims, which the copy shares. pnpm takes the setting in either case and the upper one
	// wins, so the caller's own spelling goes first; never CI=1, which reaches vitest and refuses a new snapshot
	const noInstall = "pnpm_config_verify_deps_before_run"
	// a hook's GIT_DIR or GIT_INDEX_FILE would point git in the copy back at the real repo
	c.Env = append(slices.DeleteFunc(os.Environ(), func(pair string) bool {
		key, _, _ := strings.Cut(pair, "=")
		return strings.EqualFold(key, noInstall) || strings.HasPrefix(key, "GIT_")
	}), noInstall+"=false")
	// a script or a shell line can still reach a package manager past the argv check; a runner x picked keeps the real
	// PATH, so a test that calls one on purpose still runs it
	if h.guard != "" {
		c.Env = append(slices.DeleteFunc(c.Env, func(pair string) bool { return strings.HasPrefix(pair, "PATH=") }),
			"PATH="+h.guard+string(os.PathListSeparator)+os.Getenv("PATH"))
	}
	got := runTestCmd(c)
	if _, refused, found := strings.Cut(got.log, guardRefused); found {
		line, _, _ := strings.Cut(refused, "\n")
		return redRun{broken: "the command called a package manager: " + line, log: got.log}
	}
	return redRun{ok: got.ok, log: got.log, note: h.unchecked}
}

var (
	typedSource = regexp.MustCompile(`\.[cm]?tsx?$`)
	// a swap that moves lines moves every error below it, so errors compare without their position
	tscPosition = regexp.MustCompile(`\(\d+,\d+\)`)
	goUnbuilt   = regexp.MustCompile(`^FAIL\s+\S+ \[(?:setup|build) failed\]$`)
	// the go compiler's own line, or vet's, at the line's start: a test's log is indented
	goCompileLine = regexp.MustCompile(`(?m)^(?:vet: )?\S+\.go:\d+(?::\d+)?: .+$`)
	// vet's own find stands under a second header, `# [pkg]`; a type error it met there opens with `vet: `
	goVetLine = regexp.MustCompile(`(?m)^# \[\S+\]\n(\S+\.go:\d+(?::\d+)?: .+)$`)
	// a go test's own t.Log or t.Fatal line, which -v prints apart from its --- FAIL row when tests run in parallel
	goTestLog = regexp.MustCompile(`^\s+\S+_test\.go:\d+: `)
)

// a type error the clean file did not have, counted, so a second error worded like a clean one still reads; no tsconfig, no check
func (h *copyHarness) newTypeErrors() string {
	if !typedSource.MatchString(h.file) {
		return ""
	}
	clean := map[string]int{}
	for _, err := range h.typeErrors {
		clean[tscPosition.ReplaceAllString(err, "")]++
	}
	for _, err := range h.typeErrorsNow() {
		key := tscPosition.ReplaceAllString(err, "")
		if clean[key] == 0 {
			return err
		}
		clean[key]--
	}
	return ""
}

// tsc --noEmit on the nearest tsconfig whose program holds the file: a tsconfig whose include misses it checks nothing
func (h *copyHarness) typeErrorsNow() []string {
	if h.unchecked != "" {
		return nil
	}
	rel, _ := filepath.Rel(h.root, h.file)
	// tsc lists each file by its full path, resolved or as reached, so the file is its copy's path in either form
	target := h.inCopy(h.file)
	resolved, _ := filepath.EvalSymlinks(target)
	for dir := filepath.Dir(target); inside(h.copy, dir); dir = filepath.Dir(dir) {
		tsc := nearestBin(dir, "tsc")
		if (h.project != "" && dir != h.project) || !exists(filepath.Join(dir, "tsconfig.json")) || tsc == "" {
			continue
		}
		// a `.ts` import path is plain code in a mod, though its engine tsconfig leaves the option out: a planted one reads as the mutant, never TS5097
		c := exec.Command(tsc, "--noEmit", "--allowImportingTsExtensions", "--listFiles", "-p", dir)
		c.Dir = dir
		// tsc prints its errors and its file list on stdout; stderr holds its own crash, never a type error
		out, _ := c.Output()
		holds := false
		var errs []string
		for line := range strings.SplitSeq(string(out), "\n") {
			listed := strings.TrimSpace(line)
			holds = holds || listed == target || listed == resolved
			if strings.Contains(line, "error TS") {
				errs = append(errs, strings.TrimSpace(line))
			}
		}
		if holds || h.project != "" {
			h.project = dir
			return errs
		}
	}
	h.unchecked = "no tsconfig above " + rel + " includes it, so its types go unchecked"
	return nil
}

// whether the nearest package.json with a test script starts frame's own runner on bun; bytes' vitest stays on node
func testsOnBun(dir string) bool {
	for ; ; dir = filepath.Dir(dir) {
		var manifest struct {
			Scripts map[string]string `json:"scripts"`
		}
		if data, err := os.ReadFile(filepath.Join(dir, "package.json")); err == nil && json.Unmarshal(data, &manifest) == nil {
			if test, ok := manifest.Scripts["test"]; ok {
				return strings.HasPrefix(test, "bun script/test-bun.ts")
			}
		}
		if dir == filepath.Dir(dir) {
			return false
		}
	}
}

func nearestBin(dir, name string) string {
	for ; ; dir = filepath.Dir(dir) {
		if bin := filepath.Join(dir, "node_modules/.bin", name); exists(bin) {
			return bin
		}
		if dir == filepath.Dir(dir) {
			return ""
		}
	}
}

func copyRepo(root, to string) error {
	locked, err := gitCryptSet(root)
	if err != nil {
		return err
	}
	return filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		dest := filepath.Join(to, rel)
		switch name := entry.Name(); {
		case entry.IsDir() && (name == ".git" || rel == ".claude"):
			return filepath.SkipDir
		case name == "node_modules" && path != root:
			// WalkDir knows SkipDir only bare, never joined to a nil
			if err := linkEntries(root, to, path, dest); err != nil {
				return err
			}
			return skipIfDir(entry)
		case entry.IsDir():
			return os.MkdirAll(dest, 0o755)
		case name == ".git" || locked[filepath.ToSlash(rel)]:
			return nil
		case entry.Type()&fs.ModeSymlink != 0:
			target, err := os.Readlink(path)
			if err != nil {
				return err
			}
			return os.Symlink(intoCopy(root, to, target), dest)
		}
		return cloneFile(path, dest)
	})
}

// seedGit gives the copy a repo of its own at the real HEAD, its objects borrowed read-only, so a test that runs git reads
// the copy as it reads the tree (FRM-572) and no git there can write the real .git; no template, so no hook comes along
func seedGit(root, to string) error {
	git := func(dir string, args ...string) (string, error) {
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		cmd.Env = slices.DeleteFunc(os.Environ(), func(kv string) bool { return strings.HasPrefix(kv, "GIT_") })
		out, err := cmd.Output()
		if err != nil {
			return "", gitFailure(args[0], err)
		}
		return strings.TrimSpace(string(out)), nil
	}
	objects, err := git(root, "rev-parse", "--path-format=absolute", "--git-path", "objects")
	if err != nil {
		return err
	}
	index, err := git(root, "rev-parse", "--path-format=absolute", "--git-path", "index")
	if err != nil {
		return err
	}
	branch, _ := git(root, "symbolic-ref", "-q", "--short", "HEAD")
	if _, err := git(to, "init", "-q", "--template=", "--initial-branch="+cmp.Or(branch, "detached")); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(to, ".git/objects/info/alternates"), []byte(objects+"\n"), 0o644); err != nil {
		return err
	}
	// an unborn HEAD keeps the empty init; a staged file stays staged, since the index is the tree's own
	if head, err := git(root, "rev-parse", "--verify", "-q", "HEAD"); err == nil {
		ref := "HEAD"
		if branch != "" {
			ref = "refs/heads/" + branch
		}
		if _, err := git(to, "update-ref", "--no-deref", ref, head); err != nil {
			return err
		}
	}
	if raw, err := os.ReadFile(index); err == nil {
		return os.WriteFile(filepath.Join(to, ".git/index"), raw, 0o644)
	}
	return nil
}

func skipIfDir(entry fs.DirEntry) error {
	if entry.IsDir() {
		return filepath.SkipDir
	}
	return nil
}

// an absolute link into the repo would read the real tree from the copy, so it points at the copy's twin
func intoCopy(root, to, target string) string {
	if filepath.IsAbs(target) && inside(root, target) {
		rel, _ := filepath.Rel(root, target)
		return filepath.Join(to, rel)
	}
	return target
}

// a node_modules link straight to the real one lets a runner write its caches there; a real dir of links per entry keeps them
// here, and an entry that resolves to a workspace package of the repo points at the copy's package. what an install rewrites
// in place is the copy's own: .bin a real dir of its shims, and each plain file, pnpm's state files among them, a clone
func linkEntries(root, to, modules, dest string) error {
	real, err := filepath.EvalSymlinks(modules)
	if errors.Is(err, fs.ErrNotExist) {
		// a link whose target is gone holds no package
		return nil
	}
	if err != nil {
		return err
	}
	entries, err := os.ReadDir(real)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return err
	}
	for _, entry := range entries {
		// a runner's caches and pnpm's dir of run records are a run's own: the copy starts without them
		if strings.HasPrefix(entry.Name(), ".vite") || entry.Name() == ".vitest-cache" || entry.Name() == ".cache" || entry.Name() == ".pnpm-task-run-state-v1" {
			continue
		}
		link, own := filepath.Join(real, entry.Name()), filepath.Join(dest, entry.Name())
		resolved, resolveErr := filepath.EvalSymlinks(link)
		switch {
		case entry.Name() == ".bin" && entry.IsDir():
			err = copyShims(root, to, link, own)
		case entry.Type().IsRegular():
			err = cloneFile(link, own)
		case entry.Name() == ".bin" && resolveErr == nil:
			// a .bin that links to another level's points at the copy's own there: its shims find their packages from that level
			err = os.Symlink(intoCopy(root, to, resolved), own)
		default:
			if resolveErr == nil && !strings.Contains(resolved, "/node_modules/") {
				link = intoCopy(root, to, resolved)
			}
			err = os.Symlink(link, own)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// pnpm's shim is a script, npm's a link beside the package it runs: a script is cloned, a link made again, so either runs the
// copy's entry of that package
func copyShims(root, to, bin, dest string) error {
	shims, err := os.ReadDir(bin)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return err
	}
	for _, shim := range shims {
		from, own := filepath.Join(bin, shim.Name()), filepath.Join(dest, shim.Name())
		if shim.Type()&fs.ModeSymlink == 0 {
			err = cloneFile(from, own)
		} else if target, linkErr := os.Readlink(from); linkErr != nil {
			err = linkErr
		} else {
			err = os.Symlink(intoCopy(root, to, target), own)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func gitCryptSet(root string) (map[string]bool, error) {
	// nul-separated both ways: a quoted non-ascii path would never match the walk's raw one; an untracked file counts too
	list := exec.Command("git", "ls-files", "-z", "--cached", "--others", "--exclude-standard")
	list.Dir = root
	files, err := list.Output()
	if err != nil {
		return nil, gitFailure("ls-files", err)
	}
	check := exec.Command("git", "check-attr", "-z", "filter", "--stdin")
	check.Dir, check.Stdin = root, strings.NewReader(string(files))
	out, err := check.Output()
	if err != nil {
		return nil, gitFailure("check-attr", err)
	}
	locked := map[string]bool{}
	// each answer is three fields: the path, the attribute, its value
	fields := strings.Split(string(out), "\x00")
	for i := 0; i+2 < len(fields); i += 3 {
		if fields[i+2] == "git-crypt" {
			locked[fields[i]] = true
		}
	}
	return locked, nil
}

func gitFailure(verb string, err error) error {
	if exit, ok := errors.AsType[*exec.ExitError](err); ok {
		return fmt.Errorf("git %s: %w: %s", verb, err, exit.Stderr)
	}
	return err
}
