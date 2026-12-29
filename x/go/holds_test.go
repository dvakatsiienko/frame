package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// plantHolds plants a holds dir: session «other» holds readme.txt, landed or not, with the holder record given
func plantHolds(t *testing.T, dir string, landed bool, holder any) string {
	t.Helper()
	return plantHoldsOf(t, filepath.Join(dir, "readme.txt"), landed, holder)
}

// plantHoldsOf plants session «other»'s holds file over x-mod-holds' writer's own bytes (testdata/holds/session.json),
// holding the absolute path given, taken 4 min ago, under the holder given (nil: none)
func plantHoldsOf(t *testing.T, file string, landed bool, holder any) string {
	t.Helper()
	return plantHoldsFile(t, t.TempDir(), "other-session-id", file, time.Now().Add(-4*time.Minute), landed, holder)
}

func plantHoldsFile(t *testing.T, dir, session, file string, at time.Time, landed bool, holder any) string {
	t.Helper()
	raw, err := os.ReadFile("testdata/holds/session.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Holder any              `json:"holder"`
		Holds  []map[string]any `json:"holds"`
	}
	if err := json.Unmarshal(raw, &f); err != nil || len(f.Holds) != 1 {
		t.Fatalf("testdata/holds/session.json: %v", err)
	}
	f.Holder = holder
	f.Holds[0]["file"], f.Holds[0]["at"], f.Holds[0]["landed"] = file, at.UnixMilli(), landed
	out, _ := json.Marshal(f)
	write(t, filepath.Join(dir, session+".json"), string(out))
	return dir
}

func TestCommitRefusesAPathAnotherSessionHolds(t *testing.T) {
	t.Parallel()
	live := map[string]any{"idleSince": nil}
	cases := []struct {
		name, named, held string
		landed            bool
	}{
		{"the held file named", "readme.txt", "readme.txt", false},
		{"a dir holding the held file", ".", "readme.txt", false},
		{"a landed hold still dirty", "readme.txt", "readme.txt", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := repo(t)
			write(t, filepath.Join(dir, "readme.txt"), "two\n")
			holds := plantHolds(t, dir, c.landed, live)

			got := xIn(t, dir, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine"}, "lane", "commit", message(t), "--", c.named)

			if got.code != 1 || !strings.Contains(got.stdout, c.held+" is held by session other-se") {
				t.Fatalf("exit %d: %s", got.code, got.stdout)
			}
			if staged := gitT(t, dir, "diff", "--cached", "--name-only"); staged != "" {
				t.Errorf("a refused commit staged %q", staged)
			}
		})
	}
}

// a peer edits a clean file under the named folder while the gates run: the folder's commit would take it
func TestCommitReadsTheHoldsAgainRightBeforeTheCommit(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "sub/mine.txt"), "mine\n")
	write(t, filepath.Join(dir, "gone.txt"), "gone\n")
	gitT(t, dir, "add", "gone.txt")
	gitT(t, dir, "commit", "-q", "-m", "one to go")
	gitT(t, dir, "rm", "-q", "gone.txt")
	gitT(t, dir, "commit", "-q", "-m", "gone")
	planted, holds := plantHoldsOf(t, filepath.Join(dir, "sub/theirs.txt"), false, map[string]any{"idleSince": nil}), t.TempDir()
	write(t, filepath.Join(dir, "go.mod"), "module m\n\ngo 1.21\n")
	bin := t.TempDir()
	write(t, filepath.Join(bin, "go"), "#!/bin/sh\necho theirs > "+filepath.Join(dir, "sub/theirs.txt")+"\ncp "+planted+"/*.json "+holds+"/\n")
	if err := os.Chmod(filepath.Join(bin, "go"), 0o755); err != nil {
		t.Fatal(err)
	}
	msg, before := message(t), gitT(t, dir, "rev-parse", "HEAD")

	got := xIn(t, t.TempDir(), []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine", "PATH=" + bin + ":" + os.Getenv("PATH")}, "lane", "commit", "--repo", dir, msg, "--", "gone.txt", "sub", "go.mod")

	if got.code != 1 || !strings.Contains(got.stdout, "sub/theirs.txt is held by session other-se") || gitT(t, dir, "rev-parse", "HEAD") != before {
		t.Errorf("exit %d, want the hold taken meanwhile to stop the commit:\n%s", got.code, got.stdout)
	}
	if want := "x lane commit --repo " + dir + " " + msg + " -- gone.txt go.mod"; got.next != want {
		t.Errorf("next %q, want %q", got.next, want)
	}
}

