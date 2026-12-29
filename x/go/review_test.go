package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const headSha, oldSha = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

// a fake gh answering from files beside it: pr.json, runs.jsonl (absent → 404), body; every call
// lands in calls.log behind the token it ran with. FAKE_GH_ADD_FAIL refuses a label add, FAKE_GH_COMPARE is github's compare status,
// FAKE_GH_JOB the reviewer job's conclusion, success when unset; FAKE_GH_JOBS_BODY replaces that answer, and «fail» makes it a 5xx
func fakeGh(t *testing.T, runs []string) (env []string, dir string) {
	t.Helper()
	dir = t.TempDir()
	write(t, filepath.Join(dir, "pr.json"), `{"title":"a pr","headRefName":"codie/x","headRefOid":"`+headSha+`","labels":[{"name":"🤖 review:requested"}]}`)
	if runs != nil {
		write(t, filepath.Join(dir, "runs.jsonl"), strings.Join(runs, "\n")+"\n")
	}
	write(t, filepath.Join(dir, "bin/gh"), `#!/bin/sh
d='`+dir+`'
printf '%s %s\n' "$GH_TOKEN" "$*" >> "$d/calls.log"
case "$1" in
api) case "$*" in
	*compare/*) echo "$FAKE_GH_COMPARE"; exit 0 ;;
	*/pulls/*/reviews*|*/pulls/*/comments*|*/issues/*/comments*) [ -f "$d/feeds-fail" ] && { echo 'HTTP 502' >&2; exit 1; }
		case "$*" in */reviews*) f=reviews ;; */pulls/*) f=inline ;; *) f=sticky ;; esac
		cat "$d/$f.jsonl" 2>/dev/null; exit 0 ;;
	*/jobs*) if [ "$FAKE_GH_JOBS_BODY" = fail ]; then echo 'HTTP 502' >&2; exit 1; fi
		if [ -n "$FAKE_GH_JOBS_BODY" ]; then echo "$FAKE_GH_JOBS_BODY"; exit 0; fi
		echo "{\"jobs\":[{\"name\":\"review-round / reviewer\",\"conclusion\":\"${FAKE_GH_JOB:-success}\"}]}"; exit 0 ;;
	esac
	[ -f "$d/runs.jsonl" ] && exec cat "$d/runs.jsonl"; echo 'gh: Not Found (HTTP 404)' >&2; exit 1 ;;
pr) case "$2 $*" in
	view*'--json body'*) cat "$d/body"; if [ -n "$FAKE_GH_MANGLE" ]; then echo mangled; fi ;;
	view*) cat "$d/pr.json" ;;
	edit*--add-label*) if [ -n "$FAKE_GH_ADD_FAIL" ]; then echo 'HTTP 502' >&2; exit 1; fi ;;
	edit*--remove-label*) if [ -n "$FAKE_GH_REMOVE_FAIL" ]; then echo 'HTTP 502' >&2; exit 1; fi ;;
	edit*--body-file*) if [ -n "$FAKE_GH_BODY_FAIL" ]; then echo 'HTTP 502' >&2; exit 1; fi; for a; do last=$a; done; cp "$last" "$d/body" ;;
	esac ;;
esac
`)
	feed(t, dir, "sticky", reviewerPost("2026-12-01T10:00:00Z", "### Review\n\n0 findings: nothing to fix."))
	keys := keysFixture(t, map[string]string{"keychain:x-token-gh-x-codie-cc:x": farFuture + ":ghs_coder"})
	return []string{"PATH=" + filepath.Join(dir, "bin") + ":" + os.Getenv("PATH"), "X_KEYS=" + keys}, dir
}

// one feed of the pr's reviewer posts (sticky, inline, reviews), the fake gh's answer for it
func feed(t *testing.T, dir, name string, lines ...string) {
	t.Helper()
	write(t, filepath.Join(dir, name+".jsonl"), strings.Join(lines, "\n")+"\n")
}

func reviewerPost(at, body string) string { return postBy(reviewerLogin, at, body) }

