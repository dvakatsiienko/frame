package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// a tree last worked in 49 h ago, past every fence of the sweep
func ageTree(t *testing.T, tree string) {
	t.Helper()
	workedInAt(t, tree, time.Now().Add(-49*time.Hour))
}

// FRM-729 F, FRM-788: the sweep takes only a tree whose work is finished, names the one cause each other stays for, and never
// reads a wing's home
func TestDecampSweepTakesOnlyFinishedTreesAndNamesWhyEachOtherStays(t *testing.T) {
	t.Parallel()
	main := repo(t)
	write(t, filepath.Join(main, ".gitignore"), "*.secret\n.claude/\n.scratch/\n")
	// a route named build, its folder tracked
	write(t, filepath.Join(main, "api/build/route.ts"), "a route\n")
	if err := os.Symlink("api", filepath.Join(main, "link")); err != nil {
		t.Fatal(err)
	}
	gitT(t, main, "add", ".gitignore", "api", "link")
	gitT(t, main, "commit", "-q", "-m", "ignore")
	at := func(name string) string { return filepath.Join(main, ".claude/worktrees", name) }
	commitIn := func(tree, name string) {
		write(t, filepath.Join(tree, name+".txt"), name+"\n")
		gitT(t, tree, "add", name+".txt")
		gitT(t, tree, "commit", "-q", "-m", name)
	}
	branch := func(name string) string {
		gitT(t, main, "worktree", "add", "-q", at(name), "-b", "codie/"+name)
		commitIn(at(name), name)
		return at(name)
	}
	merged := branch("merged")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "codie/merged")
	detached := func(name, sha string) string {
		gitT(t, main, "worktree", "add", "-q", "--detach", at(name), sha)
		return at(name)
	}
	// a verify tree is judged by the commit it sits at, whatever its name says
	verify := detached("verify-pr-9", "origin/main")
	loose := detached("loose", "origin/main")
	pushed := branch("pushed")
	gitT(t, main, "update-ref", "refs/remotes/origin/codie/pushed", "codie/pushed")
	review := detached("verify-"+gitT(t, main, "rev-parse", "--short=8", "codie/pushed"), "codie/pushed")
	local := branch("local")
	stashed := filepath.Join(main, ".claude/worktrees/stashed")
	gitT(t, main, "worktree", "add", "-q", stashed, "-b", "codie/stashed", "origin/main")
	write(t, filepath.Join(stashed, "merged.txt"), "half done\n")
	gitT(t, stashed, "stash", "push", "-q", "-m", "half")
	unbegun := filepath.Join(main, ".claude/worktrees/unbegun")
	gitT(t, main, "worktree", "add", "-q", unbegun, "-b", "codie/unbegun", "origin/main")
	locked := detached("locked", "origin/main")
	gitT(t, main, "worktree", "lock", "--reason", "tilde's swaps", locked)
	dirty := detached("dirty", "origin/main")
	write(t, filepath.Join(dirty, "left.txt"), "uncommitted\n")
	edited := detached("edited", "origin/main")
	write(t, filepath.Join(edited, "merged.txt"), "an unsaved edit\n")
	scratch := detached("scratch", "origin/main")
	write(t, filepath.Join(scratch, ".scratch/plan.md"), "a plan\n")
	ignored := detached("ignored", "origin/main")
	write(t, filepath.Join(ignored, "key.secret"), "his\n")
	inBuild := detached("in-build", "origin/main")
	write(t, filepath.Join(inBuild, "api/build/key.secret"), "his\n")
	flag := func(tree, how string) string {
		gitT(t, tree, "update-index", how, "merged.txt", "link")
		return tree
	}
	flag(verify, "--skip-worktree")
	skipped, assumed := flag(detached("skipped", "origin/main"), "--skip-worktree"), flag(detached("assumed", "origin/main"), "--assume-unchanged")
	for _, tree := range []string{skipped, assumed} {
		write(t, filepath.Join(tree, "merged.txt"), "an edit git status hides\n")
	}
	if err := errors.Join(os.Remove(filepath.Join(skipped, "link")), os.Symlink("/nowhere", filepath.Join(skipped, "link"))); err != nil {
		t.Fatal(err)
	}
	live := detached("live", "origin/main")
	worked := detached("worked", "origin/main")
	young := detached("young", "origin/main")
	left := detached("left", "origin/main")
	commitIn(left, "left")
	leftSha := gitT(t, left, "rev-parse", "--short=7", "HEAD")
	gitT(t, left, "checkout", "-q", "--detach", "origin/main")
	commitIn(left, "typo")
	gitT(t, left, "commit", "-q", "--amend", "-m", "typo fixed")
	gitT(t, left, "update-ref", "refs/heads/kept", "HEAD")
	gitT(t, left, "checkout", "-q", "--detach", "origin/main")
	rewound := at("rewound")
	gitT(t, main, "worktree", "add", "-q", rewound, "-b", "codie/rewound", "origin/main")
	commitIn(rewound, "rewound")
	commitIn(rewound, "dropped")
	droppedSha := gitT(t, rewound, "rev-parse", "--short=7", "HEAD")
	gitT(t, rewound, "reset", "-q", "--hard", "HEAD~1")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "codie/rewound")
	aside := at("aside")
	gitT(t, main, "worktree", "add", "-q", aside, "-b", "codie/aside", "origin/main")
	commitIn(aside, "aside")
	gitT(t, aside, "checkout", "-q", "--detach")
	commitIn(aside, "aside-too")
	asideSha := gitT(t, aside, "rev-parse", "--short=7", "HEAD")
	gitT(t, aside, "checkout", "-q", "codie/aside")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "codie/aside")
	fresh := detached("verify-fresh", "origin/main")
	swapped, claimed, stood := detached("verify-swapped", "origin/main"), detached("verify-claimed", "origin/main"), detached("stood", "origin/main")
	wing := at("clio-wing-1")
	gitT(t, main, "worktree", "add", "-q", wing, "-b", "clio-wing-1", "origin/main")
	for _, tree := range []string{merged, verify, loose, pushed, review, local, stashed, unbegun, locked, dirty, edited, scratch, ignored, inBuild, skipped, assumed, live, worked, left, rewound, aside, swapped, claimed, stood, wing} {
		ageTree(t, tree)
	}
	workedInAt(t, verify, time.Now().Add(-3*time.Hour))
	workedInAt(t, young, time.Now().Add(-47*time.Hour))
	// a commit of files written long before
	ageTree(t, fresh)
	headMovedAt(t, fresh, time.Now().Add(-1*time.Hour))
	// a line swapped and put back
	if err := os.Chtimes(filepath.Join(swapped, "merged.txt"), time.Now(), time.Now().Add(-1*time.Hour)); err != nil {
		t.Fatal(err)
	}
	// a verify tree handed out again at the same sha
	lock := filepath.Join(gitDirOf(t, claimed), "x-verify-tree-claim.json.lock")
	write(t, lock, "")
	if err := os.Chtimes(lock, time.Now(), time.Now().Add(-49*time.Hour)); err != nil {
		t.Fatal(err)
	}
	release, err := claimTree(claimed)
	if err != nil {
		t.Fatal(err)
	}
	release()
	// gc emptied the log of a tree that stood still
	write(t, filepath.Join(gitDirOf(t, stood), "logs/HEAD"), "")
	livePid, workedPid := sitIn(t, live), sitIn(t, worked)
	sessions := t.TempDir()
	write(t, filepath.Join(sessions, "1.json"), `{"pid":`+livePid+`,"name":"⚡ 🔧 probe","sessionId":"s-live"}`)
	env := []string{stubPackageManager(t), "X_SESSIONS=" + sessions, readsRealProcesses}
	// a landing's plan asks each tree only until one reason holds it: it takes the same trees
	whole, wholeErr := sweptTrees(main)
	done, doneErr := newLaneReads(main).doneTrees(func(worktreeEntry) bool { return false })
	goes := pathsOf(slices.DeleteFunc(whole, func(tree laneTree) bool { return tree.reason != "" }))
	if wholeErr != nil || doneErr != nil || len(goes) < 5 || !slices.Equal(pathsOf(done), goes) {
		t.Errorf("a landing's plan takes %v, the sweep %v; %v, %v", pathsOf(done), goes, doneErr, wholeErr)
	}

	got := xIn(t, main, env, "lane", "decamp", "--sweep", "--apply")

	for _, tree := range []string{merged, verify, loose, rewound, stood} {
		if exists(tree) || !strings.Contains(got.stdout, home(tree)+` gone"`) {
			t.Errorf("%s must go, named, exit %d\n%s", filepath.Base(tree), got.code, got.stdout)
		}
	}
	// what the lane reset away holds nothing, and its branch's line is the last to name it
	if named := ", with it 1 commit it had reset away: " + droppedSha + `"`; !strings.Contains(got.stdout, named) {
		t.Errorf("want «%s» in:\n%s", named, got.stdout)
	}
	for tree, why := range map[string]string{
		inBuild: "ignored files no build or seed makes: api/build/key.secret",
		skipped: "changes in link, merged.txt, no ticket names it, so it is dima's to settle",
		assumed: "changes in merged.txt, no ticket names it, so it is dima's to settle",
		pushed:  "1 commit pushed, not merged",
		review:  "1 commit pushed, not merged",
		local:   "1 commit on no remote",
		stashed: "a stash names its branch",
		unbegun: "its lane has not begun: no commit of its own",
		locked:  "locked by hand: tilde's swaps",
		dirty:   "changes in left.txt, no ticket names it, so it is dima's to settle",
		edited:  "changes in merged.txt, no ticket names it, so it is dima's to settle",
		scratch: "holds a file in .scratch/",
		ignored: "ignored files no build or seed makes: key.secret",
		live:    "a live session sits in it: ⚡ 🔧 probe (pid " + livePid + ")",
		worked:  "a process works in it: git (pid " + workedPid + ")",
		aside:   "1 commit only its reflog holds: " + asideSha,
		left:    "1 commit only its reflog holds: " + leftSha,
		young:   "recently touched: worked in 47h0m0s ago, inside 48h0m0s",
		swapped: "recently touched: worked in 1h0m0s ago, inside 2h0m0s",
		claimed: "recently touched: worked in 0s ago, inside 2h0m0s",
		fresh:   "recently touched: worked in 1h0m0s ago, inside 2h0m0s",
	} {
		// the whole line, so no second cause hides behind the first
		if !exists(tree) || !strings.Contains(got.stdout, home(tree)+" stays: "+why+`"`) {
			t.Errorf("%s must stay, named with «%s» alone:\n%s", filepath.Base(tree), why, got.stdout)
		}
	}
	if !exists(wing) || strings.Contains(got.stdout, filepath.Base(wing)) {
		t.Errorf("a wing's home must stay unread and unnamed:\n%s", got.stdout)
	}
}

