package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// the rows themselves are proven beside the script, script/lib/gate-queue-status.test.ts: here is what x makes of them
func TestGateStatusReadsTheQueue(t *testing.T) {
	t.Parallel()
	state := t.TempDir()
	turn := plantLiveHolder(t, state)
	since, err := exec.Command("sh", "-c", "ps -o lstart= -p "+strconv.Itoa(os.Getpid())).Output()
	if err != nil {
		t.Fatal(err)
	}
	me, alive := strconv.Itoa(os.Getpid()), strings.TrimSpace(string(since))
	write(t, filepath.Join(turn, "holder"), me+"\n"+alive+"\nx lane push\n1796000000\nabcdefgh-1\n/w/bytes\n")
	write(t, turn+".tickets/20."+me, alive+"\nlate\nijklmnop-2\n/w/frame\n")
	// a lane tree of before its tickets held more
	write(t, turn+".tickets/7."+me, alive+"\n")
	write(t, turn+".tickets/5.999999", "Fri Nov  6 10:00:00 2026\ngone\n\n\n")
	row := func(slot, waited, ran, exit, command string) string {
		return strings.Join([]string{"2026-12-29T19:00:00+0200", "9.0", slot, waited, ran, exit, "abcdefgh", command}, "\t") + "\n"
	}
	write(t, filepath.Join(state, "gate-queue.log"), row("none", "0", "2", "0", "no turn")+row("checkout", "0", "9", "0", "a commit")+row("gate", "3", "20", "1", "a red commit")+
		row("long", "1500", "-", "75", "a late one")+row("long", "8", "-", "143", "ended in the wait")+row("gate", "-", "-", "died", "killed in the wait")+row("long", "4", "-", "0", "hung up in the wait"))
	write(t, filepath.Join(state, "threads.json"), `{"v":1,"threads":[{"sessionId":"abcdefgh-1","name":"⚡ 🔧 frame"}]}`)
	got := runAs(t, []string{"X_STATE=" + state, "X_THREADS=" + filepath.Join(state, "threads.json")}, "gate", "status")
	var answer struct {
		Data gateStatusRead `json:"data"`
	}
	if err := json.Unmarshal([]byte(got.stdout), &answer); err != nil || got.code != 0 {
		t.Fatalf("exit %d, %v\n%s%s", got.code, err, got.stdout, got.stderr)
	}
	read := answer.Data
	if len(read.Turns) != 2 || read.Turns[1].Turn != "long" || read.Turns[1].State != "free" {
		t.Fatalf("turns %+v, want gate, and long free", read.Turns)
	}
	gate := read.Turns[0]
	if gate.State != "held" || gate.Thread != "⚡ 🔧 frame" || gate.Folder != "/w/bytes" || gate.Command != "x lane push" || gate.For == "" {
		t.Errorf("the gate turn reads %+v", gate)
	}
	states := []string{}
	for _, waiter := range gate.Waiting {
		states = append(states, waiter.State+" "+waiter.Command+" "+waiter.Thread)
	}
	if said := strings.Join(states, "; "); said != "waiting late session ijklmnop; died gone ; waiting  " {
		t.Errorf("in line: %q", said)
	}
	last := []string{}
	for _, ran := range read.Last {
		last = append(last, ran.State+" "+ran.Exit+" "+ran.Command)
	}
	want := "died 0 hung up in the wait; died died killed in the wait; died 143 ended in the wait; gave up waiting 75 a late one; failed 1 a red commit; passed 0 a commit"
	if said := strings.Join(last, "; "); said != want {
		t.Errorf("the last runs:\n%s\nwant\n%s", said, want)
	}
}
