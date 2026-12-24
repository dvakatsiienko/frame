package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// one change of a text by whole lines: add goes in beside a line or at a part's end, or takes the place of old
type linePatch struct {
	part  string
	add   []string
	after string
	above string
	old   []string
}

// what a patch did: the lines it wrote, by their place in the new text, and those it took
type patched struct {
	text    string
	heading string
	at      int
	add     []string
	old     []string
}

// the run stamp closes a body or a plan: a part's end is above it
const runStamp = "⸻"

func (p linePatch) apply(text string) (patched, string) {
	lines := strings.Split(text, "\n")
	part := textPart{to: len(lines)}
	if p.part != "" {
		found, why := findPart(text, p.part)
		if why != "" {
			return patched{}, why
		}
		part = found
	}
	bare := func(line string) string { return strings.TrimRight(line, " \t\r") }
	// each place in the part where the wanted lines stand
	placesOf := func(want []string) []int {
		var at []int
		for i := part.from; i+len(want) <= part.to; i++ {
			if slices.EqualFunc(lines[i:i+len(want)], want, func(line, wanted string) bool { return bare(line) == bare(wanted) }) {
				at = append(at, i)
			}
		}
		return at
	}
	from, to := 0, 0
	switch anchor := p.after + p.above; {
	case p.old != nil || anchor != "":
		want := p.old
		if want == nil {
			want = []string{anchor}
		}
		at := placesOf(want)
		// a heading shown in a fence is an example of the line meant
		if fenced := fencedLines(text); p.old == nil && len(at) > 1 {
			if outside := slices.DeleteFunc(slices.Clone(at), func(i int) bool { return fenced[i] }); len(outside) > 0 {
				at = outside
			}
		}
		if len(at) != 1 {
			return patched{}, fmt.Sprintf("%d places read «%s», one must", len(at), strings.Join(want, "\n"))
		}
		from, to = at[0], at[0]+len(want)
		if p.after != "" {
			from = to
		} else if p.above != "" {
			to = from
		}
	default:
		from = part.to
		fenced := fencedLines(text)
		for i := part.to - 1; i >= part.from; i-- {
			if strings.HasPrefix(lines[i], runStamp) && !fenced[i] {
				from = i
				break
			}
		}
		for from > part.from && strings.TrimSpace(lines[from-1]) == "" {
			from--
		}
		to = from
	}
	below := fencedLines(text)[to:]
	add := slices.Clone(p.add)
	// a line ends as the one it replaces or stands beside; the last line of a text may carry none
	beside := from
	if from == to {
		beside--
	}
	if beside = max(0, min(beside, len(lines)-2)); len(lines) > 1 && strings.HasSuffix(lines[beside], "\r") {
		for i := range add {
			add[i] += "\r"
		}
		if to == len(lines) {
			add[len(add)-1] = strings.TrimSuffix(add[len(add)-1], "\r")
			if from > 0 && from == to && !strings.HasSuffix(lines[from-1], "\r") {
				lines[from-1] += "\r"
			}
		}
	}
	whole := strings.Join(slices.Concat(lines[:from], add, lines[to:]), "\n")
	// a fence left open would hide each heading below it, a sign's too
	for i, isFenced := range fencedLines(whole)[from+len(add):] {
		if isFenced && !below[i] {
			return patched{}, "the text below would stand in a code fence, from «" + strings.TrimSpace(lines[to+i]) + "» on: a new fence goes in whole, its closing line too"
		}
	}
	return patched{text: whole, heading: part.heading, at: from, add: p.add, old: slices.Clone(lines[from:to])}, ""
}

// told is the answer: the old and the new lines, with two lines around them
func (p patched) told() ordered {
	lines := strings.Split(p.text, "\n")
	out := ordered{{"line", p.at + 1}, {"new", strings.Join(p.add, "\n")}}
	if len(p.old) > 0 {
		out = append(out, kv{"old", strings.TrimRight(strings.Join(p.old, "\n"), "\r")})
	}
	if p.heading != "" {
		out = append(out, kv{"part", p.heading})
	}
	end := min(len(lines), p.at+len(p.add)+2)
	return append(out, kv{"around", strings.Join(lines[max(0, p.at-2):end], "\n")})
}