// with no hold to read, a peer's edit under the named folder still stays out: it came after the stage
func TestCommitOfAFolderTakesNoFileEditedWhileTheGatesRun(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "go.mod"), "module m\n\ngo 1.21\n")
	write(t, filepath.Join(dir, "sub/i.txt"), "one\n")
	gitT(t, dir, "add", "sub/i.txt")
	gitT(t, dir, "commit", "-q", "-m", "the name [id] takes as a glob")
	write(t, filepath.Join(dir, "sub/[id].txt"), "mine\n")
	bin := t.TempDir()
	write(t, filepath.Join(bin, "go"), "#!/bin/sh\necho theirs > "+filepath.Join(dir, "sub/i.txt")+"\necho theirs > "+filepath.Join(dir, "readme.txt")+"\n")
	if err := os.Chmod(filepath.Join(bin, "go"), 0o755); err != nil {
		t.Fatal(err)
	}

	got := xIn(t, dir, []string{"PATH=" + bin + ":" + os.Getenv("PATH")}, "lane", "commit", message(t), "--", ".")

	if took := gitT(t, dir, "show", "--name-only", "--format=", "HEAD"); got.code != 0 || took != "go.mod\nsub/[id].txt" {
		t.Errorf("exit %d, the commit took %q:\n%s", got.code, took, got.stdout)
	}
}

// a landed hold is free once its file is clean, and a name with brackets is asked about as that file alone
func TestALandedHoldOnANameWithBracketsReadsItsOwnFile(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	for _, file := range []string{"sub/i.txt", "sub/[id].txt"} {
		write(t, filepath.Join(dir, file), "one\n")
	}
	gitT(t, dir, "add", "sub")
	gitT(t, dir, "commit", "-q", "-m", "both")
	write(t, filepath.Join(dir, "sub/i.txt"), "two\n")
	env := []string{"X_HOLDS=" + plantHoldsOf(t, filepath.Join(dir, "sub/[id].txt"), true, map[string]any{"idleSince": nil}), "CLAUDE_CODE_SESSION_ID=mine"}

	if got := xIn(t, dir, env, "lane", "commit", message(t), "--", "sub"); got.code != 0 {
		t.Errorf("exit %d, want the clean file's hold free:\n%s", got.code, got.stdout)
	}
	write(t, filepath.Join(dir, "sub/[id].txt"), "a peer's\n")
	write(t, filepath.Join(dir, "sub/i.txt"), "three\n")
	if got := xIn(t, dir, env, "lane", "commit", message(t), "--", "sub"); got.code != 1 || !strings.Contains(got.stdout, "sub/[id].txt is held by") {
		t.Errorf("exit %d, want the edited file's hold to stand:\n%s", got.code, got.stdout)
	}
}

