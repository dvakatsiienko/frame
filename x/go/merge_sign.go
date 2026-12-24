package main

import (
	"cmp"
	"crypto/sha256"
	"fmt"
	"os"
	"path"
	"regexp"
	"slices"
	"strings"
)

var (
	ticketOfBranch = regexp.MustCompile(`(?i)^codie/((?:FRM|BYT|PK)-\d+)(?:-|$)`)
	ticketOfBody   = regexp.MustCompile(`(?m)^[ \t*-]*ticket:[ \t]*([A-Z]+-\d+)\b`)
	fenceLine      = regexp.MustCompile("^[ \t]*(`{3,}|~{3,})(.*)$") // any indent: a fence nested in a list is a fence
	fenceOnItem    = regexp.MustCompile("^[ \t]*(?:(?:[*+-]|\\d+[.)])[ \t]+)+(`{3,}|~{3,})(.*)$")
	signedHeading  = regexp.MustCompile(`(?m)^## signed\s*$`)
	nextHeading    = regexp.MustCompile(`(?m)^## `)
	signedBodyHash = regexp.MustCompile(`· body ([0-9a-f]{8})\s*$`)
	preApproved    = regexp.MustCompile(`(?m)^merge: pre-approved\s*$`)
	lastSign       = regexp.MustCompile(`(?m)^✍️ (?:re-)?signed\b`)
	cancelled      = regexp.MustCompile(`(?m)^🚫 cancelled\b`)
	resignPending  = regexp.MustCompile(`(?m)^✍️ re-sign pending\b`)
)

// what a chunk's sign says about a self-edit; held lets it merge without dima's word
type chunkSign struct {
	held   bool
	detail string
}

// every ticket a pr names, its branch's first: any case in a branch, text after a body's id, never a fenced id
func ticketsOfPr(branch, body string) (tickets []string) {
	if m := ticketOfBranch.FindStringSubmatch(branch); m != nil {
		tickets = append(tickets, strings.ToUpper(m[1]))
	}
	for _, m := range ticketOfBody.FindAllStringSubmatch(outsideFences(body), -1) {
		tickets = append(tickets, m[1])
	}
	return tickets
}

// fencedLines says of each line, as strings.Split cuts them, whether it stands in a fence or draws one. markdown's own rule: a line of
// three or more backticks or tildes opens one, on a bullet's own line too, a bare run of the same mark as long closes it, an unclosed one runs to the end
func fencedLines(body string) []bool {
	fenced, _ := readFences(body)
	return fenced
}

// readFences also names the line a fence nobody closed opens on, -1 when each is closed
func readFences(body string) (fenced []bool, unclosed int) {
	open, unclosed := "", -1
	for line := range strings.SplitSeq(body, "\n") {
		line = strings.TrimRight(line, "\r")
		m := fenceLine.FindStringSubmatch(line)
		if m == nil && open == "" {
			m = fenceOnItem.FindStringSubmatch(line)
		}
		opens := open == "" && m != nil && !(m[1][0] == '`' && strings.Contains(m[2], "`"))
		fenced = append(fenced, open != "" || opens)
		switch {
		case opens:
			open, unclosed = m[1], len(fenced)-1
		case open != "" && m != nil && m[1][0] == open[0] && len(m[1]) >= len(open) && strings.TrimSpace(m[2]) == "":
			open, unclosed = "", -1
		}
	}
	return fenced, unclosed
}

func outsideFences(body string) string {
	var kept strings.Builder
	fenced := fencedLines(body)
	for i, line := range strings.SplitAfter(body, "\n") {
		if !fenced[i] {
			kept.WriteString(line)
		}
	}
	return kept.String()
}

func ticketOfPr(pr pullHead) string {
	if tickets := ticketsOfPr(pr.Head.Ref, pr.Body); len(tickets) > 0 {
		return tickets[0]
	}
	return ""
}

// the raw merge's one door on a lane with no sixth sense (his tick o36): his word stands in for a clean that nobody was
// asked to write; a clean on another head, a sixth sense on the dispatch or a ticket that did not read opens nothing
func (d *mergeDecision) wordOpens(pr pullHead, c mergeCheck) mergeCheck {
	if !d.dimaOK || c.OK || !c.noClean {
		return c
	}
	closed := func(why string) mergeCheck {
		c.Detail += "; --dima-ok opens nothing: " + why
		return c
	}
	ticket := ticketOfPr(pr)
	if ticket == "" {
		return closed("no ticket on " + pr.Head.Ref + " or in the pr body, so no dispatch to read")
	}
	actor, err := actorOf(Flags{})
	if err != nil {
		return closed(ticket + " did not read: " + err.Error())
	}
	issue, err := fetchBody(actor, ticket)
	if err != nil {
		return closed(ticket + " did not read: " + err.Error())
	}
	body := ""
	if issue.Description != nil {
		body = *issue.Description
	}
	switch {
	case heldDispatch(body) == "":
		return closed(ticket + " holds no dispatch")
	case dispatchOf(body).hasSixthSense:
		return closed(ticket + "'s dispatch names a sixth sense")
	}
	c.OK, c.Detail = true, "no sixth sense on "+ticket+"'s dispatch, dima's word on #"+d.PR+", typed (--dima-ok)"
	return c
}

