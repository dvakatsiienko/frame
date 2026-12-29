package main

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

const (
	redLinesKept = 20
	// a test's error line stands above what it expected and what it read
	redLinesAfter = 7
)

var (
	// the row a runner prints for a test, a package or a file that failed: go's, bun's, vitest's, the go and the typescript compilers'
	redRow = regexp.MustCompile(`^\s*(?:--- FAIL: |\(fail\) |FAIL(?:\s|$)|panic: |fatal error: |# Unhandled error between tests|(?:vet: )?\S+\.go:\d+:\d+: )|\berror TS\d+:`)
	// a sign any tool prints, a passing test's own print too: read as a row only where no runner's row stands
	redSign = regexp.MustCompile(`^\s*[✗✖×] `)
	// github's own mark of an error, and most tools' words for one
	errorMark = regexp.MustCompile(`^(?i:error): `)
	greenRow  = regexp.MustCompile(`^\s*(?:--- (?:PASS|SKIP): |\((?:pass|skip|todo)\) |ok\s|PASS$|[✓✔↓] )`)
)

// why is what one red check says of its red: all of a short print; else each failed row with what stands beside it; with no such row
// the lines that read as a red and the few under each; else its last ones
func (red redCheck) why() []string {
	lines := nonBlank(strings.Join(red.lines, "\n"))
	if len(lines) <= redLinesKept {
		return lines
	}
	for _, row := range []*regexp.Regexp{redRow, redSign} {
		if said := failedRows(lines, row); len(said) > 0 {
			return said
		}
	}
	var said []string
	for i, until := 0, 0; i < len(lines) && len(said) < 2*redLinesKept; i++ {
		if isRed(lines[i]) && !greenRow.MatchString(lines[i]) {
			until = i + redLinesAfter
		}
		if until > 0 && i <= until {
			said = append(said, lines[i])
		}
	}
	if len(said) > 0 {
		return said
	}
	return lines[len(lines)-redLinesKept:]
}

// failedRows keeps every failed row first, a repeat of one aside, then the error marks, then a line beside each row in turn while room
// is left: see isWordedAbove
func failedRows(lines []string, row *regexp.Regexp) []string {
	const room = 2 * redLinesKept
	unlabelled := func(i int) string { return turboTaskLabel.ReplaceAllString(lines[i], "") }
	var rows, marks []int
	seen := map[string]bool{}
	for i := range lines {
		line := strings.TrimSpace(unlabelled(i))
		isRow := row.MatchString(line)
		if seen[line] || !isRow && !errorMark.MatchString(line) {
			continue
		}
		seen[line] = true
		if isRow {
			rows = append(rows, i)
		} else {
			marks = append(marks, i)
		}
	}
	if len(rows) == 0 {
		return nil
	}
	if over := len(rows) - room + 1; over > 1 {
		said := make([]string, 0, room)
		for _, i := range rows[:room-1] {
			said = append(said, lines[i])
		}
		return append(said, fmt.Sprintf("… and %d more failed rows", over))
	}
	kept := map[int]bool{}
	for _, i := range slices.Concat(rows, marks) {
		if len(kept) < room {
			kept[i] = true
		}
	}
	// a test's words stand under its row, but bun's above it, where nothing indented follows, and so do those of a go package that died
	// before it named a test
	isWordedAbove := func(i int) bool {
		line := unlabelled(i)
		if strings.HasPrefix(line, "FAIL\t") {
			return i > 0 && strings.TrimSpace(unlabelled(i-1)) != "FAIL"
		}
		return strings.HasPrefix(strings.TrimSpace(line), "(fail) ") && (i+1 == len(lines) || !strings.HasPrefix(unlabelled(i+1), "  "))
	}
	beside := slices.Clone(rows)
	for away := 1; away <= redLinesAfter; away++ {
		beside = slices.DeleteFunc(beside, func(i int) bool {
			at := i + away
			if isWordedAbove(i) {
				at = i - away
			}
			if at < 0 || at >= len(lines) || greenRow.MatchString(unlabelled(at)) {
				return true
			}
			if len(kept) < room {
				kept[at] = true
			}
			return false
		})
	}
	var said []string
	for i, line := range lines {
		if kept[i] {
			said = append(said, line)
		}
	}
	return said
}