// a process whose working folder is the tree: a git that waits on its stdin until the test ends
func sitIn(t *testing.T, tree string) (pid string) {
	t.Helper()
	sleeper := exec.Command("git", "cat-file", "--batch")
	sleeper.Dir = tree
	stdin, err := sleeper.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := sleeper.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stdin.Close(); _ = sleeper.Wait() })
	return strconv.Itoa(sleeper.Process.Pid)
}

func TestLandedApplySweepsATreeOfAnotherLane(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, branch, trash, says string
		goes, isRed               bool
	}{
		{name: "it goes with its branch", branch: "codie/FRM-2-other", trash: "mv \"$2\" \"$TRASHED/\"", goes: true},
		{name: "a Trash that refuses keeps it, and the landing is no redder", branch: "codie/FRM-2-other", trash: "exit 0", says: "the sweep did not finish"},
		{name: "one written to meanwhile stays, and the landing says why", branch: "codie/FRM-2-other", trash: "mv \"$2\" \"$TRASHED/\"; echo x > \"$OTHER/notes.txt\"", says: "stays: changes in notes.txt"},
		{name: "a verify tree that will not go stops nothing", trash: "exit 0", says: "the sweep did not finish"},
		{name: "one that names this ticket is this landing's own chore", branch: "worktree-FRM-1-other", trash: "exit 0", says: "the sweep did not finish", isRed: true},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newLandedWorld(t)
			gitT(t, w.repo, "remote", "add", "origin", "https://github.com/o/r.git")
			// the sweep fetches first: origin answers from the repo itself
			gitT(t, w.repo, "config", "url."+w.repo+".insteadOf", "https://github.com/o/r.git")
			gitT(t, w.repo, "config", "url."+w.repo+".pushInsteadOf", "https://github.com/o/r.git")
			squashed := w.laneTree(t, "squashed")
			write(t, filepath.Join(squashed, "y.txt"), "the pr\n")
			gitT(t, squashed, "add", "y.txt")
			gitT(t, squashed, "commit", "-q", "-m", "the pr")
			merged := gitT(t, squashed, "rev-parse", "HEAD")
			// another lane's tree, long done: its commit is main's
			other := filepath.Join(w.repo, ".claude/worktrees/other-lane")
			gitT(t, w.repo, "worktree", "add", "-q", other, "-b", cmp.Or(c.branch, "other"), "origin/main")
			write(t, filepath.Join(other, "o.txt"), "the other lane\n")
			gitT(t, other, "add", "o.txt")
			gitT(t, other, "commit", "-q", "-m", "the other lane")
			gitT(t, w.repo, "merge", "-q", "--ff-only", cmp.Or(c.branch, "other"))
			gitT(t, w.repo, "update-ref", "refs/remotes/origin/main", "HEAD")
			write(t, filepath.Join(w.repo, ".git/info/exclude"), "*.log\n")
			write(t, filepath.Join(other, "run.log"), "made\n")
			if c.branch == "" {
				verify := filepath.Join(filepath.Dir(other), "verify-"+gitT(t, other, "rev-parse", "HEAD")[:9])
				gitT(t, w.repo, "worktree", "move", other, verify)
				gitT(t, verify, "checkout", "-q", "--detach")
				gitT(t, w.repo, "branch", "-D", "other")
				other = verify
			}
			ageTree(t, other)
			bin := t.TempDir()
			write(t, filepath.Join(bin, "trash"), "#!/bin/sh\n"+c.trash+"\n")
			server, _ := fakeGithub(t, map[string]string{repoPath + "/pulls": `[]`, repoPath + "/pulls/7": `{"merged":true,"head":{"ref":"codie/FRM-1-squashed","sha":"` + merged + `"}}`})
			keys := keysFixture(t, map[string]string{
				"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder",
				"keychain:x-token-linear-codie:x":  farFuture + ":tok-codie",
				"keychain:x-token-linear-clio:x":   farFuture + ":tok-clio",
			})

			got := runAs(t, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL, "X_LINEAR_URL=" + w.server.URL, "X_STATE=" + w.state, "X_FRAME_ROOT=" + w.repo, strings.Replace(stubPackageManager(t), "PATH=", "PATH="+bin+":", 1), "TRASHED=" + t.TempDir(), "OTHER=" + other},
				"lane", "landed", "FRM-1", "--repo", w.repo, "--pr", "7", "--apply")

			if exists(squashed) || exists(other) == c.goes {
				t.Errorf("the lane's tree gone: %v, another lane's clean tree gone: %v\n%s", !exists(squashed), !exists(other), got.stdout)
			}
			if own := gitT(t, w.repo, "branch", "--list", "codie/FRM-1-squashed"); own != "" || got.code != 0 {
				t.Errorf("exit %d, this lane's own branch: %q, want it gone whatever another lane's tree does\n%s", got.code, own, got.stdout)
			}
			if left := gitT(t, w.repo, "branch", "--list", c.branch); c.branch != "" && (left == "") != c.goes {
				t.Errorf("a swept tree's merged branch goes and stays with it, it reads: %q\n%s", left, got.stdout)
			}
			if !strings.Contains(got.stdout, c.says) || strings.Contains(got.stdout, "✅ sweep") != (c.says != "") {
				t.Errorf("want «%s» on the sweep's own line, and no line of its own when all went:\n%s", c.says, got.stdout)
			}
			isRed, isSaid := false, false
			var answer struct{ Data struct{ Left []landedChore } }
			_ = json.Unmarshal([]byte(got.stdout), &answer)
			for _, chore := range answer.Data.Left {
				if chore.Name == "sweep" {
					isSaid = strings.Contains(chore.Detail, c.says) && chore.Fix == "x lane decamp --sweep"
					continue
				}
				isRed = isRed || c.branch != "" && strings.Contains(chore.Detail, c.branch) || strings.Contains(chore.Detail, other)
			}
			if want := c.says == "the sweep did not finish"; isSaid != want {
				t.Errorf("the failed sweep stands among the chores left: %v, want %v\n%s", isSaid, want, got.stdout)
			}
			if isRed != c.isRed {
				t.Errorf("the branch holds this landing: %v, want %v\n%s", isRed, c.isRed, got.stdout)
			}
		})
	}
}

