package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// FRM-368 exit 7: a stopped tilde's lane moves to main; lane show names main, and its held warning carries
func TestLaneTakeoverMovesAStoppedTildesLaneToMain(t *testing.T) {
	t.Parallel()
	sessions, state, store := t.TempDir(), t.TempDir(), filepath.Join(t.TempDir(), "threads.json")
	write(t, filepath.Join(sessions, "codie.json"), fmt.Sprintf(`{"sessionId":"sid-codie","pid":%d}`, os.Getpid()))
	write(t, store, `{"v":1,"threads":[
		{"sessionId":"sid-tilde","role":"tilde","display":"🪼 tilde"},
		{"sessionId":"sid-main","role":"coordinator","display":"🦉 clio"},
		{"sessionId":"sid-codie","role":"codie","lane":"tilde-build","ticket":"FRM-1","coordinator":"tilde"}]}`)
	write(t, filepath.Join(state, "lanes/tilde-build/lane.md"), "# lane tilde-build\n\ncrew: sid-codie\nround: 1\n")
	env := []string{"X_SESSIONS=" + sessions, "X_THREADS=" + store, "X_STATE=" + state}

	got := scriptX(t, env, "lane", "takeover", "tilde-build", "--to", "sid-main")
	if got.code != 0 || !strings.Contains(got.out, `"from":"sid-tilde"`) || !strings.Contains(got.out, "lane.md") {
		t.Fatalf("exit %d, want the move from sid-tilde naming the lane file:\n%s", got.code, got.out)
	}
	written, _ := readThreadStore(store)
	for _, r := range written.Threads {
		if r.Role == "codie" && (r.Coordinator != "clio-main" || r.CoordinatorFrom != "sid-tilde" || r.CoordinatorTakenAt == 0) {
			t.Errorf("codie record %+v, want main naming sid-tilde", r)
		}
	}
	if shown := scriptX(t, env, "lane", "show", "tilde-build"); !strings.Contains(shown.out, `"coordinator":"clio-main"`) {
		t.Errorf("lane show names another coordinator:\n%s", shown.out)
	}
	if refused := scriptX(t, env, "lane", "takeover", "tilde-build", "--to", "sid-codie"); refused.code != 1 {
		t.Errorf("exit %d, want a refusal for a member taking the lane:\n%s", refused.code, refused.out)
	}
	// a refresh dropped the stopped tilde's record: with no --from its held warning could not carry, so nothing moves
	write(t, store, `{"v":1,"threads":[
		{"sessionId":"sid-main","role":"coordinator"},
		{"sessionId":"sid-codie","role":"codie","lane":"tilde-build","ticket":"FRM-1","coordinator":"tilde"}]}`)
	if refused := scriptX(t, env, "lane", "takeover", "tilde-build", "--to", "sid-main"); refused.code != 2 || !strings.Contains(refused.out, "--from") {
		t.Errorf("exit %d, want a usage refusal naming --from:\n%s", refused.code, refused.out)
	}
	if moved := scriptX(t, env, "lane", "takeover", "tilde-build", "--to", "sid-main", "--from", "sid-tilde"); moved.code != 0 || !strings.Contains(moved.out, `"from":"sid-tilde"`) {
		t.Errorf("exit %d, want the move with --from:\n%s", moved.code, moved.out)
	}
}

// a live tilde never takes main's name fallback away: clio with no record still seats by her name
func TestNameFallbackSeatsClioBesideALiveTilde(t *testing.T) {
	t.Parallel()
	threads := []thread{{SessionID: "sid-tilde", Role: "tilde"}, {SessionID: "sid-clio", Name: "🦉 clio"}}
	nameFallback(threads)
	if threads[1].Role != "coordinator" || !threads[1].Fallback {
		t.Errorf("clio %+v, want her name fallback seat beside tilde", threads[1])
	}
}
