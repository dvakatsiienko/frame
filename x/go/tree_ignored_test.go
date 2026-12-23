package main

import (
	"maps"
	"path/filepath"
	"strings"
	"testing"
)

// FRM-788: a seeded file goes with its tree, anything of its own holds it, and no line ever prints a value
func TestReadIgnoredHoldsOnlyWhatTheMainCheckoutLacks(t *testing.T) {
	t.Parallel()
	const key = "KEY=\"-----BEGIN\nAAAA\nQx3k9==\n-----END\"\nNEXT=1\n"
	for _, c := range []struct {
		name, file, main, tree, want string
	}{
		{"every value blank", ".env.local", "A=1\nB=2\n", "A=\nB=\"\"\n", ""},
		{"blank or main's own, in any order", ".env", "A=1\nexport B='2'\n", "export B='2'\nA=\n", ""},
		{"a blank key main dropped", ".env", "A=1\n", "A=1\nGONE=\n", ""},
		{"no file in main, all blank", ".env.dev.local", "", "A=\n", ""},
		{"a key main lacks", ".env", "A=1\n", "A=1\nMINE=s3cret\n", ".env (MINE is not the main checkout's)"},
		{"a value main changed since", ".env", "A=2s3cret\n", "A=1s3cret\n", ".env (A is not the main checkout's)"},
		{"a value under a spaced export", ".env", "A=1\n", "  export A = s3cret\n", ".env (A is not the main checkout's)"},
		{"a value parked in a comment", ".env", "A=1\n", "A=1\n# A=s3cret\n", ".env (line 2 is not in the main checkout's)"},
		{"a key over lines, main's own", ".env", key, "NEXT=1\n" + strings.TrimSuffix(key, "NEXT=1\n"), ""},
		{"a key over lines, blanked by the seed", ".env", key, strings.Replace(key, "\"-----BEGIN", "", 1), ""},
		{"a key over lines, one line its own", ".env", key, strings.Replace(key, "Qx3k9==", "Zs3cret9==", 1), ".env (KEY is not the main checkout's)"},
		{"a key after a value over lines", ".env", "KEY=\"a\nB=c\"\n", "KEY=\"a\nB=c\"\nMINE=s3cret\n", ".env (MINE is not the main checkout's)"},
		{"the tail of a blanked value, then a line of its own", ".env", "KEY=\"a\nQx3k9s3cret=\"\n", "KEY=\nQx3k9s3cret=\"\ns3cret two\n", ".env (line 3 is not in the main checkout's)"},
		{"a secret line with one pad", ".env", "A=1\n", "A=1\ns3cretTok=\n", ".env (line 2 is not in the main checkout's)"},
		{"a base32 line with one pad", ".env", "A=1\n", "A=1\nJBSWY3DPEHPK3PXP=\n", ".env (line 2 is not in the main checkout's)"},
		{"a bare base64 line", ".env", "A=1\n", "A=1\ns3cret==\n", ".env (line 2 is not in the main checkout's)"},
		{"another file blanked is no seed", "keys.json", "A=1\n", "A=\n", "keys.json"},
		{"a folder that is main's copy", ".runtime/a.js", "a\n", "a\n", ""},
		{"a plan in a scratch folder's own out/", ".scratch/out/plan.md", "", "a plan\n", ".scratch/out/plan.md"},
		{"work in an ignored folder's own out/", ".runtime/out/notes.md", "", "a note\n", ".runtime/out/notes.md"},
		{"a log in a scratch folder", ".scratch/run.log", "", "a run\n", ".scratch/run.log"},
		{"an install inside a scratch folder", ".scratch/node_modules/p/plan.md", "", "a plan\n", ".scratch/node_modules/p/plan.md"},
		{"what an install left in a folder", ".runtime/node_modules/a/i.js", "", "x\n", ""},
		{"a folder with one file of its own", ".runtime/a.js", "a\n", "b\n", ".runtime/a.js"},
		{"what a build made", "dist/app.js", "", "x\n", ""},
		{"an env key of its own deep in a build's folder", "dist/a/.env.local", "A=1\n", "A=1\nMINE=s3cret\n", "dist/a/.env.local (MINE is not the main checkout's)"},
		{"an env file named by its end in a build's folder", "build/prod.env", "", "MINE=s3cret\n", "build/prod.env (MINE is not the main checkout's)"},
		{"an env file a build copied, blank", "dist/.env", "A=1\n", "A=\n", ""},
		{"a plan in a build's own scratch folder", "dist/.scratch/plan.md", "", "a plan\n", "dist/.scratch/plan.md"},
		{"keys pulled from vercel", ".vercel/.env.preview.local", "", "MINE=s3cret\n", ".vercel/.env.preview.local (MINE is not the main checkout's)"},
		{"what vercel wrote", ".vercel/project.json", "", "{}\n", ""},
		{"an env file vercel's build copied", ".vercel/output/f.func/.env", "", "A=1\n", ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := repo(t), t.TempDir()
			gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
			if c.main != "" {
				write(t, filepath.Join(main, c.file), c.main)
			}
			write(t, filepath.Join(tree, c.file), c.tree)
			listed := c.file
			// git lists an ignored folder whole
			if dir, _, isFolder := strings.Cut(c.file, "/"); isFolder {
				listed = dir + "/"
			}

			got := strings.Join(readIgnored(tree, main, []string{listed}).held, ", ")

			if got != c.want {
				t.Errorf("held %q, want %q", got, c.want)
			}
		})
	}
}

