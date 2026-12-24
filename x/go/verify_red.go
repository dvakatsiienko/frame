package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"syscall"
	"time"
)

const verifyRedHelp = "x verify red --help"

type redPair struct{ anchor, replacement string }

// one file, its pairs and its test; a pairs file's `@ <file> <test>` lines open one set each, so one call and one turn prove many
type redSet struct {
	file, test string
	pairs      []redPair
}

type pairRow struct {
	Pair    string   `json:"pair"`
	Verdict string   `json:"verdict"`
	Tests   []string `json:"tests,omitempty"`
	Why     string   `json:"why,omitempty"`
	Seconds float64  `json:"seconds"`
}

// one run of the test on one content of the file; broken holds a check that failed before the test ran
type redRun struct {
	ok          bool
	log, broken string
	// what the run could not check, named on a still green row
	note string
}

// the clean run and every mutant go through one harness, the file's content their only difference; none writes the real tree
// a mutant's run started beside the clean run
type aheadRun struct {
	got  redRun
	err  error
	took time.Duration
}

type redHarness interface {
	run(content []byte) (redRun, error)
	close()
}

func verifyRed(r *Run, args []string, flags Flags) (any, error) {
	// a paid lane or a live write checks this and stands down; both runs carry it, so the clean run proves nothing the mutant skips
	if err := os.Setenv("X_VERIFY", "1"); err != nil {
		return nil, err
	}
	sets, grouped, command, err := redArgs(args, flags)
	if err != nil {
		return nil, err
	}
	turn := &redTurn{}
	if pairsFile, _ := flags["pairs"].(string); pairsFile != "" {
		if turn, err = newRedTurn(); err != nil {
			return nil, err
		}
	}
	defer turn.close(nil)
	if !grouped {
		return verifySet(r, sets[0], command, flags, turn, nil)
	}
	// every set's anchors are read before the first run, so a typo in the last set never costs the round
	if err := anchorsHold(sets...); err != nil {
		return nil, err
	}
	results := make([]any, 0, len(sets))
	var missed, next []string
	// a cut call resumes past every set it finished, so each set's rows stay saved until the whole call ends
	var finished []*redProgress
	for _, set := range sets {
		got, err := verifySet(r, set, command, flags, turn, &finished)
		// a set's own verdict is a refusal; a turn that timed out or an interrupt ends the call, never one set
		if fail, isFail := errors.AsType[*Fail](err); isFail && fail.Refused {
			missed = append(missed, set.file+": "+fail.Msg)
			if strings.HasPrefix(fail.Next, fixSwap) {
				next = append(next, fail.Next)
			}
			got = cmp.Or[any](fail.Data, ordered{{"file", set.file}, {"verdict", "refused"}, {"why", fail.Msg}})
		} else if err != nil {
			return nil, err
		}
		results = append(results, got)
	}
	for _, saved := range finished {
		saved.drop()
	}
	if len(missed) > 0 {
		return nil, &Fail{Refused: true, Msg: fmt.Sprintf("no proof in %d of %d sets: %s", len(missed), len(sets), strings.Join(missed, "; ")), Next: strings.Join(append(next, "fix each set named above; the same command runs them again"), "; "), Data: ordered{{"verdict", "no proof"}, {"sets", results}}}
	}
	r.Done(fmt.Sprintf("%d sets red, no file written", len(sets)), "")
	return ordered{{"verdict", verdictRed}, {"sets", results}}, nil
}