func postBy(login, at, body string) string {
	text, _ := json.Marshal(body)
	return fmt.Sprintf(`{"user":{"login":%q},"updated_at":%q,"submitted_at":%q,"body":%s}`, login, at, at, text)
}

func runCreated(number int, sha, at string) string {
	return fmt.Sprintf(`{"id":%d,"run_number":%d,"head_branch":"codie/x","head_sha":%q,"created_at":%q,"status":"completed","conclusion":"success"}`, number, number, sha, at)
}

func runOf(number int, sha, status, conclusion string) string {
	return fmt.Sprintf(`{"id":%d,"run_number":%d,"head_branch":"codie/x","head_sha":%q,"status":%q,"conclusion":%q}`, number, number, sha, status, conclusion)
}

func calls(t *testing.T, dir string) string {
	body, _ := os.ReadFile(filepath.Join(dir, "calls.log"))
	return string(body)
}

func TestReviewRequestsTheFirstRoundUnderTheCap(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{`{"run_number":2,"head_branch":"other","head_sha":"` + headSha + `","status":"completed","conclusion":"success"}`})

	got := xIn(t, t.TempDir(), env, "lane", "review", "--apply", "7")

	log := calls(t, dir)
	removed := strings.Index(log, "ghs_coder pr edit 7 --remove-label 🤖 review:requested")
	added := strings.Index(log, "ghs_coder pr edit 7 --add-label 🤖 review:requested")
	if got.code != 0 || removed < 0 || added < removed {
		t.Fatalf("exit %d, want the label removed then added as the codie app:\n%s%s", got.code, log, got.stdout)
	}
	if got.data["judged"] != "" || got.data["review"] != "requested" {
		t.Errorf("the envelope does not show a first request: %s", got.stdout)
	}
}

func TestReviewBareLookAtAStaleVerdictWritesNothing(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{runOf(1, oldSha, "completed", "success")})

	got := xIn(t, t.TempDir(), append(env, "FAKE_GH_JOB=skipped"), "lane", "review", "7")

	var envelope struct{ Status, Next string }
	_ = json.Unmarshal([]byte(got.stdout), &envelope)
	if got.code != 4 || envelope.Status != "confirm" || envelope.Next != "x lane review --apply 7" || strings.Contains(calls(t, dir), "pr edit") {
		t.Fatalf("exit %d, want a confirm naming --apply and no label write:\n%s%s", got.code, calls(t, dir), got.stdout)
	}
}

// a round on a shut pr judges nothing anyone merges, so the look says so and offers no --apply
func TestReviewRefusesAPrThatIsShut(t *testing.T) {
	t.Parallel()
	for state, code := range map[string]int{"MERGED": 1, "CLOSED": 1, "OPEN": 4} {
		t.Run(state, func(t *testing.T) {
			t.Parallel()
			env, dir := fakeGh(t, []string{runOf(1, oldSha, "completed", "success")})
			env = append(env, "FAKE_GH_JOB=skipped")
			write(t, filepath.Join(dir, "pr.json"), `{"title":"a pr","state":"`+state+`","headRefName":"codie/x","headRefOid":"`+headSha+`","labels":[]}`)

			got := xIn(t, t.TempDir(), env, "lane", "review", "7")

			if got.code != code || strings.Contains(got.stdout, "#7 is "+strings.ToLower(state)) != (code == 1) || strings.Contains(got.next, "--apply") != (code == 4) {
				t.Errorf("exit %d, next %q, want %d:\n%s", got.code, got.next, code, got.stdout)
			}
		})
	}
}

func TestReviewCountsNoRoundAnOlderPrRanOnTheReusedBranch(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{runCreated(1, oldSha, "2026-11-30T10:00:00Z")})
	write(t, filepath.Join(dir, "pr.json"), `{"title":"a pr","createdAt":"2026-12-01T09:00:00Z","headRefName":"codie/x","headRefOid":"`+headSha+`","labels":[]}`)

	got := xIn(t, t.TempDir(), env, "lane", "review", "--apply", "7")

	if got.code != 0 || got.data["rounds"] != float64(0) || got.data["judged"] != "" || got.data["review"] != "requested" {
		t.Fatalf("exit %d, want no round counted and a first request: %s", got.code, got.stdout)
	}
}