// FRM-788: a build's folder goes unsaid only where the build is seen to have made it; what a hand may have put there is in the
// Trash and named
func TestReadIgnoredTrashesWhatNoBuildIsSeenToMakeInABuildsFolder(t *testing.T) {
	t.Parallel()
	page := map[string]string{"dist/index.html": `<script src="/assets/index-A1.js">`, "dist/assets/index-A1.js": `import("./view-B2.js")`, "dist/assets/view-B2.js": "x"}
	with := func(more map[string]string) map[string]string {
		all := maps.Clone(page)
		maps.Copy(all, more)
		return all
	}
	for _, c := range []struct {
		name, folder string
		main, tree   map[string]string
		want         string
	}{
		{"main has the page, the page names the rest", "dist/", map[string]string{"dist/index.html": "older"}, page, ""},
		{"a note beside them", "dist/", map[string]string{"dist/index.html": "older"}, with(map[string]string{"dist/notes.md": "his"}), "dist/notes.md"},
		{"a file named only by a note", "dist/", map[string]string{"dist/index.html": "older"}, with(map[string]string{"dist/notes.md": "see plan.md", "dist/plan.md": "his"}), "dist/notes.md, dist/plan.md"},
		{"a name that only ends as a made one does", "dist/", map[string]string{"dist/index.html": "older"}, with(map[string]string{"dist/A1.js": "his"}), "dist/A1.js"},
		{"main never built it", "dist/", nil, with(map[string]string{"dist/a.css": "x"}), "dist/ (4 files)"},
		{"a folder only a tool writes", ".next/", nil, map[string]string{".next/a.js": "x"}, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := repo(t), t.TempDir()
			for file, text := range c.main {
				write(t, filepath.Join(main, file), text)
			}
			for file, text := range c.tree {
				write(t, filepath.Join(tree, file), text)
			}

			read := readIgnored(tree, main, []string{c.folder})

			if got := strings.Join(read.trashedSaid, ", "); got != c.want || len(read.held) > 0 {
				t.Errorf("trashed %q, held %q, want %q", got, read.held, c.want)
			}
		})
	}
}