// a peer's commit lands the named file between the stage and the list of what is staged: an empty list is no «everything»
func TestCommitTakesNoPeersFileWhenItsOwnLandedMeanwhile(t *testing.T) {
	t.Parallel()
	dir, bin := repo(t), t.TempDir()
	write(t, filepath.Join(dir, "readme.txt"), "mine\n")
	write(t, filepath.Join(dir, "peer.txt"), "theirs\n")
	gitT(t, dir, "add", "peer.txt")
	real, err := exec.LookPath("git")
	if err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(bin, "git"), `#!/bin/sh
case "$*" in *"diff --cached --name-only --no-renames -z"*) [ -e "$0.once" ] || { touch "$0.once"; `+real+` -C `+dir+` commit -q -m racer -- readme.txt; } ;; esac
exec `+real+` "$@"
`)

	got := xIn(t, dir, []string{"PATH=" + bin + ":" + os.Getenv("PATH")}, "lane", "commit", message(t), "--", "readme.txt")

	if head := gitT(t, dir, "log", "-1", "--format=%s"); got.code != 1 || head != "racer" || !strings.Contains(got.stdout, "nothing staged under readme.txt") {
		t.Errorf("exit %d, head %q, want a refusal and the racer's commit on top:\n%s", got.code, head, got.stdout)
	}
	if staged := gitT(t, dir, "diff", "--cached", "--name-only"); staged != "peer.txt" {
		t.Errorf("staged %q, want the peer's file where it was", staged)
	}
}

func TestCommitPassesAHoldThatNoLongerHolds(t *testing.T) {
	t.Parallel()
	idle := time.Now().Add(-31 * time.Minute).UnixMilli()
	live := map[string]any{"idleSince": nil}
	cases := []struct {
		name    string
		session string
		landed  bool
		holder  any
	}{
		{"the session's own hold", "other-session-id", false, live},
		{"a holder idle past 30 min", "mine", false, map[string]any{"idleSince": idle}},
		{"a holder with no record", "mine", false, nil},
		{"a dead holder pid", "mine", false, map[string]any{"pid": 999999, "start": "Thu Jan  1 00:00:00 1970", "idleSince": nil}},
		{"a landed hold clean in git", "mine", true, live},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := repo(t)
			// readme.txt stays clean, so only a released hold under the named dir lets new.txt through
			write(t, filepath.Join(dir, "new.txt"), "new\n")
			holds := plantHolds(t, dir, c.landed, c.holder)

			got := xIn(t, dir, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=" + c.session}, "lane", "commit", message(t), "--", ".")

			if got.code != 0 {
				t.Fatalf("exit %d: %s", got.code, got.stdout)
			}
		})
	}
}

// macos's temp dir sits behind the /var → /private/var symlink, as the mod's realPath sees it
func TestHeldKeyResolvesTheDirOfAFileNotWrittenYet(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	real, _ := filepath.EvalSymlinks(dir)
	want := strings.ToLower(filepath.Join(real, "New/File.ts"))
	if got := heldKey(filepath.Join(dir, "New/File.ts")); got != want {
		t.Errorf("heldKey = %q, want %q", got, want)
	}
}

// FRM-571: the holds files alone tell lane commit who holds a file; the mod's store is never read for a session that has one
func TestCommitReadsWhoHoldsAFileFromItsHoldsFile(t *testing.T) {
	t.Parallel()
	self := os.Getpid()
	lstart, _ := exec.Command("ps", "-o", "lstart=", "-p", strconv.Itoa(self)).Output()
	start := strings.TrimSpace(string(lstart))
	idleFor := func(d time.Duration) map[string]any {
		return map[string]any{"idleSince": time.Now().Add(-d).UnixMilli()}
	}
	cases := []struct {
		name      string
		landed    bool
		holder    any
		refusedAs string
	}{
		{"a live holder", false, map[string]any{"pid": self, "start": start, "idleSince": nil}, "working now"},
		{"a holder idle 29 min", false, idleFor(29 * time.Minute), "idle 29 min"},
		{"a holder idle 31 min", false, idleFor(31 * time.Minute), ""},
		{"a holder whose pid is gone", false, map[string]any{"pid": 999999, "start": start, "idleSince": nil}, ""},
		{"a reused pid with another start", false, map[string]any{"pid": self, "start": "Thu Jan  1 00:00:00 1970", "idleSince": nil}, ""},
		{"a landed hold clean in git", true, map[string]any{"pid": self, "start": start, "idleSince": nil}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := repo(t)
			file := "readme.txt"
			if !c.landed {
				file = "new.txt"
				write(t, filepath.Join(dir, file), "new\n")
			}
			// no store at all: the mod's store renamed away changes nothing
			holds := plantHoldsOf(t, filepath.Join(dir, file), c.landed, c.holder)

			got := xIn(t, dir, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine"}, "lane", "commit", message(t), "--", ".")

			refused := got.code == 1 && strings.Contains(got.stdout, file+" is held by session other-se, which took it 4 min ago, "+c.refusedAs)
			if refused != (c.refusedAs != "") {
				t.Fatalf("refused %v, want %q; exit %d: %s", refused, c.refusedAs, got.code, got.stdout)
			}
		})
	}
}

