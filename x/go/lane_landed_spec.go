package main

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const archived = "_archive"

// the ticket ids a lane spec names as its chunks, in order, each once
// the spec's chunks, each the ids its heading names: a joint `## FRM-436 + FRM-424` heading is one chunk of two
func specChunks(spec string) [][]string {
	raw, _ := os.ReadFile(spec)
	var chunks [][]string
	for _, m := range chunkHeading.FindAllStringSubmatch(string(raw), -1) {
		ids := strings.Split(m[1], " + ")
		if !slices.ContainsFunc(chunks, func(c []string) bool { return slices.Equal(c, ids) }) {
			chunks = append(chunks, ids)
		}
	}
	return chunks
}

var chunkHeading = regexp.MustCompile(`(?m)^##? ((?:FRM|BYT|PK)-\d+(?: \+ (?:FRM|BYT|PK)-\d+)*)\b`)

// openChunks names the spec's other chunks whose tickets are not all done or canceled in linear: a dispatched chunk
// pushes its steps to origin/main while it still runs, so a commit there is no merge
func openChunks(flags Flags, spec, id string) (open []string, err error) {
	var others [][]string
	var ids []string
	for _, chunk := range specChunks(spec) {
		if !slices.Contains(chunk, id) {
			others, ids = append(others, chunk), append(ids, chunk...)
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	closed := map[string]bool{}
	actor, err := actorOf(flags)
	if err == nil {
		var issues []rawIssue
		issues, err = fetchIssues(actor, ids, "")
		for _, issue := range issues {
			closed[issue.Identifier] = issue.State.Type == "completed" || issue.State.Type == "canceled"
		}
	}
	for _, chunk := range others {
		if !slices.ContainsFunc(chunk, func(other string) bool { return !closed[other] }) {
			continue
		}
		open = append(open, strings.Join(chunk, " + "))
	}
	return open, err
}

// the archived spec that holds § id, beside the main checkout's other specs
func archivedSpec(main, id string) string {
	specs, _ := filepath.Glob(filepath.Join(main, ".scratch", archived, "*", "spec.md"))
	head := specHead(id)
	for _, spec := range specs {
		if raw, err := os.ReadFile(spec); err == nil && head.Match(raw) {
			return spec
		}
	}
	return ""
}
