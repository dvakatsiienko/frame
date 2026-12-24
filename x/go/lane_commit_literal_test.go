package main

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// FRM-785 exit 45: a folder called [id] reads as a glob to git, and `app/[id]/p.tsx` then takes a peer's `app/i/p.tsx` along
func TestCommitTakesATypedNameWithBracketsAsAPlainName(t *testing.T) {
	t.Parallel()
	const mine, peers = "app/[id]/p.tsx", "app/i/p.tsx"
	for _, c := range []struct {
		name  string
		typed []string
		// what each file is before the call: "" is not there, "new" untracked, "edited", "staged", "deleted", "unstaged from the index"
		mine, peers string
		want        string
	}{
		{"both edited", []string{mine}, "edited", "edited", mine},
		{"both new", []string{mine}, "new", "new", mine},
		{"the peer's is staged", []string{mine}, "edited", "staged", mine},
		{"a deleted file", []string{mine}, "deleted", "edited", mine},
		{"a delete already staged", []string{mine}, "gone", "edited", mine},
		{"its folder", []string{"app/[id]"}, "edited", "edited", mine},
		{"a glob that names no file", []string{"app/[i]/p.tsx"}, "edited", "edited", peers},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := repo(t)
			gitT(t, dir, "checkout", "-q", "-b", "codie/x")
			for path, is := range map[string]string{mine: c.mine, peers: c.peers} {
				full := filepath.Join(dir, path)
				if is != "new" {
					write(t, full, "before\n")
					gitT(t, dir, "add", "--", ":(literal)"+path)
				}
			}
			write(t, filepath.Join(dir, "base.txt"), "base\n")
			gitT(t, dir, "add", "base.txt")
			gitT(t, dir, "commit", "-q", "-m", "base")
			for path, is := range map[string]string{mine: c.mine, peers: c.peers} {
				full := filepath.Join(dir, path)
				switch is {
				case "deleted", "gone":
					if err := os.Remove(full); err != nil {
						t.Fatal(err)
					}
					if is == "gone" {
						gitT(t, dir, "rm", "-q", "--cached", "--", ":(literal)"+path)
					}
				default:
					write(t, full, "after\n")
				}
				if is == "staged" {
					gitT(t, dir, "add", "--", ":(literal)"+path)
				}
			}
			other := peers
			if c.want == peers {
				other = mine
			}
			was := gitT(t, dir, "status", "--porcelain", "--untracked-files=all", "--", ":(literal)"+other)

			got := xIn(t, dir, nil, append([]string{"lane", "commit", message(t), "--"}, c.typed...)...)

			took := gitT(t, dir, "show", "--name-only", "--format=", "HEAD")
			if got.code != 0 || strings.TrimSpace(took) != c.want {
				t.Errorf("exit %d, the commit holds %q, want %s alone\n%s", got.code, took, c.want, got.stdout)
			}
			if now := gitT(t, dir, "status", "--porcelain", "--untracked-files=all", "--", ":(literal)"+other); now != was {
				t.Errorf("the other file reads %q, was %q", now, was)
			}
		})
	}
}

// FRM-785 round 2: a name that stands nowhere any more, a folder with a glob after it and a link that leads nowhere are read as named too
func TestCommitReadsAStandingFolderAndAnOldNameAsNamed(t *testing.T) {
	t.Parallel()
	const mine, peers = "app/[id]/p.tsx", "app/i/p.tsx"
	for _, c := range []struct{ name, from, typed, do, want string }{
		{"its delete has landed", "", mine, "landed", ""},
		{"its folder's delete has landed", "", "app/[id]", "landed", ""},
		{"a glob typed in the folder", "app/[id]", "*.tsx", "edited", mine},
		{"a glob after the folder", "", "app/[id]/*.tsx", "edited", mine},
		{"a glob over a delete in the folder", "", "app/[id]/*.tsx", "gone", mine},
		{"a glob to the folder beside", "app/[id]", "../i/*.tsx", "edited", "app/i/n.tsx\n" + peers},
		{"a name the folder never had", "", "app/[id]/n.tsx", "edited", ""},
		{"a new link to nowhere", "", "app/[i].tsx", "link", "app/[i].tsx"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := repo(t)
			gitT(t, dir, "checkout", "-q", "-b", "codie/x")
			for _, path := range []string{mine, peers, "app/i.tsx"} {
				write(t, filepath.Join(dir, path), "before\n")
			}
			gitT(t, dir, "add", ".")
			gitT(t, dir, "commit", "-q", "-m", "base")
			switch c.do {
			case "landed", "gone":
				gitT(t, dir, "rm", "-q", "--", ":(literal)"+mine)
				if c.do == "landed" {
					gitT(t, dir, "commit", "-q", "-m", "a peer took the delete")
				}
			case "link":
				if err := os.Symlink("nowhere", filepath.Join(dir, "app/[i].tsx")); err != nil {
					t.Fatal(err)
				}
			default:
				write(t, filepath.Join(dir, mine), "after\n")
			}
			for _, path := range []string{peers, "app/i.tsx", "app/i/n.tsx"} {
				write(t, filepath.Join(dir, path), "after\n")
			}
			before := gitT(t, dir, "rev-parse", "HEAD")

			got := xIn(t, filepath.Join(dir, c.from), nil, "lane", "commit", message(t), "--", c.typed)

			took := strings.TrimSpace(gitT(t, dir, "diff", "--name-only", before, "HEAD"))
			if (got.code == 0) != (c.want != "") || took != c.want {
				t.Errorf("exit %d, the commit holds %q, want %q\n%s", got.code, took, c.want, got.stdout)
			}
			if staged := gitT(t, dir, "diff", "--cached", "--name-only"); staged != "" {
				t.Errorf("left staged: %s", staged)
			}
		})
	}
}

