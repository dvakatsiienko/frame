package main

import (
	"path/filepath"
	"regexp"
	"strings"
)

// a commit refused for one reason alone: a mod it changes has bytes no green test run read
type owedModTests struct {
	*Fail
	tree  string
	paths []string
	again string
}

func (o owedModTests) Unwrap() error { return o.Fail }

var (
	noTestedStamp = regexp.MustCompile(`^\S+: no tested stamp on these bytes `)
	// what bun's own runner may say in any check's print, of a dir another run left
	tempDirLeft = regexp.MustCompile(`^test temp dir left behind: `)
)

// owesModTestsAlone: the stamp check is the one red, and a missing stamp all it says; a clock read or a run past its cpu cap is a red
// a test run does not clear
func owesModTestsAlone(reds []redCheck) bool {
	if len(reds) != 1 || reds[0].name != "mods-test" {
		return false
	}
	owed := 0
	for _, line := range nonBlank(strings.Join(reds[0].lines, "\n")) {
		switch line = strings.TrimSpace(line); {
		case noTestedStamp.MatchString(line):
			owed++
		case !tempDirLeft.MatchString(line):
			return false
		}
	}
	return owed > 0
}

const modsTests = "home/.claude/plugin-x/mods/test.ts"

// runOwedTests runs them once, by the door the refusal names, which takes the queue's long turn; the commit's own turn is left by now
func runOwedTests(r *Run, owed owedModTests) error {
	return r.Step("owed-tests", "the tests this commit owes its mod", func() (string, error) {
		ran, _ := run(owed.tree, nil, "", "bun", append([]string{filepath.Join(owed.tree, modsTests), "--commit"}, owed.paths...)...)
		lines := nonBlank(ran.log)
		if !ran.ok {
			if strings.Contains(ran.log, gateQueueLate) {
				return "", &Fail{Msg: "the mod's tests this commit owes waited for the long turn past its deadline, nothing ran and nothing was committed",
					Next: owed.again + ", once the turn is free", Log: lines[max(0, len(lines)-3):]}
			}
			return "", &Fail{Refused: true, Msg: "the test run this commit owes its mod did not pass — nothing was committed",
				Next: "fix what its lines say, then " + owed.again, Log: lines[max(0, len(lines)-2*redLinesKept):]}
		}
		return strings.Join(lines[max(0, len(lines)-1):], ""), nil
	})
}
