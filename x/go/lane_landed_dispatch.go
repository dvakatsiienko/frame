package main

import (
	"cmp"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

const sixthSenseMark = ", sixth sense "

// what the last 🚀 line of a ticket's body recorded; a line a ↩️ leads below it took the dispatch back
type dispatchRead struct {
	base          string
	hasSixthSense bool
}

// the 🚀 line in force, "" when none is or one was taken back; a ↩️ inside a sentence only names one
func heldDispatch(text string) string {
	at := strings.LastIndex(text, dispatchedLine)
	if at < 0 || takenBackOf.MatchString(text[at:]) {
		return ""
	}
	line, _, _ := strings.Cut(text[at:], "\n")
	return strings.TrimSpace(line)
}

func dispatchOf(body string) dispatchRead {
	line := heldDispatch(body)
	read := dispatchRead{hasSixthSense: strings.Contains(line, sixthSenseMark)}
	if m := dispatchBaseOf.FindStringSubmatch(line); m != nil {
		read.base = m[1]
	}
	return read
}

var (
	dispatchBaseOf = regexp.MustCompile(`, main:([0-9a-f]{7,40})\b`)
	takenBackOf    = regexp.MustCompile(`(?m)^[\s>*-]*↩️`)
	verifiedOf     = regexp.MustCompile(`\bverified\b[*:\s]+([0-9a-f]{7,40})\b`)
)

// verified is the newest sha a comment calls so
func (issue landedRead) verified() string {
	sha, at := "", ""
	for _, c := range issue.Comments.Nodes {
		if m := verifiedOf.FindStringSubmatch(c.Body); m != nil && c.CreatedAt >= at {
			sha, at = m[1], c.CreatedAt
		}
	}
	return sha
}

// standsOnMain asks whether main took one of those commits back, or another their landing brought, and writes what is wrong into
// the line. what stood in the tip was there when it was read
func standsOnMain(repo, id string, brought []string, tip string, merged *landedLine) bool {
	var by []string
	for _, sha := range brought {
		back := cmp.Or(landingTakenBack(repo, sha, ""), &takenBack{by: []string{tip}})
		if len(back.by) == 0 {
			merged.detail = back.why()
			return false
		}
		by = append(by, slices.DeleteFunc(back.by, func(undo string) bool { return slices.Contains(by, undo) || isAncestor(repo, undo, tip) })...)
	}
	if len(by) == 0 {
		return true
	}
	merged.detail = "main took " + short(tip) + " back, see " + shorts(by, ", ")
	merged.fix = "land " + id + " again by a revert of that, or, when main is right as it is, say so on " + id + ": verified: " + short(gitSha(repo, "origin/main"))
	return false
}

// a quick lane's commits carry no ticket line (x:cmt), and main interleaves lanes: merged counts the verified tip and
// the commits under it whose step line names this ticket; while a named sixth sense has not said verified the lane is
// mid-verify, and --apply refuses on this line
func quickMerged(repo, id, base string, issue landedRead) ([]string, landedLine) {
	merged := landedLine{name: "merged", fix: "wait for sixth sense's clean, its verified: <sha> comment on " + id}
	verified := issue.verified()
	if verified == "" && dispatchOf(issue.Description).hasSixthSense {
		merged.detail = id + " is mid-verify: the dispatch named a sixth sense and no comment says verified"
		return nil, merged
	}
	// with no sixth sense only codie's done comment bounds the range: past it, another lane's commit would read this one's
	if verified == "" {
		merged.detail, merged.fix = "no verified sha and no look card on "+id+": the lane may still be working", "wait for codie's done comment on "+id
		if issue.hasLookCard() {
			merged.detail, merged.fix = "the done comment on "+id+" names no verified: sha, so the range past main:"+short(base)+" is open", "add verified: <head sha> to the done comment on "+id
		}
		return nil, merged
	}
	tip := verified
	merged.fix = "land " + id + "'s commits on main"
	if !isAncestor(repo, tip, "origin/main") {
		merged.detail = short(tip) + " is not on origin/main"
		return nil, merged
	}
	got, _ := gitIn(repo, "log", base+".."+tip, "--format=%h %s")
	named, _ := gitIn(repo, "log", base+".."+tip, "-E", "--grep=^"+stepLinePrefix+id+"([^0-9]|$)", "--format=%h %s")
	// the comment says the tip is the lane's own, and the step lines name the rest
	brought := []string{gitSha(repo, tip)}
	for _, row := range nonBlank(named.out) {
		sha, _, _ := strings.Cut(row, " ")
		if sha = gitSha(repo, sha); !slices.Contains(brought, sha) {
			brought = append(brought, sha)
		}
	}
	if !standsOnMain(repo, id, brought, tip, &merged) {
		return nil, merged
	}
	var commits []string
	others := 0
	if got.ok && got.out != "" {
		stepped := strings.Split(named.out, "\n")
		for i, row := range strings.Split(got.out, "\n") {
			// the log opens on the verified tip, which the comment itself names as the lane's
			if i == 0 || slices.Contains(stepped, row) {
				commits = append(commits, row)
			} else {
				others++
			}
		}
	}
	merged.ok, merged.detail = len(commits) > 0, plural(len(commits), "commit")+" from main:"+short(base)+" to "+short(tip)
	if others > 0 {
		merged.detail += fmt.Sprintf(", not counted: %d name no step of %s", others, id)
	}
	return commits, merged
}