// each anchor stands in its file once; every one that does not is named in the one answer, with the lines that settle it
func anchorsHold(sets ...redSet) error {
	var missed, next []string
	for _, set := range sets {
		original, err := os.ReadFile(set.file)
		if err != nil {
			missed, next = append(missed, "no file "+set.file), append(next, verifyRedHelp)
			continue
		}
		for _, pair := range set.pairs {
			if strings.TrimSpace(pair.anchor) == "" {
				missed, next = append(missed, "an anchor for "+set.file+" is blank, and no test reads a blank"), append(next, "copy the anchor from "+set.file+" as it stands there")
				continue
			}
			at := linesOfText(string(original), pair.anchor)
			if len(at) == 1 {
				continue
			}
			said := fmt.Sprintf("anchor «%s» found %d times in %s, needs exactly 1", pair.anchor, len(at), set.file)
			if len(at) > 1 {
				missed, next = append(missed, said+": lines "+joinLines(at)), append(next, "pick a longer anchor, unique in "+set.file)
				continue
			}
			if near := linesButForBlanks(string(original), pair.anchor); near != nil {
				said += fmt.Sprintf("; but for blanks line %s holds it: «%s»", joinLines(near), strings.Split(string(original), "\n")[near[0]-1])
			}
			missed, next = append(missed, said), append(next, "copy the anchor from "+set.file+" as it stands there")
		}
	}
	if missed == nil {
		return nil
	}
	slices.Sort(next)
	return usageFail(strings.Join(missed, "\n"), strings.Join(slices.Compact(next), "; "))
}

// the line each find of text opens on, counted as strings.Count counts them
func linesOfText(source, text string) []int {
	var at []int
	for from := 0; text != ""; {
		i := strings.Index(source[from:], text)
		if i < 0 {
			break
		}
		at = append(at, 1+strings.Count(source[:from+i], "\n"))
		from += i + len(text)
	}
	return at
}

func linesButForBlanks(source, anchor string) []int {
	fold := func(text string) string { return strings.Join(strings.Fields(text), "") }
	folded := fold(anchor)
	if folded == "" || strings.Contains(anchor, "\n") {
		return nil
	}
	var at []int
	for i, line := range strings.Split(source, "\n") {
		if strings.Contains(fold(line), folded) {
			at = append(at, i+1)
		}
	}
	return at
}

const linesShown = 10

func joinLines(at []int) string {
	var shown []string
	for _, line := range at[:min(len(at), linesShown)] {
		shown = append(shown, fmt.Sprint(line))
	}
	if len(at) > linesShown {
		shown = append(shown, "…")
	}
	return strings.Join(shown, ", ")
}