func TestReviewLeavesTheLabelAloneWhenNothingIsStale(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name   string
		runs   []string
		review string
	}{
		{"the verdict judged the head", []string{runOf(1, headSha, "completed", "success")}, "current"},
		{"a round is running on the head", []string{runOf(1, headSha, "in_progress", "")}, "running"},
		{"a round is running on an older commit", []string{runOf(1, oldSha, "queued", "")}, "running"},
		{"the repo has no review lane", nil, "no lane"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			env, dir := fakeGh(t, c.runs)

			got := xIn(t, t.TempDir(), env, "lane", "review", "7")

			if got.code != 0 || got.data["review"] != c.review || strings.Contains(calls(t, dir), "pr edit") {
				t.Fatalf("exit %d, review %v, calls:\n%s", got.code, got.data["review"], calls(t, dir))
			}
		})
	}
}

func TestReviewCountsNoRoundForAGreenRunWithASkippedJob(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{runOf(1, headSha, "completed", "success")})

	got := xIn(t, t.TempDir(), append(env, "FAKE_GH_JOB=skipped"), "lane", "review", "--apply", "7")

	if got.code != 0 || got.data["review"] != "requested" || !strings.Contains(calls(t, dir), "--add-label") {
		t.Fatalf("exit %d, review %v, want a round requested:\n%s%s", got.code, got.data["review"], calls(t, dir), got.stdout)
	}
}

// frame #197: a green run whose reviewer stopped at «review diff» left only the action's progress comment
func TestReviewCountsARoundOnlyWhenTheReviewerPosted(t *testing.T) {
	t.Parallel()
	const started = "2026-12-02T10:00:00Z"
	const after, before = "2026-12-02T10:01:00Z", "2026-12-01T10:00:00Z"
	const progress = "**Claude finished** in 41s\n\n- [x] read REVIEW.md\n- [ ] review diff\n- [ ] post inline threads + summary"
	cases := []struct {
		name                   string
		sticky, inline, review []string
		want                   string
	}{
		{"only a progress comment with a box left open", []string{reviewerPost(after, progress)}, nil, nil, "requested"},
		{"the progress comment beside an inline thread", []string{reviewerPost(after, progress)}, []string{reviewerPost(after, "a thread")}, nil, "current"},
		{"a submitted review", nil, nil, []string{reviewerPost(after, "verdict")}, "current"},
		{"a summary with no box open", []string{reviewerPost(after, "### Review\n\n0 findings")}, nil, nil, "current"},
		{"a summary from before the run started", []string{reviewerPost(before, "### Review\n\n0 findings")}, nil, nil, "requested"},
		{"a summary by another login", []string{postBy("x-codie-cc[bot]", after, "### Review\n\n0 findings")}, nil, nil, "requested"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			env, dir := fakeGh(t, []string{runCreated(1, headSha, started)})
			feed(t, dir, "sticky", c.sticky...)
			feed(t, dir, "inline", c.inline...)
			feed(t, dir, "reviews", c.review...)

			got := xIn(t, t.TempDir(), env, "lane", "review", "--apply", "7")

			if got.code != 0 || got.data["review"] != c.want {
				t.Fatalf("exit %d, review %v, want %s\n%s", got.code, got.data["review"], c.want, got.stdout)
			}
		})
	}
}

func TestReviewRefusesWhenTheReviewersPostsCannotBeRead(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{runOf(1, headSha, "completed", "success")})
	write(t, filepath.Join(dir, "feeds-fail"), "")

	got := xIn(t, t.TempDir(), env, "lane", "review", "7")

	if got.code != 1 || got.data["review"] != nil || strings.Contains(calls(t, dir), "pr edit") {
		t.Fatalf("exit %d, review %v, want a refusal and no label:\n%s%s", got.code, got.data["review"], calls(t, dir), got.stdout)
	}
}

