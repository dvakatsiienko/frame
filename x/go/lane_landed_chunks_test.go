package main

import (
	"cmp"
	"encoding/json"
	"maps"
	"path/filepath"
	"strings"
	"testing"
)

// linear's answer to one aliased batch read of tickets, each with its state type; «unreadable» answers no issue
func chunkStatesAnswer(call gqlCall, states map[string]string) string {
	nodes := map[string]any{}
	for alias, id := range call.Variables {
		state := cmp.Or(states[id.(string)], "started")
		if state == "unreadable" {
			nodes[alias] = nil
			continue
		}
		nodes[alias] = map[string]any{"identifier": id, "title": "t", "state": map[string]string{"name": "s", "type": state}}
	}
	data, _ := json.Marshal(map[string]any{"data": nodes})
	return string(data)
}

// a commit for id on origin/main, as a dispatched chunk's pushed step leaves one
func (w landedWorld) commitFor(t *testing.T, id string) {
	t.Helper()
	write(t, filepath.Join(w.repo, id+".txt"), "a step of "+id+"\n")
	gitT(t, w.repo, "add", id+".txt")
	gitT(t, w.repo, "commit", "-q", "-m", "a step", "-m", "- ticket: "+id)
	gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
}

// a sibling chunk counts as merged only when every ticket it names is done or canceled in linear: a chunk still
// running pushes its steps to origin/main, so a commit there is no merge
func TestLandedKeepsASpecWhileASiblingChunkIsOpen(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, want string
		hasCommit  bool
		state      string
	}{
		{"still building, no commit", "waits on FRM-2", false, ""},
		{"in progress with a commit on origin", "waits on FRM-2", true, "started"},
		{"its state did not read", "FRM-2: its state did not read", true, "unreadable"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newLandedWorld(t)
			write(t, filepath.Join(w.repo, ".scratch/lane-1/spec.md"), "# lane 1\n\n## FRM-1 — landed\n\n## FRM-2 — the live chunk\n")
			if c.hasCommit {
				w.commitFor(t, "FRM-2")
			}
			w.states["FRM-2"] = c.state

			envelope, got := w.landed(t, "--apply")

			if !exists(filepath.Join(w.repo, ".scratch/lane-1/spec.md")) {
				t.Fatal("the spec moved while FRM-2 is open")
			}
			if out := linesOf(envelope); !strings.Contains(out, c.want) || got.code != 1 {
				t.Errorf("exit %d, want the spec line red with %q:\n%s", got.code, c.want, out)
			}
		})
	}
}

func TestLandedArchivesASpecWhoseSiblingChunksAreClosed(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, spec string
		states     map[string]string
	}{
		{"a chunk done", "## FRM-2 — landed in the same squash\n", map[string]string{"FRM-2": "completed"}},
		{"a chunk canceled, no commit", "## FRM-2 — dropped\n", map[string]string{"FRM-2": "canceled"}},
		{"a joint chunk done and canceled", "## FRM-2 + FRM-3 — the joint chunk\n", map[string]string{"FRM-2": "completed", "FRM-3": "canceled"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newLandedWorld(t)
			write(t, filepath.Join(w.repo, ".scratch/lane-1/spec.md"), "# lane 1\n\n## FRM-1 — landed\n\n"+c.spec)
			maps.Copy(w.states, c.states)

			envelope, _ := w.landed(t, "--apply")

			if !exists(filepath.Join(w.repo, ".scratch/_archive/lane-1/spec.md")) {
				t.Errorf("the spec stayed though every sibling chunk is closed:\n%s", linesOf(envelope))
			}
		})
	}
}

// a joint chunk with one ticket still open is open, whatever the other's state or commits
func TestLandedReadsAJointSiblingChunkOpenWhileOneTicketIs(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	write(t, filepath.Join(w.repo, ".scratch/lane-1/spec.md"), "# lane 1\n\n## FRM-2 + FRM-3 — the joint chunk\n\n## FRM-1 — the chunk\n")
	w.commitFor(t, "FRM-3")
	w.states["FRM-3"] = "completed"

	envelope, _ := w.landed(t)

	if out := linesOf(envelope); !strings.Contains(out, "waits on FRM-2 + FRM-3") {
		t.Errorf("want the joint sibling read as open while FRM-2 is:\n%s", out)
	}
}
