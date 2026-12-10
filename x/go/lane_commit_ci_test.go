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
