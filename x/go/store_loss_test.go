package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const oldCST = "any--code--old-thread--by-cc--20261001T120000Z.md"

// trashEnv runs x with a trash of the test's own, since under X_TEST a removal never reaches it; the store, the home and the
// state are temp dirs
func trashEnv(t *testing.T, root, trash string) []string {
	t.Helper()
	bin := t.TempDir()
	if err := os.WriteFile(filepath.Join(bin, "trash"), []byte("#!/bin/sh\n"+trash+"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return []string{"X_TEST=", "X_STATE=" + t.TempDir(), "HOME=" + t.TempDir(), "HANDOFF_STORE_ROOT=" + root, "PATH=" + bin + ":" + os.Getenv("PATH")}
}

func storeWith(t *testing.T, file string) string {
	t.Helper()
	root := t.TempDir()
	write(t, filepath.Join(root, file), "# META\nold\n")
	return root
}

func TestAReplaceNeverLeavesNoHandoff(t *testing.T) {
	t.Parallel()
	replace := []string{"handoff", "write", "--slug", "new-thread", "--replaces", "old-thread"}
	t.Run("the new name is taken", func(t *testing.T) {
		root := storeWith(t, oldCST)
		for s := range 4 {
			write(t, filepath.Join(root, buildName(name{Audience: "any", Slug: "new-thread", TS: utcStamp(time.Now().Add(time.Duration(s) * time.Second))})), "a peer's\n")
		}
		got := xStore(t, root, "# META\nnew\n", replace...)
		if got.code != 1 || !exists(filepath.Join(root, oldCST)) {
			t.Errorf("exit %d, left %v: %s", got.code, storeFiles(root), got.stdout)
		}
	})
	t.Run("the old one does not open", func(t *testing.T) {
		root, trashed := storeWith(t, oldCST), t.TempDir()
		if err := os.Chmod(filepath.Join(root, oldCST), 0); err != nil {
			t.Fatal(err)
		}
		if _, err := os.ReadFile(filepath.Join(root, oldCST)); err == nil {
			t.Skip("root reads every file")
		}
		got := xStoreEnv(t, trashEnv(t, root, `mv "$1" `+trashed+`/`), "# META\nnew\n", replace...)
		if files := storeFiles(root); got.code != 1 || !strings.Contains(got.stdout, "both stand") || len(files) != 2 {
			t.Errorf("exit %d, left %v, want both: %s", got.code, files, got.stdout)
		}
	})
	for name, c := range map[string]struct{ trash, says string }{
		"the trash fails":                      {"echo no >&2; exit 1", "both stand"},
		"the trash says yes and moves nothing": {"exit 0", "both stand"},
		"the process is killed at the removal": {"kill -9 $PPID", ""},
	} {
		t.Run(name, func(t *testing.T) {
			root := storeWith(t, oldCST)
			got := xStoreEnv(t, trashEnv(t, root, c.trash), "# META\nnew\n", replace...)
			if got.code == 0 || !strings.Contains(got.stdout, c.says) {
				t.Errorf("exit %d: %s", got.code, got.stdout)
			}
			if files := storeFiles(root); len(files) != 2 || !exists(filepath.Join(root, oldCST)) {
				t.Errorf("left %v, want the old one and the new one", files)
			}
		})
	}
}

func TestAStoreThatDoesNotReadIsNeverClean(t *testing.T) {
	t.Parallel()
	roots := map[string]func(t *testing.T) string{
		"no right to read": func(t *testing.T) string {
			root := storeWith(t, oldCST)
			if err := os.Chmod(root, 0); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = os.Chmod(root, 0o700) })
			return root
		},
		"a shelf that links nowhere": func(t *testing.T) string { return filepath.Join(linkToNothing(t), "handoffs") },
		"a store that links nowhere": linkToNothing,
	}
	for name, plant := range roots {
		t.Run(name, func(t *testing.T) {
			root := plant(t)
			for _, argv := range [][]string{{"list"}, {"peek", "old"}, {"ingest", "--for", "cc"}, {"write", "--slug", "n", "--replaces", "old"}, {"delete", "--all"}} {
				got := xStore(t, root, "# META\n", append([]string{"handoff"}, argv...)...)
				// its own words alone: a path of the envelope may hold «clean» too, as the clean clone's does
				said := strings.ReplaceAll(got.stdout, "clean-clone", "")
				if got.code != 1 || strings.Contains(said, "clean") || !strings.Contains(said, "does not read") {
					t.Errorf("%v: exit %d: %s", argv, got.code, got.stdout)
				}
			}
		})
	}
}

func linkToNothing(t *testing.T) string {
	link := filepath.Join(t.TempDir(), "link")
	if err := os.Symlink(filepath.Join(t.TempDir(), "gone"), link); err != nil {
		t.Fatal(err)
	}
	return link
}

func TestTwoIngestsAtOnceHaveOneWinner(t *testing.T) {
	t.Parallel()
	root := storeWith(t, oldCST)
	// slow enough for the second to read the store too, and as deaf as apfs: a file already gone is a success
	env := trashEnv(t, root, `sleep 0.5; exec /bin/rm -f "$1"`)
	var all sync.WaitGroup
	got := make([]ran, 2)
	for i := range got {
		all.Go(func() { got[i] = xStoreEnv(t, env, "", "handoff", "ingest", "--for", "cc") })
	}
	all.Wait()
	won, lost := got[0], got[1]
	if won.code != 0 {
		won, lost = lost, won
	}
	if won.code != 0 || won.data["kept"] != false || lost.code == 0 || strings.Contains(lost.stdout, "META") {
		t.Errorf("one ingest: exit %d %s\nthe other: exit %d %s", won.code, won.stdout, lost.code, lost.stdout)
	}
}

// two threads fold one handoff into their own: the second one's «replaced» would hide that the first goes on from it
func TestOfTwoReplacesOfOneHandoffOneSaysItWasTaken(t *testing.T) {
	t.Parallel()
	root := storeWith(t, oldCST)
	// the trash holds the first at the removal until the second has read the store and waits
	env := trashEnv(t, root, "sleep 1; mv \"$1\" "+t.TempDir()+"/")
	var both sync.WaitGroup
	answers := make([]ran, 2)
	for i := range answers {
		both.Go(func() {
			answers[i] = xStoreEnv(t, env, "# META\nnew\n", "handoff", "write", "--slug", fmt.Sprint("new-", i), "--replaces", "old-thread")
		})
	}
	both.Wait()

	replaced, taken := 0, 0
	for _, got := range answers {
		if got.code != 0 {
			t.Fatalf("exit %d: %s", got.code, got.stdout)
		}
		if got.data["replaced"] != nil {
			replaced++
		}
		if got.data["takenByAnother"] == oldCST {
			taken++
		}
	}
	if replaced != 1 || taken != 1 || len(storeFiles(root)) != 2 {
		t.Errorf("%d say replaced and %d taken, the store holds %v, want one of each and both new ones", replaced, taken, storeFiles(root))
	}
}