// one set's round: the file as it is, then each pair alone
// finished, when set, keeps the set's saved rows for the caller to drop; nil drops them once the set ends
func verifySet(r *Run, set redSet, command []string, flags Flags, turn *redTurn, finished *[]*redProgress) (any, error) {
	file, pairs, test := set.file, set.pairs, set.test
	original, err := os.ReadFile(file)
	if err != nil {
		return nil, usageFail("no file "+file, verifyRedHelp)
	}
	var harness redHarness
	if err := r.Step("check", "the anchors and the runner", func() (string, error) {
		if err := anchorsHold(set); err != nil {
			return "", err
		}
		harness, err = pickHarness(file, test, command, flags)
		return fmt.Sprintf("%d pairs", len(pairs)), err
	}); err != nil {
		return nil, err
	}
	defer harness.close()
	// a kill skips the defer, and a copy of the repo holds every ignored file it held, so an interrupt cleans it first
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(stop)
	go func() {
		if _, got := <-stop; got {
			harness.close()
			os.Exit(130)
		}
	}()
	saved := resumeFrom(file, pairs, test, command, flags)
	mutantOf := func(pair redPair) []byte {
		return []byte(strings.Replace(string(original), pair.anchor, pair.replacement, 1))
	}
	runSwapped := func(pair redPair) aheadRun {
		started, mutant := time.Now(), mutantOf(pair)
		got, err := harness.run(mutant)
		return aheadRun{readBuild(file, original, mutant, got), err, time.Since(started)}
	}
	// a mod's runs share no file, so its clean run and its first mutant run side by side: a pair costs one run's wall time
	var ahead chan aheadRun
	if _, isMod := harness.(*modHarness); isMod && !saved.Clean && len(saved.Pairs) == 0 && len(pairs) > 0 {
		ahead = make(chan aheadRun, 1)
		go func() {
			ahead <- runSwapped(pairs[0])
		}()
		// a clean run that refuses leaves the mutant running: its claude child ends before the harness is cleaned
		defer func() {
			if ahead != nil {
				<-ahead
			}
		}()
	}

	if err := r.Step("clean", "the test on the file as it is", func() (string, error) {
		if saved.Clean {
			return "passed in the cut run", nil
		}
		got, err := harness.run(original)
		if err != nil {
			return "", err
		}
		return "it passed", cleanHolds(file, got, test != "")
	}); err != nil {
		return nil, err
	}

	saved.Clean = true
	rows := slices.Clone(saved.Pairs)
	// a harness error mid-round leaves pairs unrun, so the round ends on it, never on the pairs that ran
	if err := r.Step("mutate", "each pair alone", func() (string, error) {
		for _, pair := range pairs[len(rows):] {
			saved.Pairs = rows
			saved.save()
			var first aheadRun
			if ahead != nil {
				first, ahead = <-ahead, nil
			} else {
				if err := turn.next(); err != nil {
					return "", err
				}
				first = runSwapped(pair)
			}
			got, err, took := first.got, first.err, first.took
			if err != nil {
				return "", err
			}
			row := judgeMutant(got)
			row.Pair, row.Seconds = pairLabel(pair.anchor), took.Round(100*time.Millisecond).Seconds()
			rows = append(rows, row)
		}
		if finished == nil {
			saved.drop()
		} else {
			saved.Pairs = rows
			saved.save()
			*finished = append(*finished, saved)
		}
		if verdict := worstPair(rows); verdict != verdictRed {
			return "", notHeld(verdict)
		}
		return verdictRed, nil
	}); err != nil {
		return nil, err
	}

	verdict := worstPair(rows)
	lines := make([]string, len(rows))
	for i, row := range rows {
		lines[i] = ui.fg.Render(fmt.Sprintf("%-11s %s  %.1fs  %s", row.Verdict, row.Pair, row.Seconds, strings.Join(append(row.Tests, row.Why), " ")))
	}
	r.Show(lines, nameCell+2)
	data := ordered{{"file", file}, {"verdict", verdict}, {"pairs", rows}}
	if verdict != verdictRed {
		next := cmp.Or(swapsToFix(file, rows), "x verify red "+file+" <anchor> <replacement> <test>: a line the test reads")
		return nil, &Fail{Refused: true, Msg: "no proof: " + pairsLine(rows), Next: next, Data: data}
	}
	r.Done(pairsLine(rows)+"; "+file+" never written", "")
	return data, nil
}

const (
	swapUncompiled = "the swap does not compile: "
	swapUnvetted   = "the swap compiles but go vet refuses it: "
	swapUnloaded   = "the swap does not load: "
	modInvalid     = "the mod does not validate: "
	fixSwap        = "fix the replacement for "
)

// the swaps that broke the build, the load or the mod: the clean run held, so the replacement is what to change; empty when none did
func swapsToFix(file string, rows []pairRow) string {
	var pairs []string
	for _, row := range rows {
		if strings.HasPrefix(row.Why, swapUncompiled) || strings.HasPrefix(row.Why, swapUnvetted) || strings.HasPrefix(row.Why, swapUnloaded) || strings.HasPrefix(row.Why, modInvalid) {
			pairs = append(pairs, row.Pair)
		}
	}
	if pairs == nil {
		return ""
	}
	return fixSwap + strings.Join(pairs, ", ") + " in " + file + ": a swap proves only when it builds"
}

// a cut run's finished pairs, keyed by every input a verdict reads, so a resume never replays a pair onto changed ones
type redProgress struct {
	path  string
	Clean bool      `json:"clean"`
	Pairs []pairRow `json:"pairs"`
}

