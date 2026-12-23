package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"time"
)

// a pull is one file's: the text linear held when it was read, and what x itself last put into the file. it sits in
// `linear/pulls/<hash of the file's real path>.json`, so a pull of the same ticket to another file moves nothing here
type pull struct {
	ID        string `json:"id"`
	File      string `json:"file"`
	UpdatedAt string `json:"updatedAt"`
	Size      int    `json:"size"`
	// nil when linear's text at that stamp is not known: then the stamp alone says whether the ticket moved
	Base *string `json:"base,omitempty"`
	// a hash of the text x itself last wrote to the file: any other text there is an edit
	Wrote string `json:"wrote,omitempty"`
	// the file's own time at the write, unix nanoseconds: a source older than it was not edited from this text
	At int64 `json:"at,omitempty"`
}

func pullFile(id string) string {
	return filepath.Join(stateDir(), "linear", "bodies", os.Getenv("CLAUDE_CODE_SESSION_ID"), id+".md")
}

func pullsDir() string { return filepath.Join(stateDir(), "linear", "pulls") }

func realFile(file string) string {
	if abs, err := filepath.Abs(file); err == nil {
		file = abs
	}
	return realPathOf(file)
}

func pullPath(file string) string {
	return filepath.Join(pullsDir(), textSum(realFile(file))+".json")
}

func textSum(text string) string {
	sum := sha256.Sum256([]byte(text))
	return fmt.Sprintf("%x", sum[:8])
}

type pullState int

const (
	noPull pullState = iota
	// a record that does not read is no word on the file: it never falls back to another pull
	brokenPull
	knownPull
)

func readPull(file string) (pull, pullState) {
	raw, err := os.ReadFile(pullPath(file))
	if errors.Is(err, fs.ErrNotExist) {
		return oldPull(file)
	}
	var p pull
	if err != nil || json.Unmarshal(raw, &p) != nil || p.ID == "" || p.File != realFile(file) {
		return pull{}, brokenPull
	}
	return p, knownPull
}

func (p pull) holdsEdit(text []byte) bool { return textSum(string(text)) != p.Wrote }

// until 6 Jan 2027, then it goes with pulls.json: the one map of every pull before FRM-785, read and never written
func oldPulls() map[string]pull {
	pulls := map[string]pull{}
	if raw, err := os.ReadFile(filepath.Join(stateDir(), "linear", "pulls.json")); err == nil {
		_ = json.Unmarshal(raw, &pulls)
	}
	return pulls
}

func oldPull(file string) (pull, pullState) {
	real := realFile(file)
	text, err := os.ReadFile(real)
	if err != nil {
		return pull{}, noPull
	}
	var found []pull
	for key, p := range oldPulls() {
		if !filepath.IsAbs(p.File) || realPathOf(p.File) != real {
			continue
		}
		p.ID, _, _ = strings.Cut(key, "@")
		p.File = real
		if !p.holdsEdit(text) {
			base := string(text)
			p.Base = &base
			if info, err := os.Stat(real); err == nil {
				p.At = info.ModTime().UnixNano()
			}
			return p, knownPull
		}
		found = append(found, p)
	}
	if len(found) != 1 {
		return pull{}, noPull
	}
	return found[0], knownPull
}

// one lock over every record: each hold is a few file calls, and a check, its file and its record never mix with a peer's
func lockPulls() (release func(), err error) {
	if err := os.MkdirAll(pullsDir(), 0o755); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(filepath.Join(pullsDir(), ".lock"), os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		return nil, errors.Join(err, lock.Close())
	}
	return func() { _ = lock.Close() }, nil
}

