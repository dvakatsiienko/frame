package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// a github that answers each api path from the map, records the auth it saw, and splits the issue
// comments over two pages so the Link header is followed
func fakeGithub(t *testing.T, pages map[string]string) (*httptest.Server, func() []string) {
	t.Helper()
	var mu sync.Mutex
	var auth []string
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		auth = append(auth, r.Header.Get("Authorization"))
		mu.Unlock()
		// a second «?» lands in the first filter's value, and github answers it with an empty list
		if strings.Contains(r.URL.RawQuery, "?") {
			http.Error(w, "two queries in "+r.URL.RawQuery, http.StatusBadRequest)
			return
		}
		key := r.URL.Path
		if r.URL.Query().Get("page") != "" {
			key += "?page=" + r.URL.Query().Get("page")
		} else if _, paged := pages[key+"?page=2"]; paged {
			w.Header().Set("Link", `<`+server.URL+r.URL.Path+`?per_page=100&page=2>; rel="next"`)
		}
		body, ok := pages[key]
		if !ok {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Date", githubNow)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	return server, func() []string { mu.Lock(); defer mu.Unlock(); return append([]string(nil), auth...) }
}

const repoPath = "/repos/o/r"

// github's clock in the fake, an hour off the fixtures' comments and the test machine's own clock
const githubNow = "Fri, 09 Oct 2026 14:00:00 GMT"

// the colour codes between words; the board styles each markdown run apart
var sgr = regexp.MustCompile("\x1b\\[[0-9;]*m")

func prPages() map[string]string {
	return map[string]string{
		repoPath + "/pulls/7": `{"title":"a pr","state":"open","merged":false,"mergeable_state":"dirty","head":{"sha":"` + headSha + `","ref":"codie/x"}}`,
		repoPath + "/commits/" + headSha + "/check-runs": `{"total_count":2,"check_runs":[
			{"name":"test","status":"completed","conclusion":"failure","html_url":"https://ci/1"},
			{"name":"review","status":"in_progress","conclusion":null,"html_url":"https://ci/2"}]}`,
		repoPath + "/commits/" + headSha + "/statuses": `[
			{"context":"Vercel","state":"success","target_url":"https://v/2"},
			{"context":"Vercel","state":"pending","target_url":"https://v/1"}]`,
		repoPath + "/issues/7/comments": `[
			{"user":{"login":"dvakatsiienko"},"created_at":"2026-10-09T10:00:00Z","body":"first","html_url":"https://c/1"},
			{"user":{"login":"x-reviewer-cc[bot]"},"created_at":"2026-10-09T09:00:00Z","updated_at":"2026-10-09T13:30:00Z","body":"verdict: clean","html_url":"https://c/5"},
			{"user":{"login":"vercel[bot]"},"created_at":"2026-10-09T10:05:00Z","body":"deployed","html_url":"https://c/2"}]`,
		repoPath + "/issues/7/comments?page=2": `[
			{"user":{"login":"claude[bot]"},"created_at":"2026-10-09T12:00:00Z","body":"later","html_url":"https://c/3"},
			{"user":{"login":"linear-code[bot]"},"created_at":"2026-10-09T12:01:00Z","body":"linked","html_url":"https://c/4"}]`,
		repoPath + "/pulls/7/reviews": `[
			{"user":{"login":"claude[bot]"},"submitted_at":"2026-10-09T11:00:00Z","state":"CHANGES_REQUESTED","body":"fix it","html_url":"https://r/1"},
			{"user":{"login":"claude[bot]"},"submitted_at":"2026-10-09T11:30:00Z","state":"COMMENTED","body":"","html_url":"https://r/2"},
			{"user":{"login":"dvakatsiienko"},"state":"PENDING","body":"draft","html_url":"https://r/3"}]`,
		repoPath + "/pulls/7/comments": `[
			{"user":{"login":"claude[bot]"},"created_at":"2026-10-09T11:30:00Z","body":"off by one","path":"x/go/gh.go","line":42,"html_url":"https://l/1"},
			{"user":{"login":"dvakatsiienko"},"created_at":"2026-10-09T13:00:00Z","body":"why?","path":"x/go/gh.go","line":null,"original_line":9,"html_url":"https://l/2"}]`,
	}
}

type prRun struct {
	code   int
	output string
	data   struct {
		Repo           string      `json:"repo"`
		MergeState     string      `json:"mergeState"`
		Head           string      `json:"head"`
		Read           string      `json:"read"`
		Checks         []prCheck   `json:"checks"`
		Comments       []prComment `json:"comments"`
		Reviews        []prComment `json:"reviews"`
		ReviewComments []prComment `json:"reviewComments"`
	}
}

func runGhPr(t *testing.T, pages map[string]string, env []string, argv ...string) (prRun, []string) {
	t.Helper()
	server, auth := fakeGithub(t, pages)
	keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})
	got := runAs(t, append([]string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL}, env...), append([]string{"gh", "pr"}, argv...)...)
	out := prRun{code: got.code, output: got.stdout + got.stderr}
	var envelope struct {
		Data json.RawMessage `json:"data"`
	}
	if json.Unmarshal([]byte(got.stdout), &envelope) == nil && envelope.Data != nil {
		_ = json.Unmarshal(envelope.Data, &out.data)
	}
	return out, auth()
}