// a squash merge whose branch github deleted leaves the tree's commits on no remote: only the merged pr github names vouches
func TestDecampSweepTakesASquashMergedTreeOnlyWhenItsPrIsMerged(t *testing.T) {
	t.Parallel()
	for _, isMerged := range []bool{true, false} {
		t.Run("merged pr "+strconv.FormatBool(isMerged), func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			w.withPackageManager(t, "exit 0")
			tip := w.sideBranch(t, "codie/FRM-1-old", "first line", "second line")
			w.squashOntoMain(t, "codie/FRM-1-old")
			gitT(t, w.seed, "push", "-q", "origin", "--delete", "codie/FRM-1-old")
			gitT(t, w.clone, "fetch", "-q", "--prune", "origin")
			if isMerged {
				w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"codie/FRM-1-old","sha":"` + tip + `"}}]`
			}
			tree := filepath.Join(w.clone, ".claude/worktrees/old")
			gitT(t, w.clone, "worktree", "add", "-q", tree, "codie/FRM-1-old")
			// what bytes' seed leaves: an env file with its values blanked, a folder copied from the main checkout (FRM-788)
			write(t, filepath.Join(w.clone, ".git/info/exclude"), ".env.local\n.runtime/\n")
			write(t, filepath.Join(w.clone, "app/.env.local"), "# prod\nKV_URL=\"redis://secret\"\nTOKEN=abc\n")
			write(t, filepath.Join(tree, "app/.env.local"), "# prod\nKV_URL=\nTOKEN=\nDROPPED_SINCE=\n")
			for _, at := range []string{w.clone, tree} {
				write(t, filepath.Join(at, "app/.runtime/dc-runtime.js"), "the canvas\n")
			}
			ageTree(t, tree)

			got := xIn(t, w.clone, w.env, "lane", "decamp", "--sweep", "--apply")

			branch := "codie/FRM-1-old gone, its tip " + short(tip)
			if isMerged && (w.onClone(t, "codie/FRM-1-old") || !strings.Contains(got.stdout, branch)) {
				t.Errorf("want its local branch gone too, named «%s»\n%s", branch, got.stdout)
			}
			if exists(tree) == isMerged || (!isMerged && !strings.Contains(got.stdout, "old stays: 2 commits on no remote")) {
				t.Fatalf("merged pr %v: tree kept %v, exit %d\n%s", isMerged, exists(tree), got.code, got.stdout)
			}
		})
	}
}

// FRM-788: a finished lane's local branch goes with its tip printed; one with work of its own, one github could not judge and
// one whose lane has not begun stay, named; any other name is never touched, nor a scratch branch on origin. FRM-572: a branch
// with no commit of its own goes once its ticket is done and 2 h passed, one with a commit main lacks stays, whatever its ticket says
func TestDecampSweepTakesOnlyFinishedLaneAndScratchBranches(t *testing.T) {
	t.Parallel()
	w := newMergeWorld(t, "script/foo.ts")
	w.withPackageManager(t, "exit 0")
	done := w.sideBranch(t, "codie/done", "one")
	w.squashOntoMain(t, "codie/done")
	spike := w.sideBranch(t, "scratch/done", "two")
	w.squashOntoMain(t, "scratch/done")
	for ref, answer := range map[string]string{"codie/mine": "<status 422>", "scratch/mine": "[]", "codie/unread": "<status 502>", "codie/FRM-1-night": "[]"} {
		tip := w.sideBranch(t, ref, ref)
		w.hub.pages[repoPath+"/commits/"+tip+"/pulls"] = answer
	}
	// a pr merged before the branch's last commit vouches for nothing past its head
	past := w.sideBranch(t, "codie/past", "in the pr", "past the pr")
	w.hub.pages[repoPath+"/commits/"+past+"/pulls"] = `[{"number":6,"merged_at":"2026-11-19T12:00:00Z","head":{"ref":"codie/past","sha":"` + gitT(t, w.clone, "rev-parse", past+"^") + `"}}]`
	for _, ref := range []string{"codie/unbegun", "codie/FRM-1-empty", "codie/FRM-1-just-made", "codie/FRM-1-no-log", "codie/FRM-2-empty", "clio-wing-1", "keep/x", "feature"} {
		gitT(t, w.clone, "branch", ref, "origin/main")
	}
	empty := gitT(t, w.clone, "rev-parse", "codie/FRM-1-empty")
	logs := filepath.Join(w.clone, ".git/logs/refs/heads/codie")
	made := time.Now().Add(-3 * time.Hour)
	write(t, filepath.Join(logs, "FRM-1-empty"), reflogTime.ReplaceAllString(read(t, filepath.Join(logs, "FRM-1-empty")), "> "+strconv.FormatInt(made.Unix(), 10)+" +0000$2"))
	write(t, filepath.Join(logs, "FRM-1-no-log"), "")
	linear := newFakeLinear(t, func(call gqlCall) string {
		state := map[any]string{"FRM-1": "completed", "FRM-2": "started"}[call.Variables["id"]]
		return `{"data":{"issue":{"state":{"type":"` + state + `"}}}}`
	})

	got := xIn(t, w.clone, append(w.env, "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+linear.URL), "lane", "decamp", "--sweep", "--apply")

	for ref, tip := range map[string]string{"codie/done": done, "scratch/done": spike, "codie/FRM-1-empty": empty} {
		if w.onClone(t, ref) || !strings.Contains(got.stdout, ref+" gone, its tip "+short(tip)) {
			t.Errorf("%s must go, its tip named\n%s", ref, got.stdout)
		}
	}
	if !w.onOrigin(t, "scratch/done") {
		t.Errorf("a scratch branch on origin was deleted\n%s", got.stdout)
	}
	for ref, why := range map[string]string{
		"codie/mine":            "the local branch holds a commit main lacks, and no merged pr carries",
		"scratch/mine":          "the local branch holds a commit main lacks, and no merged pr carries",
		"codie/past":            "the local branch holds a commit main lacks, and no merged pr carries",
		"codie/unread":          "the local branch holds a commit main lacks, and its prs did not read",
		"codie/FRM-1-night":     "the local branch holds a commit main lacks, and no merged pr carries",
		"codie/FRM-1-just-made": "its lane has not begun: no commit of its own, made or moved inside 2h0m0s",
		"codie/FRM-1-no-log":    "its lane has not begun: no commit of its own, and when it was made did not read",
		"codie/FRM-2-empty":     "its lane has not begun: no commit of its own, its ticket FRM-2 is not done",
		"codie/unbegun":         "its lane has not begun: no commit of its own, no ticket names it, so it is dima's to settle",
	} {
		if !w.onClone(t, ref) || !strings.Contains(got.stdout, ref+" stays: "+why) {
			t.Errorf("%s must stay, named with «%s»\n%s", ref, why, got.stdout)
		}
	}
	for _, ref := range []string{"main", "clio-wing-1", "keep/x", "feature"} {
		if !w.onClone(t, ref) || strings.Contains(got.stdout, `"`+ref+" ") {
			t.Errorf("%s is no lane's: never touched, never named\n%s", ref, got.stdout)
		}
	}
}

