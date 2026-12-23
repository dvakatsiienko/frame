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
	ID   string `json:"id"`
	File string `json:"file"`
	// the session that pulled or set it: another one's edit of the same path stems from a text this record does not know
	Session   string `json:"session,omitempty"`
	UpdatedAt string `json:"updatedAt"`
	Size      int    `json:"size"`
	// nil when linear's text at that stamp is not known: then the stamp alone says whether the ticket moved
	Base *string `json:"base,omitempty"`
	// the lines somebody else put into linear's text, or took out of it, since this file was first pulled: an edit written elsewhere
	// that lacks one of the first or holds one of the second still stems from an older text
	Gained []string `json:"gained,omitempty"`
	Lost   []string `json:"lost,omitempty"`
	// a hash of the text x itself last wrote to the file: any other text there is an edit
	Wrote string `json:"wrote,omitempty"`
	// the file's own time at the write, unix nanoseconds: a source older than it was not edited from this text
	At int64 `json:"at,omitempty"`
}

func pullSession() string { return os.Getenv("CLAUDE_CODE_SESSION_ID") }

func pullFile(id string) string {
	return filepath.Join(stateDir(), "linear", "bodies", pullSession(), id+".md")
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
		p.ID, p.Session, _ = strings.Cut(key, "@")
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
func lockPulls() (release func(), err error) { return lockIn(".lock") }

// lockTicket spans a whole set or insert: a second one of this mac waits, then finds the ticket moved
func lockTicket(id string) (release func(), err error) { return lockIn("." + id + ".lock") }

func lockIn(name string) (release func(), err error) {
	if err := os.MkdirAll(pullsDir(), 0o755); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(filepath.Join(pullsDir(), name), os.O_CREATE|os.O_RDWR, 0o644)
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
// seen is linear's text as it stood before this call wrote any of its own
func writePull(p pull, seen, text string) (isEdit bool, err error) {
	if isStream(p.File) {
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
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return false, err
	}
	last, state := readPull(p.File)
	if len(held) > 0 && string(held) != text && (state != knownPull || last.holdsEdit(held)) {
		return true, nil
	}
	// a file moved aside leaves its record, and the edit in it still stems from there
	if state == knownPull && last.ID == p.ID {
		p.Gained, p.Lost = last.othersLines(seen, text)
	}
	if err := os.WriteFile(p.File, []byte(text), 0o644); err != nil {
		return false, err
	}
	p.Wrote, p.Session = textSum(text), pullSession()
	return false, savePull(p)
}

func editFail(id, file string) *Fail {
	next := "x linear body " + id + " --to <another file>; or trash " + quote(file) + " to drop what it holds, then pull again"
	msg := file + " holds text x never pulled"
	if last, state := readPull(file); state == knownPull {
		msg = file + " holds an edit of " + last.ID + " not yet set"
		next = "x linear body " + last.ID + " --set " + quote(file) + "; or " + next
	}
	return &Fail{Refused: true, Msg: msg + "; nothing was written", Next: next}
}

// pullOf is the pull a source is judged by. its own record knows the text it was edited from when this session pulled or set it for
// this ticket. any other source, an edit written beside the session's own pull, is judged by that pull, unless it is older or still
// stands on a text the pull replaced; then nothing says which text it was edited from
func pullOf(id, source, text string) (pull, *Fail) {
	fail := &Fail{Refused: true, Msg: "no pull of " + id + " says which text " + source + " was edited from; nothing was written", Next: freshNext(id, source, text, text)}
	cache, cached := readPull(pullFile(id))
	isJudge := cached == knownPull && cache.ID == id && cache.At != 0 && !cache.isBehind(text)
	if isStream(source) {
		if isJudge {
			return cache, nil
		}
		return pull{}, fail
	}
	own, state := readPull(source)
	info, err := os.Stat(source)
	if err != nil || state == brokenPull {
		return pull{}, fail
	}
	isJudge = isJudge && info.ModTime().UnixNano() >= cache.At
	if state == knownPull && own.ID == id {
		isMine := own.Session == pullSession()
		// the file was written again from a newer pull only if it holds all that came between the two
		isJudge = isJudge && own.Base != nil && cache.Base != nil && !(pull{Base: own.Base}).behindOf(*cache.Base, text)
		if isMine && !(isJudge && cache.At > own.At) {
			return own, nil
		}
	}
	// a body pulled from another ticket and set on this one by mistake reads more like that ticket than like this one
	isAnothers := state == knownPull && own.ID != id && own.Base != nil && linesShared(text, *own.Base) > linesShared(text, deref(cache.Base))
	if !isJudge || isAnothers {
		return pull{}, fail
	}
	return cache, nil
}

// behindOf says a text lacks a line linear's text gained since this pull, or holds one it lost
func (p pull) behindOf(now, text string) bool {
	was, has := lineSet(deref(p.Base)), lineSet(now)
	for line := range has {
		if !was[line] {
			p.Gained = append(p.Gained, line)
		}
	}
	for line := range was {
		if !has[line] {
			p.Lost = append(p.Lost, line)
		}
	}
	return p.isBehind(text)
}

// isStream: a pipe or a heredoc. zsh hands a heredoc over as a file, so the path says it too
func isStream(path string) bool {
	info, err := os.Stat(path)
	return strings.HasPrefix(path, "/dev/") || err == nil && !info.Mode().IsRegular()
}

func linesShared(a, b string) int {
	shared, other := 0, lineSet(b)
	for line := range lineSet(a) {
		// each ticket has the same headings
		if other[line] && !strings.HasPrefix(line, "#") {
			shared++
		}
	}
	return shared
}

// othersLines carries the two lists on over a pull or a set: what linear's text gained or lost since the last base was not this
// session's doing; a line the new text settles, kept or dropped by whoever saw it, leaves its list
func (p pull) othersLines(seen, text string) (gained, lost []string) {
	now, was, has := lineSet(text), lineSet(deref(p.Base)), lineSet(seen)
	if p.Base == nil {
		was = has
	}
	collect := func(listed []string, from, not map[string]bool, isKept bool) []string {
		all := map[string]bool{}
		for _, line := range listed {
			all[line] = true
		}
		for line := range from {
			all[line] = all[line] || !not[line]
		}
		var kept []string
		for line, isOthers := range all {
			if isOthers && now[line] == isKept {
				kept = append(kept, line)
			}
		}
		slices.Sort(kept)
		return kept
	}
	return collect(p.Gained, has, was, true), collect(p.Lost, was, has, false)
}

// isBehind says a text still stems from what this pull's base replaced. the file's time alone can't say it: an old edit saved once
// more is young
func (p pull) isBehind(text string) bool {
	now := lineSet(text)
	return slices.ContainsFunc(p.Gained, func(line string) bool { return !now[line] }) ||
		slices.ContainsFunc(p.Lost, func(line string) bool { return now[line] })
}

func lineSet(text string) map[string]bool {
	set := map[string]bool{}
	for _, line := range nonBlank(text) {
		set[strings.TrimSpace(line)] = true
	}
	return set
}

func (p pull) movedTo(current bodyIssue) bool {
	return current.UpdatedAt != p.UpdatedAt && (p.Base == nil || deref(current.Description) != *p.Base)
}

// theirsNext ends in a set that keeps both texts: the fresh pull is the file the edit goes into, so no merge is written here
func theirsNext(id, source string) string {
	// a pipe has no file beside it
	if isStream(source) {
		source = pullFile(id)
	}
	theirs := quote(source + ".theirs")
	return "x linear body " + id + " --to " + theirs + ", put your edit into that file, then x linear body " + id + " --set " + theirs
}

// freshNext is the way out for an edit whose base is gone. ticket-sign.ts stamps the session's own pull alone, so on a signed
// ticket the edit goes there, never to a `.theirs` no sign can reach
func freshNext(id, source, text, current string) string {
	if !isSigned(text) && !isSigned(current) {
		return theirsNext(id, source)
	}
	if isOwnPull(id, source) {
		return "keep your edit aside, trash " + quote(source) + ", x linear body " + id + ", put the edit in again, " + signNext(id)
	}
	return "x linear body " + id + ", put your edit into " + quote(pullFile(id)) + ", " + signNext(id)
}

func signNext(id string) string {
	return "stamp it with ticket-sign.ts changed, then x linear body " + id + " --set " + quote(pullFile(id))
}

func isSigned(body string) bool {
	_, _, signed := signedBlock(body)
	return signed
}

func isOwnPull(id, source string) bool { return realFile(source) == realFile(pullFile(id)) }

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
		if !info.Mode().IsRegular() {
			dropRecord()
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
func recordSet(id, source, seen, sent string, p pull, saved savedBody) (edited []string, err error) {
	text := sent
	if saved.restamped {
		text = saved.text
	}
	p.Gained, p.Lost = p.othersLines(seen, text)
	p.ID, p.Base = id, nil
	// a line typed between the write and the read carries another stamp: that text was never seen by whoever edits next
	if saved.updatedAt == p.UpdatedAt {
		p.Base = &saved.text
	}
	p.Size = max(p.Size, len(text))
	err = func() error {
		if isStream(source) {
			return nil
		}
		release, err := lockPulls()
		if err != nil {
			return err
		}
		defer release()
		own := p
		own.File, own.Wrote, own.Session = realFile(source), textSum(sent), pullSession()
		if held, err := os.ReadFile(own.File); err == nil && text != sent && string(held) == sent {
			if err := os.WriteFile(own.File, []byte(text), 0o644); err != nil {
				return err
			}
			own.Wrote = textSum(text)
		}
		return savePull(own)
	}()
	cache := pullFile(id)
	if isOwnPull(id, source) {
		return nil, err
	}
	p.File = cache
	isEdit, cacheErr := writePull(p, seen, text)
	if isEdit {
		edited = []string{cache}
	}
	return edited, errors.Join(err, cacheErr)
}