func resumeFrom(file string, pairs []redPair, test string, command []string, flags Flags) *redProgress {
	hash := sha256.New()
	abs, _ := filepath.Abs(file)
	dir := filepath.Dir(abs)
	name, _ := flags["run"].(string)
	fmt.Fprintf(hash, "%s\n%s\n%q\n%s\n", abs, test, command, name)
	// a new x build may read a run differently, so its saved verdicts are no longer this build's
	if exe, err := os.Executable(); err == nil {
		if built, err := os.Stat(exe); err == nil {
			fmt.Fprintf(hash, "%s %d\n", exe, built.ModTime().UnixNano())
		}
	}
	for _, git := range [][]string{{"rev-parse", "HEAD"}, {"status", "--porcelain", "--untracked-files=all"}, {"diff", "HEAD", "--binary"}} {
		got, _ := run(dir, nil, "", "git", git...)
		fmt.Fprintf(hash, "%s\n", got.out)
	}
	// a relative path in the command reads from the cwd, and an untracked file shows in neither the status nor the diff by content
	cwd, _ := os.Getwd()
	fmt.Fprintf(hash, "%s\n", cwd)
	if untracked, err := run(dir, nil, "", "git", "ls-files", "--others", "--exclude-standard", "--full-name"); err == nil && untracked.out != "" {
		top, _ := run(dir, nil, "", "git", "rev-parse", "--show-toplevel")
		for name := range strings.SplitSeq(untracked.out, "\n") {
			if info, err := os.Stat(filepath.Join(top.out, name)); err == nil {
				fmt.Fprintf(hash, "%s %d %d\n", name, info.Size(), info.ModTime().UnixNano())
			}
		}
	}
	for _, pair := range pairs {
		fmt.Fprintf(hash, "%q %q\n", pair.anchor, pair.replacement)
	}
	for _, read := range []string{abs, test} {
		body, _ := os.ReadFile(read)
		fmt.Fprintf(hash, "%d\n", len(body))
		hash.Write(body)
	}
	saved := &redProgress{path: filepath.Join(stateDir(), "verify", fmt.Sprintf("%x.json", hash.Sum(nil)[:12]))}
	if body, err := os.ReadFile(saved.path); err == nil && json.Unmarshal(body, saved) == nil && len(saved.Pairs) <= len(pairs) {
		return saved
	}
	return &redProgress{path: saved.path}
}

func (p *redProgress) save() {
	body, err := json.Marshal(p)
	if err != nil || os.MkdirAll(filepath.Dir(p.path), 0o755) != nil {
		return
	}
	temp := fmt.Sprintf("%s.%d", p.path, os.Getpid())
	if os.WriteFile(temp, body, 0o644) == nil {
		_ = os.Rename(temp, p.path)
	}
}

func (p *redProgress) drop() { _ = os.Remove(p.path) }

func redArgs(args []string, flags Flags) (sets []redSet, grouped bool, command []string, err error) {
	dash, _ := flags[argsBeforeDash].(int)
	before := args
	if dash >= 0 {
		before, command = args[:dash], args[dash:]
		if len(command) == 0 {
			return nil, false, nil, usageFail("a -- needs a command after it", verifyRedHelp)
		}
	}
	pairsFile, _ := flags["pairs"].(string)
	if pairsFile != "" {
		if sets, err = readPairs(pairsFile, command != nil); err != nil {
			return nil, false, nil, err
		}
		if grouped = sets[0].file != ""; grouped {
			if len(before) != 0 {
				return nil, false, nil, usageFail(pairsFile+" opens its sets with @ lines, so the call names no file or test: x verify red --pairs "+pairsFile, verifyRedHelp)
			}
			return sets, true, command, nil
		}
	}
	want := 3
	if pairsFile != "" {
		want = 1
	}
	// beside a command the test is free to stand or not: the command is the run either way
	if len(before) != want+1 && (command == nil || len(before) != want) {
		return nil, false, nil, usageFail("expected <file> <anchor> <replacement> <test>, <file> --pairs <pairs> <test>, --pairs <pairs> with @ <file> <test> lines, or any with -- <command>, <test> then optional", verifyRedHelp)
	}
	set := redSet{file: before[0]}
	if command == nil {
		set.test = before[len(before)-1]
	}
	if pairsFile == "" {
		set.pairs = []redPair{{before[1], before[2]}}
	} else {
		set.pairs = sets[0].pairs
	}
	return []redSet{set}, false, command, nil
}

