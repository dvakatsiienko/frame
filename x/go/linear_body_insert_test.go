package main

import (
	"path/filepath"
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
