package main

import (
	"net/http"
	"regexp"
	"strings"
)

// github's own auto-merge is never turned on: a stack cannot take it (gh-stack#504)
const mergeTrailer = "Merged-by: x lane land-on-main"

// the mark of every merge before the verb's rename: the brake reads both
const oldMergeTrailer = "Merged-by: x lane merge-auto"

const renovateExemptTrailer = "Clean-exempt: renovate's own commits, ci is their review"

// the mark of a merge whose commit carries no trailer (github's async merge takes no message)
const mergedLabel = "merged-by-x"

// the mark of a merge that landed another head than the one the gate read: the brake, until dima's typed word
const brakeLabel = "merge-brake"

var prOfSubject = regexp.MustCompile(`\(#(\d+)\)$`)

// a reverted commit is x's own merge when it carries the trailer, or when github says its pr wears the label
func mergedByX(api string, trailered map[string]bool, key, path string) (bool, error) {
	if trailered[key] {
		return true, nil
	}
	if path == "" {
		return false, nil
	}
	type labelled struct {
		Labels []struct {
			Name string `json:"name"`
		} `json:"labels"`
	}
	var prs []labelled
	var target any = &prs
	var one labelled
	if strings.HasPrefix(path, "/pulls/") {
		target = &one
	}
	status, _, err := ghGet(asDima, api+path, target)
	switch {
	// 422: github holds no such commit, as one a branch landing's undo made on the spot
	case status == http.StatusNotFound, status == http.StatusUnprocessableEntity:
		return false, nil
	case err != nil:
		return false, err
	}
	if target == &one {
		prs = []labelled{one}
	}
	for _, pr := range prs {
		for _, label := range pr.Labels {
			if label.Name == mergedLabel {
				return true, nil
			}
		}
	}
	return false, nil
}
