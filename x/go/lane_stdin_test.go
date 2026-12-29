package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func pipedCommit(t *testing.T, dir, state, message string, args ...string) ran {
	t.Helper()
	c := exec.Command(xbin, append([]string{"lane", "commit"}, args...)...)
	c.Dir = dir
	c.Env = append(cleanEnv(), "X_TEST=1", "X_STATE="+state)
	c.Stdin = strings.NewReader(message)
	var out bytes.Buffer
	c.Stdout = &out
	code := exitOf(c.Run())
	var envelope struct{ Next string }
	_ = json.Unmarshal(out.Bytes(), &envelope)
	return ran{code: code, stdout: out.String(), next: envelope.Next}
}

func TestCommitTakesItsMessageOnStdin(t *testing.T) {
	t.Parallel()
	dir, state := repo(t), t.TempDir()
	write(t, filepath.Join(dir, "readme.txt"), "piped\n")
	// the messages of older refused calls, more than are kept
	for i := range messagesKept + 3 {
		write(t, filepath.Join(state, "commit-messages", fmt.Sprintf("x-msg-%d.txt", i)), "older\n")
	}

	got := pipedCommit(t, dir, state, "🔧 piped: the message came on stdin\n", "-", "--", "readme.txt")

	if subject := gitT(t, dir, "log", "-1", "--format=%s"); got.code != 0 || subject != "🔧 piped: the message came on stdin" {
		t.Fatalf("exit %d, subject %q, out %s", got.code, subject, got.stdout)
	}
	if left, _ := os.ReadDir(filepath.Join(state, "commit-messages")); len(left) != messagesKept-1 {
		t.Errorf("%d messages left, want %d with the landed one's gone", len(left), messagesKept-1)
	}
}

// stdin is empty the second time, so a refusal's next names a file that still holds the message: each call its own
func TestARefusedPipedCommitRunsAgainByItsNext(t *testing.T) {
	t.Parallel()
	dir, state := repo(t), t.TempDir()
	hook := filepath.Join(dir, ".git/hooks/pre-commit")
	write(t, hook, "#!/bin/sh\necho the hook said no\nexit 1\n")
	next := map[string]string{}
	// a name a shell would read as a glob, a group, two words or a command
	files := []string{"a.txt", "app/[id]/(auth)/b c.txt", "=ls"}
	for _, file := range files {
		write(t, filepath.Join(dir, file), "new\n")
		got := pipedCommit(t, dir, state, "🔧 "+file+": kept\n\nits body, 'quoted'\n", "-", "--", file)
		if got.code != 1 || !strings.HasPrefix(got.next, "x lane commit ") {
			t.Fatalf("exit %d, next %q", got.code, got.next)
		}
		next[file] = got.next
	}
	write(t, hook, "#!/bin/sh\nexit 0\n")

	bin, shell := t.TempDir(), "bash"
	if err := os.Symlink(xbin, filepath.Join(bin, "x")); err != nil {
		t.Fatal(err)
	}
	if _, err := exec.LookPath("zsh"); err == nil {
		shell = "zsh"
	}
	for i := range files {
		file := files[len(files)-1-i]
		again := exec.Command(shell, "-c", next[file])
		again.Dir = dir
		again.Env = append(cleanEnv(), "X_TEST=1", "X_STATE="+state, "PATH="+bin+":"+os.Getenv("PATH"))
		said, err := again.CombinedOutput()

		if body := gitT(t, dir, "log", "-1", "--format=%B"); err != nil || !strings.HasPrefix(body, "🔧 "+file+": kept\n\nits body, 'quoted'") {
			t.Fatalf("%s: %v, message %q\n%s", next[file], err, body, said)
		}
	}
	if left, _ := os.ReadDir(filepath.Join(state, "commit-messages")); len(left) != 0 {
		t.Errorf("landed commits left their messages: %v", left)
	}
}

// the caller has the message nowhere else, so a refusal that wants other paths names the kept file
func TestACommitOfNothingNamesTheKeptMessage(t *testing.T) {
	t.Parallel()
	dir, state := repo(t), t.TempDir()

	got := pipedCommit(t, dir, state, "🔧 piped: nothing changed\n", "-", "--", "readme.txt")

	left, _ := os.ReadDir(filepath.Join(state, "commit-messages"))
	if got.code != 1 || len(left) != 1 || !strings.HasSuffix(got.next, "/"+left[0].Name()+" -- <paths that changed>") {
		t.Fatalf("exit %d, kept %v, next %q, want the kept message named", got.code, left, got.next)
	}
}