func (p patched) board(target string) string {
	rows := []string{ui.ok.Render("✓ ") + ui.fg.Render(target) + ui.dim.Render(fmt.Sprintf("  line %d  %s", p.at+1, printable(p.heading)))}
	for _, line := range p.old {
		rows = append(rows, ui.er.Render("− ")+printable(strings.TrimRight(line, "\r")))
	}
	for _, line := range p.add {
		rows = append(rows, ui.ok.Render("+ ")+printable(line))
	}
	return strings.Join(rows, "\n")
}

func patchAddLine(r *Run, args []string, flags Flags) (any, error) {
	patch := linePatch{part: flagString(flags, "part"), after: flagString(flags, "after"), above: flagString(flags, "before")}
	if patch.after != "" && patch.above != "" {
		return nil, usageFail("--after and --before name one place each: pass one", "x patch-md add-line --help")
	}
	if patch.part+patch.after+patch.above == "" {
		return nil, usageFail("name where the line goes: a --part, or the line it stands beside", "x patch-md add-line "+quote(args[0])+" --part '<heading>' --line-file <file>")
	}
	return patchLines(r, args[0], "add-line", patch, flags)
}

func patchChangeLine(r *Run, args []string, flags Flags) (any, error) {
	source := flagString(flags, "from-file")
	old, err := os.ReadFile(source)
	if err != nil || strings.TrimSpace(string(old)) == "" {
		return nil, usageFail(source+" is missing or empty: it holds the old line, whole", "x patch-md change-line --help")
	}
	return patchLines(r, args[0], "change-line", linePatch{part: flagString(flags, "part"), old: linesOfInput(old)}, flags)
}

