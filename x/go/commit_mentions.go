package main

import (
	"cmp"
	"regexp"
	"slices"
	"strings"
	"sync"
)

// what the commits of a history name: other commits, by a sha or by git's quoted subject. x's own undo line and git's revert are told
// apart from a person's words

var (
	// what an undo line calls the one commit it reverts: the branch, its tip, and what the landing came in on
	undoneLanding  = regexp.MustCompile(`^(.+) at ([0-9a-f]{7,40})(?:, past [0-9a-f ]{7,})?$`)
	quotedSubject  = regexp.MustCompile(`^(Revert|Reapply) "(.+)"(?: \(#\d+\))?$`)
	revertsExactly = regexp.MustCompile(`(?m)^This reverts commit ([0-9a-f]{7,40})\b`)
	shaInWords     = regexp.MustCompile(`(?i)\b[0-9a-f]{7,40}\b`)
	// what an undo came in on, and the side a reverted merge kept, stay where they are
	keptSide = regexp.MustCompile(`, reversing\s+changes made to [0-9a-f]+`)
	cameInOn = regexp.MustCompile(`( at [0-9a-f]{7,40}), past [0-9a-f ]{7,}`)
)

const mentionGrep = `[0-9a-f]{7}|^(Revert|Reapply) "`

// mention is a commit that names others
type mention struct {
	sha, subject string
	names        []string
	// each subject its own quotes, `Revert "Revert "a""` both of them
	quotes []string
	// a revert or a reapply by git's own subject or body, whatever it was made of
	isUndo bool
	// the one commit it reverts, when that is all git did in it
	reverts string
	// the landing x's own undo line took back, by its tip
	undoes string
}

// a sweep asks for every branch and commit it meets, and each read walks the whole history: one read for each place it stands at
var mentionsRead sync.Map

// mentionsIn are the commits those places hold that name others, the oldest first; ok is false when git did not answer
func mentionsIn(repo string, places ...string) (mentions []mention, ok bool) {
	at := repo + " " + strings.Join(places, " ")
	if read, ok := mentionsRead.Load(at); ok {
		return read.([]mention), true
	}
	listed, _ := gitIn(repo, append(append([]string{"log", "--topo-order", "--reverse", "-E", "-i", "--grep=" + mentionGrep, "--format=%H%x00%s%x00%b%x01"}, places...), "--")...)
	if !listed.ok {
		return nil, false
	}
	said := strings.NewReplacer("\x00", " ", "\x01", " ").Replace(listed.out)
	known := knownCommits(repo, shaInWords.FindAllString(strings.ToLower(said), -1))
	for entry := range strings.SplitSeq(listed.out, "\x01") {
		sha, rest, _ := strings.Cut(strings.TrimSpace(entry), "\x00")
		if sha == "" {
			continue
		}
		subject, body, _ := strings.Cut(rest, "\x00")
		mentions = append(mentions, mentionOf(repo, sha, subject, body, known))
	}
	mentionsRead.Store(at, mentions)
	return mentions, true
}

func mentionOf(repo, sha, subject, body string, known func(name string) (namedCommit, bool)) mention {
	m := mention{sha: sha, subject: subject}
	add := func(name string) {
		if c, isKnown := known(name); isKnown && !slices.Contains(m.names, c.sha) {
			m.names = append(m.names, c.sha)
		}
	}
	for _, name := range shaInWords.FindAllString(strings.ToLower(cameInOn.ReplaceAllString(keptSide.ReplaceAllString(subject+"\n"+body, ""), "$1")), -1) {
		add(name)
	}
	for said := subject; ; {
		quoted := quotedSubject.FindStringSubmatch(said)
		if quoted == nil {
			break
		}
		said = quoted[2]
		m.quotes = append(m.quotes, said)
		// git calls the revert of a `Revert "a"` by the name of a
		if quoted[1] == "Reapply" {
			m.quotes = append(m.quotes, `Revert "`+said+`"`)
		}
	}
	exact := revertsExactly.FindAllStringSubmatch(body, -1)
	m.isUndo = len(exact)+len(m.quotes) > 0
	if len(exact) != 1 {
		return m
	}
	reverted, isKnown := known(exact[0][1])
	if isKnown && len(reverted.parents) == 1 {
		m.reverts = reverted.sha
	}
	// a reworded undo names its landing by the commit made for it alone
	if landing := undoneLanding.FindStringSubmatch(reverted.subject); landing != nil {
		if m.undoes = gitSha(repo, landing[2]); m.undoes != "" && !slices.Contains(m.names, m.undoes) {
			m.names = append(m.names, m.undoes)
		}
	}
	return m
}

// namedCommit is a commit a message names, short or whole
type namedCommit struct {
	sha, subject string
	parents      []string
}

func knownCommits(repo string, names []string) func(name string) (namedCommit, bool) {
	var known []namedCommit
	read := func(asked ...string) bool {
		got, _ := gitIn(repo, append(append([]string{"log", "--no-walk=unsorted", "--ignore-missing", "--format=%H%x00%P%x00%s"}, asked...), "--")...)
		for _, row := range nonBlank(got.out) {
			parts := strings.SplitN(row, "\x00", 3)
			known = append(known, namedCommit{sha: parts[0], parents: strings.Fields(parts[1]), subject: parts[2]})
		}
		return got.ok
	}
	// a name two objects share stops the whole read
	if names = slices.Compact(slices.Sorted(slices.Values(names))); len(names) > 0 && !read(names...) {
		for _, name := range names {
			read(name)
		}
	}
	slices.SortFunc(known, func(a, b namedCommit) int { return cmp.Compare(a.sha, b.sha) })
	return func(name string) (namedCommit, bool) {
		at, _ := slices.BinarySearchFunc(known, name, func(c namedCommit, name string) int { return cmp.Compare(c.sha, name) })
		if at < len(known) && strings.HasPrefix(known[at].sha, name) {
			return known[at], true
		}
		return namedCommit{}, false
	}
}
