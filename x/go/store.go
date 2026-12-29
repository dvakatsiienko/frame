package main

import (
	"cmp"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// the handoff store: a flat dir of CSTs, named by one grammar (script/lib/handoff-names.json holds its
// cases). nothing here deletes by age — a stale CST is dima's to see and decide about

var audiences = []string{"any", "cc", "clio", "crow", "codie", "designer", "sixth-sense", "tilde"}

// read-both: an old CST stays addressed to its old audience (never «any»), so no new reader pulls it
var pastAudiences = []string{"ccli", "cclio", "ccrow", "cloud-chat", "coder", "cw", "verifier"} // read-both

func knownAudience(token string) bool {
	return slices.Contains(audiences, token) || slices.Contains(pastAudiences, token)
}

const staleAfter = 7 * 24 * time.Hour

var timestamp = regexp.MustCompile(`^\d{8}T\d{4,6}Z$`)

type name struct {
	Audience string `json:"audience"`
	Author   string `json:"author"`
	Lane     string `json:"lane"`
	Shared   bool   `json:"shared"`
	Slug     string `json:"slug"`
	TS       string `json:"ts"`
}

type stored struct {
	name
	file  string
	path  string
	mtime time.Time
	size  int64
}

func storeRoot() string {
	root := os.Getenv("HANDOFF_STORE_ROOT")
	if root == "" {
		home, _ := os.UserHomeDir()
		root = filepath.Join(home, ".claude", "shelf", "handoffs")
	}
	// a test whose temp root never reached x trashed the real store on 1 Dec (FRM-148): under a test the real one is refused
	// an unknown account home fails closed: the guard cannot tell the real store from a temp one
	// a root above the store holds it too: a delete --all there takes the account's files for good
	if home := passwdHome(); os.Getenv("X_TEST") != "" && (home == "" || dirHolds(root, filepath.Join(home, ".claude", "shelf", "handoffs"))) {
		panic("the real handoff store under X_TEST: set HANDOFF_STORE_ROOT or HOME to a temp dir")
	}
	return filepath.Clean(root)
}

// the home the account owns, read from the user database, so a test's HOME cannot stand in for it
var passwdHome = func() string {
	if u, err := user.Current(); err == nil {
		return u.HomeDir
	}
	return ""
}

// a relative path, a symlink, a store not made yet and a case the disk folds all name the same dir: the deepest part that
// exists is resolved, the rest joined back on, and the two compared case-blind as the mac's disk does. outer holds inner
// when it is inner or a dir above it, read as written or resolved: a home holds the store through its shelf symlink
func dirHolds(outer, inner string) bool {
	resolve := func(path string) string {
		path, _ = filepath.Abs(path)
		rest := ""
		for dir := path; ; dir = filepath.Dir(dir) {
			if real, err := filepath.EvalSymlinks(dir); err == nil {
				return filepath.Join(real, rest)
			}
			if dir == filepath.Dir(dir) {
				return path
			}
			rest = filepath.Join(filepath.Base(dir), rest)
		}
	}
	under := func(o, i string) bool {
		o, i = strings.ToLower(o), strings.ToLower(i)
		return i == o || strings.HasPrefix(i, strings.TrimSuffix(o, string(filepath.Separator))+string(filepath.Separator))
	}
	absOuter, _ := filepath.Abs(outer)
	absInner, _ := filepath.Abs(inner)
	return under(absOuter, absInner) || under(resolve(outer), resolve(inner))
}

// `<for>--<lane>--<topic>--by-<author>--<utc-ts>[-shared].md`, plus the two legacy shapes still in the
// store; a name it cannot fully parse still lists, so no file turns invisible
func parseName(file string) (name, bool) {
	stem, isMD := strings.CutSuffix(file, ".md")
	if !isMD {
		return name{}, false
	}
	stem, shared := strings.CutSuffix(stem, "-shared")
	if parsed, ok := parseCurrent(stem, shared); ok {
		return parsed, true
	}
	return parseLegacy(stem, shared)
}

func parseCurrent(stem string, shared bool) (name, bool) {
	parts := strings.Split(stem, "--")
	if len(parts) != 5 || !timestamp.MatchString(parts[4]) {
		return name{}, false
	}
	author, _ := strings.CutPrefix(parts[3], "by-")
	return name{
		Audience: audienceOr(parts[0]),
		Author:   cmp.Or(author, "any"),
		Lane:     cmp.Or(parts[1], "any"),
		Shared:   shared,
		Slug:     cmp.Or(parts[2], "handoff"),
		TS:       parts[4],
	}, true
}

func parseLegacy(stem string, shared bool) (name, bool) {
	var parts []string
	for part := range strings.SplitSeq(stem, "-") {
		if part != "" {
			parts = append(parts, part)
		}
	}
	if len(parts) == 0 {
		return name{}, false
	}
	legacy := name{Audience: "any", Author: "any", Lane: "any", Shared: shared}
	if timestamp.MatchString(parts[0]) {
		rest := parts[1:]
		if len(rest) > 0 && knownAudience(rest[0]) {
			legacy.Audience, rest = rest[0], rest[1:]
		}
		legacy.Slug, legacy.TS = strings.Join(rest, "-"), parts[0]
		return legacy, true
	}
	body := parts
	if last := parts[len(parts)-1]; timestamp.MatchString(last) {
		body, legacy.TS = parts[:len(parts)-1], last
	}
	// the audience is positional: a two-segment name has none, its first token is the slug
	if len(body) > 1 && knownAudience(body[0]) {
		legacy.Audience, body = body[0], body[1:]
	}
	legacy.Slug = strings.Join(body, "-")
	return legacy, true
}

func audienceOr(token string) string {
	if knownAudience(token) {
		return token
	}
	return "any"
}

// a file addressed to another agent is never pulled by accident
func readableBy(audience, reader string) bool { return audience == "any" || audience == reader }

// listStore answers empty only for a store that is not there yet: its folder is missing while the shelf over it stands. a folder
// that does not read, or a shelf or a store that is a link to nothing, is an error, never «clean»
func listStore(root string) ([]stored, error) {
	found, err := os.ReadDir(root)
	if errors.Is(err, fs.ErrNotExist) {
		_, link := os.Lstat(root)
		_, shelf := os.Stat(filepath.Dir(root))
		if link != nil && shelf == nil {
			return nil, nil
		}
	}
	if err != nil {
		return nil, unreadStore(err)
	}
	var entries []stored
	for _, one := range found {
		parsed, ok := parseName(one.Name())
		if !ok || !one.Type().IsRegular() {
			continue
		}
		// the store is shared: a file can vanish between the read and the stat, another thread pulled it
		info, err := one.Info()
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, unreadStore(err)
		}
		entries = append(entries, stored{parsed, one.Name(), filepath.Join(root, one.Name()), info.ModTime(), info.Size()})
	}
	slices.SortStableFunc(entries, func(a, b stored) int { return b.mtime.Compare(a.mtime) })
	return entries, nil
}