// a failed fetch leaves origin/main as old as it was, so nothing is judged by it
func TestDecampSweepRemovesNothingWhenOriginDoesNotFetch(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	gitT(t, main, "remote", "add", "origin", filepath.Join(main, "gone.git"))

	got := xIn(t, main, []string{stubPackageManager(t)}, "lane", "decamp", "--sweep", "--apply")

	if got.code != 1 || !exists(tree) || !strings.Contains(got.stdout, "git fetch failed") {
		t.Errorf("want the sweep red and the tree kept: exit %d, kept %v\n%s", got.code, exists(tree), got.stdout)
	}
}

// only a commit whose patch neither the branch nor main holds is named: a rebased twin is not lost
func TestResetAwayNamesOnlyACommitWhosePatchIsNowhereElse(t *testing.T) {
	t.Parallel()
	main := repo(t)
	gitT(t, main, "switch", "-q", "--detach")
	made := func(name string) string {
		write(t, filepath.Join(main, name+".txt"), name+"\n")
		gitT(t, main, "add", name+".txt")
		gitT(t, main, "commit", "-q", "-m", name)
		return gitT(t, main, "rev-parse", "HEAD")
	}
	// brought in by the switch, so its reflog never calls it a commit
	brought := made("brought")
	gitT(t, main, "switch", "-q", "-C", "codie/x")
	gitT(t, main, "reset", "-q", "--hard", "HEAD~1")
	lost := made("lost")
	// on top of the lost one, so only its own patch is on main, never its whole line
	picked := made("picked")
	gitT(t, main, "reset", "-q", "--hard", "HEAD~2")
	rebased := made("rebased")
	gitT(t, main, "reset", "-q", "--hard", "HEAD~1")
	made("first")
	gitT(t, main, "cherry-pick", rebased)
	gitT(t, main, "switch", "-q", "-c", "theirs", "HEAD~2")
	made("theirs")
	gitT(t, main, "cherry-pick", picked)
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")

	if got := resetAway(main, "codie/x"); !strings.Contains(got, "2 commits") || !strings.Contains(got, short(lost)) || !strings.Contains(got, short(brought)) {
		t.Errorf("named «%s», want only %s and %s", got, short(lost), short(brought))
	}
}

