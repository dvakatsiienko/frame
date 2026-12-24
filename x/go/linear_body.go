package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var (
	wishNumber = regexp.MustCompile(`W\d+$`)
	wishHome   = regexp.MustCompile(`(?:PK|FRM|BYT)-\d+`)
	// the end of a range right after a W-line's id, `W10–W13` or `W1–3`; with blanks around the dash only a W makes it one, since
	// «W3 - 5 days» is words
	wishRangeEnd = regexp.MustCompile(`^(?:(?:–|—|-|\.\.|…)W?(\d+)\b|\s?(?:–|—|-|\.\.|…)\s?W(\d+)\b)`)
)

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
		// a pipe is read before the wait for the ticket's turn, or one left open would hold every other set of it
		var piped []byte
		if isStream(source) {
			if piped, err = os.ReadFile(source); err != nil {
				return nil, usageFail("cannot read "+source, "x linear body "+id+" --set <file>")
			}
		}
		release, err := lockTicket(id)
		if err != nil {
			return nil, err
		}
		defer release()
		return setBody(r, actor, id, source, piped, flags["shrink"] == true, flags["restamp-sign"] == true)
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
	text := deref(issue.Description)
	edited := prunePulls(time.Now(), file)
	isEdit, err := writePull(pull{ID: id, File: file, UpdatedAt: issue.UpdatedAt, Size: len(text), Base: &text}, text)
	if unread, isFail := errors.AsType[*Fail](err); isFail {
		return nil, unread
	}
	if err != nil {
		return nil, usageFail("cannot write "+file+": "+err.Error(), "x linear body "+id+" --to <file>")
	}
	if isEdit {
		return nil, editFail(id, file)
	}
	r.Board(ui.dim.Render("pulled "+id+" → ") + cmd(file) + ui.dim.Render("  edit it, then ") + cmd("x linear body "+id+" --set "+file))
	return withUnsetEdits(ordered{{"actor", actor}, {"file", file}, {"id", id}, {"updatedAt", issue.UpdatedAt}}, edited), nil
}

// the files x left alone because each holds an edit that was never set
func withUnsetEdits(out ordered, edited []string) ordered {
	if len(edited) == 0 {
		return out
	}
	fmt.Fprintln(os.Stderr, "an edit never set stays in "+strings.Join(edited, ", "))
	return append(out, kv{"unsetEdits", edited})
}

// a clio writing the body of a ticket no clio holds claims it; one another clio holds stays hers (FRM-572:W1, o77). tilde holds no
// linear label: clio keeps the ticket bodies (FRM-368). why says what stopped a claim that was due
func bodyClaim(actor, id string) (adds, removes []idName, why string) {
	owner := callerOwnerLabel()
	if !isOwnerLabel(owner) {
		return nil, nil, ""
	}
	found, errs, err := gql(actor, `query($id: String!, $owner: String!) { issue(id: $id) { labels(first: 100) { nodes { id name } } team { id } }
		ownerLabels: issueLabels(first: 20, filter: { name: { eqIgnoreCase: $owner } }) { nodes { id name team { id } } } }`, map[string]any{"id": id, "owner": owner})
	if err != nil {
		return nil, nil, "the labels did not read: " + err.Error()
	}
	if len(errs) > 0 {
		return nil, nil, "the labels did not read: " + errs[0].Message
	}
	var labels struct {
		Issue struct {
			Labels connection[idName] `json:"labels"`
			Team   struct {
				ID string `json:"id"`
			} `json:"team"`
		} `json:"issue"`
		OwnerLabels connection[labelNode] `json:"ownerLabels"`
	}
	raw, err := json.Marshal(found)
	if err == nil {
		err = json.Unmarshal(raw, &labels)
	}
	if err != nil {
		return nil, nil, "the labels did not read: " + err.Error()
	}
	if slices.ContainsFunc(labels.Issue.Labels.Nodes, func(label idName) bool { return isOwnerLabel(label.Name) }) {
		return nil, nil, ""
	}
	if adds, removes = ownerDelta(owner, labels.Issue.Labels.Nodes, labels.OwnerLabels.Nodes, labels.Issue.Team.ID); len(adds) == 0 {
		return nil, nil, "linear has no label " + owner
	}
	return adds, removes, ""
}