func unreadStore(err error) *Fail {
	return &Fail{Msg: "the handoff store does not read, so what waits in it is not known: " + err.Error(), Next: "ls -la " + quote(filepath.Dir(storeRoot()))}
}

type age struct {
	label string
	stale bool
}

func ageOf(mtime, now time.Time) age {
	elapsed := max(now.Sub(mtime), 0)
	minutes := math.Round(elapsed.Minutes())
	label := fmt.Sprintf("%.0fm", minutes)
	switch {
	case minutes >= 60*36:
		label = fmt.Sprintf("%.0fd", math.Round(minutes/1440))
	case minutes >= 90:
		label = fmt.Sprintf("%.0fh", math.Round(minutes/60))
	}
	return age{label, elapsed > staleAfter}
}

// every verb addressing one file by slug refuses rather than guesses
func pickEntry(slug string, entries []stored) (stored, error) {
	matches := entries
	if slug != "" {
		matches = nil
		for _, e := range entries {
			if strings.Contains(strings.ToLower(e.file), strings.ToLower(slug)) {
				matches = append(matches, e)
			}
		}
	}
	switch {
	case len(matches) == 1:
		return matches[0], nil
	case len(entries) == 0:
		return stored{}, usageFail("handoff store is clean — nothing pending.", "x handoff list")
	case len(matches) == 0:
		return stored{}, usageFail(fmt.Sprintf("no pending handoff matches %q. pending:\n%s", slug, describe(entries)), "x handoff list")
	}
	return stored{}, usageFail("several pending handoffs match — pick one with a slug that is unique:\n"+describe(matches), "x handoff list")
}

