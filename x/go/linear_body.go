package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// a pull is remembered per ticket and session: where its body went, the updatedAt it was read at and its size
type pull struct {
	File      string `json:"file"`
	UpdatedAt string `json:"updatedAt"`
	Size      int    `json:"size"`
	// a hash of the text x itself last wrote to File, so a later call tells an edit of the file from an old pull
	Wrote string `json:"wrote,omitempty"`
}

var (
	wishNumber = regexp.MustCompile(`W\d+$`)
	wishHome   = regexp.MustCompile(`(?:PK|FRM|BYT)-\d+`)
)

// a session's pull is its own: a peer's pull of the same ticket moves neither my record nor my file
func pullKey(id string) string {
	if session := os.Getenv("CLAUDE_CODE_SESSION_ID"); session != "" {
		return id + "@" + session
	}
	return id
}

func pullFile(id string) string {
	return filepath.Join(stateDir(), "linear", "bodies", os.Getenv("CLAUDE_CODE_SESSION_ID"), id+".md")
}

func pullsPath() string { return filepath.Join(stateDir(), "linear", "pulls.json") }

func readPulls() map[string]pull {
	pulls := map[string]pull{}
	if raw, err := os.ReadFile(pullsPath()); err == nil {
		_ = json.Unmarshal(raw, &pulls)
	}
	return pulls
}

// a pull older than this is no session's live edit: its record goes, and its file when x pulled it to its own dir
const pullKept = 14 * 24 * time.Hour

func savePull(id string, p pull) error {
	pulls := readPulls()
	// the pull being saved is live, however old its file's bytes
	delete(pulls, pullKey(id))
	prunePulls(pulls, time.Now())
	pulls[pullKey(id)] = p
	raw, _ := json.MarshalIndent(pulls, "", "  ")
	if err := os.MkdirAll(filepath.Dir(pullsPath()), 0o755); err != nil {
		return err
	}
	// several sessions write this file: a rename lands it whole, so a peer's read never meets half of it
	whole := fmt.Sprintf("%s.%d", pullsPath(), os.Getpid())
	if err := os.WriteFile(whole, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(whole, pullsPath())
}

// prunePulls drops each record whose file is gone or untouched for pullKept, so a key and a dir per session never pile up;
// a file outside x's own bodies dir (a --to path) is the caller's and stays
func prunePulls(pulls map[string]pull, now time.Time) {
	bodies := filepath.Join(stateDir(), "linear", "bodies") + string(filepath.Separator)
	for key, p := range pulls {
		info, err := os.Stat(p.File)
		if err == nil && now.Sub(info.ModTime()) < pullKept {
			continue
		}
		delete(pulls, key)
		// a `..` never walks out of the bodies dir
		if file := filepath.Clean(p.File); err == nil && strings.HasPrefix(file, bodies) {
			_ = os.Remove(file)
			_ = os.Remove(filepath.Dir(file))
		}
	}
}

type bodyIssue struct {
	ID          string  `json:"id"`
	Description *string `json:"description"`
	UpdatedAt   string  `json:"updatedAt"`
}

func fetchBody(actor, id string) (bodyIssue, error) {
	data, errs, err := gql(actor, "query($id: String!) { issue(id: $id) { id description updatedAt } }", map[string]any{"id": id})
	if err != nil {
		return bodyIssue{}, err
	}
	var issue bodyIssue
	if json.Unmarshal(data["issue"], &issue) != nil || issue.ID == "" {
		reason := "not found"
		if len(errs) > 0 {
			reason = errs[0].Message
		}
		return bodyIssue{}, &Fail{Msg: id + ": " + reason, Next: "x linear list --search " + id}
	}
	return issue, nil
}

// body pulls a description to a file, or with --set writes the file back — refused when the ticket
// moved since the pull, so a peer's edit or dima's words are never overwritten
func linearBody(r *Run, args []string, flags Flags) (any, error) {
	id := args[0]
	if err := checkIDs(args, "linear body"); err != nil {
		return nil, err
	}
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	before, _ := flags["before"].(string)
	if source, _ := flags["insert"].(string); source != "" {
		for _, other := range []string{"set", "to", "shrink", "restamp-sign"} {
			if flags[other] != nil && flags[other] != false && flags[other] != "" {
				return nil, usageFail("--insert takes no --"+other+": it pulls, inserts and writes in one call", "x linear body "+id+" --insert "+source+" --before '<line>'")
			}
		}
		return insertSection(r, actor, id, source, before)
	}
	if source, _ := flags["set"].(string); source != "" {
		return setBody(r, actor, id, source, flags["shrink"] == true, flags["restamp-sign"] == true)
	}
	if before != "" {
		return nil, usageFail("--before belongs to --insert: it names the line the inserted text goes above", "x linear body "+id+" --insert <file> --before '<line>'")
	}
	if flags["restamp-sign"] == true {
		return nil, usageFail("--restamp-sign belongs to --set: it re-stamps the sign of the body just written", "x linear body "+id+" --set <file> --restamp-sign")
	}
	var issue bodyIssue
	r.Wait("pulling "+id+" as "+actor, func() { issue, err = fetchBody(actor, id) })
	if err != nil {
		return nil, err
	}
	to, _ := flags["to"].(string)
	file := cmp.Or(to, pullFile(id))
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return nil, usageFail("cannot write "+file+": "+err.Error(), "x linear body "+id+" --to <file>")
	}
	text := ""
	if issue.Description != nil {
		text = *issue.Description
	}
	if err := os.WriteFile(file, []byte(text), 0o644); err != nil {
		return nil, usageFail("cannot write "+file+": "+err.Error(), "x linear body "+id+" --to <file>")
	}
	if err := savePull(id, pull{file, issue.UpdatedAt, len(text), textSum(text)}); err != nil {
		return nil, err
	}
	r.Board(ui.dim.Render("pulled "+id+" → ") + cmd(file) + ui.dim.Render("  edit it, then ") + cmd("x linear body "+id+" --set "+file))
	return ordered{{"actor", actor}, {"file", file}, {"id", id}, {"updatedAt", issue.UpdatedAt}}, nil
}

