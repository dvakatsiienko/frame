package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
)

// a pr's review threads as github's graphql answers them: two open line threads, one resolved, one open on a whole file
const reviewThreads = `{"data":{"repository":{"pullRequest":{"reviewThreads":{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[
	{"id":"PRRT_open1","isResolved":false,"subjectType":"LINE","path":"x/go/gh.go","line":42,"originalLine":40,"comments":{"nodes":[{"body":"off by one in the page loop, the last page is read twice","author":{"login":"claude"}}]}},
	{"id":"PRRT_done","isResolved":true,"subjectType":"LINE","path":"x/go/gh.go","line":7,"originalLine":7,"comments":{"nodes":[{"body":"settled","author":{"login":"claude"}}]}},
	{"id":"PRRT_open2","isResolved":false,"subjectType":"LINE","path":"x/FTR.md","line":null,"originalLine":12,"comments":{"nodes":[{"body":"why?","author":{"login":"dvakatsiienko"}}]}},
	{"id":"PRRT_file","isResolved":false,"subjectType":"FILE","path":"x/AGENTS.md","line":null,"originalLine":null,"comments":{"nodes":[{"body":"the whole file reads stale","author":{"login":"claude"}}]}}]}}}}}`

// a github graphql endpoint that answers the threads query and records each reply mutation's variables;
// a pending review is the one thing a reply must never open, so the fake counts any review mutation apart
type reviewGithub struct {
	mu      sync.Mutex
	replies []map[string]any
	reviews int
	// what the close answers, and the threads it was asked for
	onClose string
	closed  []string
}

func fakeReviewGithub(t *testing.T) (*httptest.Server, *reviewGithub) {
	t.Helper()
	g := &reviewGithub{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Query     string         `json:"query"`
			Variables map[string]any `json:"variables"`
		}
		raw, _ := io.ReadAll(r.Body)
		if r.Method != http.MethodPost || r.URL.Path != "/graphql" || json.Unmarshal(raw, &req) != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		g.mu.Lock()
		defer g.mu.Unlock()
		switch {
		case strings.Contains(req.Query, "addPullRequestReview(") || strings.Contains(req.Query, "addPullRequestReviewComment"):
			g.reviews++
			_, _ = w.Write([]byte(`{"data":{}}`))
		case strings.Contains(req.Query, "addPullRequestReviewThreadReply"):
			if req.Variables["thread"] == "PRRT_refused" {
				_, _ = w.Write([]byte(`{"data":null,"errors":[{"message":"no"}]}`))
				return
			}
			g.replies = append(g.replies, req.Variables)
			_, _ = w.Write([]byte(`{"data":{"addPullRequestReviewThreadReply":{"comment":{"url":"https://github.com/o/r/pull/7#discussion_r9"}}}}`))
		case strings.Contains(req.Query, "resolveReviewThread"):
			g.closed = append(g.closed, fmt.Sprint(req.Variables["id"], " after ", len(g.replies)))
			_, _ = w.Write([]byte(g.onClose))
		case strings.Contains(req.Query, "reviewThreads"):
			_, _ = w.Write([]byte(reviewThreads))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	return server, g
}

func runReview(t *testing.T, server *httptest.Server, argv ...string) asRun {
	t.Helper()
	keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})
	return runAs(t, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL}, argv...)
}

// exit line 6: only the open threads print, each with its id, file, line and first words
func TestGhReviewCommentsListPrintsOnlyTheOpenThreads(t *testing.T) {
	t.Parallel()
	server, _ := fakeReviewGithub(t)

	got := runReview(t, server, "gh", "pr-review-comments-list", "7", "--repo", "o/r")

	var envelope struct {
		Data struct {
			Threads []reviewThread `json:"threads"`
		} `json:"data"`
	}
	_ = json.Unmarshal([]byte(got.stdout), &envelope)
	threads := envelope.Data.Threads
	if got.code != 0 || len(threads) != 3 {
		t.Fatalf("exit %d, %d threads, want the three open ones:\n%s%s", got.code, len(threads), got.stdout, got.stderr)
	}
	want := []reviewThread{
		{ID: "PRRT_open1", File: "x/go/gh.go", Line: 42, Words: "off by one in the page loop, the last page is read twice", Author: "claude"},
		{ID: "PRRT_open2", File: "x/FTR.md", Line: 12, Words: "why?", Author: "dvakatsiienko", Outdated: true},
		{ID: "PRRT_file", File: "x/AGENTS.md", Words: "the whole file reads stale", Author: "claude"},
	}
	for i, w := range want {
		if threads[i] != w {
			t.Errorf("thread %d: %+v, want %+v", i, threads[i], w)
		}
	}
}