// each check a commit runs before git reads the typed names as plain too: a peer's staged files a glob would match hold his quote's
// loss, an app's code with no FTR.md, a broken go suite and a live hold, and none of them is this commit's
func TestACommitsChecksReadNoPeersFileThroughABracket(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	gitT(t, dir, "checkout", "-q", "-B", "main")
	for path, body := range map[string]string{"rules/a.md": "dima: «checks belong at commit»\n", "rules/n.md": "n\n", "app/FTR.md": "# app\n", "m/go.mod": "module m\n\ngo 1.26\n"} {
		write(t, filepath.Join(dir, path), body)
	}
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "base")
	gitT(t, dir, "update-ref", "refs/remotes/origin/main", "HEAD")
	peers := []string{"rules/a.md", "rules/n.md", "app/x.ts", "m/x_test.go"}
	mine := []string{"rules/[a].md", "[a]pp/x.ts", "[m]/x_test.go"}
	for _, path := range append(slices.Clone(peers), mine...) {
		write(t, filepath.Join(dir, path), "broken\n")
	}
	gitT(t, dir, append([]string{"add", "--"}, peers...)...)
	env := []string{"X_HOLDS=" + plantHoldsOf(t, filepath.Join(dir, "app/x.ts"), false, map[string]any{"idleSince": nil}), "CLAUDE_CODE_SESSION_ID=mine"}
	index, done, err := pathsIndex(dir, mine)
	if err != nil {
		t.Fatal(err)
	}
	defer done()
	if staged, _ := indexPaths(dir, index); len(staged) != len(mine) {
		t.Errorf("the copy the hook reads holds %v, want %v", staged, mine)
	}

	got := xIn(t, dir, env, append([]string{"lane", "commit", message(t), "--"}, mine...)...)

	if took := strings.Fields(gitT(t, dir, "show", "--name-only", "--format=", "HEAD")); got.code != 0 || len(took) != len(mine) {
		t.Errorf("exit %d, the commit holds %v, want %v\n%s", got.code, took, mine, got.stdout)
	}
	if body := gitT(t, dir, "log", "-1", "--format=%B"); strings.Contains(body, "ftr: none") {
		t.Errorf("stamped for a peer's app code:\n%s", body)
	}

	// nothing of the typed name is left to commit: unchanged, then added and gone from the disk
	write(t, filepath.Join(dir, "rules/[n].md"), "new\n")
	gitT(t, dir, "add", "--", ":(literal)rules/[n].md")
	if err := os.Remove(filepath.Join(dir, "rules/[n].md")); err != nil {
		t.Fatal(err)
	}
	head := gitT(t, dir, "rev-parse", "HEAD")
	for _, path := range []string{"rules/[a].md", "rules/[n].md"} {
		got := xIn(t, dir, env, "lane", "commit", message(t), "--", path)
		if got.code != 1 || !strings.Contains(got.stdout, "nothing staged") || gitT(t, dir, "rev-parse", "HEAD") != head {
			t.Errorf("%s: exit %d, want nothing staged under it\n%s", path, got.code, got.stdout)
		}
	}
}

