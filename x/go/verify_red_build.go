package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
)

var goPosition = regexp.MustCompile(`:\d+(?::\d+)?:`)

// a go compiler's or vet's own lines stand under the package's header
var goBuildHeader = regexp.MustCompile(`(?m)^# \S+(?: \[\S+\])?$`)

// readBuild tells a swap that does not build from a red: a test that builds the file in a child of its own fails like any other, and
// a command that is no test runner names no test. so go itself is asked, and another compiler is read by its own line about the file
func readBuild(file string, original, mutant []byte, got redRun) redRun {
	if got.ok || got.broken != "" {
		return got
	}
	broken := ""
	if strings.HasSuffix(file, ".go") {
		broken = goBuildBreak(file, original, mutant)
	} else {
		ownLine := regexp.MustCompile(`(?m)^(?:\S*/)?` + regexp.QuoteMeta(filepath.Base(file)) + `:\d+:\d+: error: .+$`)
		broken = ownLine.FindString(ansiColor.ReplaceAllString(got.log, ""))
	}
	if broken != "" {
		got.broken = swapUncompiled + broken
	}
	return got
}

// goBuildBreak is the first line the compiler says of the module with the swap in it and not of the module as it is
func goBuildBreak(file string, original, mutant []byte) string {
	real, err := filepath.EvalSymlinks(file)
	if err != nil {
		return ""
	}
	if real, err = filepath.Abs(real); err != nil {
		return ""
	}
	module := filepath.Dir(real)
	for !exists(filepath.Join(module, "go.mod")) {
		if module == filepath.Dir(module) {
			return ""
		}
		module = filepath.Dir(module)
	}
	scratch, err := os.MkdirTemp("", "x-verify-build-")
	if err != nil {
		return ""
	}
	defer os.RemoveAll(scratch)
	says := func(content []byte) []string {
		swapped, overlay := filepath.Join(scratch, "swapped.go"), filepath.Join(scratch, "overlay.json")
		replaced, _ := json.Marshal(map[string]map[string]string{"Replace": {real: swapped}})
		if os.WriteFile(swapped, content, 0o600) != nil || os.WriteFile(overlay, replaced, 0o600) != nil {
			return nil
		}
		build := exec.Command("go", "build", "-overlay", overlay, "-o", os.DevNull, "./...")
		build.Dir = module
		out, err := build.CombinedOutput()
		if err == nil {
			return nil
		}
		// go names the overlay's file by its own path, or from the module when that is shorter
		named, _ := filepath.Rel(module, real)
		scratchReal, _ := filepath.EvalSymlinks(scratch)
		short, _ := filepath.Rel(module, filepath.Join(scratchReal, "swapped.go"))
		return goCompileLine.FindAllString(strings.NewReplacer(short, named, swapped, named).Replace(string(out)), -1)
	}
	broken := says(mutant)
	if len(broken) == 0 {
		return ""
	}
	// a swap that moves lines moves every break below it, so breaks compare without their position, counted
	was := map[string]int{}
	for _, line := range says(original) {
		was[goPosition.ReplaceAllString(line, ":")]++
	}
	for _, line := range broken {
		key := goPosition.ReplaceAllString(line, ":")
		if was[key] == 0 {
			return strings.TrimPrefix(line, "./")
		}
		was[key]--
	}
	return ""
}
