package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// owedWorld is a repo whose hook asks for a stamp of plug/skill.md's bytes, and a bun that runs the owed tests by writing it
type owedWorld struct {
	dir, events, hookSays, queue string
	env                          []string
}

func newOwedWorld(t *testing.T, dir string, env []string, tests string) owedWorld {
	t.Helper()
	scratch, bin, root := t.TempDir(), t.TempDir(), t.TempDir()
	w := owedWorld{dir: dir, events: filepath.Join(scratch, "events"), hookSays: filepath.Join(scratch, "says")}
	stamp := filepath.Join(scratch, "stamp")
	write(t, w.events, "")
	write(t, w.hookSays, hookLog("mods-test", "test temp dir left behind: /t/x: Error: ENOTEMPTY\nplug: no tested stamp on these bytes (no green yet), so the commit is refused: run x mods edit test\n"))
	write(t, filepath.Join(dir, ".git/hooks/pre-commit"), fmt.Sprintf("#!/bin/sh\n[ \"$(cat plug/skill.md 2>/dev/null | git hash-object --stdin)\" = \"$(cat %s 2>/dev/null)\" ] && exit 0\ncat %s\nexit 1\n", stamp, w.hookSays))
	write(t, filepath.Join(bin, "bun"), fmt.Sprintf("#!/bin/sh\ncase \"$*\" in *mods/test.ts*) ;; *) exit 0 ;; esac\necho \"tests $*\" >> %s\ncat plug/skill.md 2>/dev/null | git hash-object --stdin > %s\n%s\n", w.events, stamp, tests))
	if err := os.Chmod(filepath.Join(bin, "bun"), 0o755); err != nil {
		t.Fatal(err)
	}
	w.queue = filepath.Join(root, gateQueueScript)
	write(t, w.queue, "#!/bin/sh\necho "+gateQueueReady+"\nread code\necho left >> "+w.events+"\n")
	path := os.Getenv("PATH")
	for _, pair := range env {
		if held, isPath := strings.CutPrefix(pair, "PATH="); isPath {
			path = held
		}
	}
	w.env = append(env, "PATH="+bin+":"+path, "X_FRAME_ROOT="+root, "X_GATE_TURN=1", "GATE_QUEUE_HELD=", "X_STATE="+t.TempDir(), "X_LOCK_WAIT=3s", "GIT_CONFIG_GLOBAL=/dev/null")
	return w
}

func (w owedWorld) saw(t *testing.T) string {
	t.Helper()
	return strings.ReplaceAll(strings.TrimSpace(read(t, w.events)), w.dir, "")
}

func TestCommitRunsTheModTestsItOwesOnce(t *testing.T) {
	t.Parallel()
	const ranOnce = "left\ntests /" + modsTests + " --commit plug/skill.md\nleft"
	for _, c := range []struct {
		name, beside, tests, messageHook string
		lands                            bool
		saw, says                        string
	}{
		{"green", "", "", "", true, ranOnce, ""},
		{"red", "", "echo '(fail) a row that broke'; exit 1", "", false, "left\ntests /" + modsTests + " --commit plug/skill.md", "did not pass"},
		{"the turn never comes", "", "echo 'gate-queue: deadline passed, nothing ran'; exit 75", "", false, "left\ntests /" + modsTests + " --commit plug/skill.md", "waited for the long turn past its deadline"},
		{"another check is red", "│ typecheck › exit status 1\n  no", "", "", false, "left", "typecheck"},
		{"a clock read beside it", "plug: a clock read outside $.clock", "", "", false, "left", "a clock read"},
		{"the message is red too", "", "", "#!/bin/sh\necho no such words\nexit 1\n", false, "left", "no such words"},
		{"the mod changes meanwhile", "", "echo later >> plug/skill.md", "", false, ranOnce, "the mod changed while its tests ran"},
		{"a peer commits meanwhile", "", "git add peer.txt; git commit -q --no-verify -m peer -- peer.txt", "", true, ranOnce, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := repo(t)
			w := newOwedWorld(t, dir, nil, c.tests)
			if strings.HasPrefix(c.beside, "│") {
				write(t, w.hookSays, read(t, w.hookSays)+c.beside+"\n")
			} else if c.beside != "" {
				write(t, w.hookSays, read(t, w.hookSays)+"  "+c.beside+"\n")
			}
			if c.messageHook != "" {
				write(t, filepath.Join(dir, ".git/hooks/commit-msg"), c.messageHook)
			}
			write(t, filepath.Join(dir, "plug/skill.md"), "a changed mod\n")
			write(t, filepath.Join(dir, "peer.txt"), "a peer's\n")

			got := xIn(t, dir, w.env, "lane", "commit", message(t), "--", "plug/skill.md")

			isLanded := strings.Contains(gitT(t, dir, "ls-tree", "-r", "--name-only", "HEAD"), "plug/skill.md")
			if (got.code == 0) != c.lands || isLanded != c.lands || w.saw(t) != c.saw || !strings.Contains(got.stdout+got.stderr, c.says) {
				t.Errorf("exit %d, landed %v, saw %q\nwant landed %v, %q, saying %q\n%s", got.code, isLanded, w.saw(t), c.lands, c.saw, c.says, got.stdout+got.stderr)
			}
			if staged := gitT(t, dir, "diff", "--cached", "--name-only"); staged != "" {
				t.Errorf("left staged: %q", staged)
			}
		})
	}
}