func linesOfInput(raw []byte) []string {
	return strings.Split(strings.TrimRight(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n"), "\n")
}

// the new line comes from a file or a pipe, never an argument, where a shell eats a `$` and a backtick
func patchLines(r *Run, target, verb string, patch linePatch, flags Flags) (any, error) {
	source := flagString(flags, "line-file")
	raw, err := os.ReadFile(source)
	if source == "" {
		if info, statErr := os.Stdin.Stat(); statErr != nil || info.Mode()&os.ModeCharDevice != 0 {
			return nil, usageFail("the new line comes from --line-file or a pipe", "x patch-md "+verb+" --help")
		}
		raw, err = io.ReadAll(os.Stdin)
	}
	if err != nil {
		return nil, usageFail("the new line did not read: "+err.Error(), "x patch-md "+verb+" --help")
	}
	if strings.TrimSpace(string(raw)) == "" {
		return nil, usageFail("the new line is empty, and this verb takes no line out", "x patch-md "+verb+" --help")
	}
	patch.add = linesOfInput(raw)
	done, err := patchTarget(r, target, verb, patch, flags)
	if err != nil && (source == "" || isStream(source)) {
		// a piped line may be its writer's only copy
		return nil, keepPiped(err, raw)
	}
	return done, err
}

func keepPiped(err error, raw []byte) error {
	path := filepath.Join(replacedDir(), "line-"+time.Now().UTC().Format("20060102T150405.000000")+".md")
	if made := os.MkdirAll(replacedDir(), 0o755); made != nil || os.WriteFile(path, raw, 0o644) != nil {
		return err
	}
	fail, isFail := errors.AsType[*Fail](err)
	if !isFail {
		return fmt.Errorf("%w; the piped line is kept in %s", err, path)
	}
	kept := *fail
	kept.Msg += "; the piped line is kept in " + path
	return &kept
}

func patchTarget(r *Run, target, verb string, patch linePatch, flags Flags) (any, error) {
	if ticketShape.MatchString(target) {
		return patchTicket(r, target, patch, flags)
	}
	if flagString(flags, "changed") != "" || flagString(flags, "as") != "" {
		return nil, usageFail("--changed and --as belong to a ticket, and "+target+" is a file", "x patch-md "+verb+" --help")
	}
	done, err := patchFile(target, func(text string) (patched, error) {
		done, why := patch.apply(text)
		if why != "" {
			return done, &Fail{Refused: true, Msg: target + ": " + why + "; nothing was written", Next: "read " + quote(target) + ", then name the line or the part as it stands"}
		}
		return done, nil
	})
	if err != nil {
		return nil, err
	}
	r.Board(done.board(target))
	return append(ordered{{"file", target}}, done.told()...), nil
}

// patchFile is the one door x changes a line of a file through. a link stays a link and its target takes the text, the mode stays; bytes
// that are not the ones read, right before the rename, are a peer's and stand
func patchFile(path string, change func(text string) (patched, error)) (patched, error) {
	real := realFile(path)
	info, err := os.Stat(real)
	if err != nil {
		return patched{}, &Fail{Msg: "cannot read " + path + ": " + err.Error(), Next: "ls -l " + quote(path)}
	}
	if !info.Mode().IsRegular() {
		return patched{}, usageFail(path+" is no file", "ls -l "+quote(path))
	}
	release, err := lockIn(".file-" + textSum(real) + ".lock")
	if err != nil {
		return patched{}, err
	}
	defer release()
	was, err := os.ReadFile(real)
	if err != nil {
		return patched{}, &Fail{Msg: "cannot read " + path + ": " + err.Error(), Next: "ls -l " + quote(path)}
	}
	done, err := change(string(was))
	if err != nil || done.text == string(was) {
		return done, err
	}
	whole := filepath.Join(filepath.Dir(real), fmt.Sprintf(".%s.x-%d", filepath.Base(real), os.Getpid()))
	err = writeBeside(whole, []byte(done.text), info.Mode().Perm())
	if err == nil {
		waitForTest("X_PATCH_WAIT")
		if now, readErr := os.ReadFile(real); readErr != nil || !bytes.Equal(now, was) {
			err = &Fail{Refused: true, Msg: path + " changed while the line was put in; what stands there now stays, nothing was written", Next: "the same call again"}
		} else {
			err = os.Rename(whole, real)
		}
	}
	if err != nil {
		if gone := os.Remove(whole); gone != nil && !errors.Is(gone, os.ErrNotExist) {
			err = errors.Join(err, gone)
		}
		if _, isFail := errors.AsType[*Fail](err); !isFail {
			err = &Fail{Msg: "cannot write " + path + ": " + err.Error(), Next: "ls -l " + quote(path)}
		}
		return patched{}, err
	}
	return done, nil
}

func writeBeside(path string, body []byte, mode os.FileMode) error {
	if err := os.WriteFile(path, body, mode); err != nil {
		return err
	}
	// a new file's mode is cut by the umask
	return os.Chmod(path, mode)
}

// waitForTest runs the script a test names between a read and its write, where a peer's edit falls
func waitForTest(name string) {
	if script := os.Getenv(name); isTestBuild && script != "" {
		_, _ = run("", nil, "", "sh", "-c", script)
	}
}

/* a ticket */

// what only a signer or a dispatch writes: ticket-sign.ts, x lane dispatch, dima
var signerLine = regexp.MustCompile(`^\s*(?:#+\s*signed\s*$|✍️|✏️ changed\b|🚀 dispatched\b|merge: pre-approved)`)

func patchTicket(r *Run, id string, patch linePatch, flags Flags) (any, error) {
	what := strings.TrimSpace(flagString(flags, "changed"))
	if strings.ContainsAny(what, "\r\n") {
		return nil, usageFail("--changed is one line", "x patch-md --help")
	}
	touched := slices.Concat(patch.add, patch.old)
	if at := slices.IndexFunc(touched, signerLine.MatchString); at >= 0 {
		return nil, &Fail{Refused: true, Msg: "«" + strings.TrimSpace(touched[at]) + "» belongs to a sign: this verb never writes one, nor changes it; nothing was written", Next: "ticket-sign.ts signs, x lane dispatch dispatches"}
	}
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	release, err := lockTicket(id)
	if err != nil {
		return nil, err
	}
	defer release()
	adds, removes, unclaimed := bodyClaim(actor, id)
	input := map[string]any{}
	mergeOwner(input, adds, removes)
	var done patched
	var before bodyIssue
	wrote, err := writeBody(r, bodyWrite{actor: actor, id: id, source: "the new text", next: "x linear read " + id, input: input, restamp: true, text: func(held bodyIssue) (string, error) {
		before = held
		var err error
		done, err = patchBody(id, deref(held.Description), what, patch)
		return done.text, err
	}})
	if err != nil {
		return nil, err
	}
	if err := recordPatch(id, before, wrote); err != nil {
		fmt.Fprintln(os.Stderr, "the write landed, but its record did not: "+err.Error())
	}
	r.Board(done.board(id + ", as " + actor))
	out := append(ordered{{"actor", actor}, {"id", id}, {"updatedAt", wrote.stamp}, {"sign", wrote.state}}, done.told()...)
	if unclaimed != "" {
		out = append(out, kv{"unclaimed", unclaimed})
	}
	if wrote.why != "" {
		out = append(out, kv{"reason", wrote.why})
	}
	return append(out, wrote.notes()...), nil
}

// takesANumber says which wish number a new line would hold beside another line, and the next free one
func (p linePatch) takesANumber(id, body string) string {
	stands := ownWishes(id, body)
	for _, name := range ownWishes(id, strings.Join(p.old, "\n")) {
		if at := slices.Index(stands, name); at >= 0 {
			stands = slices.Delete(stands, at, at+1)
		}
	}
	free := 1
	for _, name := range slices.Concat(ownWishes(id, body), citedOf(id, body)) {
		n, _ := strconv.Atoi(name[1:])
		free = max(free, n+1)
	}
	for _, name := range ownWishes(id, strings.Join(p.add, "\n")) {
		if slices.Contains(stands, name) {
			return fmt.Sprintf("another line holds %s already, the next free number is W%d", name, free)
		}
		stands = append(stands, name)
	}
	return ""
}

// citedOf is each of the ticket's own numbers a text names at all: a verdict or a struck line may hold one no wish line does
func citedOf(id, text string) (names []string) {
	for wish := range citedIDs(id, text) {
		if name, isOwn := strings.CutPrefix(wish, id+":"); isOwn {
			names = append(names, name)
		}
	}
	return names
}

// patchBody changes a ticket's text and, on a signed one, adds the ✏️ line that says so with the new text's hash
func patchBody(id, body, what string, patch linePatch) (patched, error) {
	refuse := func(why, next string) (patched, error) {
		return patched{}, &Fail{Refused: true, Msg: id + ": " + why + "; nothing was written", Next: next}
	}
	if why := patch.takesANumber(id, body); why != "" {
		return refuse(why, "the same call with that number")
	}
	done, why := patch.apply(body)
	if why != "" {
		return refuse(why, "x linear read "+id+" --part '<heading>'")
	}
	_, was, signed := signedBlock(body)
	_, now, stillSigned := signedBlock(done.text)
	state, _, _ := bodySign(body)
	switch {
	case signed != stillSigned || was != now:
		return refuse("the line stands in its ## signed block, which only a signer writes", "ticket-sign.ts")
	case !signed && what != "":
		return refuse("it is not signed, so there is no sign to tell of the change", "the same call without --changed")
	case !signed:
		return done, nil
	case what == "":
		return refuse("it is signed, so the change is told beside the sign", "the same call with --changed '<what changed>'")
	case state == signNoHash:
		return refuse("its ## signed block names no body hash, so this line would put one over a text nobody signed", "ticket-sign.ts")
	case state == signDrifted:
		return refuse("its text moved since its sign, and a new line would cover that too", "x linear sign-check "+id)
	}
	done.text = withSignLine(done.text, "✏️ changed "+time.Now().Format("2006-01-02")+" — "+what+" · body "+bodySignHash(done.text))
	return done, nil
}

// recordPatch notes the change as this session's, and moves its own pulled file along when that holds no edit. what stood there before
// goes first, as somebody's: a line dima typed since the last read is his, never a part of the patch
func recordPatch(id string, before bodyIssue, wrote writtenBody) error {
	text := wrote.sent
	if wrote.restamped || wrote.updatedAt == wrote.stamp {
		text = wrote.savedBody.text
	}
	release, err := lockPulls()
	if err != nil {
		return err
	}
	if err = noteText(id, before.UpdatedAt, deref(before.Description), ""); err == nil {
		err = noteChange(id, wrote.stamp, text, setterName(), true)
	}
	cache, state := readPull(pullFile(id))
	release()
	if err != nil || state != knownPull || cache.ID != id {
		return err
	}
	_, err = writePull(pull{ID: id, File: pullFile(id), UpdatedAt: wrote.stamp, Size: max(cache.Size, len(text)), Base: &text}, text)
	return err
}