func TestReviewRefusesWhenARunsJobsCannotBeRead(t *testing.T) {
	t.Parallel()
	for _, body := range []string{"fail", "not json"} {
		t.Run(body, func(t *testing.T) {
			t.Parallel()
			env, dir := fakeGh(t, []string{runOf(1, headSha, "completed", "success")})

			got := xIn(t, t.TempDir(), append(env, "FAKE_GH_JOBS_BODY="+body), "lane", "review", "7")

			if got.code != 1 || got.data["review"] != nil || strings.Contains(calls(t, dir), "pr edit") {
				t.Fatalf("exit %d, review %v, want a refusal and no label:\n%s%s", got.code, got.data["review"], calls(t, dir), got.stdout)
			}
		})
	}
}

func TestReviewAtTheCapAcceptsARoundOnAnAncestorOfTheHead(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{runOf(1, oldSha, "completed", "success")})

	got := xIn(t, t.TempDir(), append(env, "FAKE_GH_COMPARE=ahead"), "lane", "review", "7")

	if got.code != 0 || got.data["review"] != "on history" || strings.Contains(calls(t, dir), "pr edit") {
		t.Fatalf("exit %d, review %v, calls:\n%s", got.code, got.data["review"], calls(t, dir))
	}
}

func TestReviewAtTheCapFollowsMergeAutoAcrossARebase(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name    string
		newCode bool
		code    int
	}{
		{"the same code keeps its round", false, 0},
		{"a code change does not", true, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			w := newMergeWorld(t, "script/foo.ts")
			judged := w.head
			if c.newCode {
				w.rebaseWithANewCommit(t)
			} else {
				w.mainMoves(t, "one.txt")
				w.moveHead(t)
			}
			env, dir := fakeGh(t, []string{runOf(1, judged, "completed", "success")})
			write(t, filepath.Join(dir, "pr.json"), `{"title":"a pr","headRefName":"codie/x","headRefOid":"`+w.head+`","baseRefName":"main","labels":[]}`)

			got := xIn(t, w.clone, append(env, "FAKE_GH_COMPARE=diverged"), "lane", "review", "7")

			if got.code != c.code || strings.Contains(calls(t, dir), "pr edit") {
				t.Fatalf("exit %d, want %d, calls:\n%s%s", got.code, c.code, calls(t, dir), got.stdout)
			}
		})
	}
}

func TestReviewNamesTheRemovedLabelWhenTheAddFails(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{`{"run_number":2,"head_branch":"other","head_sha":"` + headSha + `","status":"completed","conclusion":"success"}`})

	got := xIn(t, t.TempDir(), append(env, "FAKE_GH_ADD_FAIL=1"), "lane", "review", "--apply", "7")

	if got.code != 1 || !strings.Contains(calls(t, dir), "--remove-label") {
		t.Fatalf("exit %d, calls:\n%s", got.code, calls(t, dir))
	}
	if !strings.Contains(got.stdout, "the label came off #7 and did not go back on") || got.next != "gh pr view 7 --json labels" {
		t.Errorf("the failure does not name the removed label: %s", got.stdout)
	}
}

// gh tells a lost answer from a refusal in words alone, so each failed write looks at what stands first
func TestALostWriteThroughGhLooksFirst(t *testing.T) {
	t.Parallel()
	body := filepath.Join(t.TempDir(), "body.md")
	write(t, body, "what changed\n")
	for _, c := range []struct {
		fails, next string
		args        []string
	}{
		{"FAKE_GH_REMOVE_FAIL=1", "gh pr view 7 --json labels", []string{"lane", "review", "--apply", "7"}},
		{"FAKE_GH_BODY_FAIL=1", "gh pr view 7 --json body", []string{"lane", "pr-body", "7", body, "--apply"}},
	} {
		env, _ := fakeGh(t, []string{`{"run_number":2,"head_branch":"other","head_sha":"` + headSha + `","status":"completed","conclusion":"success"}`})

		got := xIn(t, t.TempDir(), append(env, c.fails), c.args...)

		if got.code != 1 || got.next != c.next || !strings.Contains(got.stdout, "it may have landed") {
			t.Errorf("%s: exit %d, next %q, want %q\n%s", c.fails, got.code, got.next, c.next, got.stdout)
		}
	}
}

