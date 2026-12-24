package main

import (
	"os"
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

// FRM-786 exit 3: his gone quote, a red check of the hook and a message its own check refuses, all in one try; whatever refused, the named
// paths' index entries stand as they were, a half-staged one too
func TestOneRefusedCommitSaysEverythingThatIsWrong(t *testing.T) {
	t.Parallel()
	const hook = `pre-commit:
  commands:
    memory:
      run: "echo it grew 78 B; exit 1"
    fine:
      run: "echo 'error: a passed check'"
commit-msg:
  commands:
    wording:
      run: "grep -q 'step ' {1} || { echo no step named; exit 1; }"
    ftr-line:
      run: "grep -q 'ftr: none' {1}"
`
	for _, c := range []struct {
		name, saves        string
		isFrame, isMerging bool
		says               []string
		next               string
	}{
		{"a quote, a check and the message", "an edit", true, false, []string{"«checks belong at commit»", "memory", "it grew 78 B", "wording", "no step named"}, "fix memory, wording, then printf"},
		{"no quote lost, the hook refuses", "dima: «checks belong at commit»\nmore", true, false, []string{"it grew 78 B", "no step named"}, "fix memory, then x lane commit"},
		{"a tree whose hook x can't read", "an edit", false, false, []string{"«checks belong at commit»", "checks were not read", "no step named"}, "printf"},
		{"a merge under way", "an edit", true, true, []string{"«checks belong at commit»", "checks were not read", "no step named"}, "printf"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir, env, msg := dryFixture(t, hook)
			write(t, filepath.Join(dir, "rules/a.md"), "dima: «checks belong at commit»\n")
			// x stamps the message for an app's code with no FTR.md beside it, and the check reads that stamp
			write(t, filepath.Join(dir, "app/FTR.md"), "# app\n")
			gitT(t, dir, "add", "rules/a.md", "app/FTR.md")
			if !c.isFrame {
				gitT(t, dir, "rm", "-q", "--cached", gateCopyRun)
				gitT(t, dir, "mv", "-k", "lefthook.yaml", "lefthook.off")
				if err := os.Rename(filepath.Join(dir, gateCopyRun), filepath.Join(dir, "off.sh")); err != nil {
					t.Fatal(err)
				}
			}
			gitT(t, dir, "commit", "-q", "--no-verify", "-m", "rules")
			gitT(t, dir, "update-ref", "refs/remotes/origin/main", "HEAD")
			lefthook, _ := filepath.Abs("../../node_modules/.bin/lefthook")
			for _, name := range []string{"pre-commit", "commit-msg"} {
				body := "exec " + lefthook + " run " + name + " --no-auto-install \"$@\""
				if !c.isFrame {
					body = "echo no step named; exit 1"
				}
				path := filepath.Join(dir, ".git/hooks", name)
				write(t, path, "#!/bin/sh\n"+body+"\n")
				if err := os.Chmod(path, 0o755); err != nil {
					t.Fatal(err)
				}
			}
			gitT(t, dir, "add", dryNamed)
			write(t, filepath.Join(dir, dryNamed), "EDIT AGAIN\n")
			write(t, filepath.Join(dir, "rules/a.md"), c.saves+"\n")
			write(t, filepath.Join(dir, "app/new.ts"), "new\n")
			if c.isMerging {
				write(t, filepath.Join(dir, ".git/MERGE_HEAD"), gitT(t, dir, "rev-parse", "HEAD~1")+"\n")
			}
			was := gitT(t, dir, "rev-parse", "HEAD") + gitT(t, dir, "ls-files", "-s")

			got := xIn(t, dir, env, "lane", "commit", msg, "--", "rules/a.md", dryNamed, "app/new.ts")

			said := got.stdout + got.stderr
			for _, want := range c.says {
				if !strings.Contains(said, want) {
					t.Errorf("no %q in the answer", want)
				}
			}
			if got.code != 1 || !strings.HasPrefix(got.next, c.next) || strings.Contains(said, "a passed check") {
				t.Errorf("exit %d, next %q, want one starting %q and no passed check's line\n%s", got.code, got.next, c.next, said)
			}
			if now := gitT(t, dir, "rev-parse", "HEAD") + gitT(t, dir, "ls-files", "-s"); now != was {
				t.Errorf("HEAD or the index moved:\n%s\nwas\n%s", now, was)
			}
		})
	}
}