// the sign lives in linear, never the pr: a pr body is codie's to write
func signOf(pr pullHead, signs map[string]chunkSign) (chunkSign, error) {
	// a sign pre-approves a self-edit, and any Bash line can point the read at a server that forges one
	if !isTestBuild && os.Getenv("X_LINEAR_URL") != "" {
		return chunkSign{detail: "X_LINEAR_URL is set, so no sign reads: linear here is not the real one"}, nil
	}
	ticket := ticketOfPr(pr)
	if ticket == "" {
		return chunkSign{detail: "no ticket on " + pr.Head.Ref + " or in the pr body, so no sign to read"}, nil
	}
	if sign, read := signs[ticket]; read {
		return sign, nil
	}
	actor, err := actorOf(Flags{})
	if err != nil {
		return chunkSign{}, err
	}
	issue, err := fetchBody(actor, ticket)
	if err != nil {
		return chunkSign{}, err
	}
	body := ""
	if issue.Description != nil {
		body = *issue.Description
	}
	sign := readSign(ticket, body)
	signs[ticket] = sign
	return sign, nil
}

// the self-edit's wait, "" when the pr edits no self path or its chunk's sign pre-approved it
func (d *mergeDecision) selfWait(pr pullHead, self []string) (string, error) {
	if len(self) == 0 {
		return "", nil
	}
	// his word on the pr merged covers every layer under it: a stack lands whole
	if d.dimaOK {
		d.Sign = "dima's word on #" + d.PR + ", typed (--dima-ok)"
		return "", nil
	}
	sign, err := signOf(pr, d.signs)
	if err != nil {
		return "", err
	}
	if sign.held {
		d.Sign = sign.detail
		return "", nil
	}
	return "self-edit, needs dima's word — " + strings.Join(self, ", ") + "; " + sign.detail +
		"; once his own prompt names #" + d.PR + " or he ticks an orbit ask «⚠️ merge " + path.Base(d.Repo) + "#" + d.PR + "»: x lane land-on-main " + d.PR + " --apply --dima-ok " + d.PR, nil
}

// what a ticket's last body hash says about the body above its sign block
const (
	signMatch   = "match"
	signDrifted = "drifted"
	signNoHash  = "no hash"
)

var (
	// a markdown link linear writes over a bare id, url or file word (the autolink [FTR.md:985](<http://FTR.md:985>)) after the write
	linkRewrite = regexp.MustCompile(`\[([^\[\]\n]+)\]\(([^)\s]+)\)`)
	bareID      = regexp.MustCompile(`^(?:FRM|BYT|PK)-\d+$`)
	// linear links an id only to that id's own issue page in our workspace; any other target is an edit
	issueURL = regexp.MustCompile(`^https://linear\.app/x-com/issue/((?:FRM|BYT|PK)-\d+)(?:/[^\s)]*)?$`)
	angleURL = regexp.MustCompile(`<(https?://[^>\s]+)>`)
	// linear backslash-escapes markdown punctuation on save; ticket-sign.ts's LINEAR_ESCAPE is the same pattern
	linearEscape = regexp.MustCompile("\\\\([!-/:-@\\[-`{-~])")
)

// unescaped takes linear's save-time escapes out, the form ticket-sign.ts hashes
func unescaped(text string) string { return linearEscape.ReplaceAllString(text, "$1") }

// signedSpan is where the ## signed block that closes a body stands: its heading's start, then the block's own bytes up to the
// next heading. an earlier heading sits in a quote or a fence, so the last one counts, for every reader and writer of a sign alike
func signedSpan(body string) (head, from, to int, ok bool) {
	all := signedHeading.FindAllStringIndex(body, -1)
	if all == nil {
		return 0, 0, 0, false
	}
	at := all[len(all)-1]
	to = len(body)
	if next := nextHeading.FindStringIndex(body[at[1]:]); next != nil {
		to = at[1] + next[0]
	}
	return at[0], at[1], to, true
}

func signedBlock(body string) (above, block string, ok bool) {
	head, from, to, ok := signedSpan(body)
	return body[:head], body[from:to], ok
}