func bodies(comments []prComment) string {
	var out []string
	for _, c := range comments {
		out = append(out, c.Body)
	}
	return strings.Join(out, ",")
}

func TestGhPrListsEachFeedNewestFirst(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r")

	feeds := bodies(got.data.Comments) + "|" + bodies(got.data.Reviews) + "|" + bodies(got.data.ReviewComments)
	if got.code != 0 || feeds != "verdict: clean,later,first|fix it|why?,off by one" {
		t.Fatalf("exit %d, feeds %q, want every page newest first, the wordless review dropped:\n%s", got.code, feeds, got.output)
	}
}

// FRM-572 exit 4 (o78): #161 sat conflicted two hours; a dirty pr says so in the read a lane's watch makes
func TestGhPrNamesADirtyMergeState(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r")

	if got.code != 0 || got.data.MergeState != "dirty" {
		t.Fatalf("exit %d, mergeState %q, want dirty:\n%s", got.code, got.data.MergeState, got.output)
	}
}

func TestGhPrNamesTheLineAReviewCommentSitsOn(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r")

	want := []prComment{{Where: "x/go/gh.go:9", Outdated: true}, {Where: "x/go/gh.go:42"}}
	if len(got.data.ReviewComments) != len(want) {
		t.Fatalf("exit %d, review comments %+v:\n%s", got.code, got.data.ReviewComments, got.output)
	}
	for i, w := range want {
		if c := got.data.ReviewComments[i]; c.Where != w.Where || c.Outdated != w.Outdated {
			t.Errorf("comment %q sits at %q outdated %v, want %q outdated %v", c.Body, c.Where, c.Outdated, w.Where, w.Outdated)
		}
	}
}

func TestGhPrReadsAsTheCoderApp(t *testing.T) {
	t.Parallel()
	_, auth := runGhPr(t, prPages(), nil, "7", "--repo", "o/r")

	if len(auth) == 0 {
		t.Fatal("no request reached github")
	}
	for _, a := range auth {
		if a != "Bearer ghs_coder" {
			t.Fatalf("a request went out as %q, want the codie app", a)
		}
	}
}

func TestGhPrTakesTheNextSinceFromGithubsClock(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r")

	if got.code != 0 || got.data.Read != "2026-10-09T14:00:00Z" {
		t.Fatalf("exit %d, read %q, want github's Date header", got.code, got.data.Read)
	}
}

func TestGhPrNamesEachCheckByItsLatestState(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r")

	want := []prCheck{{Name: "Vercel", State: "success", URL: "https://v/2"}, {Name: "review", State: "in_progress", URL: "https://ci/2"}, {Name: "test", State: "failure", URL: "https://ci/1"}}
	if len(got.data.Checks) != len(want) {
		t.Fatalf("checks %+v, want %+v", got.data.Checks, want)
	}
	for i := range want {
		if !reflect.DeepEqual(got.data.Checks[i], want[i]) {
			t.Errorf("check %d is %+v, want %+v", i, got.data.Checks[i], want[i])
		}
	}
}

func TestGhPrNeverPrintsTheDeployBots(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), []string{"CLAUDECODE="}, "7", "--repo", "o/r", "--board")

	if got.code != 0 {
		t.Fatalf("exit %d:\n%s", got.code, got.output)
	}
	for _, bot := range []string{"vercel[bot]", "linear-code[bot]", "deployed", "linked"} {
		if strings.Contains(got.output, bot) {
			t.Errorf("the board prints %q:\n%s", bot, got.output)
		}
	}
}

