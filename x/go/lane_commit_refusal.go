package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// a refused commit: the whole hook log goes to a file, the reply carries only the lines that say why — the caller
// never pipes the commit into `tail` (8 guard refusals on 10-14)
var (
	hookRed  = regexp.MustCompile(`(?i)error|fail|refus|✖|×|lane gate|exit status|did not match|not found`)
	noneFail = regexp.MustCompile(`(?:^|\s)0 fail(?:ed)?$`)
)

var (
	ansiColor = regexp.MustCompile(`\x1b\[[0-9;]*m`)
	// the hook runner's own marks, lefthook 2: its header, a check's heading with its verdict when red, and the closing list's red row
	runnerHeader   = regexp.MustCompile(`(?m)^› lefthook v\S+ · `)
	runnerRed      = regexp.MustCompile(`^(.+) › (exit status \d+|signal: .+)$`)
	runnerTally    = regexp.MustCompile(`^✗ \d+ failed · `)
	runnerRedRow   = regexp.MustCompile(`^\s+✗ (.+?)\s+· \S+(?: · (.+?))?\s*$`)
	turboTaskLabel = regexp.MustCompile(`^\S*//:[\w:-]+: ?`)
	hookRedRow     = regexp.MustCompile(`(?m)^\s*(\(fail\) |FAIL )`)
	hookTimedOut   = regexp.MustCompile(`(?m)^\s*(?:Error|TestTimeoutError): (timed out after \d+ ms|Test timed out in \d+ms)|^  \^ (?:this test timed out after \d+ms|a \S+ hook timed out for this test)\.`)
)

// a load flake, never a real red: only the test gates failed, and every row they failed carries the runner's timeout
// line. 5 s bounds red the gate at load 10–22 on a commit that is fine (FRM-470)
func timeoutOnly(log string) bool {
	log = ansiColor.ReplaceAllString(log, "")
	if reds, isRunner := redChecks(log); isRunner {
		var said []string
		for _, red := range reds {
			if red.name != "test" && red.name != "mods-test" {
				return false
			}
			for _, line := range red.lines {
				said = append(said, turboTaskLabel.ReplaceAllString(line, ""))
			}
		}
		log = strings.Join(said, "\n")
	}
	// vitest groups rows with one error under several FAIL lines, so a group is read, never a count
	rows, open := 0, false
	for line := range strings.SplitSeq(log, "\n") {
		switch {
		// bun words each timeout under its own row, and a file that did not load has no row at all
		case open && strings.HasPrefix(line, "(fail) "), strings.HasPrefix(line, "# Unhandled error between tests"):
			return false
		case hookRedRow.MatchString(line):
			rows++
			open = true
		case open && strings.TrimSpace(line) != "":
			if !hookTimedOut.MatchString(line) {
				return false
			}
			open = false
		}
	}
	return rows > 0 && !open
}

// one check the hook's runner marked red: its name, how it ended, and what it printed, the runner's indent off
type redCheck struct {
	name, ended string
	lines       []string
}

// the checks a hook log marks red, in its order; isRunner says the log is the runner's at all, a plain shell hook's is not.
// what a green check printed is never read, whatever its words
func redChecks(log string) (reds []redCheck, isRunner bool) {
	log = ansiColor.ReplaceAllString(log, "")
	at := runnerHeader.FindStringIndex(log)
	if at == nil {
		return nil, false
	}
	type section struct {
		title string
		lines []string
	}
	var sections []section
	isTally := false
	for line := range strings.SplitSeq(log[at[0]:], "\n") {
		line = strings.TrimRight(line, "\r")
		title, isTitle := strings.CutPrefix(line, "│ ")
		row := runnerRedRow.FindStringSubmatch(line)
		switch {
		case isTitle:
			sections, isTally = append(sections, section{title: title}), false
			if m := runnerRed.FindStringSubmatch(title); m != nil {
				reds = append(reds, redCheck{name: m[1], ended: m[2]})
			}
		// a pre-commit's print, then the commit-msg's: each has a header and a tally of its own
		case strings.HasPrefix(line, "────"), runnerTally.MatchString(line), runnerHeader.MatchString(line):
			sections, isTally = append(sections, section{}), runnerTally.MatchString(line)
		case isTally && row != nil:
			// a group's row stands above its own checks' rows, which the headings named already
			i := slices.IndexFunc(reds, func(red redCheck) bool {
				return red.name == row[1] || strings.HasPrefix(red.name, row[1]+" › ") || strings.HasSuffix(red.name, " › "+row[1])
			})
			if i < 0 {
				reds = append(reds, redCheck{name: row[1]})
				i = len(reds) - 1
			}
			if row[2] != "" {
				reds[i].ended = strings.TrimPrefix(reds[i].ended+", "+row[2], ", ")
			}
		case len(sections) > 0:
			last := &sections[len(sections)-1]
			last.lines = append(last.lines, strings.TrimPrefix(line, "  "))
		}
	}
	for i, red := range reds {
		for _, one := range sections {
			if m := runnerRed.FindStringSubmatch(one.title); m != nil && m[1] == red.name {
				reds[i].lines = append(reds[i].lines, one.lines...)
			}
		}
	}
	return reds, true
}

const (
	redLinesKept = 20
	// a test's error line stands above what it expected and what it read
	redLinesAfter = 7
)

// what one red check says of its red: all of a short print, else the lines that read as a red and the few under each, else its last ones
func (red redCheck) why() []string {
	lines := nonBlank(strings.Join(red.lines, "\n"))
	if len(lines) > redLinesKept {
		var said []string
		for i, until := 0, 0; i < len(lines) && len(said) < 2*redLinesKept; i++ {
			if isRed(lines[i]) {
				until = i + redLinesAfter
			}
			if until > 0 && i <= until {
				said = append(said, lines[i])
			}
		}
		if len(said) > 0 {
			return said
		}
	}
	return lines[max(0, len(lines)-redLinesKept):]
}