// an answer that did not come is no answer: neither a ps that fails nor a git status that fails frees a file
func TestAHoldStandsWhenItsHolderCannotBeChecked(t *testing.T) {
	t.Parallel()
	mine := map[string]any{"pid": os.Getpid(), "start": "Thu Jan  1 00:00:00 1970", "idleSince": nil}
	cases := []struct {
		name, tool, body string
		landed           bool
		holder           any
	}{
		{"ps fails", "ps", "exit 1\n", false, mine},
		{"git status fails", "git", `case "$*" in "status --porcelain -- :(literal)/"*) echo "fatal: index file corrupt" >&2; exit 128 ;; esac` + "\nexec REAL \"$@\"\n", true, map[string]any{"idleSince": nil}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir, bin := repo(t), t.TempDir()
			real, err := exec.LookPath(c.tool)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(bin, c.tool), []byte("#!/bin/sh\n"+strings.ReplaceAll(c.body, "REAL", real)), 0o755); err != nil {
				t.Fatal(err)
			}
			write(t, filepath.Join(dir, "new.txt"), "new\n")
			holds := plantHolds(t, dir, c.landed, c.holder)

			got := xIn(t, dir, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine", "PATH=" + bin + ":" + os.Getenv("PATH")}, "lane", "commit", message(t), "--", ".")

			if got.code != 1 || !strings.Contains(got.stdout, "readme.txt is held by session other-se") {
				t.Fatalf("exit %d: %s", got.code, got.stdout)
			}
		})
	}
}