func setBody(r *Run, actor, id, source string, piped []byte, shrink, restamp bool) (any, error) {
	text, err := piped, error(nil)
	if !isStream(source) {
		text, err = os.ReadFile(source)
	}
	if err != nil {
		return nil, usageFail("cannot read "+source, "x linear body "+id+" --set <file>")
	}
	if strings.TrimSpace(string(text)) == "" {
		return nil, &Fail{Refused: true, Msg: source + " is empty: a body is never blanked through --set; nothing was written", Next: "x linear body " + id}
	}
	pulled, unknown := pullOf(id, source, string(text))
	if unknown != nil {
		return nil, unknown
	}
	// before the check: a call between the check and the write is a gap a line dima types would fall into
	adds, removes, unclaimed := bodyClaim(actor, id)
	var current bodyIssue
	r.Wait("checking "+id, func() { current, err = fetchBody(actor, id) })
	if err != nil {
		return nil, err
	}
	if pulled.movedTo(current) {
		return nil, &Fail{Refused: true,
			Msg:  id + " changed since the pull (" + pulled.UpdatedAt + " → " + current.UpdatedAt + "); nothing was written",
			Next: freshNext(id, source, string(text), deref(current.Description))}
	}
	// the size to hold a set against is the largest since the pull: a record older than its size field reads 0, and a
	// run of sets each just over a fifth of the last would otherwise walk a body down unasked
	held := deref(current.Description)
	largest := max(pulled.Size, len(held))
	if damage := bodyDamage(id, source, held, string(text), largest, shrink); damage != nil {
		return nil, damage
	}
	dropped := othersLinesDropped(id, held, string(text))
	input := map[string]any{"description": string(text)}
	mergeOwner(input, adds, removes)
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
	pulled.UpdatedAt, pulled.Size = updatedAt, largest
	edited, recordErr := recordSet(id, source, sent, pulled, saved)
	if recordErr != nil {
		fmt.Fprintln(os.Stderr, "the write landed, but its record did not: "+recordErr.Error())
		if unread, isFail := errors.AsType[*Fail](recordErr); isFail && unread.Next != "" {
			fmt.Fprintln(os.Stderr, "next: "+unread.Next)
		}
	}
	r.Board(ui.ok.Render("✓ ") + ui.fg.Render("wrote "+id+"'s body as "+actor))
	out := ordered{{"actor", actor}, {"id", id}, {"updatedAt", updatedAt}, {"sign", saved.state}, {"restamped", saved.restamped}}
	if unclaimed != "" {
		out = append(out, kv{"unclaimed", unclaimed})
		fmt.Fprintln(os.Stderr, "no owner label was set on "+id+": "+unclaimed)
	}
	if len(dropped) > 0 {
		out = append(out, kv{"othersLinesDropped", dropped})
		fmt.Fprintln(os.Stderr, "the set dropped what somebody else wrote: "+strings.Join(dropped, " / ")+"; put it back by a new pull if that was not meant")
	}
	if saved.why != "" {
		out = append(out, kv{"reason", saved.why})
		r.Board(ui.er.Render("✗ ") + ui.fg.Render(id+"'s sign reads "+saved.state+": "+saved.why))
	}
	return withUnsetEdits(out, edited), nil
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
	// the ticket's turn is taken once the text is read, as --set does: a pipe left open would hold every other set of it
	release, err := lockTicket(id)
	if err != nil {
		return nil, err
	}
	defer release()
	var issue bodyIssue
	r.Wait("pulling "+id+" as "+actor, func() { issue, err = fetchBody(actor, id) })
	if err != nil {
		return nil, err
	}
	file := pullFile(id)
	lines := strings.Split(deref(issue.Description), "\n")
	var at []int
	fenced := fencedLines(deref(issue.Description))
	for i, line := range lines {
		if !fenced[i] && strings.TrimSpace(line) == strings.TrimSpace(before) {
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
	was := deref(issue.Description)
	isEdit, err := writeEdited(pull{ID: id, File: file, UpdatedAt: issue.UpdatedAt, Size: len(was), Base: &was}, was, text)
	if err != nil {
		return nil, err
	}
	if isEdit {
		return nil, editFail(id, file)
	}
	return setBody(r, actor, id, file, nil, false, false)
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
			Next: freshNext(id, source, edit, held)}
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
	next := signNext(id)
	// a stamp adds a line and brings none back
	if !isOwnPull(id, source) || what != "gained no line" {
		next = freshNext(id, source, edit, held)
	}
	return &Fail{Refused: true,
		Msg:  id + " is signed and its ## signed block " + what + ": a change to a signed ticket goes through `ticket-sign.ts changed`, which adds its ✏️ line; nothing was written",
		Next: next}
}

// a W-line's whole id, the wish it came from and its number: a body quotes other wishes beside its own, and two of
// them share a number; a bare W-line is the ticket's own
func wishIDs(id, body string) []string {
	var ids []string
	for _, at := range wishItem.FindAllStringIndex(body, -1) {
		line := body[at[0]:at[1]]
		home, number := cmp.Or(wishHome.FindString(line), id), wishNumber.FindString(line)
		ids = append(ids, home+":"+number)
		if end := wishRangeEnd.FindStringSubmatch(body[at[1]:]); end != nil {
			from, _ := strconv.Atoi(number[1:])
			to, _ := strconv.Atoi(cmp.Or(end[1], end[2]))
			for n := from + 1; n <= min(to, from+500); n++ {
				ids = append(ids, home+":W"+strconv.Itoa(n))
			}
		}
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