// savePull lands a record whole, inside the lock
func savePull(p pull) error {
	if info, err := os.Stat(p.File); err == nil {
		p.At = info.ModTime().UnixNano()
	}
	raw, err := json.MarshalIndent(p, "", "  ")
	if err != nil {
		return err
	}
	path := pullPath(p.File)
	whole := fmt.Sprintf("%s.%d.tmp", path, os.Getpid())
	if err := os.WriteFile(whole, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(whole, path)
}

// writePull is the one writer of a pulled file: it never writes over an edit, and a file x holds no record of is one.
// isEdit says the file held one, and then nothing was written
func writePull(p pull, text string) (isEdit bool, err error) {
	if info, err := os.Stat(p.File); err == nil && !info.Mode().IsRegular() {
		return false, os.WriteFile(p.File, []byte(text), 0o644)
	}
	if err := os.MkdirAll(filepath.Dir(p.File), 0o755); err != nil {
		return false, err
	}
	release, err := lockPulls()
	if err != nil {
		return false, err
	}
	defer release()
	p.File = realFile(p.File)
	held, err := os.ReadFile(p.File)
	switch {
	case errors.Is(err, fs.ErrNotExist):
	case err != nil:
		return false, err
	case len(held) > 0 && string(held) != text:
		if last, state := readPull(p.File); state != knownPull || last.holdsEdit(held) {
			return true, nil
		}
	}
	if err := os.WriteFile(p.File, []byte(text), 0o644); err != nil {
		return false, err
	}
	p.Wrote = textSum(text)
	return false, savePull(p)
}

func editFail(id, file string) *Fail {
	next := "x linear body " + id + " --to <another file>; or trash " + quote(file) + " to drop what it holds, then pull again"
	msg := file + " holds text x never pulled"
	if _, state := readPull(file); state == knownPull {
		msg = file + " holds an edit not yet set"
		next = "x linear body " + id + " --set " + quote(file) + "; or " + next
	}
	return &Fail{Refused: true, Msg: msg + "; nothing was written", Next: next}
}

// pullOf is the pull a source is judged by: its own file's. a source x never pulled, an edit written beside the session's own
// pull, is judged by that pull only when it is the younger of the two; else nothing says which text it was edited from
func pullOf(id, source string) (pull, *Fail) {
	own, state := readPull(source)
	if state == knownPull && own.ID != id {
		return pull{}, &Fail{Refused: true, Msg: source + " was pulled from " + own.ID + ", not " + id + "; nothing was written", Next: "x linear body " + own.ID + " --set " + quote(source)}
	}
	if state == knownPull {
		return own, nil
	}
	if state == noPull {
		cache, cached := readPull(pullFile(id))
		info, err := os.Stat(source)
		if cached == knownPull && cache.ID == id && err == nil && cache.At != 0 && info.ModTime().UnixNano() >= cache.At {
			return cache, nil
		}
	}
	return pull{}, &Fail{Refused: true, Msg: "no pull of " + id + " says which text " + source + " was edited from; nothing was written", Next: theirsNext(id, source)}
}

func (p pull) movedTo(current bodyIssue) bool {
	return current.UpdatedAt != p.UpdatedAt && (p.Base == nil || deref(current.Description) != *p.Base)
}

// theirsNext ends in a set that keeps both texts: the fresh pull is the file the edit goes into, so no merge is written here
func theirsNext(id, source string) string {
	theirs := quote(source + ".theirs")
	return "x linear body " + id + " --to " + theirs + ", put your edit into that file, then x linear body " + id + " --set " + theirs
}

// movedNext: a sign stamps the session's own pull alone, so a stamped one can't move to another file: the edit and the sign are
// done again on a fresh pull
func movedNext(id, source, text string, p pull) string {
	_, now, signed := signedBlock(text)
	_, was, _ := signedBlock(deref(p.Base))
	if signed && now != was && realFile(source) == realFile(pullFile(id)) {
		return "keep your edit aside, trash " + quote(source) + ", x linear body " + id + ", put the edit in again and sign again"
	}
	return theirsNext(id, source)
}

// a pull untouched this long is no session's live edit
const pullKept = 14 * 24 * time.Hour

// prunePulls drops each record whose file is gone or untouched for pullKept, and that file when it sits in x's own bodies dir; a
// file that holds an edit stays with its record and is named; keep is the file this call works on
func prunePulls(now time.Time, keep string) (edited []string) {
	release, err := lockPulls()
	if err != nil {
		return nil
	}
	defer release()
	bodies := realFile(filepath.Join(stateDir(), "linear", "bodies")) + string(filepath.Separator)
	keep = realFile(keep)
	prune := func(p pull, dropRecord func()) {
		if p.File == keep {
			return
		}
		info, err := os.Stat(p.File)
		if err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				dropRecord()
			}
			return
		}
		if now.Sub(info.ModTime()) < pullKept {
			return
		}
		text, err := os.ReadFile(p.File)
		if err != nil || p.holdsEdit(text) {
			edited = append(edited, p.File)
			return
		}
		dropRecord()
		if strings.HasPrefix(p.File, bodies) {
			_ = os.Remove(p.File)
			_ = os.Remove(filepath.Dir(p.File))
		}
	}
	paths, _ := filepath.Glob(filepath.Join(pullsDir(), "*.json"))
	for _, path := range paths {
		var p pull
		if raw, err := os.ReadFile(path); err == nil && json.Unmarshal(raw, &p) == nil && p.File != "" {
			prune(p, func() { _ = os.Remove(path) })
		}
	}
	for _, p := range oldPulls() {
		if filepath.IsAbs(p.File) && p.Wrote != "" {
			p.File = realPathOf(p.File)
			if !exists(pullPath(p.File)) {
				prune(p, func() {})
			}
		}
	}
	slices.Sort(edited)
	return slices.Compact(edited)
}

// recordSet makes what a set wrote the new base of its source and of the session's own pull, which ticket-sign.ts stamps. a file
// edited meanwhile keeps its text; an own pull that held another edit keeps its record too and is named
func recordSet(id, source, sent string, p pull, saved savedBody) (edited []string, err error) {
	text := sent
	if saved.restamped {
		text = saved.text
	}
	p.ID, p.Base = id, nil
	// a line typed between the write and the read carries another stamp: that text was never seen by whoever edits next
	if saved.updatedAt == p.UpdatedAt {
		p.Base = &saved.text
	}
	p.Size = max(p.Size, len(text))
	err = func() error {
		release, err := lockPulls()
		if err != nil {
			return err
		}
		defer release()
		own := p
		own.File, own.Wrote = realFile(source), textSum(sent)
		if held, err := os.ReadFile(own.File); err == nil && text != sent && string(held) == sent {
			if err := os.WriteFile(own.File, []byte(text), 0o644); err != nil {
				return err
			}
			own.Wrote = textSum(text)
		}
		return savePull(own)
	}()
	cache := pullFile(id)
	if realFile(cache) == realFile(source) {
		return nil, err
	}
	p.File = cache
	isEdit, cacheErr := writePull(p, text)
	if isEdit {
		edited = []string{cache}
	}
	return edited, errors.Join(err, cacheErr)
}
