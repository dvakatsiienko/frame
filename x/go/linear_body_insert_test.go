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