func TestCommitKeepsItsBumpThroughTheTestsItOwes(t *testing.T) {
	t.Parallel()
	const (
		peers  = "sed -i.bak s/1.2.4/1.2.9/ plug/.claude-plugin/plugin.json; "
		commit = "git commit -q --no-verify -m peer -- plug/.claude-plugin/plugin.json"
	)
	for name, c := range map[string]struct {
		tests, version string
		lands          bool
	}{
		"green":                     {"", "1.2.4", true},
		"red":                       {"exit 1", "1.2.3", false},
		"the mod changes meanwhile": {"echo later >> plug/skill.md", "1.2.3", false},
		// the second try stops ahead of its own bump step
		"a lock file appears meanwhile":   {"touch .git/index.lock", "1.2.3", false},
		"a peer lands its own meanwhile":  {peers + commit, "1.2.10", true},
		"a peer writes its own meanwhile": {peers, "1.2.10", true},
		"a peer's commit takes ours":      {commit, "1.2.5", true},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			dir, _, _, env := pluginFixture(t)
			w := newOwedWorld(t, dir, env(c.version), c.tests)
			write(t, filepath.Join(dir, "plug/skill.md"), "a changed mod\n")

			got := xIn(t, dir, w.env, "lane", "commit", "--bump", "demo", message(t), "--", "plug/skill.md")

			want := `"version": "` + c.version + `"`
			held := gitT(t, dir, "show", "HEAD:plug/.claude-plugin/plugin.json")
			if (got.code == 0) != c.lands || !strings.Contains(read(t, filepath.Join(dir, "plug/.claude-plugin/plugin.json")), want) || !strings.Contains(held, want) || !strings.Contains(w.saw(t), "tests ") {
				t.Errorf("exit %d, want version %s on the disk and in HEAD\n%s\n%s", got.code, c.version, held, got.stdout)
			}
		})
	}
}

// the tests take minutes: a peer's own version of the manifest, landed or not yet, is no bump of this call's to take back
func TestCommitLeavesAPeersVersionWhenItsOwedTestsAreRed(t *testing.T) {
	t.Parallel()
	const manifest = "plug/.claude-plugin/plugin.json"
	const peers = "sed -i.bak s/1.2.4/1.2.9/ " + manifest + "; rm " + manifest + ".bak; "
	for name, c := range map[string]struct{ tests, disk, head string }{
		"committed":                       {peers + "git commit -q --no-verify -m peer -- " + manifest + "; exit 1", "1.2.9", "1.2.9"},
		"on the disk":                     {peers + "exit 1", "1.2.9", "1.2.3"},
		"another field of it, not landed": {"sed -i.bak 's/\"name\": /\"name\":   /' " + manifest + "; rm " + manifest + ".bak; exit 1", "1.2.3", "1.2.3"},
		"our own bytes":                   {"git commit -q --no-verify -m peer -- " + manifest + "; exit 1", "1.2.4", "1.2.4"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			dir, _, _, env := pluginFixture(t)
			w := newOwedWorld(t, dir, env("1.2.4"), c.tests)
			write(t, filepath.Join(dir, "plug/skill.md"), "a changed mod\n")

			got := xIn(t, dir, w.env, "lane", "commit", "--bump", "demo", message(t), "--", "plug/skill.md")

			disk, head := read(t, filepath.Join(dir, manifest)), gitT(t, dir, "show", "HEAD:"+manifest)
			if got.code == 0 || !strings.Contains(disk, c.disk) || !strings.Contains(head, c.head) {
				t.Errorf("exit %d, disk %s, HEAD %s, want %s and %s\n%s", got.code, disk, head, c.disk, c.head, got.stdout)
			}
			if staged := gitT(t, dir, "diff", "--cached", "--name-only"); staged != "" {
				t.Errorf("left staged: %q", staged)
			}
		})
	}
}