func setBody(r *Run, actor, id, source string, shrink, restamp bool) (any, error) {
	text, err := os.ReadFile(source)
	if err != nil {
		return nil, usageFail("cannot read "+source, "x linear body "+id+" --set <file>")
	}
	if strings.TrimSpace(string(text)) == "" {
		return nil, &Fail{Refused: true, Msg: source + " is empty: a body is never blanked through --set; nothing was written", Next: "x linear body " + id}
	}
	pulled, ok := readPulls()[pullKey(id)]
	if !ok {
		return nil, &Fail{Msg: "no pull of " + id + " to compare against — pull it first", Next: "x linear body " + id, Refused: true}
	}
	var current bodyIssue
	r.Wait("checking "+id, func() { current, err = fetchBody(actor, id) })
	if err != nil {
		return nil, err
	}
	if current.UpdatedAt != pulled.UpdatedAt {
		theirs := source + ".theirs"
		return nil, &Fail{Refused: true,
			Msg:  id + " changed since the pull (" + pulled.UpdatedAt + " → " + current.UpdatedAt + "); nothing was written",
			Next: "x linear body " + id + " --to " + theirs + " && diff " + source + " " + theirs}
	}
	// the size to hold a set against is the largest since the pull: a record older than its size field reads 0, and a
	// run of sets each just over a fifth of the last would otherwise walk a body down unasked
	held := deref(current.Description)
	largest := max(pulled.Size, len(held))
	if damage := bodyDamage(id, source, held, string(text), largest, shrink); damage != nil {
		return nil, damage
	}
	input := map[string]any{"description": string(text)}
	// a clio writing the body of a ticket no clio holds claims it; one another clio holds stays hers (FRM-572:W1, o77)
	// tilde holds no linear label: clio keeps the ticket bodies (FRM-368)
	if owner := callerOwnerLabel(); isOwnerLabel(owner) {
		var labels struct {
			Issue struct {
				Labels connection[idName] `json:"labels"`
				Team   struct {
					ID string `json:"id"`
				} `json:"team"`
			} `json:"issue"`
			OwnerLabels connection[ownerLabelNode] `json:"ownerLabels"`
		}
		found, _, lookupErr := gql(actor, `query($id: String!, $owner: String!) { issue(id: $id) { labels(first: 100) { nodes { id name } } team { id } }
			ownerLabels: issueLabels(first: 20, filter: { name: { eqIgnoreCase: $owner } }) { nodes { id name team { id } } } }`, map[string]any{"id": id, "owner": owner})
		if lookupErr == nil {
			raw, _ := json.Marshal(found)
			_ = json.Unmarshal(raw, &labels)
			isHeld := slices.ContainsFunc(labels.Issue.Labels.Nodes, func(label idName) bool { return isOwnerLabel(label.Name) })
			if !isHeld {
				adds, removes := ownerDelta(owner, labels.Issue.Labels.Nodes, labels.OwnerLabels.Nodes, labels.Issue.Team.ID)
				mergeOwner(input, adds, removes)
			}
		}
	}
	// one write: the description input, the updatedAt linear answers with
	write := func(input map[string]any) (updatedAt string, err error) {
		var data map[string]json.RawMessage
		r.Wait("writing "+id+" as "+actor, func() {
			data, _, err = gql(actor, `mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { updatedAt } } }`,
				map[string]any{"id": current.ID, "input": input})
		})
		if err != nil {
			return "", err
		}
		var result struct {
			Success bool `json:"success"`
			Issue   struct {
				UpdatedAt string `json:"updatedAt"`
			} `json:"issue"`
		}
		if json.Unmarshal(data["issueUpdate"], &result) != nil || !result.Success {
			return "", &Fail{Msg: "linear did not take the write to " + id, Next: "x linear read " + id}
		}
		return result.Issue.UpdatedAt, nil
	}
	updatedAt, err := write(input)
	if err != nil {
		return nil, err
	}
	sent := string(text)
	saved := readBack(r, actor, id, sent, restamp, write, &updatedAt)
	// the write is the new baseline: a second edit of the same file needs no second pull; its size stays the largest.
	// the pull's own file takes the written text too, since ticket-sign.ts stamps that file and a stale one would pass
	// the next set's moved check; after a re-stamp both take the text linear holds, so a later edit starts from it
	kept, kept2 := []byte(sent), source
	if saved.restamped {
		kept = []byte(saved.text)
		_ = os.WriteFile(source, kept, 0o644)
	}
	if cache := pullFile(id); cache != source {
		_ = os.WriteFile(cache, kept, 0o644)
		if exists(cache) {
			kept2 = cache
		}
	}
	_ = savePull(id, pull{kept2, updatedAt, max(largest, len(kept)), textSum(string(kept))})
	r.Board(ui.ok.Render("✓ ") + ui.fg.Render("wrote "+id+"'s body as "+actor))
	out := ordered{{"actor", actor}, {"id", id}, {"updatedAt", updatedAt}, {"sign", saved.state}, {"restamped", saved.restamped}}
	if saved.why != "" {
		out = append(out, kv{"reason", saved.why})
		r.Board(ui.er.Render("✗ ") + ui.fg.Render(id+"'s sign reads "+saved.state+": "+saved.why))
	}
	return out, nil
}

