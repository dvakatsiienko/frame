package main

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

const insertBody = "# title\n\n## wish\n\n* a wish\n\n## out\n\nbytes\n"

func insertRun(t *testing.T, body, block string, flags ...string) (map[string]any, asRun, *fakeLinear) {
	t.Helper()
	server := liveBodyServer(t, body)
	file := filepath.Join(t.TempDir(), "block.md")
	write(t, file, block)
	envelope, got := runBody(t, server, t.TempDir(), append([]string{"FRM-1", "--insert", file}, flags...)...)
	return envelope, got, server
}

func TestBodyInsertPutsTheTextAboveTheNamedLine(t *testing.T) {
	t.Parallel()
	_, got, server := insertRun(t, insertBody, "## worth it\n\nnone\n", "--before", "## out")
	if got.code != 0 {
		t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	sent := mutations(server)
	if len(sent) != 1 {
		t.Fatalf("%d mutations, want 1", len(sent))
	}
	input, _ := sent[0].Variables["input"].(map[string]any)
	want := "# title\n\n## wish\n\n* a wish\n\n## worth it\n\nnone\n\n## out\n\nbytes\n"
	if input["description"] != want {
		t.Errorf("sent %q\nwant %q", input["description"], want)
	}
}

func TestBodyInsertRefusesALineThatIsNotExactlyOnce(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ name, body string }{
		{"no such line", "# title\n\n## wish\n"},
		{"two such lines", insertBody + "\n## out\n"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			_, got, server := insertRun(t, c.body, "text\n", "--before", "## out")
			if got.code != 1 {
				t.Errorf("exit %d, want 1\n%s%s", got.code, got.stdout, got.stderr)
			}
			if n := len(mutations(server)); n != 0 {
				t.Errorf("%d mutations went out", n)
			}
		})
	}
}

func TestBodyInsertSkipsALineInsideAFence(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ fence, within string }{{"```", ""}, {"~~~", ""}, {"~~~", "```\n"}, {"````", "```\n"}} {
		t.Run(c.fence+c.within, func(t *testing.T) {
			t.Parallel()
			drawn := "# title\n\n" + c.fence + "\n" + c.within + "## out\n" + c.fence + "\n\n"
			body := drawn + "## out\n\nbytes\n"
			_, got, server := insertRun(t, body, "added\n", "--before", "## out")
			if got.code != 0 {
				t.Fatalf("exit %d\n%s%s", got.code, got.stdout, got.stderr)
			}
			input, _ := mutations(server)[0].Variables["input"].(map[string]any)
			if want := drawn + "added\n\n## out\n\nbytes\n"; input["description"] != want {
				t.Errorf("sent %q\nwant %q", input["description"], want)
			}
		})
	}
}

