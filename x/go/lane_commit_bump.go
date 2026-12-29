package main

import (
	"bytes"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"sync"
	"syscall"
)

// the bump is written before the holds and the gates read the paths, and its undo puts it back on any stop before the
// commit lands: the manifest, and its index entry too past a dry run, which staged nothing in the shared index
// a commit that stops for its mod's tests keeps its bump on the disk, and its second try takes that one up, never a second step
type heldBump struct {
	target            *bumpTarget
	tree, rel, inHead string
	drop              func()
	dropping          sync.Mutex // a signal takes the bump back from a goroutine of its own
	gitRuns           sync.Mutex // held while git stages or commits: only its end says what stands in the index, and whether the bump landed
	unstage           func()
	made              string // this call's own commit, set before gitRuns is given back
}

func (h *heldBump) take(r *Run, tree string, call commitCall, paths []string) (bumped *bumpTarget, withManifest []string, err error) {
	h.dropping.Lock()
	defer h.dropping.Unlock()
	if h.target != nil {
		if h.stands(tree) {
			if !slices.Contains(paths, h.rel) {
				paths = append(paths, h.rel)
			}
			return h.target, paths, nil
		}
		// a peer's version stands there now, or a peer's commit took ours along: this commit steps from what stands
		h.target, h.drop = nil, nil
	}
	bumped, paths, undo, err := bumpForCommit(r, tree, call, paths)
	if err == nil && bumped != nil {
		h.target, h.drop, h.tree = bumped, undo, tree
		h.rel, _ = filepath.Rel(tree, bumped.manifest)
		h.inHead = headBlob(tree, bumped.manifest)
	}
	return bumped, paths, err
}

func (h *heldBump) stands(tree string) bool {
	raw, err := os.ReadFile(h.target.manifest)
	if err != nil || headBlob(tree, h.target.manifest) != h.inHead {
		return false
	}
	found := versionLine.FindSubmatch(raw)
	return found != nil && string(found[2]) == h.target.to
}

// undoOnCut takes the bump back when the call is cut, its waits and its tests minutes long; a cut while git stages or
// commits waits for its end, and nothing starts after it. stop ends the watch
func (h *heldBump) undoOnCut() (stop func()) {
	cut := make(chan os.Signal, 1)
	signal.Notify(cut, os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	ended := make(chan struct{})
	go func() {
		defer close(ended)
		if _, isCut := <-cut; isCut {
			h.gitRuns.Lock()
			h.dropping.Lock()
			unstage := h.unstage
			h.dropping.Unlock()
			if unstage != nil {
				unstage()
			}
			h.undo()
			if h.made != "" {
				fmt.Fprintf(os.Stderr, "x: this call was cut, and its commit had landed already: %s stands, nothing after it ran\n", h.made)
			}
			os.Exit(130)
		}
	}()
	return func() {
		signal.Stop(cut)
		close(cut)
		// a cut taken a moment ago ends the call from there
		<-ended
	}
}

// commitMade notes this call's own commit while git's turn is still held: a cut reads it, and a peer's commit is never taken for it
func (h *heldBump) commitMade(got result) {
	if !got.ok {
		return
	}
	if made := committedAs.FindAllStringSubmatch(got.out, -1); len(made) > 0 {
		h.made = made[len(made)-1][1]
	} else {
		h.made, _ = head()
	}
}

func (h *heldBump) unstageOnCut(putBack func()) {
	h.dropping.Lock()
	defer h.dropping.Unlock()
	h.unstage = putBack
}

// undo takes the bump back once; a landed one is in HEAD, so its drop leaves it there
func (h *heldBump) undo() {
	h.dropping.Lock()
	defer h.dropping.Unlock()
	if h.drop != nil {
		h.drop()
		h.drop = nil
	}
}

func bumpForCommit(r *Run, tree string, call commitCall, paths []string) (bumped *bumpTarget, withManifest []string, undo func(), err error) {
	if call.bumpName == "" {
		r.skip("bump", "refresh")
		return nil, paths, func() {}, nil
	}
	var was, ours []byte
	var inHead string
	if err := r.Step("bump", "the plugin's patch version", func() (string, error) {
		b, said, err := planBump(tree, call.bumpName)
		if err != nil {
			return "", err
		}
		if was, err = os.ReadFile(b.manifest); err != nil {
			return "", err
		}
		if err := writeVersion(b.manifest, b.from, b.to); err != nil {
			return "", err
		}
		if ours, err = os.ReadFile(b.manifest); err != nil {
			return "", err
		}
		inHead = headBlob(tree, b.manifest)
		bumped = &b
		return said, nil
	}); err != nil {
		return nil, paths, nil, err
	}
	rel, _ := filepath.Rel(tree, bumped.manifest)
	if !slices.Contains(paths, rel) {
		paths = append(paths, rel)
	}
	return bumped, paths, func() {
		// a peer's version since then, on the disk or in HEAD, is no bump of ours to take back; other bytes under our version, the
		// format step's or a peer's, stay and lose the bump alone
		now, err := os.ReadFile(bumped.manifest)
		if err != nil || headBlob(tree, bumped.manifest) != inHead {
			return
		}
		if bytes.Equal(now, ours) {
			_ = os.WriteFile(bumped.manifest, was, 0o644)
		} else {
			_ = writeVersion(bumped.manifest, bumped.to, bumped.from)
		}
	}, nil
}

func headBlob(tree, file string) string {
	rel, _ := filepath.Rel(tree, file)
	blob, _ := gitIn(tree, "rev-parse", "-q", "--verify", "HEAD:"+filepath.ToSlash(rel))
	return blob.out
}