func isRed(line string) bool { return hookRed.MatchString(line) && !noneFail.MatchString(line) }

func saysWhy(lines []string) (why []string) {
	for _, line := range lines {
		if isRed(line) && len(why) < redLinesKept {
			why = append(why, line)
		}
	}
	return why
}

// the red checks' names, and each one's own lines under its name
func redReport(reds []redCheck) (names, lines []string) {
	for _, red := range reds {
		names = append(names, red.name)
		lines = append(lines, "✗ "+strings.TrimSuffix(red.name+" › "+red.ended, " › "))
		for _, line := range red.why() {
			lines = append(lines, "  "+line)
		}
	}
	return names, lines
}

const commitLogsKept = 20

var commitLogName = regexp.MustCompile(`^x-commit-\d+\.log$`)

// the whole log of a refused commit lives under the state dir, the newest few kept: nothing ever took one out of the temp dir
// messageReds runs the commit-msg hook on a copy of the message when a pre-commit red stopped git before it, so the
// message's reds (the lint, the lane gate) join this try instead of the next; a hook that edits edits only the copy
func messageReds(tree, message, log string) []string {
	if strings.Contains(log, "commit-msg") {
		return nil
	}
	hook, err := gitIn(tree, "rev-parse", "--path-format=absolute", "--git-path", "hooks/commit-msg")
	if err != nil || !hook.ok {
		return nil
	}
	if info, statErr := os.Stat(hook.out); statErr != nil || info.Mode()&0o111 == 0 {
		return nil
	}
	raw, err := os.ReadFile(message)
	if err != nil {
		return nil
	}
	copied, err := os.CreateTemp("", "x-msg-check-*")
	if err != nil {
		return nil
	}
	defer os.Remove(copied.Name())
	_, _ = copied.Write(raw)
	_ = copied.Close()
	run := exec.Command(hook.out, copied.Name())
	run.Dir = tree
	out, runErr := run.CombinedOutput()
	if runErr == nil {
		return nil
	}
	reds, _ := redChecks(string(out))
	_, lines := redReport(reds)
	if len(lines) == 0 {
		lines = nonBlank(string(out))
		lines = lines[:min(len(lines), redLinesKept)]
	}
	return append([]string{"the commit message's own reds, read in the same try:"}, lines...)
}

// one of x's own checks refused before the hook ran: what the hook's checks say of the same files and message joins that answer.
// a hook x can't read this way (no index copy, or a merge under way) leaves the message's own reds, and the answer says so
func withHookReds(refused error, tree, message string, paths, env []string) error {
	fail, isFail := errors.AsType[*Fail](refused)
	if !isFail || !fail.Refused {
		return refused
	}
	stamped, _, err := ftrStamped(tree, message, paths)
	if err != nil {
		return refused
	}
	if stamped != "" {
		defer os.Remove(stamped)
		message = stamped
	}
	unread := func(why string) error {
		fail.Log = append(append(fail.Log, "the hook's own checks were not read: "+why), messageReds(tree, message, "")...)
		return fail
	}
	if !exists(filepath.Join(tree, gateCopyRun)) || midOperation() {
		return unread("this tree's hook takes no copy of the index")
	}
	if env == nil {
		index, done, err := pathsIndex(tree, paths)
		if err != nil {
			return unread(err.Error())
		}
		defer done()
		env = index
	}
	verdicts, err := hookVerdicts(tree, message, env)
	if err != nil {
		return unread(err.Error())
	}
	var reds []redCheck
	for _, v := range verdicts {
		switch {
		case v.Verdict == gateRed:
			reds = append(reds, redCheck{name: v.Gate, lines: strings.Split(v.log, "\n")})
		case strings.HasPrefix(v.Verdict, cannotRun):
			fail.Log = append(fail.Log, v.Gate+" was not read: "+v.Verdict)
		}
	}
	if len(reds) == 0 {
		return fail
	}
	names, lines := redReport(reds)
	said := strings.Join(names, ", ")
	fail.Msg += "\nand the hook's checks say no too: " + said
	fail.Next = "fix " + said + ", then " + fail.Next
	fail.Log = append(fail.Log, lines...)
	return fail
}

func hookFail(log, next string) *Fail {
	dir := filepath.Join(stateDir(), "commit-logs")
	_ = os.MkdirAll(dir, 0o755)
	keepNewest(dir, commitLogsKept, commitLogName)
	full := filepath.Join(dir, fmt.Sprintf("x-commit-%d.log", time.Now().UnixNano()))
	saved := os.WriteFile(full, []byte(log), 0o600) == nil
	reds, isRunner := redChecks(log)
	names, why := redReport(reds)
	msg := "git commit failed — the lines that say why, git's or its hook's, are below"
	switch {
	case len(reds) > 0:
		msg = "commit refused by " + strings.Join(names, ", ") + " — their own lines are below"
		next = "fix " + strings.Join(names, ", ") + ", then " + next
	case isRunner:
		msg = "commit failed and no check named itself red — the log's last lines are below"
		next = "settle what the last lines say, then " + next
	default:
		why = saysWhy(nonBlank(log))
	}
	if len(why) == 0 {
		why = nonBlank(log)
		why = why[max(0, len(why)-redLinesKept):]
	}
	if saved {
		msg += ", the whole log at " + full
	}
	return &Fail{Msg: msg, Next: next, Log: why}
}