func TestAHoldsFolderThatDoesNotReadStopsTheCommit(t *testing.T) {
	t.Parallel()
	for _, shut := range []string{"", "other-session-id.json"} {
		dir := repo(t)
		write(t, filepath.Join(dir, "readme.txt"), "two\n")
		holds := plantHolds(t, dir, false, map[string]any{"idleSince": nil})
		if err := os.Chmod(filepath.Join(holds, shut), 0); err != nil {
			t.Fatal(err)
		}
		got := xIn(t, dir, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine"}, "lane", "commit", message(t), "--", "readme.txt")
		_ = os.Chmod(filepath.Join(holds, shut), 0o700)
		if got.code != 1 || !strings.Contains(got.stdout, "do not read") {
			t.Errorf("%q shut: exit %d: %s", shut, got.code, got.stdout)
		}
	}
}

func TestALandedHoldOutsideGitIsReleased(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	for name, file := range map[string]string{"no repo": filepath.Join(dir, "a.txt"), "no folder": filepath.Join(dir, "gone/a.txt")} {
		if !holdReleased(&modHolder{}, modHold{File: file, Landed: true}, time.Now()) {
			t.Errorf("%s: the hold stands", name)
		}
	}
}

func TestCommitRefusesAHeldFileInAnySpelling(t *testing.T) {
	t.Parallel()
	cases := map[string]func(dir, link string) (cwd, named string){
		"from the root":    func(dir, _ string) (string, string) { return dir, "sub/held.txt" },
		"from a subfolder": func(dir, _ string) (string, string) { return filepath.Join(dir, "sub"), "held.txt" },
		"absolute":         func(dir, _ string) (string, string) { return dir, filepath.Join(dir, "sub/held.txt") },
		"absolute, from a subfolder": func(dir, _ string) (string, string) {
			return filepath.Join(dir, "sub"), filepath.Join(dir, "sub/held.txt")
		},
		"through a linked folder":  func(dir, link string) (string, string) { return dir, filepath.Join(link, "sub/held.txt") },
		"the linked root itself":   func(dir, link string) (string, string) { return dir, link },
		":/ from a subfolder":      func(dir, _ string) (string, string) { return filepath.Join(dir, "sub"), ":/sub/held.txt" },
		"a quoted glob":            func(dir, _ string) (string, string) { return dir, "sub/*.txt" },
		"an absolute glob":         func(dir, _ string) (string, string) { return dir, filepath.Join(dir, "s*/[h]eld.txt") },
		"an accent as two letters": func(dir, _ string) (string, string) { return dir, "sub/cafe\u0301.txt" },
		"a folder above it":        func(dir, _ string) (string, string) { return dir, "sub/" },
	}
	for name, spell := range cases {
		t.Run(name, func(t *testing.T) {
			dir, link := repo(t), filepath.Join(t.TempDir(), "link")
			if err := os.Symlink(dir, link); err != nil {
				t.Fatal(err)
			}
			file := "sub/held.txt"
			if strings.Contains(name, "accent") {
				file = "sub/caf\u00e9.txt"
			}
			write(t, filepath.Join(dir, file), "a peer's\n")
			holds := plantHoldsOf(t, filepath.Join(dir, file), false, map[string]any{"idleSince": nil})
			cwd, named := spell(dir, link)

			got := xIn(t, cwd, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine"}, "lane", "commit", message(t), "--", named)

			if got.code != 1 || !strings.Contains(got.stdout, file+" is held by session other-se") {
				t.Errorf("exit %d: %s", got.code, got.stdout)
			}
		})
	}
}

func TestCommitTakesAFreeFileInAnySpelling(t *testing.T) {
	t.Parallel()
	cases := map[string]func(dir string) (file, named string){
		"a real name with brackets": func(string) (string, string) { return "[id].tsx", "[id].tsx" },
		"absolute":                  func(dir string) (string, string) { return "sub/a.txt", filepath.Join(dir, "sub/a.txt") },
		"absolute, git rm":          func(dir string) (string, string) { return "", filepath.Join(dir, "readme.txt") },
		":/ from the root":          func(string) (string, string) { return "sub/a.txt", ":/sub/a.txt" },
		"a name with a colon first": func(string) (string, string) { return ":odd.txt", "./:odd.txt" },
	}
	for name, spell := range cases {
		t.Run(name, func(t *testing.T) {
			dir := repo(t)
			file, named := spell(dir)
			if file == "" {
				gitT(t, dir, "rm", "-q", "readme.txt")
			} else {
				write(t, filepath.Join(dir, file), "free\n")
			}
			holds := plantHoldsOf(t, filepath.Join(dir, "other/held.txt"), false, map[string]any{"idleSince": nil})

			got := xIn(t, dir, []string{"X_HOLDS=" + holds, "CLAUDE_CODE_SESSION_ID=mine"}, "lane", "commit", message(t), "--", named)

			if got.code != 0 || gitT(t, dir, "status", "--porcelain") != "" {
				t.Errorf("exit %d, left %q: %s", got.code, gitT(t, dir, "status", "--porcelain"), got.stdout)
			}
		})
	}
}

func TestCommitRefusesPathspecMagic(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, "readme.txt"), "two\n")
	before := gitT(t, dir, "rev-parse", "HEAD")
	for _, named := range []string{":(top)readme.txt", ":!other.txt", ":", ""} {
		got := xIn(t, dir, nil, "lane", "commit", message(t), "--", named)
		if got.code != 2 || gitT(t, dir, "rev-parse", "HEAD") != before {
			t.Errorf("%q: exit %d, want 2 and HEAD unmoved: %s", named, got.code, got.stdout)
		}
	}
}