// a mac answers who sits where through lsof, which no test in the vm runs
func TestSittingReadNamesAProcessInTheTreeAndHoldsAllWhenItIsBlind(t *testing.T) {
	t.Parallel()
	self := strconv.Itoa(os.Getpid())
	rows := lsofCwds("p" + self + "\ncx\nfcwd\nn/r\np7\ncnode\nfcwd\nn/r/tree/app\np8\ncbash\nfcwd\nn/r/Tree-2\n")
	for _, c := range []struct {
		tree, want string
		isUnread   bool
	}{
		{"/r/tree", "a process works in it: node (pid 7)", false},
		{"/r/tree-2", "a process works in it: bash (pid 8)", false},
		{"/R/Tree-2", "a process works in it: bash (pid 8)", false},
		{"/r/other", "", false},
		{"/r/other", "the running processes did not read", true},
	} {
		if got := (sittingRead{rows, c.isUnread}).in(c.tree); got != c.want {
			t.Errorf("%s: %q, want %q", c.tree, got, c.want)
		}
	}
	if (sittingOf(rows)).unread || !(sittingOf(rows[1:])).unread {
		t.Error("a list with this process reads, one without it does not")
	}
}

// a done tree under main's .claude/worktrees/, aged past the touch fence, in a repo whose origin/main is its head
func sweepWorld(t *testing.T) (main, tree string) {
	t.Helper()
	main = repo(t)
	write(t, filepath.Join(main, ".gitignore"), ".claude/\n.scratch/\n")
	gitT(t, main, "add", ".gitignore")
	gitT(t, main, "commit", "-q", "-m", "ignore")
	gitT(t, main, "update-ref", "refs/remotes/origin/main", "HEAD")
	tree = filepath.Join(main, ".claude/worktrees/done")
	gitT(t, main, "worktree", "add", "-q", "--detach", tree, "origin/main")
	ageTree(t, tree)
	return main, tree
}

