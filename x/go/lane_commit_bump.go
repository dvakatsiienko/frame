package main

import (
	"bytes"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"syscall"
)

// the bump is written before the holds and the gates read the paths, and its undo puts it back on any stop before the
// commit lands: the manifest, and its index entry too past a dry run, which staged nothing in the shared index
// a commit that stops for its mod's tests keeps its bump on the disk, and its second try takes that one up, never a second step
type heldBump struct {
	target      *bumpTarget
	rel, inHead string
	drop        func()
	dropping    sync.Mutex // a signal takes the bump back from a goroutine of its own
	committing  sync.Mutex // held while git makes the commit: only its end says whether the bump landed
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
		h.target, h.drop = bumped, undo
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

// undoOnCut takes the bump back when the call is cut, its waits and its tests minutes long; a cut inside git's own commit waits for its
// end. stop ends the watch
func (h *heldBump) undoOnCut() (stop func()) {
	cut := make(chan os.Signal, 1)
	signal.Notify(cut, os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	ended := make(chan struct{})
	go func() {
		defer close(ended)
		if _, isCut := <-cut; isCut {
			h.committing.Lock()
			h.undo()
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
	var index, inHead string
	if err := r.Step("bump", "the plugin's patch version", func() (string, error) {
		b, said, err := planBump(tree, call.bumpName)
		if err != nil {
			return "", err
		}
		if was, err = os.ReadFile(b.manifest); err != nil {
			return "", err
		}
		// the index entry as it stood, so a stop puts back a staged edit too, never only HEAD's
		staged, _ := git("ls-files", "-s", "--", b.manifest)
		index = staged.out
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
		} else if writeVersion(bumped.manifest, bumped.to, bumped.from) != nil {
			return
		}
		if call.dry {
			return
		}
		// `<mode> <sha> <stage>\t<path>`: the entry before the bump goes back as it was
		if mode, rest, ok := strings.Cut(index, " "); ok {
			if sha, _, ok := strings.Cut(rest, " "); ok {
				_, _ = git("update-index", "--cacheinfo", mode+","+sha+","+rel)
				return
			}
		}
		_, _ = git("reset", "-q", "--", rel)
	}, nil
}

func headBlob(tree, file string) string {
	rel, _ := filepath.Rel(tree, file)
	blob, _ := gitIn(tree, "rev-parse", "-q", "--verify", "HEAD:"+filepath.ToSlash(rel))
	return blob.out
}