// the last tab splits a pair, so an anchor keeps its leading tabs (go is tab-indented); a replacement holds none
// an anchor of several lines is a block: `<<<`, the anchor, `===`, the replacement, `>>>`, each mark alone on its line, all between as it stands
// a line `@ <file> <test>` (`@ <file>` is enough beside a -- command) opens a set; a file with none is one set, its file and test the call's
func readPairs(path string, hasCommand bool) ([]redSet, error) {
	body, err := os.ReadFile(path)
	if err != nil {
		return nil, usageFail("no pairs file "+path, verifyRedHelp)
	}
	var sets []redSet
	add := func(pair redPair) {
		if len(sets) == 0 {
			sets = append(sets, redSet{})
		}
		last := &sets[len(sets)-1]
		last.pairs = append(last.pairs, pair)
	}
	lines := strings.Split(strings.TrimSuffix(strings.ReplaceAll(string(body), "\r\n", "\n"), "\n"), "\n")
	for i := 0; i < len(lines); i++ {
		line := lines[i]
		if line == blockOpen {
			pair, length, wrong := readBlock(lines[i+1:])
			if wrong != "" {
				return nil, usageFail(fmt.Sprintf("%s:%d opens a block that %s: %s", path, i+1, wrong, blockShape), verifyRedHelp)
			}
			add(pair)
			i += length
			continue
		}
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if head, ok := strings.CutPrefix(line, "@ "); ok {
			words := strings.Fields(head)
			if len(words) != 2 && (!hasCommand || len(words) != 1) {
				return nil, usageFail(fmt.Sprintf("%s:%d reads «%s», want @ <file> <test>", path, i+1, line), verifyRedHelp)
			}
			if hasCommand {
				words = words[:1]
			}
			if len(sets) > 0 && sets[len(sets)-1].file == "" {
				return nil, usageFail(fmt.Sprintf("%s:%d opens a set after pairs that belong to none: put an @ line first", path, i+1), verifyRedHelp)
			}
			sets = append(sets, redSet{file: words[0], test: strings.Join(words[1:], "")})
			continue
		}
		cut := strings.LastIndex(line, "\t")
		if cut < 0 {
			return nil, usageFail(fmt.Sprintf("%s:%d has no tab between anchor and replacement; for an anchor of several lines, %s", path, i+1, blockShape), verifyRedHelp)
		}
		if cut == 0 {
			return nil, usageFail(fmt.Sprintf("%s:%d has an empty anchor", path, i+1), verifyRedHelp)
		}
		add(redPair{line[:cut], line[cut+1:]})
	}
	for _, set := range sets {
		if len(set.pairs) == 0 {
			return nil, usageFail(fmt.Sprintf("%s holds no pairs for %s", path, cmp.Or(set.file, "its file")), verifyRedHelp)
		}
	}
	if len(sets) == 0 {
		return nil, usageFail(path+" holds no pairs", verifyRedHelp)
	}
	return sets, nil
}

const (
	blockOpen  = "<<<"
	blockSplit = "==="
	blockClose = ">>>"
	blockShape = "a block is <<<, the anchor, ===, the replacement, >>>, each mark alone on its line"
)

// the pair of a block and the lines it takes after its opening one; wrong says what the block lacks
func readBlock(lines []string) (pair redPair, length int, wrong string) {
	closes := slices.Index(lines, blockClose)
	if closes < 0 {
		return pair, 0, "never closes"
	}
	inside := lines[:closes]
	split := slices.Index(inside, blockSplit)
	switch {
	case split < 0:
		return pair, 0, "has no === line"
	case slices.Contains(inside[split+1:], blockSplit):
		return pair, 0, "has two === lines"
	case split == 0:
		return pair, 0, "has an empty anchor"
	}
	return redPair{strings.Join(inside[:split], "\n"), strings.Join(inside[split+1:], "\n")}, closes + 1, ""
}

func pairLabel(anchor string) string {
	label, _, cut := strings.Cut(strings.TrimSpace(anchor), "\n")
	if runes := []rune(label); cut || len(runes) > 48 {
		label = string(runes[:min(len(runes), 47)]) + "…"
	}
	return "«" + label + "»"
}

