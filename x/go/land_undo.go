package main

import (
	"fmt"
	"slices"
	"strings"
)

// the fast-forwards a branch gave main: what main held before one, and the tip it left
type landedPiece struct{ base, tip string }

func (l *branchLanding) reflogAction() string { return landDoor + " " + l.Branch }

// pieces are this branch's landings origin does not hold yet, oldest first, read off main's reflog, where each signs itself: a first
// try whose push failed left its commits here, and a peer's commit may stand between it and the next
func (l *branchLanding) pieces() []landedPiece {
	read, _ := gitIn(l.home, "log", "-g", "--max-count=200", "--format=%H %gs", "refs/heads/main", "--")
	entries := nonBlank(read.out)
	var pieces []landedPiece
	for i := range max(len(entries)-1, 0) {
		tip, how, _ := strings.Cut(entries[i], " ")
		base, _, _ := strings.Cut(entries[i+1], " ")
		if !strings.HasPrefix(how, l.reflogAction()+":") || l.has("origin/main", tip) || !l.has("main", tip) {
			continue
		}
		if len(pieces) > 0 && pieces[0].base == tip {
			pieces[0].base = base
		} else {
			pieces = slices.Insert(pieces, 0, landedPiece{base, tip})
		}
	}
	return pieces
}

// undo is one line for any shell, its folder aside for any clone: each piece of the landing as a single commit made on the spot, reverted whole, so a
// conflict its merge settled, an empty commit or a fix main had anyway stop nothing. "" when it changed no file
func (l *branchLanding) undo() string {
	var made, own []string
	for _, piece := range slices.Backward(l.pieces()) {
		base := piece.base
		if l.has(piece.tip, "origin/main") && !l.has(base, "origin/main") {
			// what github's main held came in with the branch, and stays
			remote, _ := gitIn(l.home, "rev-parse", "origin/main")
			if l.has("origin/main", base) {
				base = remote.out
			} else if both, _ := gitIn(l.home, "merge-tree", "--write-tree", base, remote.out); both.ok {
				base = fmt.Sprintf(`"$(git commit-tree -p %s -m main "$(git merge-tree --write-tree %s %s)")"`, short(base), short(base), short(remote.out))
			} else {
				return "no one revert undoes it: main here and github's main met in the branch with a conflict. revert its own commits by hand: git log --no-merges --oneline " +
					short(piece.tip) + " --not " + short(piece.base) + " " + short(remote.out)
			}
		}
		if same, _ := gitIn(l.home, "diff", "--quiet", base, piece.tip); same.ok {
			continue
		}
		if !strings.HasPrefix(base, `"`) {
			base = short(base)
		}
		made = append(made, fmt.Sprintf(`"$(git commit-tree -p %s -m %s '%s^{tree}')"`, base, quote(l.Branch+" at "+short(piece.tip)), short(piece.tip)))
		own = append(own, short(piece.tip))
	}
	if len(made) == 0 {
		return ""
	}
	said := "cd " + quote(l.home) + " && git revert --no-edit " + strings.Join(made, " ") + " && x lane push --apply"
	if len(l.Waiting) > 0 {
		var stays []string
		for _, commit := range l.Waiting {
			sha, _, _ := strings.Cut(commit, " ")
			stays = append(stays, sha)
		}
		said += "  # what waited on main here went out with it and stays: " + strings.Join(stays, " ")
	}
	return said
}
