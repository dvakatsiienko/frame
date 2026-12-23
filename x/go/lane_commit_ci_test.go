package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// a go module whose test reds on a peer's file: the peer's unstaged edit sits in the live tree, the commit's path is another
func ciCopyWorld(t *testing.T) string {
	t.Helper()
	dir := repo(t)
	script, err := os.ReadFile("../../script/index-run.sh")
	if err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, "script/index-run.sh"), string(script))
	write(t, filepath.Join(dir, "package.json"), "{}\n")
	write(t, filepath.Join(dir, "m/go.mod"), "module m\n\ngo 1.26\n")
	write(t, filepath.Join(dir, "m/peer.txt"), "fine\n")
	write(t, filepath.Join(dir, "m/peer_test.go"), `package m

import (
	"os"
	"strings"
	"testing"
)

func TestPeer(t *testing.T) {
	body, _ := os.ReadFile("peer.txt")
	if strings.Contains(string(body), "broken") {
		t.Fatal("a peer's half edit")
	}
}
`)
	gitT(t, dir, "add", "-A")
	gitT(t, dir, "commit", "-qm", "seed")
	write(t, filepath.Join(dir, "m/peer.txt"), "broken\n")
	write(t, filepath.Join(dir, "m/mine.go"), "package m\n")
	return dir
}

func TestRunCIReadsHeadPlusThePathsNeverAPeersEdit(t *testing.T) {
	// serial: index-run.sh logs a row to $X_STATE, kept off the real state
	t.Setenv("X_STATE", t.TempDir())
	dir := ciCopyWorld(t)
	got, err := runCI(dir, []string{"m/mine.go"}, nil)
	if err != nil {
		t.Fatalf("the ci step went red on a peer's unstaged edit: %v", err)
	}
	if !strings.Contains(got, "go test ./... green") {
		t.Errorf("the step says %q", got)
	}
	if body, _ := os.ReadFile(filepath.Join(dir, "m/peer.txt")); string(body) != "broken\n" {
		t.Errorf("the peer's edit moved: %q", body)
	}
}

func TestRunCIRedsOnTheCommitsOwnBreak(t *testing.T) {
	// serial: index-run.sh logs a row to $X_STATE, kept off the real state
	t.Setenv("X_STATE", t.TempDir())
	dir := ciCopyWorld(t)
	if _, err := runCI(dir, []string{"m/peer.txt"}, nil); err == nil {
		t.Error("the commit's own broken path went through the ci step")
	}
}

func TestRunCIReadsTheModuleUnderANamedFolder(t *testing.T) {
	// serial: index-run.sh logs a row to $X_STATE, kept off the real state
	t.Setenv("X_STATE", t.TempDir())
	dir := ciCopyWorld(t)
	gitT(t, dir, "add", "m/peer.txt")
	t.Chdir(dir)
	for _, named := range []string{"m", "m/*.txt", "."} {
		if _, err := runCI(dir, []string{named}, nil); err == nil {
			t.Errorf("%s: the suite its broken file owes did not run", named)
		}
	}
}

func TestRunCIReadsTheModuleAFileLeft(t *testing.T) {
	// serial: index-run.sh logs a row to $X_STATE, kept off the real state
	t.Setenv("X_STATE", t.TempDir())
	dir := ciCopyWorld(t)
	gitT(t, dir, "commit", "-qm", "all", "--", "m")
	gitT(t, dir, "mv", "m/peer.txt", "moved.txt")
	t.Chdir(dir)
	if ran, err := runCI(dir, []string{"."}, nil); err != nil || !strings.Contains(ran, "go test ./... green") {
		t.Errorf("the suite of the module the file left did not run: %q, %v", ran, err)
	}
}

// a go module whose whole tree a turbo push task of go tests reads leaves the commit: the push runs its suite; anything less keeps it here
func TestCIJobsLeaveAModuleAPushTaskRuns(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, turbo string
		want        []string
	}{
		{"no turbo.json", "", []string{"a", "m"}},
		{"a go task reads a's tree", `{"tasks":{"//#t":{"inputs":["a/**","!a/bin/**"]}}}`, []string{"m"}},
		{"only a negation names m", `{"tasks":{"t":{"inputs":["!m/**"]}}}`, []string{"a", "m"}},
		{"a glob, never a dir", `{"tasks":{"t":{"inputs":["{a,m}/**","*/**"]}}}`, []string{"a", "m"}},
		{"a file under a, never its tree", `{"tasks":{"t":{"inputs":["a/x.go"]}}}`, []string{"a", "m"}},
		{"a turbo.json that fails to read", `{"tasks":`, []string{"a", "m"}},
		{"a task that runs no go test reads m's tree", `{"tasks":{"//#v":{"inputs":["m/**"]}}}`, []string{"a", "m"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			tree := t.TempDir()
			write(t, filepath.Join(tree, "a/go.mod"), "module a\n")
			write(t, filepath.Join(tree, "m/go.mod"), "module m\n")
			write(t, filepath.Join(tree, "package.json"), `{"scripts":{"t":"bash script/turbo-go.sh a","v":"bun script/turbo-test.ts v"}}`)
			if c.turbo != "" {
				write(t, filepath.Join(tree, "turbo.json"), c.turbo)
			}
			var got []string
			for _, job := range ciJobs(tree, []string{"a/x.go", "m/sub/y.go"}) {
				rel, _ := filepath.Rel(tree, job.dir)
				got = append(got, rel)
			}
			if strings.Join(got, " ") != strings.Join(c.want, " ") {
				t.Errorf("go suites at commit %q, want %q", got, c.want)
			}
		})
	}
}