// a base already red reads every swap red whatever it does, so the run refuses before the first mutant
func cleanHolds(file string, got redRun, picked bool) error {
	read := readTestOutput(got.log)
	switch {
	case got.broken != "":
		return &Fail{Refused: true, Msg: "the clean run is broken, nothing mutated: " + got.broken, Next: "fix " + file + " until its own check passes", Log: nonBlank(got.log)}
	case !got.ok && !(read.none && !read.ran):
		names := failedNames(read)
		msg := "the clean run is red, nothing mutated: " + strings.Join(names, ", ")
		if len(names) == 0 {
			msg = "the clean run is red, nothing mutated: no failed test named"
		}
		return &Fail{Refused: true, Msg: msg, Next: "run the test until it passes on " + file + " as it is", Log: nonBlank(got.log)}
	// a runner x picked prints its tally, so a run with none ran nothing, a name that matched no test included
	case read.none && !read.ran, picked && !read.ran:
		return &Fail{Refused: true, Msg: "the clean run ran no test, nothing mutated", Next: "name a test that runs: its file, or --run with a name it holds", Log: nonBlank(got.log)}
	}
	return nil
}

func failedNames(read testOutput) []string {
	var names []string
	for _, failed := range read.failed {
		if failed.name != "the file did not load" && !strings.Contains(failed.name, " [ ") && !slices.Contains(names, failed.name) {
			names = append(names, failed.name)
		}
	}
	return names
}

// a mutant reads red when a test failed on an assertion or threw: the mutation is the only change, so a throw is it doing its
// job; a check before the run, or a test file that never loaded, reads broken, which proves nothing
func judgeMutant(got redRun) pairRow {
	if got.broken != "" {
		return pairRow{Verdict: verdictBroken, Why: got.broken}
	}
	if got.ok {
		return pairRow{Verdict: verdictStillGreen, Why: strings.TrimSuffix("the test passed with the line swapped: it does not read it; "+got.note, "; ")}
	}
	read := readTestOutput(got.log)
	names := failedNames(read)
	var asserted []failedTest
	for _, failed := range read.failed {
		if slices.Contains(names, failed.name) && failedOnAssertion(failed) {
			asserted = append(asserted, failed)
		}
	}
	// a load word inside an assertion's own output is what the test compared, never the runner saying a file did not load; go's own
	// row for a package that did not build stands after a red row's output, and is the runner's all the same
	load := read.load
	for _, line := range read.loads {
		load = ""
		isQuoted := func(failed failedTest) bool { return strings.Contains(failed.output, line+"\n") }
		if goUnbuilt.MatchString(line) || !slices.ContainsFunc(asserted, isQuoted) {
			load = strings.TrimSpace(line)
			break
		}
	}
	switch {
	case load != "":
		// a test of another package may print a line of the compiler's shape above the compiler's own
		said := got.log
		if at := goBuildHeader.FindStringIndex(said); at != nil {
			said = said[at[0]:]
		}
		if line := goCompileLine.FindString(said); line != "" && slices.ContainsFunc(read.loads, goUnbuilt.MatchString) {
			if vetted := goVetLine.FindStringSubmatch(got.log); vetted != nil && vetted[1] == line {
				return pairRow{Verdict: verdictBroken, Why: swapUnvetted + line}
			}
			return pairRow{Verdict: verdictBroken, Why: swapUncompiled + line}
		}
		return pairRow{Verdict: verdictBroken, Why: swapUnloaded + load}
	case len(asserted) > 0:
		return pairRow{Verdict: verdictRed, Tests: names}
	case slices.ContainsFunc(read.failed, func(failed failedTest) bool { return hookTimedOut.MatchString(failed.output) }):
		return pairRow{Verdict: verdictBroken, Tests: names, Why: "it timed out, which a loaded machine does on any source; run it again when the load falls"}
	case len(names) > 0:
		return pairRow{Verdict: verdictRed, Tests: names, Why: "it threw"}
	}
	return pairRow{Verdict: verdictFailed, Why: "the command failed and its output names no failed test"}
}