// exit line 7: the reply posts under the thread by its id, the body byte for byte, and opens no pending review
func TestGhReviewCommentsReplyPostsUnderTheThread(t *testing.T) {
	t.Parallel()
	server, g := fakeReviewGithub(t)
	body := t.TempDir() + "/reply.md"
	if err := os.WriteFile(body, []byte("fixed in `abc1234`: the loop stops at the last page\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	got := runReview(t, server, "gh", "pr-review-comments-reply", "PRRT_open1", "--body-file", body)

	g.mu.Lock()
	defer g.mu.Unlock()
	if got.code != 0 || len(g.replies) != 1 || g.reviews != 0 {
		t.Fatalf("exit %d, %d replies, %d review mutations, want one reply and no review:\n%s%s", got.code, len(g.replies), g.reviews, got.stdout, got.stderr)
	}
	if g.replies[0]["thread"] != "PRRT_open1" || g.replies[0]["body"] != "fixed in `abc1234`: the loop stops at the last page\n" {
		t.Fatalf("reply variables %v, want the thread id and the body byte for byte", g.replies[0])
	}
	if !strings.Contains(got.stdout, "discussion_r9") {
		t.Fatalf("want the reply's url in the envelope:\n%s", got.stdout)
	}
}

// a reply whose answer was lost may stand: its next looks at the thread, and never posts the words again
func TestGhReviewCommentsReplyLooksBeforeASecondTry(t *testing.T) {
	t.Parallel()
	body := t.TempDir() + "/reply.md"
	write(t, body, "fixed\n")
	for _, c := range []struct {
		name, answer string
		status       int
		isLost       bool
	}{
		{"github answers 502 after the post", "bad gateway", http.StatusBadGateway, true},
		{"the answer is cut short", `{"data":`, http.StatusOK, true},
		{"github names an error", `{"data":null,"errors":[{"message":"Could not resolve to a node"}]}`, http.StatusOK, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(c.status)
				_, _ = w.Write([]byte(c.answer))
			}))
			t.Cleanup(server.Close)

			got := runReview(t, server, "gh", "pr-review-comments-reply", "PRRT_open1", "--body-file", body)

			var envelope struct{ Error, Next string }
			_ = json.Unmarshal([]byte(got.stdout), &envelope)
			if got.code != 1 || !strings.Contains(envelope.Next, "comments(last:3)") || !strings.HasSuffix(envelope.Next, " -f id=PRRT_open1") || strings.Contains(envelope.Next, "mutation") {
				t.Errorf("exit %d, next %q, want a look at the thread's last comments", got.code, envelope.Next)
			}
			if strings.Contains(envelope.Error, "may have landed") != c.isLost {
				t.Errorf("said %q, want the lost answer named: %v", envelope.Error, c.isLost)
			}
		})
	}
}

func TestGhReviewCommentsRefusesBadInputBeforeAnyCall(t *testing.T) {
	t.Parallel()
	for name, argv := range map[string][]string{
		"a list with a branch for the pr":  {"gh", "pr-review-comments-list", "codie/x", "--repo", "o/r"},
		"a reply to a comment's number":    {"gh", "pr-review-comments-reply", "12345", "--body-file", "/dev/null"},
		"a reply with no body file":        {"gh", "pr-review-comments-reply", "PRRT_open1"},
		"a reply whose body file is empty": {"gh", "pr-review-comments-reply", "PRRT_open1", "--body-file", "/dev/null"},
	} {
		t.Run(name, func(t *testing.T) {
			server, g := fakeReviewGithub(t)

			got := runReview(t, server, argv...)

			g.mu.Lock()
			defer g.mu.Unlock()
			if got.code != 2 || len(g.replies) != 0 {
				t.Fatalf("exit %d, %d replies, want a usage exit and nothing posted:\n%s%s", got.code, len(g.replies), got.stdout, got.stderr)
			}
		})
	}
}

func TestGhReviewCommentsReplyClosesTheThreadAfterItsReply(t *testing.T) {
	t.Parallel()
	body := t.TempDir() + "/reply.md"
	write(t, body, "fixed\n")
	for _, c := range []struct {
		name, onClose, thread string
		code, closes          int
		why                   string
	}{
		{"closed", `{"data":{"resolveReviewThread":{"thread":{"isResolved":true}}}}`, "PRRT_open1", 0, 1, ""},
		{"github refuses the close", `{"data":null,"errors":[{"message":"Resource not accessible"}]}`, "PRRT_open1", 1, 1, "Resource not accessible"},
		{"it stays open", `{"data":{"resolveReviewThread":{"thread":{"isResolved":false}}}}`, "PRRT_open1", 1, 1, "github left it open"},
		{"the reply itself fails", "", "PRRT_refused", 1, 0, ""},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			server, g := fakeReviewGithub(t)
			g.onClose = c.onClose

			got := runReview(t, server, "gh", "pr-review-comments-reply", c.thread, "--body-file", body, "--close")

			g.mu.Lock()
			defer g.mu.Unlock()
			var envelope struct{ Error, Next string }
			_ = json.Unmarshal([]byte(got.stdout), &envelope)
			if got.code != c.code || len(g.closed) != c.closes || c.closes == 1 && g.closed[0] != "PRRT_open1 after 1" {
				t.Fatalf("exit %d, closes %q, want %d and %d\n%s", got.code, g.closed, c.code, c.closes, got.stdout)
			}
			if c.code == 1 && c.closes == 1 && (!strings.Contains(envelope.Error, "the reply is posted, https://github.com/o/r/pull/7#discussion_r9") || !strings.Contains(envelope.Error, c.why) || envelope.Next != closeThreadLine("PRRT_open1")) {
				t.Errorf("says %q, next %q: want the reply and %q named and a next that only closes", envelope.Error, envelope.Next, c.why)
			}
		})
	}
}