// asSigned folds linear's link rewrite and escapes back to the bare text and trims trailing blank lines to the one blank
// line every live sign hashed over (measured 2026-10-30: 12 of 12 stored hashes end in "\n\n")
func asSigned(above string) string {
	folded := linkRewrite.ReplaceAllStringFunc(above, func(link string) string {
		m := linkRewrite.FindStringSubmatch(link)
		if target := issueURL.FindStringSubmatch(m[2]); m[1] == m[2] || "http://"+m[1] == strings.Trim(m[2], "<>") || (bareID.MatchString(m[1]) && target != nil && target[1] == m[1]) {
			return m[1]
		}
		return link
	})
	folded = unescaped(angleURL.ReplaceAllString(folded, "$1"))
	if trimmed := strings.TrimRight(folded, "\n"); trimmed != "" {
		return trimmed + "\n\n"
	}
	return folded
}

// dispatchMarkLine is a line a dispatch writes into a body, in exactly the shape it is written in: the 🚀 line (a date, the lane, the
// codie, then the base and the sixth sense when it has them; a lane and a codie are one word each), or the ↩️ one that takes it back to Todo (a date, then the why and the
// left asks when it names them), with the blank line after it. a line carrying anything more, scope typed after its fields included,
// is text, and moves the hash
var dispatchMarkLine = regexp.MustCompile(`(?m)^(?:🚀 dispatched \d{4}-\d{2}-\d{2} — [^,\s]+, codie \S+?(?:, main:[0-9a-f]+)?(?:, sixth sense \S+)?|↩️ back to Todo \d{4}-\d{2}-\d{2}(?: — [^\n]* · left: [^\n]*)?)$(?:\n\n?|\z)`)

// stripDispatchMarks takes those lines out: a quick dispatch writes its 🚀 line above `## signed`, so it would move the hash of a
// text that did not change in scope
func stripDispatchMarks(text string) string { return dispatchMarkLine.ReplaceAllString(text, "") }

// signForms are the hashes a text may carry in a sign or a seal: raw, normalized, the legacy stamp's, and each of the first two
// again with the dispatch marks taken out, and the legacy one of the stripped text; bodySignHash is the one new stamps write
func signForms(above string) []string {
	stripped := stripDispatchMarks(above)
	return []string{shortHash(above), shortHash(asSigned(above)), shortHash(unescaped(above)), shortHash(stripped), shortHash(asSigned(stripped)), shortHash(unescaped(stripped))}
}

// bodySignHash is the hash x's sign reader compares for a text: the normalized form of what sits above its closing
// ## signed heading, or of the whole text when it has none
func bodySignHash(text string) string {
	if above, _, ok := signedBlock(text); ok {
		text = above
	}
	return shortHash(asSigned(stripDispatchMarks(text)))
}

func shortHash(text string) string { return fmt.Sprintf("%x", sha256.Sum256([]byte(text)))[:8] }

// bodySign reads the last «· body <hash>» line of the closing sign block against the body above it. the sign holds
// on the raw body's hash, the normalized one, or the legacy stamp's (only linear's escapes taken out); now is the raw body's
func bodySign(body string) (state, stored, now string) {
	above, block, ok := signedBlock(body)
	if !ok {
		return signNoHash, "", ""
	}
	for line := range strings.Lines(block) {
		if m := signedBodyHash.FindStringSubmatch(line); m != nil {
			stored = m[1]
		}
	}
	now = shortHash(above)
	switch {
	case stored == "":
		return signNoHash, "", now
	case slices.Contains(signForms(above), stored):
		return signMatch, stored, now
	}
	return signDrifted, stored, now
}

// a pre-approval belongs to the sign above it, so a re-sign without one voids an older one: the block from its last sign
// line on, and that line ("" when the block holds none, and the whole block counts)
func signSince(block string) (since, line string) {
	signs := lastSign.FindAllStringIndex(block, -1)
	if signs == nil {
		return block, ""
	}
	since = block[signs[len(signs)-1][0]:]
	line, _, _ = strings.Cut(since, "\n")
	return since, strings.TrimRight(line, "\r")
}

// the sign line a body's merge grant hangs on, as readSign grants it: none after a cancel or a pending re-sign, or with
// no merge: pre-approved line after the last sign
func signGrant(body string) (line string, ok bool) {
	_, block, found := signedBlock(body)
	if !found {
		return "", false
	}
	since, line := signSince(block)
	if cancelled.MatchString(since) || resignPending.MatchString(since) || !preApproved.MatchString(since) {
		return "", false
	}
	return line, true
}

var signLine = regexp.MustCompile(`^✍️ (?:re-)?signed `)