// FRM-729 F: decamp's yes can come long after its plan; a tree written to in between is read again and stays
func TestTakeSweepKeepsATreeWrittenToAfterThePlan(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, why string
		write     func(t *testing.T, tree string)
	}{
		{"a scratch file", "holds a file in .scratch/", func(t *testing.T, tree string) { write(t, filepath.Join(tree, ".scratch/plan.md"), "a plan\n") }},
		{"a detached commit", "1 commit on no remote", func(t *testing.T, tree string) {
			write(t, filepath.Join(tree, "work.txt"), "work\n")
			gitT(t, tree, "add", "work.txt")
			gitT(t, tree, "commit", "-q", "-m", "work")
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := sweepWorld(t)
			planned, err := sweptTrees(main)
			if err != nil || len(planned) != 1 || planned[0].reason != "" {
				t.Fatalf("the plan must pass the done tree: %v, %v", planned, err)
			}
			c.write(t, tree)

			taken, err := takeSweep(main, sweepRows{trees: planned}, false)

			if !exists(tree) || len(taken.trees) != 1 || !strings.Contains(taken.trees[0].reason, c.why) {
				t.Errorf("the tree must stay, named «%s»: kept %v, %+v, err %v", c.why, exists(tree), taken, err)
			}
		})
	}
}

