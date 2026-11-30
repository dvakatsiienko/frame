package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// FRM-572: a bytes lane's spec lives in bytes and heads its chunk as an h1; landed finds it there
func TestLandedReadsAnH1SpecInTheLanesOwnRepo(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	write(t, filepath.Join(w.repo, ".scratch/lane-1/spec.md"), "# FRM-1 — the chunk\n\n### exit lines\n\n1. a line\n")
	frame := repo(t)

	envelope, got := runLinear(t, w.server, []string{"X_STATE=" + w.state, "X_FRAME_ROOT=" + frame, stubPackageManager(t)}, "lane", "landed", "FRM-1", "--repo", w.repo)

	if out := linesOf(envelope); !strings.Contains(out, "lane-1 is not archived") {
		t.Fatalf("exit %d: want the spec found in the lane's repo\n%s", got.code, out)
	}
}

// an h1 section, with no h2 of its id, keeps its own h2s and stops at the next h1
func TestAnH1SpecSectionRunsToTheNextH1(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	write(t, filepath.Join(dir, ".scratch/f/spec.md"), "# the lane\n\n# BYT-9\n\n### exit lines\n\n1. the line\n\n## notes\n\nkept\n\n# BYT-10\n\n1. not this\n")

	paths, section := laneSpecSection(dir, "BYT-9")

	if len(paths) != 1 || !strings.Contains(section, "kept") || strings.Contains(section, "not this") {
		t.Fatalf("paths %v, section:\n%s", paths, section)
	}
}

// a spec titled with the id as its h1 keeps its chunk under the id's h2, which ends at the next h1
func TestAnH2SpecHeadingWinsOverAnH1Title(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	write(t, filepath.Join(dir, ".scratch/f/spec.md"), "# FRM-9 — the lane\n\nsolution prose\n\n## FRM-9 — exit lines\n\n1. the line\n\n# FRM-10\n\n1. not this\n")

	_, section := laneSpecSection(dir, "FRM-9")

	if !strings.Contains(section, "1. the line") || strings.Contains(section, "solution prose") || strings.Contains(section, "not this") {
		t.Fatalf("section:\n%s", section)
	}
}