// FRM-788: a file the repo's list names, a log or a cache is in the Trash under the tree's name before the tree goes, and only
// origin/main's list counts
func TestDecampSweepTrashesWhatAnAppMakesAgainBeforeTheTreeGoes(t *testing.T) {
	t.Parallel()
	const takes, refuses = "mv \"$2\" \"$TRASHED/\"", "exit 0"
	const list = `[{"path":"app/boards/","remake":"bun boards"},{"path":"**/.tool/hook.json","remake":"the tool's hook"}]`
	for _, c := range []struct {
		name, onMain, inTree, trash, file string
		stays                             string // "" when the tree goes
		onHead                            string // the main checkout's own commit, not pushed yet
	}{
		{"a folder on the list", list, "", takes, "app/boards/a/b.png", "", ""},
		{"a file on the list at any depth", list, "", takes, "app/deep/.tool/hook.json", "", ""},
		{"a log", "", "", takes, "app/run.log", "", ""},
		{"a cache folder", "", "", takes, "app/.ruff_cache/x", "", ""},
		{"a note by hand in a build's folder", "", "", takes, "out/notes.md", "", ""},
		{"the Trash refuses, its exit still 0", list, "", refuses, "app/boards/a/b.png", "the Trash did not take 1 file", ""},
		{"no list", "", "", takes, "app/boards/a/b.png", "ignored files no build or seed makes: app/boards/a/b.png", ""},
		{"only the tree's own list", "", list, takes, "app/boards/a/b.png", "changes in worktree-remade-files.json, ignored files no build or seed makes: app/boards/a/b.png", ""},
		{"a list that does not parse", "[{", "", takes, "app/boards/a/b.png", "ignored files no build or seed makes: app/boards/a/b.png, (worktree-remade-files.json did not read on origin/main)", ""},
		{"a list that names the whole tree", `[{"path":"**/","remake":"x"}]`, "", takes, "key.json", "ignored files no build or seed makes: key.json, (worktree-remade-files.json did not read on origin/main, a row names no path or no remake: **/)", ""},
		{"a row only the main checkout's unpushed commit has", "[]", "", takes, "app/boards/a/b.png", "ignored files no build or seed makes: app/boards/a/b.png", list},
		{"a name close to a listed one", list, "", takes, "app/deep/my.tool/hook.json", "ignored files no build or seed makes: app/deep/my.tool/hook.json", ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := sweepWorld(t)
			if c.onMain != "" {
				write(t, filepath.Join(main, remadeFile), c.onMain)
				gitT(t, main, "add", remadeFile)
				gitT(t, main, "commit", "-q", "-m", "the list")
				gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
			}
			if c.onHead != "" {
				write(t, filepath.Join(main, remadeFile), c.onHead)
				gitT(t, main, "commit", "-q", "-am", "the list, not pushed")
			}
			if c.inTree != "" {
				write(t, filepath.Join(tree, remadeFile), c.inTree)
			}
			write(t, filepath.Join(main, ".git/info/exclude"), "app/\nout/\nkey.json\n")
			write(t, filepath.Join(tree, c.file), "made at a run\n")
			ageTree(t, tree)
			bin, trashed := t.TempDir(), t.TempDir()
			write(t, filepath.Join(bin, "trash"), "#!/bin/sh\n[ -e \"$TREE/.git\" ] || exit 1\n"+c.trash+"\n")

			got := xIn(t, main, []string{strings.Replace(stubPackageManager(t), "PATH=", "PATH="+bin+":", 1), "TRASHED=" + trashed, "TREE=" + tree}, "lane", "decamp", "--sweep", "--apply")

			inTrash := readOr(filepath.Join(trashed, "done", c.file), "")
			if c.stays == "" {
				if exists(tree) || inTrash != "made at a run\n" {
					t.Errorf("tree there %v, in the Trash %q, exit %d\n%s", exists(tree), inTrash, got.code, got.stdout)
				}
				return
			}
			if !exists(filepath.Join(tree, c.file)) || inTrash != "" || !strings.Contains(got.stdout, c.stays) {
				t.Errorf("want the tree kept, named «%s»: there %v, in the Trash %q, exit %d\n%s", c.stays, exists(tree), inTrash, got.code, got.stdout)
			}
		})
	}
}

// git deletes an ignored file without a word, and a detached commit's only name, so what comes while the Trash works keeps the tree
func TestRemoveTreeKeepsATreeWrittenToWhileTheTrashWorks(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, does, why string }{
		{"an ignored file", `echo his > "$TREE/key.json"`, "written to while it was read: key.json"},
		{"a line in the log just copied", `echo more >> "$TREE/run.log"`, "written to while it was read: run.log"},
		{"a commit", `cd "$TREE" && echo work > work.txt && git add work.txt && git commit -q -m work`, "1 commit on no remote"},
	} {
		t.Run(c.name, func(t *testing.T) { t.Parallel(); keptWhileTrashed(t, c.does, c.why) })
	}
}

// the door's own read waits on github and lsof, and a file that comes meanwhile would be deleted under a line that says Trash
func TestRemoveTreeKeepsATreeWrittenToWhileItsDoorReads(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	write(t, filepath.Join(main, ".git/info/exclude"), "out/\n")
	note := filepath.Join(tree, "out/notes.md")

	_, err := removeTree(main, tree, func() string { write(t, note, "his\n"); return "" })

	if err == nil || !strings.Contains(err.Error(), "written to while it was read: out/notes.md") || !exists(note) {
		t.Errorf("want the tree kept, the note named: there %v, %v", exists(note), err)
	}
}

func keptWhileTrashed(t *testing.T, does, why string) {
	t.Helper()
	main, tree := sweepWorld(t)
	write(t, filepath.Join(main, ".git/info/exclude"), "*.log\nkey.json\n")
	write(t, filepath.Join(tree, "run.log"), "a run\n")
	ageTree(t, tree)
	bin := t.TempDir()
	write(t, filepath.Join(bin, "trash"), "#!/bin/sh\nmv \"$2\" "+t.TempDir()+"/ && "+does+"\n")

	got := xIn(t, main, []string{strings.Replace(stubPackageManager(t), "PATH=", "PATH="+bin+":", 1), "TREE=" + tree}, "lane", "decamp", tree, "--apply")

	if !exists(filepath.Join(tree, "run.log")) || !strings.Contains(got.stdout, why) {
		t.Errorf("want the tree whole, named «%s»: exit %d\n%s", why, got.code, got.stdout)
	}
}