func worstPair(rows []pairRow) string {
	verdicts := make([]string, len(rows))
	for i, row := range rows {
		verdicts[i] = row.Verdict
	}
	for _, verdict := range []string{verdictBroken, verdictFailed, verdictStillGreen} {
		if slices.Contains(verdicts, verdict) {
			return verdict
		}
	}
	if len(rows) == 0 {
		return verdictBroken
	}
	return verdictRed
}

func pairsLine(rows []pairRow) string {
	var parts []string
	for _, verdict := range []string{verdictRed, verdictStillGreen, verdictBroken, verdictFailed} {
		n := 0
		for _, row := range rows {
			if row.Verdict == verdict {
				n++
			}
		}
		if n > 0 {
			parts = append(parts, fmt.Sprintf("%d %s", n, verdict))
		}
	}
	return strings.Join(parts, ", ")
}

// the runner comes from the test: a go test file, a mod's test, any other js or ts test; -- names its own
func pickHarness(file, test string, command []string, flags Flags) (redHarness, error) {
	abs, err := filepath.Abs(file)
	if err != nil {
		return nil, err
	}
	name, _ := flags["run"].(string)
	isGo := command != nil && filepath.Base(command[0]) == "go"
	// a cached go test result hides the mutant
	if isGo && len(command) > 1 && command[1] == "test" && !slices.ContainsFunc(command, func(arg string) bool { return strings.HasPrefix(arg, "-count") }) {
		command = slices.Insert(slices.Clone(command), 2, "-count=1")
	}
	switch {
	// an overlay reaches only what go builds; a file a test opens at runtime is read from the copy
	case isGo && filepath.Ext(abs) == ".go":
		return newGoHarness(abs, "", command)
	case command != nil:
		return newCopyHarness(abs, command, "", true)
	case strings.HasSuffix(test, "_test.go"):
		goTest := []string{"go", "test", "-count=1", "-failfast", "-v"}
		if name != "" {
			goTest = append(goTest, "-run", name)
		}
		dir, err := filepath.Abs(filepath.Dir(test))
		if err != nil {
			return nil, err
		}
		// an overlay reaches only what go builds; a file a test opens at runtime is read from the copy
		if filepath.Ext(abs) != ".go" {
			// go reads the module from the dir it runs in, so the run starts in the test's own dir, never at a root with no go.mod
			return newCopyHarness(abs, append(goTest, "."), dir, false)
		}
		return newGoHarness(abs, dir, append(goTest, "."))
	case isModTest(test) && name != "":
		return nil, usageFail("--run names no test in a mod: its run is the one test file named", "x verify red <file> <anchor> <replacement> "+test)
	case isModTest(test):
		return newModHarness(abs, test)
	case testFile.MatchString(test):
		runner := []string{"vitest", "run", "--bail=1"}
		if testsOnBun(filepath.Dir(abs)) {
			runner = []string{"bun", "run", "test", "--bail=1"}
			// the runner takes part of a path, and a whole one names this file alone; the copy's twin replaces it at the run
			if whole, err := filepath.Abs(test); err == nil {
				if test, err = filepath.EvalSymlinks(whole); err != nil {
					test = whole
				}
			}
		}
		if name != "" {
			runner = append(runner, "-t", name)
		}
		return newCopyHarness(abs, append(runner, test), "", false)
	}
	return nil, usageFail("x picks no runner for "+test+": a _test.go, a mod's test or a .test.ts", "x verify red <file> <anchor> <replacement> -- <command>")
}

func isModTest(test string) bool {
	abs, err := filepath.Abs(test)
	if err != nil {
		return false
	}
	return strings.Contains(filepath.ToSlash(abs), "/"+modsDir) && isTestFile(abs)
}

// go reads the mutant through -overlay in GOFLAGS, which the child build a TestMain runs inherits; the real file stays
type goHarness struct {
	file, dir, scratch string
	command            []string
}

