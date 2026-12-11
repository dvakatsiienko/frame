package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// turnRepo holding the queue script, the mark of the repo whose heavy checks take the gate turn themselves
func frameTurnRepo(t *testing.T, hook string) string {
	t.Helper()
	dir := turnRepo(t, hook)
	plantQueueScript(t, dir)
	gitT(t, dir, "commit", "-q", "--no-verify", "-m", "queue", "--", gateQueueScript)
	return dir
}

// an index-run.sh that knows the shared copy's door and runs each gate straight
const stagingCopyRun = "#!/bin/sh\ncase \"$1\" in --stage) shift ;; esac\nexec \"$@\"\n"

func plantQueueScript(t *testing.T, dir string) {
	t.Helper()
	write(t, filepath.Join(dir, gateQueueScript), readFile(t, "../../script/gate-queue.sh"))
	gitT(t, dir, "add", gateQueueScript)
}

// a live holder of the turn a commit in this frame-shaped repo waits for, keyed as the script keys it
func plantLiveCheckoutHolder(t *testing.T, state, dir string) string {
	t.Helper()
	key := exec.Command("sh", "-c", `printf %s "$(git rev-parse --absolute-git-dir)" | git hash-object --stdin`)
	key.Dir, key.Env = dir, cleanEnv()
	out, err := key.Output()
	if err != nil {
		t.Fatal(err)
	}
	turn := filepath.Join(state, "gate-queue.checkout."+string(out[:12])+".turn")
	if err := os.Rename(plantLiveHolder(t, state), turn); err != nil {
		t.Fatal(err)
	}
	return turn
}

func plantLiveLongHolder(t *testing.T, state string) {
	t.Helper()
	if err := os.Rename(plantLiveHolder(t, state), filepath.Join(state, "gate-queue.long.turn")); err != nil {
		t.Fatal(err)
	}
}

func checkoutTurns(state string) []string {
	turns, _ := filepath.Glob(filepath.Join(state, "gate-queue.checkout.*.turn"))
	return turns
}

func waitingInCheckouts(state string) int {
	lines, _ := filepath.Glob(filepath.Join(state, "gate-queue.checkout.*.turn.tickets"))
	n := 0
	for _, line := range lines {
		n += liveTickets(strings.TrimSuffix(line, ".tickets"))
	}
	return n
}

func TestALightFrameCommitWaitsForNoPushOrSuite(t *testing.T) {
	t.Parallel()
	for name, dry := range map[string][]string{"a commit": nil, "a dry run": {"--dry"}} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			state, env := turnOn(t)
			plantLiveLongHolder(t, state)
			plantLiveHolder(t, state)
			dir := frameTurnRepo(t, "true")
			write(t, filepath.Join(dir, gateCopyRun), stagingCopyRun)

			got := xIn(t, dir, append(env, "GATE_QUEUE_WAIT=1"), append(append([]string{"lane", "commit"}, dry...), message(t), "--", "readme.txt")...)

			if got.code != 0 {
				t.Fatalf("exit %d behind a gate holder and a long one:\n%s", got.code, got.stdout)
			}
			rows := queueRows(t, state)
			if len(rows) != 1 || rows[0][2] != "checkout" || rows[0][3] != "0" || rows[0][5] != "0" || !strings.HasPrefix(rows[0][7], "x lane commit") {
				t.Errorf("rows %v, want one checkout row with no wait", rows)
			}
		})
	}
}

// each hook ends only once it has seen the other's start: one behind the other would never land
func TestFrameCommitsInTwoCheckoutsRunSideBySide(t *testing.T) {
	t.Parallel()
	_, env := turnOn(t)
	scratch := t.TempDir()
	dir := frameTurnRepo(t, `me=$(basename "$(git rev-parse --show-toplevel)"); touch `+scratch+`/$me; i=0; until [ "$(ls `+scratch+` | wc -l)" -ge 2 ]; do i=$((i+1)); [ $i -lt 200 ] || exit 1; sleep 0.1; done`)
	tree := filepath.Join(t.TempDir(), "second")
	gitT(t, dir, "worktree", "add", "-q", "-b", "codie/second", tree)
	write(t, filepath.Join(tree, "readme.txt"), "second\n")

	first := xStart(t, dir, env, "lane", "commit", message(t), "--", "readme.txt")
	second := xStart(t, tree, env, "lane", "commit", message(t), "--", "readme.txt")

	if err := first.Wait(); err != nil {
		t.Errorf("the main checkout's commit: %v", err)
	}
	if err := second.Wait(); err != nil {
		t.Errorf("the worktree's commit: %v", err)
	}
}

func TestTwoFrameCommitsInOneCheckoutBothLand(t *testing.T) {
	t.Parallel()
	state, env := turnOn(t)
	scratch := t.TempDir()
	started, release := filepath.Join(scratch, "started"), filepath.Join(scratch, "release")
	dir := frameTurnRepo(t, "touch "+started+"; "+markerWait(release))
	write(t, filepath.Join(dir, "other.txt"), "other\n")
	// the first holds its checkout far longer than this lock wait
	env = append(env, "X_LOCK_WAIT=100ms")
	first := xStart(t, dir, env, "lane", "commit", message(t), "--", "readme.txt")
	until(t, "the first commit's hook runs", func() bool { return exists(started) })
	second := xStart(t, dir, env, "lane", "commit", message(t), "--", "other.txt")
	until(t, "the second commit stands in its checkout's line", func() bool { return waitingInCheckouts(state) == 1 })
	write(t, release, "")

	if err := first.Wait(); err != nil {
		t.Errorf("the first commit: %v", err)
	}
	if err := second.Wait(); err != nil {
		t.Errorf("the second commit: %v", err)
	}
	if left := gitT(t, dir, "status", "--porcelain"); left != "" {
		t.Errorf("not both landed: %q", left)
	}
	if turns := checkoutTurns(state); len(turns) > 0 {
		t.Errorf("turns left: %v", turns)
	}
}