// a token that never came sent no write, so the way on is the token's own
func TestAWriteWithNoTokenClaimsNoLanding(t *testing.T) {
	// serial: the write reads its keys from the env
	t.Setenv("X_TEST", "1")
	t.Setenv("X_KEYS", keysFixture(t, map[string]string{}))

	fail, ok := errors.AsType[*Fail](ghCodieWrite("a look", "pr", "edit", "7"))

	if !ok || fail.Next == "a look" || strings.Contains(fail.Msg, "may have landed") {
		t.Errorf("got %+v, want the token's own failure", fail)
	}
}

func TestReviewAtTheCapNamesDimasLabelAndRequestsNothing(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, []string{runOf(1, oldSha, "completed", "success"), runOf(2, oldSha, "completed", "failure")})

	got := xIn(t, t.TempDir(), append(env, "FAKE_GH_COMPARE=diverged"), "lane", "review", "7")

	if got.code != 1 || strings.Contains(calls(t, dir), "pr edit") {
		t.Fatalf("exit %d, calls:\n%s", got.code, calls(t, dir))
	}
	// the error alone: the envelope also prints the tree's path, and a tree's name can hold any word
	if e := envelopeOf(got).Error; !strings.Contains(e, "dima applies the label") || strings.Contains(e, "approve") {
		t.Errorf("the refusal does not name dima's label alone: %s", e)
	}
}

func TestPrBodyRefusesACallWithoutANumber(t *testing.T) {
	t.Parallel()
	env, dir := fakeGh(t, nil)
	body := filepath.Join(t.TempDir(), "body.md")
	write(t, body, "the body\n")
	cases := map[string][]string{
		"the file alone":         {body},
		"the file before the pr": {body, "7", "--apply"},
		"a branch for the pr":    {"codie/x", body, "--apply"},
	}
	for name, argv := range cases {
		t.Run(name, func(t *testing.T) {
			got := xIn(t, t.TempDir(), env, append([]string{"lane", "pr-body"}, argv...)...)

			if got.code != 2 || calls(t, dir) != "" {
				t.Fatalf("exit %d, calls:\n%s", got.code, calls(t, dir))
			}
		})
	}
}

func TestPrBodyWritesTheFileAndReadsItBack(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name   string
		mangle string
		code   int
	}{
		{"the read-back matches", "", 0},
		{"the read-back differs", "1", 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			env, dir := fakeGh(t, nil)
			body := filepath.Join(t.TempDir(), "body.md")
			write(t, body, "- ticket: FRM-1\n\nwhat changed\n")

			got := xIn(t, t.TempDir(), append(env, "FAKE_GH_MANGLE="+c.mangle), "lane", "pr-body", "7", body, "--apply")

			if got.code != c.code || read(t, filepath.Join(dir, "body")) != read(t, body) {
				t.Fatalf("exit %d, want %d:\n%s%s", got.code, c.code, calls(t, dir), got.stdout)
			}
			if !strings.Contains(calls(t, dir), "ghs_coder pr edit 7 --body-file "+body) {
				t.Errorf("the body was not written to #7 as the codie app:\n%s", calls(t, dir))
			}
		})
	}
}

// a fixture repo whose origin/main holds x's registry, one commit for FRM-9 and one for FRM-90
func preflightRepo(t *testing.T) string {
	dir := repo(t)
	write(t, filepath.Join(dir, "x/go/registry.json"), `{"verbs":[{"name":"lane unlock"}]}`)
	write(t, filepath.Join(dir, "docs/shipped.md"), "done\n")
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "ship it", "-m", "- ticket: FRM-9")
	write(t, filepath.Join(dir, "other.md"), "not this one\n")
	gitT(t, dir, "add", ".")
	gitT(t, dir, "commit", "-q", "-m", "a neighbour", "-m", "- ticket: FRM-90")
	gitT(t, dir, "update-ref", "refs/remotes/origin/main", "HEAD")
	return dir
}