func TestBodyInsertKeepsAnUnsetEditOfThePull(t *testing.T) {
	t.Parallel()
	server := liveBodyServer(t, insertBody)
	state := t.TempDir()
	envelope, got := runBody(t, server, state, "FRM-1")
	if got.code != 0 {
		t.Fatalf("the pull: exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	data, _ := envelope["data"].(map[string]any)
	pulled, _ := data["file"].(string)
	write(t, pulled, insertBody+"\nmy unsaved line\n")
	block := filepath.Join(t.TempDir(), "block.md")
	write(t, block, "text\n")
	_, got = runBody(t, server, state, "FRM-1", "--insert", block, "--before", "## out")
	if got.code != 1 || len(mutations(server)) != 0 {
		t.Errorf("exit %d with %d mutations, want 1 and none", got.code, len(mutations(server)))
	}
	if body := read(t, pulled); body != insertBody+"\nmy unsaved line\n" {
		t.Errorf("the pulled file now holds %q", body)
	}
}

func TestBodyInsertTakesAnOldPullThatHoldsNoEdit(t *testing.T) {
	t.Parallel()
	server := liveBodyServer(t, insertBody)
	mine, peer := t.TempDir(), t.TempDir()
	if _, got := runBody(t, server, mine, "FRM-1"); got.code != 0 {
		t.Fatalf("the pull: exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	block := filepath.Join(t.TempDir(), "block.md")
	write(t, block, "the peer's\n")
	if _, got := runBody(t, server, peer, "FRM-1", "--insert", block, "--before", "## out"); got.code != 0 {
		t.Fatalf("the peer's insert: exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
	write(t, block, "mine\n")
	if _, got := runBody(t, server, mine, "FRM-1", "--insert", block, "--before", "## out"); got.code != 0 {
		t.Errorf("an old, unedited pull refused: exit %d\n%s%s", got.code, got.stdout, got.stderr)
	}
}

func TestBodyInsertTakesNoOtherWriteFlag(t *testing.T) {
	t.Parallel()
	for _, flags := range [][]string{{"--set", "x.md"}, {"--to", "x.md"}, {"--shrink"}, {"--restamp-sign"}} {
		t.Run(flags[0], func(t *testing.T) {
			t.Parallel()
			_, got, server := insertRun(t, insertBody, "text\n", append([]string{"--before", "## out"}, flags...)...)
			if got.code != 2 || len(mutations(server)) != 0 {
				t.Errorf("exit %d with %d mutations, want 2 and none", got.code, len(mutations(server)))
			}
		})
	}
}

func TestBodyBeforeBelongsToInsert(t *testing.T) {
	t.Parallel()
	server := liveBodyServer(t, insertBody)
	_, got := runBody(t, server, t.TempDir(), "FRM-1", "--before", "## out")
	if got.code != 2 {
		t.Errorf("exit %d, want 2\n%s%s", got.code, got.stdout, got.stderr)
	}
	if n := len(mutations(server)); n != 0 {
		t.Errorf("%d mutations went out", n)
	}
}

// a pull takes over a file that holds no edit, so an insert linear never took must read as one
func TestBodyInsertThatDidNotSendStaysAnUnsetEdit(t *testing.T) {
	t.Parallel()
	for _, from := range []string{"a file", "a pipe"} {
		t.Run(from, func(t *testing.T) {
			t.Parallel()
			var isDown atomic.Bool
			var held atomic.Value
			held.Store(insertBody)
			server := newFakeLinear(t, func(call gqlCall) string {
				if strings.Contains(call.Query, "issueUpdate") {
					if isDown.Load() {
						return `{"errors":[{"message":"down"}]}`
					}
					input, _ := call.Variables["input"].(map[string]any)
					held.Store(input["description"])
					return `{"data":{"issueUpdate":{"success":true,"issue":{"updatedAt":"2026-10-07T10:01:00.000Z"}}}}`
				}
				return fmt.Sprintf(`{"data":{"issue":{"id":"uuid-1","identifier":"FRM-1","description":%q,"updatedAt":"2026-10-07T10:00:00.000Z"}}}`, held.Load())
			})
			state := t.TempDir()
			block := filepath.Join(t.TempDir(), "block.md")
			write(t, block, "his only copy\n")
			insert := []string{"linear", "body", "FRM-1", "--insert", block, "--before", "## out"}
			env := []string{"X_STATE=" + state}
			isDown.Store(true)
			var code int
			if from == "a pipe" {
				insert[4] = "/dev/stdin"
				c := exec.Command("bash", append([]string{"-c", `printf 'his only copy\n' | "$0" "$@"`, xbin}, insert...)...)
				c.Env = append(append(cleanEnv(), "X_TEST=1", "X_KEYS="+linearKeys(t), "X_LINEAR_URL="+server.URL), asCaller(t, sealedDispatchEnv(t, server, env, insert), "coordinator")...)
				code = exitOf(c.Run())
			} else {
				_, got := runLinear(t, server, env, insert...)
				code = got.code
			}
			if code != 1 {
				t.Fatalf("the insert linear refused: exit %d, want 1", code)
			}
			envelope, got := runBody(t, server, state, "FRM-1")
			next, _ := envelope["next"].(string)
			if got.code != 1 || !strings.Contains(got.stdout, "not yet set") {
				t.Fatalf("the pull over it: exit %d\n%s%s", got.code, got.stdout, got.stderr)
			}
			isDown.Store(false)
			set, _, _ := strings.Cut(next, ";")
			if _, got := runLinear(t, server, env, strings.Fields(strings.ReplaceAll(strings.TrimPrefix(set, "x "), "'", ""))...); got.code != 0 {
				t.Fatalf("the way on %q: exit %d\n%s%s", set, got.code, got.stdout, got.stderr)
			}
			if body, _ := held.Load().(string); !strings.Contains(body, "his only copy\n\n## out") {
				t.Errorf("linear holds %q", body)
			}
		})
	}
}
