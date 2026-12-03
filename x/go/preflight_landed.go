package main

import (
	"regexp"
	"slices"
	"strings"
)

// a ticket whose first half landed on main names it in its spec section, `landed: <sha> …` or `landed: <from>…<to>`: preflight then
// reads those commits as the ticket's own, never as stray ones (FRM-582's herdr half, whose mods half was on main already)

var (
	landedClaim  = regexp.MustCompile(`(?m)^\s*(?:[-*+]\s+)?landed:[ \t]*(.+)$`)
	landedFromTo = regexp.MustCompile(`\b([0-9a-f]{7,40})(?:…|\.\.\.?)([0-9a-f]{7,40})\b`)
	landedHash   = regexp.MustCompile(`\b[0-9a-f]{7,40}\b`)
)

// landedCommits is every full sha the section's `landed:` lines name: each hash, and every commit between the ends of a range
func landedCommits(repo, text string) []string {
	var shas []string
	for _, claim := range landedClaim.FindAllStringSubmatch(text, -1) {
		for _, ends := range landedFromTo.FindAllStringSubmatch(claim[1], -1) {
			if got, _ := gitIn(repo, "rev-list", ends[1]+".."+ends[2]); got.ok {
				shas = append(shas, strings.Fields(got.out)...)
			}
		}
		for _, hash := range landedHash.FindAllString(claim[1], -1) {
			if got, _ := gitIn(repo, "rev-parse", "--verify", "-q", hash+"^{commit}"); got.ok {
				shas = append(shas, got.out)
			}
		}
	}
	return shas
}

// isLanded reads a `<hash> <subject>` line against the landed shas, the hash abbreviated to any length
func isLanded(landed []string, commit string) bool {
	hash, _, _ := strings.Cut(commit, " ")
	return slices.ContainsFunc(landed, func(sha string) bool { return strings.HasPrefix(sha, hash) })
}
