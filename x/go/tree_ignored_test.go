package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// FRM-788: a seeded file goes with its tree, anything of its own holds it, and no line ever prints a value
func TestHeldIgnoredNamesOnlyWhatTheMainCheckoutLacks(t *testing.T) {
	t.Parallel()
	const key = "KEY=\"-----BEGIN\nAAAA\nQx3k9==\n-----END\"\nNEXT=1\n"
	for _, c := range []struct {
		name, file, main, tree, want string
	}{
		{"every value blank", ".env.local", "A=1\nB=2\n", "A=\nB=\"\"\n", ""},
		{"blank or main's own, in any order", ".env", "A=1\nexport B='2'\n", "export B='2'\nA=\n", ""},
		{"a blank key main dropped", ".env", "A=1\n", "A=1\nGONE=\n", ""},
		{"no file in main, all blank", ".env.dev.local", "", "A=\n", ""},
		{"a key main lacks", ".env", "A=1\n", "A=1\nMINE=s3cret\n", ".env (MINE is not the main checkout's)"},
		{"a value main changed since", ".env", "A=2s3cret\n", "A=1s3cret\n", ".env (A is not the main checkout's)"},
		{"a value under a spaced export", ".env", "A=1\n", "  export A = s3cret\n", ".env (A is not the main checkout's)"},
		{"a value parked in a comment", ".env", "A=1\n", "A=1\n# A=s3cret\n", ".env (line 2 is not in the main checkout's)"},
		{"a key over lines, main's own", ".env", key, "NEXT=1\n" + strings.TrimSuffix(key, "NEXT=1\n"), ""},
		{"a key over lines, blanked by the seed", ".env", key, strings.Replace(key, "\"-----BEGIN", "", 1), ""},
		{"a key over lines, one line its own", ".env", key, strings.Replace(key, "Qx3k9==", "Zs3cret9==", 1), ".env (KEY is not the main checkout's)"},
		{"a bare base64 line", ".env", "A=1\n", "A=1\ns3cret==\n", ".env (line 2 is not in the main checkout's)"},
		{"another file blanked is no seed", "keys.json", "A=1\n", "A=\n", "keys.json"},
		{"a folder that is main's copy", ".runtime/a.js", "a\n", "a\n", ""},
		{"a folder with one file of its own", ".runtime/a.js", "a\n", "b\n", ".runtime/a.js"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			main, tree := t.TempDir(), t.TempDir()
			if c.main != "" {
				write(t, filepath.Join(main, c.file), c.main)
			}
			write(t, filepath.Join(tree, c.file), c.tree)
			listed := c.file
			if dir, _, isFolder := strings.Cut(c.file, "/"); isFolder {
				listed = dir + "/"
			}

			got := strings.Join(heldIgnored(tree, main, []string{listed}), ", ")

			if got != c.want {
				t.Errorf("held %q, want %q", got, c.want)
			}
		})
	}
}