// bytes keeps git's untracked cache on: a folder whose files are gone, only node_modules left, reads as untracked there
func TestTakeSweepRemovesATreeGitsUntrackedCacheIsWrongAbout(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	gitT(t, main, "config", "core.untrackedCache", "true")
	write(t, filepath.Join(main, ".git", "info", "exclude"), "node_modules\n")
	write(t, filepath.Join(tree, "app", "node_modules", "built.js"), "built\n")
	gone := filepath.Join(tree, "app", "fixtures", "speak.json")
	write(t, gone, "{}\n")
	old := time.Now().Add(-time.Hour)
	for _, dir := range []string{"app/fixtures", "app/node_modules", "app", "."} {
		if err := os.Chtimes(filepath.Join(tree, dir), old, old); err != nil {
			t.Fatal(err)
		}
	}
	gitT(t, tree, "status", "--porcelain")
	if err := os.Remove(gone); err != nil {
		t.Fatal(err)
	}
	if out := gitT(t, tree, "status", "--porcelain"); out == "" {
		t.Fatal("git's cache reads the tree right, so this row proves nothing")
	}

	taken, err := takeSweep(main, sweepRows{trees: []laneTree{{path: tree}}}, false)

	if err != nil || exists(tree) {
		t.Errorf("a tree with no file of its own must go: there %v, %+v, err %v", exists(tree), taken, err)
	}
}

// two sweeps at once: what the other one took is neither a failure nor a stay of this one's
func TestTakeSweepLeavesOutWhatAnotherSweepTook(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	gitT(t, main, "branch", "scratch/done", "origin/main")
	trees, err := sweptTrees(main)
	branches, branchErr := sweptBranches(main, trees, false)
	if err != nil || branchErr != nil || len(branches) != 1 || branches[0].reason != "" {
		t.Fatalf("the plan must pass the branch: %+v, %v, %v", branches, err, branchErr)
	}
	gitT(t, main, "worktree", "remove", tree)
	gitT(t, main, "branch", "-q", "-D", "scratch/done")

	taken, err := takeSweep(main, sweepRows{trees, branches}, false)

	if err != nil || len(taken.trees)+len(taken.branches) != 0 {
		t.Errorf("want nothing said of them: %+v, %v", taken, err)
	}
}

// FRM-729 F: a session registry that does not read says nothing of who sits in a tree, so the tree stays
func TestDecampSweepKeepsTreesWhenTheSessionRegistryDoesNotRead(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		name, why string
		sessions  func(t *testing.T) string
	}{
		{"no registry known", "no session registry is known", func(t *testing.T) string { return "" }},
		{"a missing registry", "the session registry did not read", func(t *testing.T) string { return filepath.Join(t.TempDir(), "gone") }},
		{"a row that does not parse", "the session file 2.json did not read", func(t *testing.T) string {
			dir := t.TempDir()
			write(t, filepath.Join(dir, "2.json"), `{"pid":`)
			return dir
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := sweepWorld(t)

			got := xIn(t, main, []string{stubPackageManager(t), "X_SESSIONS=" + c.sessions(t)}, "lane", "decamp", "--sweep", "--apply")

			if !exists(tree) || !strings.Contains(got.stdout, "done stays: "+c.why) {
				t.Errorf("the tree must stay, named «%s»: kept %v, exit %d\n%s", c.why, exists(tree), got.code, got.stdout)
			}
		})
	}
}