// a ticket already sent to its lane, so its own exit lines are what is read and no spec is asked for
func runPreflight(t *testing.T, body string, id string) (map[string]any, asRun) {
	t.Helper()
	raw, _ := json.Marshal(body + "\n🚀 dispatched 2026-11-24 — l, codie s1\n")
	server := newFakeLinear(t, func(gqlCall) string {
		return `{"data":{"issue":{"id":"uuid-9","description":` + string(raw) + `,"updatedAt":"2026-10-09T00:00:00.000Z"}}}`
	})
	return runLinear(t, server, nil, "brief", "preflight", id, "--repo", preflightRepo(t))
}

func TestPreflightPassesACleanTicket(t *testing.T) {
	t.Parallel()
	body := "## want\n\nthe «redesign» word quoted is a name, not a plan\n\n## exit\n\n1. `x lane brand-new <pr>` (new) prints ok\n2. post-merge: dima reads the board\n"

	_, got := runPreflight(t, body, "FRM-1")

	if got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
}

func TestTwoOwnersNeedsAClioHalfAndAnother(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name, group string
		two         bool
	}{
		{"clio's step beside codie's skill", "6. `x:crew-codie`'s final step and clio's pre-merge step name `x lane review`", true},
		{"a clio path beside codie's path", "1. `_clio/docs/a.md` and `x/go/a.go` agree", true},
		{"a quoted clio word", "2. `x lane commit` refuses «clio pushes»", false},
		{"clio's half alone", "3. `_clio/docs/a.md` holds the recipe", false},
		{"no clio at all", "4. `x lane commit` prints the sha", false},
		{"clio beside her own skill", "5. clio confirms `clio:evergreen` seeded the turn", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := twoOwners(c.group); got != c.two {
				t.Errorf("twoOwners = %v", got)
			}
		})
	}
}

// the push rule reads the real skill through the built x: a wrong root would switch it off with every stubbed test green
func TestBriefCheckReadsTheCoderSkillsPushDoor(t *testing.T) {
	t.Parallel()
	brief := filepath.Join(t.TempDir(), "brief.md")
	write(t, brief, "/x:crew-codie\nclio pushes when you are done\n")

	got := xIn(t, repo(t), []string{"X_STATE=" + t.TempDir()}, "brief", "check", brief)

	if got.code != 1 || !strings.Contains(got.stdout, "x:crew-codie names `x lane push`") {
		t.Fatalf("exit %d: %s", got.code, got.stdout)
	}
}

func TestPreflightRefusesATicketWithNoExitSection(t *testing.T) {
	t.Parallel()
	_, got := runPreflight(t, "## want\n\n- `x lane commit` grows a step\n", "FRM-1")

	if got.code != 1 || !strings.Contains(got.stdout, "the ticket has no exit lines") {
		t.Fatalf("exit %d\n%s", got.code, got.stdout)
	}
}

func TestPreflightNamesEveryProblem(t *testing.T) {
	t.Parallel()
	body := "## the board redesign\n\nwe rework the board\n\n## exit\n\n- `other.md` lists the rest\n2. it works\n3. adds `x lane unlock` for a locked tree\n4. `shipped.md` says done\n5. `x:crew-codie`'s final step and clio's pre-merge step name it\n"
	want := []string{
		// the fixture has no origin, so its fetch fails
		"(main not refreshed)",
		"line 11: lint exit line — has two owners",
		"line 1: grill redesign",
		"line 3: grill rework",
		"line 7: lint exit line — has no number",
		"line 8: lint exit line — names no surface",
		"line 9: main x lane unlock — is already a verb on main",
		"line 10: main shipped.md — already changed on main for FRM-9",
		"ship it — main already carries a commit for FRM-9",
	}

	_, got := runPreflight(t, body, "FRM-9")

	if got.code != 1 {
		t.Fatalf("exit %d\n%s", got.code, got.stdout)
	}
	for _, line := range want {
		if !strings.Contains(got.stdout, line) {
			t.Errorf("missing %q in\n%s", line, got.stdout)
		}
	}
	if strings.Contains(got.stdout, "a neighbour") || strings.Contains(got.stdout, "line 7: main other.md") {
		t.Errorf("FRM-90's commit counted for FRM-9:\n%s", got.stdout)
	}
}
