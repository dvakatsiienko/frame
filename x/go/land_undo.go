package main

import (
	"fmt"
	"slices"
	"strings"
)

// the fast-forwards a branch gave main: what main held before one, and the tip it left
type landedPiece struct{ base, tip string }

const undoneByHand = "no one line undoes it, what others landed around it is in the way. its own commits, to revert by hand: "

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
			// main was taken back and the branch landed over the same ground again
			isCovered := slices.ContainsFunc(pieces, func(newer landedPiece) bool { return l.has(newer.tip, tip) && !l.has(newer.base, tip) })
			if !isCovered {
				pieces = slices.Insert(pieces, 0, landedPiece{base, tip})
			}
		}
	}
	// a reflog that was cleared, or is kept off
	if l.Main != "" && l.Main != l.Sha && l.has("main", l.Sha) && !slices.ContainsFunc(pieces, func(p landedPiece) bool { return p.tip == l.Sha }) {
		pieces = append(pieces, landedPiece{l.Main, l.Sha})
	}
	return pieces
}

// undoByHand names the branch's own commits: a peer's that waited on this mac's main came in with it, and stays
func (l *branchLanding) undoByHand(base string) string {
	listed, _ := gitIn(l.home, "log", "--no-merges", "--format=%H", l.Sha, "--not", base, "origin/main")
	shas := nonBlank(listed.out)
	if own := commitsOfBranch(l.home, l.Branch); !own.isUnknown {
		shas = slices.DeleteFunc(shas, func(sha string) bool { return !slices.Contains(own.made, sha) })
	}
	return undoneByHand + shorts(shas, " ")
}

// undo is one line for any shell, its folder aside for any clone: each piece of the landing as a single commit made on the spot,
// reverted whole, so a conflict its merge settled, an empty commit or a fix main had anyway stop nothing. the reverts are tried on
// trees first, and a line that would stop half-way is never given. "" when the landing changed no file
func (l *branchLanding) undo() string {
	say := func(args ...string) string {
		got, _ := gitIn(l.home, args...)
		return got.out
	}
	var made []string
	left := say("rev-parse", l.Sha+"^{tree}")
	for _, piece := range slices.Backward(l.pieces()) {
		// what github's main held came in with the branch, and stays; the main of then, not the one of now
		base, github := piece.base, say("merge-base", piece.tip, "origin/main")
		parent, tree, past := short(base), "", short(base)
		switch {
		case l.has(base, github):
		case l.has(github, base):
			base, parent, past = github, short(github), short(github)
		default:
			both, _ := gitIn(l.home, "merge-tree", "--write-tree", base, github)
			if !both.ok {
				return l.undoByHand(l.pieces()[0].base)
			}
			parent, tree = fmt.Sprintf(`"$(git commit-tree -p %s -m main "$(git merge-tree --write-tree %s %s)")"`, short(base), short(base), short(github)), both.out
			past += " " + short(github)
		}
		if tree == "" {
			tree = say("rev-parse", base+"^{tree}")
		}
		if tree == say("rev-parse", piece.tip+"^{tree}") {
			continue
		}
		reverted, _ := gitIn(l.home, "merge-tree", "--write-tree", "--merge-base="+piece.tip, left, tree)
		if !reverted.ok || reverted.out == left {
			return l.undoByHand(l.pieces()[0].base)
		}
		left = reverted.out
		made = append(made, fmt.Sprintf(`"$(git commit-tree -p %s -m %s '%s^{tree}')"`, parent, quote(l.Branch+" at "+short(piece.tip)+", past "+past), short(piece.tip)))
	}
	if len(made) == 0 {
		return ""
	}
	return "cd " + quote(l.home) + " && git revert --no-edit " + strings.Join(made, " ") + " && x lane push --apply"
}