// a peer's git holds the index as the call is cut: nothing starts once it lets go
func TestACutInTheWaitForTheIndexStartsNoCommit(t *testing.T) {
	t.Parallel()
	dir, _, _, env := pluginFixture(t)
	w := newOwedWorld(t, dir, env("1.2.4"), ": > .git/tested")
	hook := filepath.Join(dir, ".git/hooks/pre-commit")
	write(t, hook, strings.Replace(read(t, hook), "#!/bin/sh\n", "#!/bin/sh\n[ -e "+dir+"/.git/tested ] && echo hooked >> "+w.events+"\n", 1))
	// the queue's second turn is the second try's: from there a lock stands for a second, and the cut comes under it
	write(t, w.queue, strings.Replace(read(t, w.queue), "#!/bin/sh\n", "#!/bin/sh\n[ -e "+dir+"/.git/tested ] && { : > "+dir+"/.git/index.lock; ( sleep 0.3; kill -TERM $PPID; sleep 1; mv "+dir+"/.git/index.lock "+dir+"/.git/was.lock ) >/dev/null 2>&1 & }\n", 1))
	write(t, filepath.Join(dir, "plug/skill.md"), "a changed mod\n")

	got := xIn(t, dir, w.env, "lane", "commit", "--bump", "demo", message(t), "--", "plug/skill.md")

	held := gitT(t, dir, "show", "HEAD:plug/.claude-plugin/plugin.json")
	if disk := read(t, filepath.Join(dir, "plug/.claude-plugin/plugin.json")); got.code != 130 || !strings.Contains(disk, "1.2.3") || !strings.Contains(held, "1.2.3") || strings.Contains(w.saw(t), "hooked") {
		t.Errorf("exit %d, disk %s, HEAD %s, saw %q, want nothing started\n%s", got.code, disk, held, w.saw(t), got.stdout)
	}
}

func TestACutCommitTakesItsBumpBack(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct {
		tests, turn, hook, version string
	}{
		// a ctrl-c ends the tests with the call, a timeout or a closed terminal the call alone
		"a timeout":                     {"kill -TERM $PPID; sleep 5", "", "", "1.2.3"},
		"a ctrl-c":                      {"kill -INT $PPID; exit 130", "", "", "1.2.3"},
		"a closed terminal":             {"kill -HUP $PPID; sleep 5", "", "", "1.2.3"},
		"in the second try's wait":      {"", "kill -TERM $PPID; sleep 5", "", "1.2.3"},
		"in the second try's hook":      {"", "", "kill -TERM $(ps -o ppid= -p $PPID); sleep 1; exit 1", "1.2.3"},
		"in the hook of one that lands": {"", "", "kill -TERM $(ps -o ppid= -p $PPID); sleep 1; exit 0", "1.2.4"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			dir, _, _, env := pluginFixture(t)
			// a read the cut call had begun may still write git's folder for a moment after it
			t.Cleanup(func() {
				for i := 0; i < 40 && os.RemoveAll(dir) != nil; i++ {
					time.Sleep(50 * time.Millisecond)
				}
			})
			w := newOwedWorld(t, dir, env("1.2.4"), c.tests+"\n: > .git/tested")
			for file, then := range map[string]string{w.queue: c.turn, filepath.Join(dir, ".git/hooks/pre-commit"): c.hook} {
				if then != "" {
					write(t, file, strings.Replace(read(t, file), "#!/bin/sh\n", "#!/bin/sh\n[ -e "+dir+"/.git/tested ] && { "+then+"; }\n", 1))
				}
			}
			write(t, filepath.Join(dir, "plug/skill.md"), "a changed mod\n")

			got := xIn(t, dir, w.env, "lane", "commit", "--bump", "demo", message(t), "--", "plug/skill.md")

			held := gitT(t, dir, "show", "HEAD:plug/.claude-plugin/plugin.json")
			if disk := read(t, filepath.Join(dir, "plug/.claude-plugin/plugin.json")); got.code != 130 || !strings.Contains(disk, c.version) || !strings.Contains(held, c.version) || !strings.Contains(w.saw(t), "tests ") {
				t.Errorf("exit %d, disk %s, HEAD %s, want 130 and %s on both\n%s", got.code, disk, held, c.version, got.stdout)
			}
			if says := strings.Contains(got.stderr, gitT(t, dir, "log", "-1", "--format=%h")+" stands"); says != (c.version == "1.2.4") {
				t.Errorf("said it landed: %v\n%s", says, got.stderr)
			}
			if staged := gitT(t, dir, "diff", "--cached", "--name-only"); staged != "" {
				t.Errorf("left staged: %q", staged)
			}
		})
	}
}