// cc names each registry row <pid>.json; a row with no pid field is read by its file name
func TestDecampSweepReadsASessionRowsPidFromItsFileName(t *testing.T) {
	t.Parallel()
	main, tree := sweepWorld(t)
	sessions := t.TempDir()
	write(t, filepath.Join(sessions, sitIn(t, tree)+".json"), `{"name":"⚡ 🔧 probe","sessionId":"s-live"}`)

	got := xIn(t, main, []string{stubPackageManager(t), "X_SESSIONS=" + sessions}, "lane", "decamp", "--sweep", "--apply")

	if !exists(tree) || !strings.Contains(got.stdout, "done stays: a live session sits in it: ⚡ 🔧 probe") {
		t.Errorf("the tree must stay, its session named: kept %v, exit %d\n%s", exists(tree), got.code, got.stdout)
	}
}

// three finished lane branches, each pushed and carried by origin's main
func finishedBranches(t *testing.T) (main, origin string) {
	t.Helper()
	main, origin = repo(t), t.TempDir()
	gitT(t, origin, "init", "-q", "--bare", "-b", "main")
	gitT(t, main, "remote", "add", "origin", origin)
	for _, name := range []string{"a", "b", "c"} {
		gitT(t, main, "switch", "-q", "-c", "codie/"+name)
		write(t, filepath.Join(main, name+".txt"), name+"\n")
		gitT(t, main, "add", name+".txt")
		gitT(t, main, "commit", "-q", "-m", name)
		gitT(t, main, "switch", "-q", "main")
		gitT(t, main, "merge", "-q", "--ff-only", "codie/"+name)
	}
	gitT(t, main, "push", "-q", "origin", "main", "codie/a", "codie/b", "codie/c")
	gitT(t, main, "fetch", "-q", "origin")
	return main, origin
}

// FRM-785 exit 13: the plan asks origin once for every branch, and a read that failed is no «gone» and no «merged»
func TestDecampSweepPlanReadsOriginOnce(t *testing.T) {
	t.Parallel()
	real, err := exec.LookPath("git")
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ name, onRead, want string }{
		{"a read that answers", "", "goes, its tip "},
		{"a read that fails", "exit 128;", "stays: origin did not read"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, _ := finishedBranches(t)
			bin := t.TempDir()
			reads := filepath.Join(bin, "reads")
			write(t, filepath.Join(bin, "git"), "#!/bin/sh\ncase \" $* \" in *\" ls-remote \"*) echo \"$*\" >> "+reads+"; "+c.onRead+" ;; esac\nexec "+real+" \"$@\"\n")

			got := xIn(t, main, []string{"PATH=" + bin + ":" + os.Getenv("PATH"), "X_SESSIONS=" + t.TempDir()}, "lane", "decamp", "--sweep")

			if n := len(nonBlank(readOr(reads, ""))); n != 1 {
				t.Errorf("origin was asked %d times, want once:\n%s", n, readOr(reads, ""))
			}
			for _, ref := range []string{"codie/a", "codie/b", "codie/c"} {
				if !strings.Contains(got.stdout, ref+" "+c.want) {
					t.Errorf("want «%s %s», exit %d:\n%s", ref, c.want, got.code, got.stdout)
				}
			}
		})
	}
}

// the plan's one read never vouches for a delete: a commit pushed after it keeps its branch, here and on origin
func TestTakeSweepKeepsABranchPushedToAfterThePlan(t *testing.T) {
	t.Parallel()
	main, origin := finishedBranches(t)
	planned, err := sweptBranches(main, nil, false)
	if err != nil || len(planned) != 3 || planned[1].ref != "codie/b" || planned[1].reason != "" {
		t.Fatalf("the plan must pass the branches: %+v, %v", planned, err)
	}
	peer := filepath.Join(t.TempDir(), "peer")
	gitT(t, main, "clone", "-q", "-b", "codie/b", origin, peer)
	write(t, filepath.Join(peer, "since.txt"), "since\n")
	gitT(t, peer, "add", "since.txt")
	gitT(t, peer, "commit", "-q", "-m", "work pushed since")
	gitT(t, peer, "push", "-q", "origin", "codie/b")
	pushed := gitT(t, peer, "rev-parse", "HEAD")

	taken, err := takeSweep(main, sweepRows{branches: planned}, false)

	if err != nil || len(taken.branches) != 3 || !strings.Contains(taken.branches[1].reason, "origin holds a commit main lacks") {
		t.Errorf("want codie/b kept for the commit pushed since: %+v, %v", taken.branches, err)
	}
	if at, err := remoteBranch(main, "codie/b"); err != nil || at != pushed || !branchStands(main, "codie/b", originNow(main)) {
		t.Errorf("origin's codie/b is at %q, %v, want %s", at, err, pushed)
	}
	if branchStands(main, "codie/a", originNow(main)) {
		t.Error("codie/a had nothing new and must go")
	}
}
