package main

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// takeGateTurn waits for the machine-wide gate turn through frame's script, so one script keeps the queue's rules; the
// returned func leaves it with the run's exit code, and a dead x's closed pipe frees it. a go test takes no turn unless it
// asks: the suite must not serialize, and a test inside a commit's own hook must not wait on that commit
func takeGateTurn(label, again string) (func(error), error) {
	if turnsOff() {
		return func(error) {}, nil
	}
	return takeTurn("gate", "--hold", label, again)
}

// takeCommitTurn is the turn a commit holds from its format step to its restore. frame's light checks take only their checkout's, so they
// wait for no push, suite or other tree, and a heavy one inside takes the gate turn by itself; the repo that keeps the queue script is
// the one whose hook does that. any other repo's commit, and a tree branched before the shared copy, holds the gate turn whole
func takeCommitTurn(tree, label, again string) (func(error), error) {
	if !exists(filepath.Join(tree, gateQueueScript)) || exists(filepath.Join(tree, gateCopyRun)) && !stagesCopy(tree) {
		return takeGateTurn(label, again)
	}
	if turnsOff() {
		return func(error) {}, nil
	}
	return takeTurn("checkout", "--hold-checkout", label, again)
}

// takePushTurn is the turn a push holds around its hook. the repo that keeps the queue script starts no suite there, and the one heavy
// check its hook may run, a cc mod no green read, takes the long turn by itself (FRM-780); any other repo's hook runs alone, in the gate turn
func takePushTurn(from, label, again string) (func(error), error) {
	if exists(filepath.Join(from, gateQueueScript)) {
		return func(error) {}, nil
	}
	return takeGateTurn(label, again)
}

func turnsOff() bool { return os.Getenv("X_TEST") != "" && os.Getenv("X_GATE_TURN") == "" }

// inGateTurn puts one heavy command in the gate turn; under a held one the script runs it straight
func inGateTurn(command []string) []string {
	script := filepath.Join(frameRoot(), gateQueueScript)
	if turnsOff() || !exists(script) {
		return command
	}
	return append([]string{script, "--gate"}, command...)
}

// the turns a parent holds, by the queue's own marks
func holdsTurn(mark string) bool {
	return slices.Contains(strings.Fields(os.Getenv(gateQueueHeld)), mark)
}

// takeTurn holds one slot's turn through the script's own hold door until the returned func is called. a queue that breaks is asked once
// more: one edited under a waiting run cut a peer's wait, and its push ran beside a suite (FRM-780). broken twice, it blocks nobody:
// the run goes on with no turn, and says so loudly
func takeTurn(slot, door, label, again string) (func(error), error) {
	stay := func(error) {}
	script := filepath.Join(frameRoot(), gateQueueScript)
	if !exists(script) {
		return stay, nil
	}
	leave, broke, err := askTurn(script, slot, door, label, again)
	if broke != "" {
		fmt.Fprintf(os.Stderr, "%s turn: %s, asking it once more\n", slot, broke)
		leave, broke, err = askTurn(script, slot, door, label, again)
	}
	if broke != "" {
		fmt.Fprintf(os.Stderr, "⚠️ %s turn: %s twice, RUNNING WITH NO TURN, beside any heavy run; `script/gate-queue.sh` needs a look\n", slot, broke)
		return stay, nil
	}
	return leave, err
}

// askTurn asks the queue once; broke says how it broke before it gave or refused a turn
func askTurn(script, slot, door, label, again string) (leave func(error), broke string, err error) {
	stay := func(error) {}
	c := exec.Command(script, door, label)
	c.Stderr = os.Stderr
	to, err := c.StdinPipe()
	if err != nil {
		return stay, "", err
	}
	from, err := c.StdoutPipe()
	if err != nil {
		return stay, "", err
	}
	if err := c.Start(); err != nil {
		return stay, err.Error(), nil
	}
	ready, _ := bufio.NewReader(from).ReadString('\n')
	said := strings.Fields(ready)
	if len(said) == 0 || said[0] != gateQueueReady {
		_ = c.Wait()
		code := c.ProcessState.ExitCode()
		if code == gateQueueDeadline {
			return stay, "", &Fail{Msg: "the " + slot + " turn's wait passed its deadline, nothing ran; the holder is named above", Next: again}
		}
		// an interrupt while it waits reaches the queue, never x: the run stops, as it would have in line. 141 is the queue's own
		// end when nobody reads its stderr any more
		if code == 130 || code == 141 || code == 143 || code < 0 {
			return stay, "", &Fail{Msg: "stopped while it waited for the " + slot + " turn, nothing ran", Next: again}
		}
		return stay, fmt.Sprintf("the queue exited %d", code), nil
	}
	before, had := os.LookupEnv(gateQueueHeld)
	// a checkout's mark names which one, and only the script works it out
	if mark := said[len(said)-1]; mark != gateQueueReady {
		slot = mark
	}
	if !holdsTurn(slot) {
		_ = os.Setenv(gateQueueHeld, strings.TrimSpace(before+" "+slot))
	}
	return func(stopped error) {
		if had {
			_ = os.Setenv(gateQueueHeld, before)
		} else {
			_ = os.Unsetenv(gateQueueHeld)
		}
		code := 0
		if stopped != nil {
			code = 1
		}
		fmt.Fprintf(to, "%d\n", code)
		_ = to.Close()
		_ = c.Wait()
	}, "", nil
}

// a pairs round is a batch: it holds the gate queue's long turn around a group of pairs and gives it back between groups, so a
// lane's whole suite waits for one group, never for the round (two batches held it 21 min each and four suites stood 7 to 16
// behind them, 23 and 24 nov); inside a held long turn it takes none, and a test stays off the real slot unless it plants a queue
const redGroup = 2 * time.Minute

type redTurn struct {
	again string
	group time.Duration
	leave func(error)
	took  time.Time
}

func newRedTurn() (*redTurn, error) {
	words := []string{"x"}
	for _, word := range os.Args[1:] {
		if strings.ContainsAny(word, " \t\"'$`\\;&|<>()*?") {
			word = "'" + strings.ReplaceAll(word, "'", `'\''`) + "'"
		}
		words = append(words, word)
	}
	t := &redTurn{again: strings.Join(words, " "), group: redGroup}
	if holdsTurn("long") || os.Getenv("X_TEST") != "" && os.Getenv("X_FRAME_ROOT") == "" {
		return t, nil
	}
	if short, err := time.ParseDuration(os.Getenv("X_RED_GROUP")); err == nil {
		t.group = short
	}
	return t, t.take()
}

func (t *redTurn) take() error {
	leave, err := takeTurn("long", "--hold-long", t.again, t.again)
	if err != nil {
		return err
	}
	t.leave, t.took = leave, time.Now()
	return nil
}

// next gives the turn back and takes the next one once the group is spent
func (t *redTurn) next() error {
	if t.leave == nil || time.Since(t.took) < t.group {
		return nil
	}
	t.close(nil)
	err := t.take()
	if fail, ok := errors.AsType[*Fail](err); ok {
		fail.Msg += " of this group; the finished pairs are saved and the same command resumes"
	}
	return err
}

func (t *redTurn) close(stopped error) {
	if t.leave != nil {
		t.leave(stopped)
		t.leave = nil
	}
}