// main's change of a mod came in by the merge, no path typed for it: the run gets it, so a green can stamp it
func TestAMergeRunsTheTestsOfTheModsItBringsIn(t *testing.T) {
	t.Parallel()
	const mod = "home/.claude/plugin-x/mods/m/"
	dir := repo(t)
	for _, name := range []string{mod + "a.ts", mod + "AGENTS.md", "note.txt"} {
		write(t, filepath.Join(dir, name), "base\n")
	}
	commitAll(t, dir)
	gitT(t, dir, "checkout", "-q", "-b", "codie/x")
	write(t, filepath.Join(dir, "note.txt"), "lane\n")
	commitAll(t, dir)
	gitT(t, dir, "checkout", "-q", "main")
	for _, name := range []string{mod + "a.ts", mod + "AGENTS.md", "note.txt"} {
		write(t, filepath.Join(dir, name), "main\n")
	}
	commitAll(t, dir)
	gitT(t, dir, "checkout", "-q", "codie/x")
	_, _ = run(dir, cleanEnv(), "", "git", "merge", "-q", "main")
	write(t, filepath.Join(dir, "note.txt"), "both\n")
	w := newOwedWorld(t, dir, nil, "")
	write(t, filepath.Join(dir, "plug/skill.md"), "x\n")

	got := xIn(t, dir, w.env, "lane", "commit", message(t), "--", "note.txt")

	if want := "--commit note.txt " + mod + "a.ts\n"; got.code != 0 || !strings.Contains(w.saw(t), want) {
		t.Fatalf("exit %d, saw %q, want %q\n%s", got.code, w.saw(t), want, got.stdout)
	}
}

// the manifest's own index entry is one like any other: a refusal leaves its conflict open
func TestARefusedBumpInAMergeKeepsTheManifestsConflict(t *testing.T) {
	t.Parallel()
	const manifest = "plug/.claude-plugin/plugin.json"
	dir, _, _, env := pluginFixture(t)
	base := read(t, filepath.Join(dir, manifest))
	put := func(version string) {
		write(t, filepath.Join(dir, manifest), strings.Replace(base, "1.2.3", version, 1))
		gitT(t, dir, "commit", "-q", "-m", version, "--", manifest)
	}
	gitT(t, dir, "checkout", "-q", "-b", "codie/x")
	put("1.2.7")
	gitT(t, dir, "checkout", "-q", "main")
	put("1.2.8")
	gitT(t, dir, "checkout", "-q", "codie/x")
	_, _ = run(dir, cleanEnv(), "", "git", "merge", "-q", "main")
	write(t, filepath.Join(dir, manifest), strings.Replace(base, "1.2.3", "1.2.8", 1))
	hook := filepath.Join(dir, ".git/hooks/pre-commit")
	write(t, hook, "#!/bin/sh\nexit 1\n")
	if err := os.Chmod(hook, 0o755); err != nil {
		t.Fatal(err)
	}
	open := gitT(t, dir, "ls-files", "-u")

	got := xIn(t, dir, append(env("1.2.9"), "X_STATE="+t.TempDir()), "lane", "commit", "--bump", "demo", message(t), "--", manifest)

	if now := gitT(t, dir, "ls-files", "-u"); got.code != 1 || now != open || strings.Count(open, manifest) != 3 || !strings.Contains(read(t, filepath.Join(dir, manifest)), "1.2.8") {
		t.Errorf("exit %d, unmerged\n%s\nwant\n%s\n%s", got.code, now, open, got.stdout)
	}
}