func describe(entries []stored) string {
	lines := make([]string, len(entries))
	for i, e := range entries {
		lines[i] = fmt.Sprintf("- %s — for %s · %s lane · by %s · %s old", e.Slug, e.Audience, e.Lane, e.Author, ageOf(e.mtime, time.Now()).label)
	}
	return strings.Join(lines, "\n")
}

// META is the head of a CST and ends where the next top-level heading begins: «run id» also occurs in
// prose further down, and a whole-file search would report one of those
var (
	metaHeading = regexp.MustCompile(`(?i)^#\s+META\b`)
	topHeading  = regexp.MustCompile(`^#\s`)
	// the label is plain, bold or backticked in the CSTs out there; the value is whatever reads as a run
	// id after it (`<surface>·<date>·<slug>`, any ·-joined words), so «none» or prose is no run id at all
	runIDLabel = regexp.MustCompile(`(?i)run\s*(?:id|marker)`)
	runIDValue = regexp.MustCompile(`[\p{L}\p{N}_-]+(?:·[\p{L}\p{N}_-]+)+`)
)

func metaBlock(cst string) *string {
	lines := strings.Split(cst, "\n")
	start := slices.IndexFunc(lines, metaHeading.MatchString)
	if start == -1 {
		return nil
	}
	rest := lines[start+1:]
	if end := slices.IndexFunc(rest, topHeading.MatchString); end != -1 {
		rest = rest[:end]
	}
	block := strings.TrimSpace(strings.Join(append([]string{lines[start]}, rest...), "\n"))
	return &block
}

func parseRunID(meta *string) *string {
	if meta == nil {
		return nil
	}
	for line := range strings.SplitSeq(*meta, "\n") {
		label := runIDLabel.FindStringIndex(line)
		if label == nil {
			continue
		}
		if id := runIDValue.FindString(line[label[1]:]); id != "" {
			return &id
		}
	}
	return nil
}

func readMeta(path string) *string {
	body, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	return metaBlock(string(body))
}

var notSlug = regexp.MustCompile(`[^a-z0-9]+`)

// a field is kebab-cased so it can never carry the `--` that cuts fields, nor smuggle in a -shared suffix
func sanitize(field string) string {
	kebab := strings.Trim(notSlug.ReplaceAllString(strings.ToLower(field), "-"), "-")
	return cmp.Or(strings.TrimSuffix(kebab, "-shared"), "handoff")
}

func buildName(n name) string {
	stem := strings.Join([]string{n.Audience, sanitize(cmp.Or(n.Lane, "any")), sanitize(n.Slug),
		"by-" + sanitize(cmp.Or(n.Author, "any")), n.TS}, "--")
	if n.Shared {
		stem += "-shared"
	}
	return stem + ".md"
}

func utcStamp(at time.Time) string { return at.UTC().Format("20060102T150405Z") }

// a file another thread already pulled is gone, which is all a removal wanted
func discardIfThere(path string) error {
	err := discard(path)
	if _, gone := os.Lstat(path); errors.Is(gone, fs.ErrNotExist) {
		return nil
	}
	return err
}

// a pulled CST goes to the macos trash, so it stays recoverable; a test run never fills the trash
func discard(path string) error {
	if os.Getenv("X_TEST") != "" {
		return os.Remove(path)
	}
	if out, err := exec.Command("trash", path).CombinedOutput(); err != nil {
		return fmt.Errorf("trash %s: %v %s", path, err, strings.TrimSpace(string(out)))
	}
	if exists(path) {
		return fmt.Errorf("trash %s answered with no error and left the file where it was", path)
	}
	return nil
}