// a fresh pull with one text put above the one line that reads `before`, then written back through --set and its
// checks: a hand edit of a whole body hit the wrong block five times on 30 Nov (FRM-572)
func insertSection(r *Run, actor, id, source, before string) (any, error) {
	if strings.TrimSpace(before) == "" {
		return nil, usageFail("--insert needs --before: the line the text goes above", "x linear body "+id+" --insert "+source+" --before '<line>'")
	}
	added, err := os.ReadFile(source)
	if err != nil || strings.TrimSpace(string(added)) == "" {
		return nil, usageFail(source+" is missing or empty: nothing to insert", "x linear body "+id+" --insert <file> --before '<line>'")
	}
	var issue bodyIssue
	r.Wait("pulling "+id+" as "+actor, func() { issue, err = fetchBody(actor, id) })
	if err != nil {
		return nil, err
	}
	file := pullFile(id)
	// the session's own pull may hold an edit not yet set: overwriting it would lose that edit unseen. an old pull is no
	// edit, so the file is read against what x last wrote there, never against the live body
	if held, err := os.ReadFile(file); err == nil {
		if last := readPulls()[pullKey(id)]; last.Wrote != "" && textSum(string(held)) != last.Wrote {
			return nil, &Fail{Refused: true,
				Msg:  file + " holds an edit not yet set; nothing was written",
				Next: "x linear body " + id + " --set " + file}
		}
	}
	lines := strings.Split(deref(issue.Description), "\n")
	var at []int
	fenced := false
	for i, line := range lines {
		if trimmed := strings.TrimSpace(line); strings.HasPrefix(trimmed, "```") || strings.HasPrefix(trimmed, "~~~") {
			fenced = !fenced
		}
		if !fenced && strings.TrimSpace(line) == strings.TrimSpace(before) {
			at = append(at, i)
		}
	}
	if len(at) != 1 {
		return nil, &Fail{Refused: true,
			Msg:  fmt.Sprintf("%d lines of %s read %q, one must; nothing was written", len(at), id, before),
			Next: "x linear body " + id}
	}
	block := strings.Split(strings.TrimRight(string(added), "\n")+"\n", "\n")
	text := strings.Join(slices.Concat(lines[:at[0]], block, lines[at[0]:]), "\n")
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return nil, err
	}
	if err := os.WriteFile(file, []byte(text), 0o644); err != nil {
		return nil, err
	}
	if err := savePull(id, pull{file, issue.UpdatedAt, len(deref(issue.Description)), textSum(text)}); err != nil {
		return nil, err
	}
	return setBody(r, actor, id, file, false, false)
}