func TestCommitRefusesAnEmptyStdinMessage(t *testing.T) {
	t.Parallel()
	dir, state := repo(t), t.TempDir()
	write(t, filepath.Join(dir, "readme.txt"), "piped\n")

	if got := pipedCommit(t, dir, state, "  \n", "-", "--", "readme.txt"); got.code != 2 || exists(filepath.Join(state, "commit-messages")) {
		t.Fatalf("exit %d, want 2 for an empty message, and no file of it", got.code)
	}
}

func TestRedCommitLeavesItsLogInTheTestRunsOwnDir(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	write(t, filepath.Join(dir, ".git/hooks/pre-commit"), "#!/bin/sh\necho the hook said no\nexit 1\n")
	write(t, filepath.Join(dir, "readme.txt"), "edit\n")

	got := xIn(t, dir, nil, "lane", "commit", message(t), "--", "readme.txt")

	path := regexp.MustCompile(`\S*x-commit-\d+\.log`).FindString(got.stdout)
	if got.code == 0 || path == "" {
		t.Fatalf("exit %d, no log named:\n%s", got.code, got.stdout)
	}
	if !strings.HasPrefix(path, filepath.Dir(xbin)+string(filepath.Separator)) {
		t.Errorf("the log is at %s, outside this run's %s", path, filepath.Dir(xbin))
	}
	if body := readFile(t, path); !strings.Contains(body, "the hook said no") {
		t.Errorf("the named log holds %q", body)
	}
}

func TestCommitLeavesNoLogInTheTempDir(t *testing.T) {
	t.Parallel()
	dir, temp, state := repo(t), t.TempDir(), t.TempDir()
	env := []string{"TMPDIR=" + temp, "X_STATE=" + state}
	hook := filepath.Join(dir, ".git/hooks/pre-commit")
	write(t, hook, "#!/bin/sh\necho the hook said no\nexit 1\n")
	write(t, filepath.Join(dir, "readme.txt"), "edit\n")

	red := xIn(t, dir, env, "lane", "commit", message(t), "--", "readme.txt")
	write(t, hook, "#!/bin/sh\nexit 0\n")
	green := xIn(t, dir, env, "lane", "commit", message(t), "--", "readme.txt")

	if red.code == 0 || green.code != 0 {
		t.Fatalf("exits %d then %d, want a red commit, then a green one:\n%s", red.code, green.code, green.stdout)
	}
	if left, _ := filepath.Glob(filepath.Join(temp, "x-commit-*.log")); len(left) != 0 {
		t.Errorf("the temp dir holds %v", left)
	}
	path := regexp.MustCompile(`\S*x-commit-\d+\.log`).FindString(red.stdout)
	if !strings.HasPrefix(path, filepath.Join(state, "commit-logs")+string(filepath.Separator)) || !strings.Contains(readOr(path, ""), "the hook said no") {
		t.Errorf("the failure names %q, want a log that exists under the state dir's commit-logs", path)
	}
}

func TestARedCommitKeepsTheNewestLogs(t *testing.T) {
	t.Parallel()
	dir, state := repo(t), t.TempDir()
	logs := filepath.Join(state, "commit-logs")
	for i := range commitLogsKept + 5 {
		write(t, filepath.Join(logs, fmt.Sprintf("x-commit-9%05d.log", i)), "old\n")
	}
	write(t, filepath.Join(dir, ".git/hooks/pre-commit"), "#!/bin/sh\necho the hook said no\nexit 1\n")
	write(t, filepath.Join(dir, "readme.txt"), "edit\n")

	got := xIn(t, dir, []string{"X_STATE=" + state}, "lane", "commit", message(t), "--", "readme.txt")

	kept, _ := os.ReadDir(logs)
	path := regexp.MustCompile(`\S*x-commit-\d+\.log`).FindString(got.stdout)
	if len(kept) != commitLogsKept || !exists(path) || exists(filepath.Join(logs, "x-commit-900005.log")) || !exists(filepath.Join(logs, "x-commit-900006.log")) {
		t.Errorf("%d logs, the new one there %v: want %d, the six oldest gone, the new one kept", len(kept), exists(path), commitLogsKept)
	}
}

func TestHookFailKeepsOnlyTheLinesThatSayWhy(t *testing.T) {
	t.Parallel()
	log := strings.Repeat("│  some-check (skip) no matching staged files\n", 40) +
		"lane gate: a.md grows by 3 lines — groom it\nexit status 1\n" +
		strings.Repeat("summary: (done in 0.15 seconds)\n", 5)

	got := hookFail(log, "x lane commit m -- a.md")

	if strings.Join(got.Log, "|") != "lane gate: a.md grows by 3 lines — groom it|exit status 1" {
		t.Fatalf("log %q", got.Log)
	}
	path := got.Msg[strings.LastIndex(got.Msg, " ")+1:]
	saved, err := os.ReadFile(path)
	if err != nil || string(saved) != log {
		t.Errorf("the whole log is not at %q (%v)", path, err)
	}
}