// what a body set would add of dima's word against the ticket's current body: a sign line it lacks word for word, whatever
// its date, or a merge grant it holds where the current body grants none or from another sign; "" when it adds none
func newSignIn(current, body string) string {
	held := map[string]bool{}
	for line := range strings.Lines(current) {
		held[strings.TrimRight(line, "\r\n")] = true
	}
	for line := range strings.Lines(body) {
		if line = strings.TrimRight(line, "\r\n"); signLine.MatchString(line) && !held[line] {
			return "a sign line the ticket's body lacks: " + line
		}
	}
	if grant, ok := signGrant(body); ok {
		if was, wasOK := signGrant(current); !wasOK || was != grant {
			return "a merge grant the ticket's body does not hold, from «" + cmp.Or(grant, "the ## signed block") + "»"
		}
	}
	return ""
}

// x-mod-guard's judge of a body set: a sign or a merge grant is written through clio's shape-lane, so a file adding one is refused; a body
// that adds neither needs no read of linear, and a linear that does not read counts the file as new
func linearSignCheck(r *Run, args []string, flags Flags) (any, error) {
	id := args[0]
	if err := checkIDs(args, "linear sign-check"); err != nil {
		return nil, err
	}
	source, _ := flags["body-file"].(string)
	body, err := os.ReadFile(source)
	if err != nil {
		return nil, usageFail("cannot read "+source, "x linear sign-check "+id+" --body-file <file>")
	}
	r.Open(id)
	_, hasGrant := signGrant(string(body))
	hasLine := false
	for line := range strings.Lines(string(body)) {
		hasLine = hasLine || signLine.MatchString(line)
	}
	if !hasLine && !hasGrant {
		r.Done("no sign line, no merge grant", "")
		return map[string]any{"id": id, "newSign": false, "hash": bodySignHash(string(body))}, nil
	}
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	var current bodyIssue
	r.Wait("reading "+id+" as "+actor, func() { current, err = fetchBody(actor, id) })
	if err != nil {
		return nil, &Fail{Msg: id + "'s current body did not read, so the file counts as a new sign: " + err.Error(), Next: "x linear read " + id}
	}
	if why := newSignIn(ptrText(current.Description), string(body)); why != "" {
		return nil, &Fail{Refused: true, Msg: "the file holds " + why + "; a sign is clio's, written through her clio:shape-lane skill", Next: "hand " + id + " to clio: she signs it through clio:shape-lane, never through a body file"}
	}
	r.Done("adds no sign", "")
	return map[string]any{"id": id, "newSign": false, "hash": bodySignHash(string(body))}, nil
}

func ptrText(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}

// the hash covers the body through the newline before ## signed, first 8 hex of its sha256, as clio signs it;
// the last «· body <hash>» line in the block is the one that holds
func readSign(ticket, body string) chunkSign {
	_, block, ok := signedBlock(body)
	if !ok {
		return chunkSign{detail: ticket + " carries no ## signed block"}
	}
	since, _ := signSince(block)
	// a cancel after the last sign voids it; a later re-sign starts `since` past the cancel
	if cancelled.MatchString(since) {
		return chunkSign{detail: ticket + "'s last sign was cancelled (a 🚫 cancelled line follows it): re-sign it"}
	}
	// a scope moved after the sign blocks the chunk until his re-sign (pm body.md)
	if resignPending.MatchString(since) {
		return chunkSign{detail: ticket + "'s last sign waits for a re-sign (a ✍️ re-sign pending line follows it)"}
	}
	if !preApproved.MatchString(since) {
		return chunkSign{detail: ticket + "'s last sign holds no merge: pre-approved"}
	}
	state, last, now := bodySign(body)
	switch {
	case state == signNoHash:
		return chunkSign{detail: ticket + "'s sign names no body hash"}
	case state == signDrifted:
		return chunkSign{detail: fmt.Sprintf("%s's body changed after its last signed line (body %s, now %s): re-sign it", ticket, last, now)}
	case isDevBuild():
		return chunkSign{detail: ticket + " pre-approved, but this land-on-main is a dev build: a self-edit merges only through main's build, run from the main checkout"}
	}
	return chunkSign{held: true, detail: ticket + " pre-approved at the sign, body " + now}
}

// a pr that edits land-on-main must never be gated by its own code: the shim's stamp, and x/go as the binary's tree
// holds it read against origin/main, a git failure counting as dev. a pr head's binary can drop this check, so
// the merge runs from the main checkout; in the test binary the override stands in
func isDevBuild() bool {
	if mergeTestEnvOn() {
		if forced, set := os.LookupEnv("X_DEV_BUILD"); set {
			return forced != ""
		}
	}
	if devBuild != "" {
		return true
	}
	got, _ := gitIn(sourceDir(), "diff", "--quiet", "origin/main", "--", ".")
	return !got.ok
}

// any Bash line can set X_TEST, and an env var in a real run would swap what the merge gates read: only the test binary listens
func mergeTestEnvOn() bool {
	return isTestBuild && os.Getenv("X_TEST") != ""
}
