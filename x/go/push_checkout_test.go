package main

import (
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// a frame-shaped main with a bare origin, a pre-push gate that reads the live tree under the checkout's turn, and a real lefthook on push
func pushCheckoutWorld(t *testing.T, commitHook, gate string) (dir, origin string) {
	t.Helper()
	dir = frameTurnRepo(t, commitHook)
	write(t, filepath.Join(dir, "lefthook.yaml"), "pre-push:\n  commands:\n    mirror:\n      run: "+gateQueueScript+" --checkout sh -c '"+gate+"'\n")
	gitT(t, dir, "add", "lefthook.yaml")
	gitT(t, dir, "commit", "-q", "--no-verify", "-m", "hook", "--", "lefthook.yaml")
	lefthook, err := filepath.Abs("../../node_modules/.bin/lefthook")
	if err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(dir, ".git/hooks/pre-push"), "#!/bin/sh\nexec "+lefthook+" run pre-push --no-auto-install \"$@\"\n")
	origin = t.TempDir()
	gitT(t, origin, "init", "-q", "--bare")
	gitT(t, dir, "remote", "add", "origin", origin)
	return dir, origin
}

// the commit's hook moves a file aside and back: the gate that met it half done would not find the file
func TestAPushReadsItsCheckoutOnlyBetweenCommits(t *testing.T) {
	t.Parallel()
	state, env := turnOn(t)
	scratch := t.TempDir()
	started, release, seen := filepath.Join(scratch, "started"), filepath.Join(scratch, "release"), filepath.Join(scratch, "seen")
	dir, origin := pushCheckoutWorld(t, "mv peer.txt .git/peer.txt; touch "+started+"; "+markerWait(release)+"; mv .git/peer.txt peer.txt", "ls peer.txt >> "+seen)
	write(t, filepath.Join(dir, "peer.txt"), "a peer's\n")
	sent := gitT(t, dir, "rev-parse", "HEAD")
	commit := xStart(t, dir, env, "lane", "commit", message(t), "--", "readme.txt")
	until(t, "the commit's hook runs", func() bool { return exists(started) })
	if exists(filepath.Join(dir, "peer.txt")) {
		t.Fatal("control: the peer's file is in the tree, so the gate proves nothing")
	}

	push := xStart(t, dir, env, "lane", "push", "--apply")
	until(t, "the push waits for the checkout", func() bool { return waitingInCheckouts(state) == 1 })
	if exists(filepath.Join(state, "gate-queue.turn")) {
		t.Error("the push holds the gate turn while it waits for the checkout: a commit there that needs the gate turn deadlocks with it")
	}
	write(t, release, "")

	if err := commit.Wait(); err != nil {
		t.Errorf("the commit: %v", err)
	}
	if err := push.Wait(); err != nil {
		t.Errorf("the push: %v", err)
	}
	if got := readOr(seen, ""); got != "peer.txt\n" {
		t.Errorf("the gate saw %q, want the whole tree, once", got)
	}
	if got := gitT(t, origin, "rev-parse", "codie/turn"); got != sent || gitT(t, dir, "rev-parse", "HEAD") == sent {
		t.Errorf("origin holds %s, want %s, the sha the push planned, with the commit landed after it", got, sent)
	}
}

func TestACheckoutGateThatRedsSendsNothing(t *testing.T) {
	t.Parallel()
	_, env := turnOn(t)
	dir, origin := pushCheckoutWorld(t, "true", "echo a link points elsewhere; exit 1")

	got := xIn(t, dir, env, "lane", "push", "--apply")

	if got.code != 1 || !strings.Contains(got.stdout, "mirror refused the push") {
		t.Errorf("exit %d, want 1 naming mirror:\n%s", got.code, got.stdout)
	}
	if refs := gitT(t, origin, "for-each-ref"); refs != "" {
		t.Errorf("origin got %q", refs)
	}
}

func TestAPlainGitPushRunsTheCheckoutGateInItsHook(t *testing.T) {
	t.Parallel()
	state, _ := turnOn(t)
	seen := filepath.Join(t.TempDir(), "seen")
	dir, _ := pushCheckoutWorld(t, "true", "echo ran >> "+seen)
	push := exec.Command("git", "push", "-q", "origin", "codie/turn")
	push.Dir, push.Env = dir, append(cleanEnv(), "X_STATE="+state)

	if out, err := push.CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}

	if got := readOr(seen, ""); got != "ran\n" {
		t.Errorf("the gate ran %q times, want once", got)
	}
}

// frame's push starts no suite, so a peer's long suite or go run never holds it back (FRM-780); another repo's push still waits
func TestOnlyAnotherReposPushWaitsForTheGateTurn(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name string
		repo func(t *testing.T, hook string) string
		code int
	}{{"frame", frameTurnRepo, 0}, {"another repo", turnRepo, 1}} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			state, env := turnOn(t)
			dir := c.repo(t, "true")
			origin := t.TempDir()
			gitT(t, origin, "init", "-q", "--bare")
			gitT(t, dir, "remote", "add", "origin", origin)
			plantLiveHolder(t, state)

			got := xIn(t, dir, append(env, "GATE_QUEUE_WAIT=1"), "lane", "push", "--apply")

			if got.code != c.code {
				t.Errorf("exit %d behind a live holder, want %d:\n%s", got.code, c.code, got.stdout)
			}
		})
	}
}
