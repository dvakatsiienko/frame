package main

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

// a ticket worked beside the lane's own: no 🚀 line, no pull request, one commit of the lane on main that names no ticket
func rodeAlongWorld(t *testing.T) landedWorld {
	t.Helper()
	w := newLandedWorld(t)
	gitT(t, w.repo, "commit", "-q", "--amend", "-m", "the change")
	gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
	*w.body = "## wish\n\n* W1 (2026-10-30, dima): a thing\n"
	return w
}

func (w landedWorld) verifiedAt(sha string) {
	body, _ := json.Marshal("verdict: clean, verified: " + sha)
	*w.comments = `[{"body":` + string(body) + `}]`
}

func (w landedWorld) mergedLine(t *testing.T) string {
	t.Helper()
	envelope, _ := w.landed(t)
	for _, part := range []string{"plan", "data"} {
		read, _ := envelope[part].(map[string]any)
		lines, _ := read["lines"].([]any)
		for _, line := range lines {
			if text, _ := line.(string); strings.Contains(text, " merged — ") {
				return text
			}
		}
	}
	t.Fatalf("no merged line:\n%s", linesOf(envelope))
	return ""
}

// extends TestLandedReadsAQuickLaneStepLineAsMerged, whose ticket has a commit of its own: here the verifier's word is all there is
func TestLandedTakesTheVerifiersWordForATicketThatRodeAlong(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name  string
		world func(t *testing.T, w landedWorld)
		want  []string
	}{
		{"the verified commit stands on main", func(t *testing.T, w landedWorld) {
			w.verifiedAt(gitT(t, w.repo, "rev-parse", "HEAD"))
		}, []string{"✅ ", "verified <main> is on origin/main, FRM-1 had no dispatch of its own"}},
		{"main took it back", func(t *testing.T, w landedWorld) {
			w.verifiedAt(gitT(t, w.repo, "rev-parse", "HEAD"))
			gitT(t, w.repo, "revert", "--no-edit", "HEAD")
			gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
		}, []string{"🔴 ", "main took ", " back, see <head>", "by a revert of that"}},
		{"it is not on main", func(t *testing.T, w landedWorld) {
			w.verifiedAt(gitT(t, w.repo, "rev-parse", "HEAD"))
			gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD~1")
		}, []string{"🔴 ", "verified <head> is not on main", "land it: x lane land-on-main"}},
		{"it is not on main, whose own commit names the ticket", func(t *testing.T, w landedWorld) {
			stepCommit(t, w.repo, "q.txt", "step 3 of FRM-1: the rule")
			w.verifiedAt("abcdef1234")
		}, []string{"🔴 ", "verified abcdef1 is not on main, though main holds 1 commit for FRM-1: <main>", "under another name, say so on FRM-1"}},
		{"origin does not answer", func(t *testing.T, w landedWorld) {
			w.verifiedAt(gitT(t, w.repo, "rev-parse", "HEAD"))
			gitT(t, w.repo, "remote", "add", "origin", filepath.Join(t.TempDir(), "gone"))
		}, []string{"🔴 ", "origin did not answer, so whether FRM-1 has work past the verified <main> is not known"}},
		{"nobody here ever saw that sha", func(_ *testing.T, w landedWorld) {
			w.verifiedAt("abcdef1234")
		}, []string{"🔴 ", "verified abcdef1 is not on main"}},
		{"no word, step lines of its own on main", func(t *testing.T, w landedWorld) {
			stepCommit(t, w.repo, "q.txt", "step 3 of FRM-1: the rule")
		}, []string{"✅ ", "1 commit for FRM-1 on origin/main"}},
		{"none of it", func(*testing.T, landedWorld) {}, []string{"🔴 ", "FRM-1 was never dispatched, and it has no verified commit and no commit of its own", "verified: <sha>"}},
		{"work went on after the verdict, on a branch", func(t *testing.T, w landedWorld) {
			w.verifiedAt(gitT(t, w.repo, "rev-parse", "HEAD"))
			gitT(t, w.repo, "switch", "-q", "-c", "codie/lane")
			write(t, filepath.Join(w.repo, "later.txt"), "later\n")
			gitT(t, w.repo, "add", "later.txt")
			gitT(t, w.repo, "commit", "-q", "-m", "🔧 x: step 4 of FRM-1: one thing more")
		}, []string{"🔴 ", "main lacks 1 commit of it: <head> 🔧 x: step 4 of FRM-1", "land it: x lane land-on-main"}},
		{"such a commit whose work main holds under another name, over one of another ticket main lacks", func(t *testing.T, w landedWorld) {
			gitT(t, w.repo, "switch", "-q", "-c", "codie/lane")
			write(t, filepath.Join(w.repo, "theirs.txt"), "theirs\n")
			gitT(t, w.repo, "add", "theirs.txt")
			gitT(t, w.repo, "commit", "-q", "-m", "🔧 x: step 1 of FRM-2: not landed yet")
			write(t, filepath.Join(w.repo, "later.txt"), "later\n")
			gitT(t, w.repo, "add", "later.txt")
			gitT(t, w.repo, "commit", "-q", "-m", "🔧 x: step 4 of FRM-1: one thing more")
			gitT(t, w.repo, "switch", "-q", "main")
			gitT(t, w.repo, "commit", "-q", "--allow-empty", "-m", "another lane")
			gitT(t, w.repo, "cherry-pick", "codie/lane")
			gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
			w.verifiedAt(gitT(t, w.repo, "rev-parse", "HEAD"))
		}, []string{"✅ ", "verified <main> is on origin/main"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := rodeAlongWorld(t)
			c.world(t, w)
			named := strings.NewReplacer("<main>", short(gitT(t, w.repo, "rev-parse", "origin/main")), "<head>", short(gitT(t, w.repo, "rev-parse", "HEAD")))

			line := w.mergedLine(t)

			for _, want := range c.want {
				if !strings.Contains(line, named.Replace(want)) {
					t.Errorf("the merged line lacks %q:\n%s", named.Replace(want), line)
				}
			}
		})
	}
}

// the verified commit may be another lane's, whose verifier sits elsewhere between two commands: its tree is the sweep's to judge
func TestATicketThatRodeAlongClaimsNoVerifyTree(t *testing.T) {
	t.Parallel()
	w := rodeAlongWorld(t)
	head := gitT(t, w.repo, "rev-parse", "HEAD")
	w.verifiedAt(head)
	tree := "verify-" + short(head)
	gitT(t, w.repo, "worktree", "add", "-q", "--detach", filepath.Join(w.repo, ".claude/worktrees", tree), head)

	envelope, _ := w.landed(t)

	if out := linesOf(envelope); !strings.Contains(out, "✅ merged") || strings.Contains(out, tree) {
		t.Errorf("want it merged and %s unnamed:\n%s", tree, out)
	}
}