func textSum(text string) string {
	sum := sha256.Sum256([]byte(text))
	return fmt.Sprintf("%x", sum[:8])
}

func deref(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}

// what a set would damage, read against the body the pull held: most of its size, a W-line, the sign block
func bodyDamage(id, source, held, edit string, pulledSize int, shrink bool) *Fail {
	set := "x linear body " + id + " --set " + source
	if !shrink && len(edit)*5 < pulledSize {
		return &Fail{Refused: true,
			Msg:  fmt.Sprintf("%s holds %d bytes, under a fifth of the %d pulled; nothing was written", source, len(edit), pulledSize),
			Next: set + " --shrink — only when the cut is meant"}
	}
	kept := append(wishIDs(id, edit), renumberedFrom(edit)...)
	if lost := slices.DeleteFunc(wishIDs(id, held), func(n string) bool { return slices.Contains(kept, n) }); len(lost) > 0 {
		return &Fail{Refused: true,
			Msg:  fmt.Sprintf("%s lost %s of %s's wish: a W-line is dima's words, reworded but never dropped; nothing was written", source, strings.Join(lost, ", "), id),
			Next: "x linear body " + id + " --to " + source + ".theirs && diff " + source + " " + source + ".theirs"}
	}
	_, block, signed := signedBlock(held)
	if !signed {
		return nil
	}
	_, edited, _ := signedBlock(edit)
	old, now := nonBlank(block), nonBlank(edited)
	what := ""
	if at := firstLost(old, now); at >= 0 {
		what = "lost or changed «" + old[at] + "»"
	} else if len(now) == len(old) {
		what = "gained no line"
	}
	if what == "" {
		return nil
	}
	return &Fail{Refused: true,
		Msg:  id + " is signed and its ## signed block " + what + ": a change to a signed ticket goes through `ticket-sign.ts changed`, which adds its ✏️ line; nothing was written",
		Next: "x linear read " + id}
}

// a W-line's whole id, the wish it came from and its number: a body quotes other wishes beside its own, and two of
// them share a number; a bare W-line is the ticket's own
func wishIDs(id, body string) []string {
	var ids []string
	for _, line := range wishItem.FindAllString(body, -1) {
		home := cmp.Or(wishHome.FindString(line), id)
		ids = append(ids, home+":"+wishNumber.FindString(line))
	}
	return ids
}

var wasInStamp = regexp.MustCompile(`\bwas ((?:PK|FRM|BYT)-\d+:W\d+)\b`)

// the old ids a move to linear renumbered, each named «was <old id>» in its new line's stamp, the parenthesis right after the
// id (` (`); the same words in a line's text name nothing
func renumberedFrom(body string) []string {
	var ids []string
	for line := range strings.SplitSeq(body, "\n") {
		at := wishItem.FindStringIndex(line)
		if at == nil {
			continue
		}
		if stamp, ok := strings.CutPrefix(line[at[1]:], " ("); ok {
			stamp, _, _ = strings.Cut(stamp, ")")
			for _, m := range wasInStamp.FindAllStringSubmatch(stamp, -1) {
				ids = append(ids, m[1])
			}
		}
	}
	return ids
}

// the first old line the new list does not hold in order, or -1
func firstLost(old, now []string) int {
	at := 0
	for i, line := range old {
		found := slices.Index(now[at:], line)
		if found < 0 {
			return i
		}
		at += found + 1
	}
	return -1
}