func newGoHarness(file, dir string, command []string) (redHarness, error) {
	scratch, err := os.MkdirTemp("", "x-verify-go-")
	if err != nil {
		return nil, err
	}
	return &goHarness{file: file, dir: dir, scratch: scratch, command: command}, nil
}

func (g *goHarness) close() { _ = os.RemoveAll(g.scratch) }

func (g *goHarness) run(content []byte) (redRun, error) {
	mutant := filepath.Join(g.scratch, "content"+filepath.Ext(g.file))
	overlay := filepath.Join(g.scratch, "overlay.json")
	body, err := json.Marshal(map[string]map[string]string{"Replace": {g.file: mutant}})
	if err == nil {
		err = errors.Join(os.WriteFile(mutant, content, 0o644), os.WriteFile(overlay, body, 0o644))
	}
	if err != nil {
		return redRun{}, err
	}
	c := exec.Command(g.command[0], g.command[1:]...)
	c.Dir = g.dir
	c.Env = append(os.Environ(), "GOFLAGS="+strings.TrimSpace(os.Getenv("GOFLAGS")+" -overlay="+overlay))
	got := runTestCmd(c)
	// go's parser names the overlay's own file, whole or from the dir it runs in, and that file is gone once the call ends
	overlaid := regexp.MustCompile(`\S*` + regexp.QuoteMeta(filepath.Base(g.scratch)+"/"+filepath.Base(mutant)))
	shown := g.file
	if cwd, err := os.Getwd(); err == nil {
		if rel, err := filepath.Rel(cwd, g.file); err == nil {
			shown = rel
		}
	}
	return redRun{ok: got.ok, log: overlaid.ReplaceAllLiteralString(got.log, shown)}, nil
}

// a mod runs as `x mods edit test` runs it: the mod copied off the tree, validated, then claude plugin test on the copy
type modHarness struct {
	repo, file, test, scratch string
}

func newModHarness(file, test string) (redHarness, error) {
	repo, err := mustGitIn(filepath.Dir(file), "rev-parse", "rev-parse", "--show-toplevel")
	if err != nil {
		return nil, err
	}
	repo, _ = filepath.EvalSymlinks(repo)
	file, _ = filepath.EvalSymlinks(file)
	testAbs, _ := filepath.Abs(test)
	testAbs, _ = filepath.EvalSymlinks(testAbs)
	relFile, _ := filepath.Rel(repo, file)
	relTest, _ := filepath.Rel(repo, testAbs)
	fileMod, inMod := modOf(filepath.ToSlash(relFile))
	if testMod, _ := modOf(filepath.ToSlash(relTest)); !inMod || fileMod != testMod {
		return nil, usageFail(file+" is no file of "+test+"'s mod; a mod's test reads only its own mod", "x verify red <file> <anchor> <replacement> -- <command>")
	}
	scratch, err := os.MkdirTemp("", "x-verify-mod-")
	if err != nil {
		return nil, err
	}
	return &modHarness{repo: repo, file: filepath.ToSlash(relFile), test: filepath.ToSlash(relTest), scratch: scratch}, nil
}

func (m *modHarness) close() { _ = os.RemoveAll(m.scratch) }

func (m *modHarness) run(content []byte) (redRun, error) {
	// a dir per run, so two runs side by side never read each other's file
	dir, err := os.MkdirTemp(m.scratch, "run-")
	if err != nil {
		return redRun{}, err
	}
	mutant := filepath.Join(dir, filepath.Base(m.file))
	if err := os.WriteFile(mutant, content, 0o644); err != nil {
		return redRun{}, err
	}
	// the copies are laid as given: a mutant passed through the format step could lose the swap
	copies := &formattedCopies{repo: m.repo, out: map[string]string{m.file: mutant}}
	reports, err := overlayTest(m.repo, copies, []string{m.file}, m.test, false)
	if err != nil {
		return redRun{}, err
	}
	got := redRun{ok: true}
	for _, report := range reports {
		got.log += report.log + "\n"
		if report.Validate != "ok" {
			got.broken = modInvalid + report.Validate
		}
		got.ok = got.ok && !report.isRed()
	}
	return got, nil
}