func TestGhPrSinceKeepsOnlyNewerComments(t *testing.T) {
	t.Parallel()
	for _, since := range []string{
		// the same second, in the zone of a caller east of it, then as a local stamp with no zone
		"2026-10-09T14:30:01+03:00",
		time.Date(2026, 10, 9, 11, 30, 1, 0, time.UTC).Local().Format(sinceLayout),
	} {
		got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r", "--since", since)

		all := bodies(got.data.Comments) + "|" + bodies(got.data.Reviews) + "|" + bodies(got.data.ReviewComments)
		if got.code != 0 || all != "verdict: clean,later||why?" {
			t.Errorf("--since %s: exit %d, kept %q, want only what came after 11:30:01", since, got.code, all)
		}
	}
}

// github stamps whole seconds: a comment posted after a read, in the read's own second, carries the
// cutoff's exact time, and the next poll must still print it
func TestGhPrSinceKeepsACommentFromTheCutoffsOwnSecond(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r", "--since", "2026-10-09T11:30:00Z")

	if b := bodies(got.data.ReviewComments); got.code != 0 || b != "why?,off by one" {
		t.Fatalf("exit %d, kept %q, want the 11:30:00 comment too", got.code, b)
	}
}

func TestGhPrSinceCountsAnEditedCommentByItsEdit(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "7", "--repo", "o/r", "--since", "2026-10-09T13:15:00Z")

	if b := bodies(got.data.Comments); got.code != 0 || b != "verdict: clean" {
		t.Fatalf("exit %d, kept %q, want the comment created at 09:00 and edited at 13:30", got.code, b)
	}
}

func TestGhPrPrintsJSONToAnAgentAndTheBoardOnAsk(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		argv  []string
		board bool
	}{
		{"an agent gets the envelope", nil, false},
		{"--board draws the human view", []string{"--board"}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, _ := runGhPr(t, prPages(), []string{"CLAUDECODE=1"}, append([]string{"7", "--repo", "o/r"}, c.argv...)...)

			isJSON := json.Valid([]byte(strings.TrimSpace(got.output)))
			if got.code != 0 || isJSON == c.board {
				t.Fatalf("exit %d, json %v, want board %v:\n%s", got.code, isJSON, c.board, got.output)
			}
			if c.board && !strings.Contains(sgr.ReplaceAllString(got.output, ""), "off by one") {
				t.Errorf("the board does not show the review comment:\n%s", got.output)
			}
		})
	}
}

func TestGhPrRefusesBadInputWithAUsageExit(t *testing.T) {
	t.Parallel()
	cases := map[string][]string{
		"a branch for the pr": {"codie/x", "--repo", "o/r"},
		"a hash-led number":   {"#7", "--repo", "o/r"},
		"a since in prose":    {"7", "--repo", "o/r", "--since", "an hour ago"},
		"a repo with no name": {"7", "--repo", "o"},
		"a path to no clone":  {"7", "--repo", "/nowhere"},
		"an unknown flag":     {"7", "--repo", "o/r", "--watch"},
	}
	for name, argv := range cases {
		t.Run(name, func(t *testing.T) {
			got, auth := runGhPr(t, prPages(), nil, argv...)

			if got.code != 2 || len(auth) != 0 {
				t.Fatalf("exit %d after %d requests, want 2 before any:\n%s", got.code, len(auth), got.output)
			}
		})
	}
}

// a read that got no answer is asked again, its query kept; a refusal stands, so the same call is never its way on
func TestAFailedReadOffersWhatCanAnswer(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		as, path string
		status   int
		said     string
		want     string
	}{
		{asCodie, "repos/o/r/pulls?state=open&head=o:b", 0, "", "x as codie -- gh api 'repos/o/r/pulls?state=open&head=o:b'"},
		{asCodie, "repos/o/r/pulls/7", http.StatusBadGateway, "", "x as codie -- gh api repos/o/r/pulls/7"},
		{asCodie, "repos/o/r/pulls/7", http.StatusNotFound, "", "gh api repos/o/r/pulls/7"},
		{asDima, "repos/o/r/pulls/7", http.StatusNotFound, "", "gh auth status"},
		{asCodie, "repos/o/r/pulls/7", http.StatusForbidden, "Resource not accessible by integration", "x as codie -- gh auth status"},
		{asCodie, "repos/o/r/pulls/7", http.StatusForbidden, "API rate limit exceeded for installation ID 1.", "x as codie -- gh api rate_limit"},
		{asDima, "repos/o/r/pulls/7", http.StatusForbidden, "You have exceeded a secondary Rate Limit.", "gh api rate_limit"},
		{asCodie, "repos/o/r/pulls/7", http.StatusTooManyRequests, "", "x as codie -- gh api rate_limit"},
	} {
		if got := ghAPINext(c.as, c.path, c.status, c.said); got != c.want {
			t.Errorf("%s, %d on %s: next %q, want %q", c.as, c.status, c.path, got, c.want)
		}
	}
}