// three frame commits with a go suite each, through both doors: x's ci step on main, and the hook's own job; one sits inside a long
// round. the stub go says in and out, so two at once show
func TestGoSuitesInsideFrameCommitsRunOneAtATime(t *testing.T) {
	t.Parallel()
	state, on := turnOn(t)
	log := filepath.Join(t.TempDir(), "log")
	goStub := "#!/bin/sh\necho in >>" + log + "\nsleep 0.5\necho \"out $GATE_QUEUE_HELD\" >>" + log + "\n"
	var running []*exec.Cmd
	start := func(dir string, env []string, argv ...string) {
		c := exec.Command(argv[0], argv[1:]...)
		c.Dir, c.Env = dir, append(append(cleanEnv(), "X_TEST=1"), env...)
		if err := c.Start(); err != nil {
			t.Fatal(err)
		}
		running = append(running, c)
	}
	script, err := filepath.Abs("../../script/gate-queue.sh")
	if err != nil {
		t.Fatal(err)
	}
	for i := range 2 {
		dir, env, _ := xGoReadsWorld(t, "0")
		// the world's stub go sits first in its last PATH
		bin, _, _ := strings.Cut(strings.TrimPrefix(env[len(env)-1], "PATH="), ":")
		write(t, filepath.Join(bin, "go"), goStub)
		write(t, filepath.Join(dir, "script/lib/a.sh"), "# "+strconv.Itoa(i)+"\n")
		argv := []string{xbin, "lane", "commit", message(t), "--", "script/lib/a.sh"}
		if i == 1 {
			argv = append([]string{script, "--long"}, argv...)
		}
		start(dir, append(env, on...), argv...)
	}
	dir, bin := ciCopyWorld(t), t.TempDir()
	gitT(t, dir, "checkout", "-q", "-B", "main")
	plantQueueScript(t, dir)
	gitT(t, dir, "commit", "-q", "-m", "queue")
	write(t, filepath.Join(bin, "go"), goStub)
	start(dir, append(on, "PATH="+bin+":"+envValue(cleanEnv(), "PATH")), xbin, "lane", "commit", message(t), "--", "m/mine.go")

	for i, c := range running {
		if err := c.Wait(); err != nil {
			t.Errorf("commit %d: %v", i, err)
		}
	}

	lines := nonBlank(readFile(t, log))
	if len(lines) != 6 {
		t.Fatalf("the suites said %q, want three", lines)
	}
	for i, line := range lines {
		if want := []string{"in", "out"}[i%2]; !strings.HasPrefix(line, want) {
			t.Fatalf("two suites at once: %q", lines)
		}
		if i%2 == 1 && !strings.HasSuffix(line, " gate") {
			t.Errorf("a suite ran outside the gate turn: %q", line)
		}
	}
	slots := map[string]int{}
	for _, row := range queueRows(t, state) {
		slots[row[2]]++
	}
	if slots["gate"] != 3 || slots["checkout"] != 3 || slots["long"] != 1 {
		t.Errorf("rows by slot %v, want 3 gate, 3 checkout, 1 long", slots)
	}
}

func TestAGoSuitePastItsWaitSaysSo(t *testing.T) {
	t.Parallel()
	state, env := turnOn(t)
	plantLiveHolder(t, state)
	dir := ciCopyWorld(t)
	gitT(t, dir, "checkout", "-q", "-B", "main")
	plantQueueScript(t, dir)
	gitT(t, dir, "commit", "-q", "-m", "queue")
	head := gitT(t, dir, "rev-parse", "HEAD")

	got := xIn(t, dir, append(env, "GATE_QUEUE_WAIT=1"), "lane", "commit", message(t), "--", "m/mine.go")

	if got.code != 1 || !strings.Contains(got.stdout, "past its deadline") || strings.Contains(got.stdout, "is red") {
		t.Errorf("exit %d, want 1 naming the wait, never a red suite:\n%s", got.code, got.stdout)
	}
	if gitT(t, dir, "rev-parse", "HEAD") != head {
		t.Error("the commit landed with its suite unrun")
	}
}

// after the merge every x is the new one, yet a tree branched before it keeps the hooks that know only the gate turn
func TestATreeBranchedBeforeTheSharedCopyHoldsTheGateTurnWhole(t *testing.T) {
	t.Parallel()
	state, env := turnOn(t)
	dir := frameTurnRepo(t, "true")
	calls := filepath.Join(t.TempDir(), "calls")
	write(t, filepath.Join(dir, gateCopyRun), "#!/bin/sh\necho \"$1\" >> "+calls+"\nexec \"$@\"\n")

	got := xIn(t, dir, env, "lane", "commit", message(t), "--", "readme.txt")

	if got.code != 0 {
		t.Fatalf("exit %d:\n%s", got.code, got.stdout)
	}
	if rows := queueRows(t, state); len(rows) != 1 || rows[0][2] != "gate" {
		t.Errorf("rows %v, want one gate row", rows)
	}
	if called, _ := os.ReadFile(calls); strings.Contains(string(called), "--stage") {
		t.Errorf("its index-run.sh was handed --stage it does not know")
	}
}
