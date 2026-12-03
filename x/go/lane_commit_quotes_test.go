package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// FRM-572's wisp (main clio, 2 Dec, bytes c2d0ea28): a «…» inside a code span, or one the branch itself added, was read as a quote of
// dima's and refused until «quotes: shown». a quote already on main, in prose, stays his
func TestCommitReadsOnlyDimasQuotesAsGone(t *testing.T) {
	t.Parallel()
	const code = "- allow `«(english|move [a-z ]+ up)»` in the walk\n"
	const his = "- dima: «checks belong at commit»\n"
	cases := []struct {
		name string
		// what main holds, what the branch commits on top (empty: nothing), and the file the commit saves
		main, branchAdds, saves string
		onBranch                bool
		refused                 bool
		named                   string
	}{
		{"a quote in a code span, gone", code + his, "", his, true, false, ""},
		{"a quote in a code span, gone on main itself", code + his, "", his, false, false, ""},
		{"a quote the branch added, then removed", his, code + "- a branch quote «added here»\n", his, true, false, ""},
		{"the same on main, where unpushed work is clio's own", his, "- a quote «added here»\n", his, false, true, "«added here»"},
		{"dima's prose quote from main, edited on a branch", his, "", "- dima: «checks belong anywhere»\n", true, true, "«checks belong at commit»"},
		{"a code span and his quote gone together name only his", code + his, "", "", true, true, "«checks belong at commit»"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := repo(t)
			write(t, filepath.Join(dir, "rules/a.md"), "# r\n\n"+c.main)
			gitT(t, dir, "add", ".")
			gitT(t, dir, "commit", "-q", "-m", "main")
			gitT(t, dir, "update-ref", "refs/remotes/origin/main", "HEAD")
			if c.onBranch {
				gitT(t, dir, "switch", "-q", "-c", "codie/x")
			}
			if c.branchAdds != "" {
				write(t, filepath.Join(dir, "rules/a.md"), "# r\n\n"+c.main+c.branchAdds)
				gitT(t, dir, "add", ".")
				gitT(t, dir, "commit", "-q", "-m", "branch adds")
			}
			write(t, filepath.Join(dir, "rules/a.md"), "# r\n\n"+c.saves)

			got := xIn(t, dir, nil, "lane", "commit", message(t), "--", "rules/a.md")

			if refused := got.code != 0; refused != c.refused {
				t.Fatalf("exit %d, want refused %v\n%s", got.code, c.refused, got.stdout)
			}
			if c.refused && (!strings.Contains(got.stdout, c.named) || strings.Contains(got.stdout, "english")) {
				t.Errorf("the refusal names %q and never a code span's quote\n%s", c.named, got.stdout)
			}
		})
	}
}

// a quote-diff line this reading cannot parse leaves its own count standing: the gate fails closed
func TestHisQuotesKeepsQuoteDiffsCountWhenItsLinesDoNotAllRead(t *testing.T) {
	t.Parallel()

	lines, kept := hisQuotes("rules/a.md: «one»\nsomething else\n", 2)

	if lines != nil || kept != 2 {
		t.Errorf("hisQuotes = %v, %d, want no lines and quote-diff's 2", lines, kept)
	}
}

// a clone with no origin/main has nothing to say a branch wrote a quote: it stays his
func TestCommitKeepsQuotesHisWhenOriginMainIsUnreadable(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "rules/a.md"), "# r\n\n- dima: «checks belong at commit»\n")
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "rules")
	gitT(t, dir, "switch", "-q", "-c", "codie/x")
	write(t, filepath.Join(dir, "rules/a.md"), "# r\n\n- an edit\n")

	got := xIn(t, dir, nil, "lane", "commit", message(t), "--", "rules/a.md")

	if got.code == 0 || !strings.Contains(got.stdout, "«checks belong at commit»") {
		t.Errorf("exit %d, want the refusal naming his quote\n%s", got.code, got.stdout)
	}
}