// a command line holds about 1 MB on a mac, and a folder committed by its name listed every file on it
func TestCommitTakesAFolderWithMoreFilesThanACommandLineHolds(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	gitT(t, dir, "checkout", "-q", "-b", "codie/x")
	deep := filepath.Join("many", strings.Repeat("a", 200), strings.Repeat("b", 200), strings.Repeat("c", 200))
	if err := os.MkdirAll(filepath.Join(dir, deep), 0o755); err != nil {
		t.Fatal(err)
	}
	const files = 3500
	for i := range files {
		write(t, filepath.Join(dir, deep, strconv.Itoa(i)+".txt"), "")
	}
	msg := filepath.Join(t.TempDir(), "msg.txt")
	write(t, msg, "many files\n")

	got := xIn(t, dir, []string{"X_STATE=" + t.TempDir()}, "lane", "commit", msg, "--", "many")

	if landed := strings.Count(gitT(t, dir, "ls-tree", "-r", "--name-only", "HEAD", "--", "many"), "many/"); got.code != 0 || landed != files {
		t.Fatalf("exit %d with %d files landed, want %d\n%.800s", got.code, landed, files, got.stdout)
	}
}

// «the hook's own lines are below» over a commit that never reached a hook sends its reader to the wrong place
func TestAGitThatDidNotStartIsNoHookRed(t *testing.T) {
	t.Parallel()
	_, _, err := lockedGitFed("", "status", strings.Repeat("a", 4<<20))
	if fail, isFail := errors.AsType[*Fail](err); !isFail || !strings.Contains(fail.Msg, "git status did not start") {
		t.Errorf("answers %v, want git named as not started", err)
	}
}

func TestCommitTakesAGlobWithASpaceOverFilesAlreadyGone(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	gitT(t, dir, "checkout", "-q", "-b", "codie/x")
	write(t, filepath.Join(dir, "my dir/a.ts"), "a\n")
	write(t, filepath.Join(dir, "my dir/keep.txt"), "k\n")
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "base")
	gitT(t, dir, "rm", "-q", "my dir/a.ts")
	msg := filepath.Join(t.TempDir(), "msg.txt")
	write(t, msg, "gone\n")

	got := xIn(t, dir, []string{"X_STATE=" + t.TempDir()}, "lane", "commit", msg, "--", "my dir/*.ts")

	if changed := gitT(t, dir, "show", "--format=", "--name-status", "HEAD"); got.code != 0 || !strings.Contains(changed, "D\tmy dir/a.ts") {
		t.Fatalf("exit %d, HEAD holds %q, want the delete landed\n%s", got.code, changed, got.stdout)
	}
}

// a peer stages its app/i/p.tsx while a commit of app/[id]/p.tsx is refused: putting the named entry back leaves the peer's staged
func TestARefusedCommitPutsBackATypedNameWithBracketsAlone(t *testing.T) {
	t.Parallel()
	const mine, peers = "app/[id]/p.tsx", "app/i/p.tsx"
	dir := repo(t)
	write(t, filepath.Join(dir, mine), "before\n")
	write(t, filepath.Join(dir, peers), "before\n")
	commitAll(t, dir)
	putBack := savedEntries(dir, []string{mine})
	write(t, filepath.Join(dir, mine), "after\n")
	write(t, filepath.Join(dir, peers), "after\n")
	gitT(t, dir, "add", ".")

	putBack()

	if staged := gitT(t, dir, "diff", "--cached", "--name-only"); strings.TrimSpace(staged) != peers {
		t.Fatalf("staged %q, want the peer's alone", staged)
	}
}

// `git add -N` says a new file is coming: a refusal that put it back as a staged empty file would hand the next commit one
func TestARefusedCommitKeepsAnIntentToAdd(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "empty.txt"), "")
	gitT(t, dir, "add", "empty.txt")
	write(t, filepath.Join(dir, "new.md"), "new\n")
	write(t, filepath.Join(dir, "none.txt"), "")
	write(t, filepath.Join(dir, ".gitignore"), "*.log\n")
	write(t, filepath.Join(dir, "a.log"), "x\n")
	gitT(t, dir, "add", "-f", "-N", "new.md", "none.txt", "a.log")
	was := gitT(t, dir, "status", "--porcelain")
	putBack := savedEntries(dir, []string{"new.md", "empty.txt", "none.txt", "a.log"})
	gitT(t, dir, "add", "-A", "--", "new.md", "none.txt", "a.log")

	putBack()

	if now := gitT(t, dir, "status", "--porcelain"); now != was || !strings.Contains(was, "a.log") {
		t.Fatalf("status %q, want %q", now, was)
	}
	// an empty one alone: its entry reads the same staged or not
	alone := savedEntries(dir, []string{"none.txt"})
	gitT(t, dir, "add", "none.txt")
	alone()
	if now := gitT(t, dir, "status", "--porcelain"); now != was {
		t.Fatalf("status %q after an empty file alone, want %q", now, was)
	}
}