// --repo takes a clone's path too, read off its origin; owner/name wins where a value reads as both
func TestGhPrReadsTheRepoOfAClonesPath(t *testing.T) {
	t.Parallel()
	dir := repo(t)
	gitT(t, dir, "remote", "add", "origin", "https://github.com/o/r.git")
	if err := os.MkdirAll(filepath.Join(dir, "a/b"), 0o755); err != nil {
		t.Fatal(err)
	}
	server, _ := fakeGithub(t, prPages())
	keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})
	for value, isOR := range map[string]bool{dir: true, "./a": true, "a/b": false} {
		got := xIn(t, dir, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL}, "gh", "pr", "7", "--repo", value)

		if (got.code == 0 && got.data["repo"] == "o/r") != isOR {
			t.Errorf("--repo %s: exit %d, want o/r read: %v\n%s", value, got.code, isOR, got.stdout)
		}
	}
}

func TestGhPrReadsTheRepoFromTheOriginRemote(t *testing.T) {
	t.Parallel()
	cases := []struct{ remote, insteadOf string }{
		{"git@github.com:o/r.git", ""},
		{"https://github.com/o/r", ""},
		{"gh:o/r", "https://github.com/"},
		{"https://github.com/o/r.git", "/srv/mirror/o/r.git"},
	}
	for _, c := range cases {
		t.Run(c.remote+" via "+c.insteadOf, func(t *testing.T) {
			dir := repo(t)
			gitT(t, dir, "remote", "add", "origin", c.remote)
			if c.insteadOf == "https://github.com/" {
				gitT(t, dir, "config", "url.https://github.com/.insteadOf", "gh:")
			} else if c.insteadOf != "" {
				gitT(t, dir, "config", "url."+c.insteadOf+".insteadOf", c.remote)
			}
			server, _ := fakeGithub(t, prPages())
			keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})

			got := xIn(t, dir, []string{"X_KEYS=" + keys, "X_GITHUB_URL=" + server.URL}, "gh", "pr", "7")

			if got.code != 0 || got.data["repo"] != "o/r" {
				t.Fatalf("exit %d, repo %v:\n%s", got.code, got.data["repo"], got.stdout)
			}
		})
	}
}

// x-mod-guard's merge lines ask this verb for a dir's repo, so its own remote parse goes
func TestGhRepoSlugReadsTheOriginThroughInsteadOf(t *testing.T) {
	t.Parallel()
	cases := []struct{ name, remote, insteadOf, want string }{
		{name: "ssh", remote: "git@github.com:o/r.git", want: "o/r"},
		{name: "an insteadOf alias", remote: "gh:o/r", insteadOf: "https://github.com/", want: "o/r"},
		{name: "not github", remote: "https://gitlab.com/o/r.git"},
		{name: "no origin"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			dir := repo(t)
			if c.remote != "" {
				gitT(t, dir, "remote", "add", "origin", c.remote)
			}
			if c.insteadOf != "" {
				gitT(t, dir, "config", "url."+c.insteadOf+".insteadOf", "gh:")
			}

			got := xIn(t, t.TempDir(), nil, "gh", "repo-slug", dir)

			if c.want == "" {
				if got.code != 1 || !strings.Contains(got.stdout, "no github origin") {
					t.Fatalf("exit %d, want 1 naming no github origin:\n%s", got.code, got.stdout)
				}
				return
			}
			if got.code != 0 || got.data["repo"] != c.want {
				t.Fatalf("exit %d, repo %v, want %s:\n%s", got.code, got.data["repo"], c.want, got.stdout)
			}
		})
	}
}

func TestGhRepoSlugRefusesADirThatIsNotThere(t *testing.T) {
	t.Parallel()
	if got := xIn(t, t.TempDir(), nil, "gh", "repo-slug", "/no/such/dir"); got.code != 2 {
		t.Fatalf("exit %d, want 2:\n%s", got.code, got.stdout)
	}
}

func TestGhPrNamesAMissingPr(t *testing.T) {
	t.Parallel()
	got, _ := runGhPr(t, prPages(), nil, "8", "--repo", "o/r")

	if got.code != 1 || !strings.Contains(got.output, "404") {
		t.Fatalf("exit %d, want 1 naming the 404:\n%s", got.code, got.output)
	}
}
