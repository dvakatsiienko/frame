package main

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

// the list is read again after the last step: a github that goes quiet then takes nothing back, so the landing still says it worked
func TestLandedAnswersOkWhenItsListDoesNotReadAgain(t *testing.T) {
	t.Parallel()
	w := newLandedWorld(t)
	gitT(t, w.repo, "remote", "add", "origin", "https://github.com/o/r.git")
	gitT(t, w.repo, "config", "url."+w.repo+".insteadOf", "https://github.com/o/r.git")
	var reads atomic.Int32
	github := httptest.NewServer(http.HandlerFunc(func(out http.ResponseWriter, ask *http.Request) {
		if ask.URL.Path == repoPath+"/pulls/7" && reads.Add(1) == 1 {
			_, _ = out.Write([]byte(`{"merged":true,"body":"- ticket: FRM-1","head":{"ref":"gone","sha":"0"}}`))
			return
		}
		out.WriteHeader(http.StatusInternalServerError)
	}))
	t.Cleanup(github.Close)
	keys := keysFixture(t, map[string]string{
		"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder",
		"keychain:x-token-linear-codie:x":  farFuture + ":tok-codie",
		"keychain:x-token-linear-clio:x":   farFuture + ":tok-clio",
	})

	threads := filepath.Join(t.TempDir(), "threads.json")
	write(t, threads, "no json")

	got := runAs(t, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + github.URL, "X_LINEAR_URL=" + w.server.URL, "X_STATE=" + w.state, "X_FRAME_ROOT=" + w.repo, "X_THREADS=" + threads, stubPackageManager(t)},
		"lane", "landed", "FRM-1", "--repo", w.repo, "--pr", "7", "--apply")

	// what a step did not settle is still a chore: the line no review round named, the thread record that did not open
	for _, want := range []string{`"name":"review-rounds"`, `"name":"thread"`, "x lane landed FRM-1 --pr 7 --repo " + w.repo + `"`} {
		if !strings.Contains(got.stdout, want) {
			t.Errorf("the answer lacks %s", want)
		}
	}
	if got.code != 0 || !strings.Contains(got.stdout, "every step above ran, and the list did not read again: ") || specStays(w) || reads.Load() < 2 {
		t.Errorf("exit %d after %d reads, spec stays %v, want ok with the unread list as a chore:\n%s", got.code, reads.Load(), specStays(w), got.stdout)
	}
}
