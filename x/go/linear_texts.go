package main

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"unicode"
)

// each text x saw a ticket hold, kept for pullKept in `linear/texts/<id>/<its hash>`: the hash of the version of linear's text it
// is, a line break, the text. a set's own words and what linear made of them are two texts of one version. an edit is told old by
// the text it reads most like, whatever became of the file or the session it was written in
func textsDir() string { return filepath.Join(stateDir(), "linear", "texts") }

func keepText(id, text, version string) error {
	// a test that names no state dir never writes to the real one
	if os.Getenv("X_TEST") != "" && os.Getenv("X_STATE") == "" {
		return nil
	}
	path := filepath.Join(textsDir(), id, textSum(text))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return writeWhole(path, []byte(textSum(version)+"\n"+text))
}

// isOutread says the text reads as near to a text the ticket held at another time as to this pull's: an edit of that one, which lacks
// what came since. a version this session itself replaced is no such text
func (p pull) isOutread(text string) bool {
	version := textSum(*p.Base)
	current, others := []string{*p.Base}, []string{}
	paths, _ := filepath.Glob(filepath.Join(textsDir(), p.ID, "*"))
	for _, path := range paths {
		raw, err := os.ReadFile(path)
		of, held, isWhole := strings.Cut(string(raw), "\n")
		switch {
		case err != nil || !isWhole || slices.Contains(p.Settled, of):
		case of == version:
			current = append(current, held)
		default:
			others = append(others, held)
		}
	}
	return slices.ContainsFunc(others, func(other string) bool {
		return !slices.ContainsFunc(current, func(now string) bool { return isNearer(text, now, other) })
	})
}

// isNearer says fewer words stand between text and a than between text and b, or as many words and fewer lines: linear's own bullets
// and escapes are no words
func isNearer(text, a, b string) bool {
	words := func(s string) []string {
		return strings.FieldsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	}
	if toA, toB := changesBetween(words(text), words(a)), changesBetween(words(text), words(b)); toA != toB {
		return toA < toB
	}
	lines := func(s string) []string { return strings.Split(s, "\n") }
	return changesBetween(lines(text), lines(a)) < changesBetween(lines(text), lines(b))
}

// changesBetween counts the parts to take out of a and to put in, in order, to make b of it: myers' greedy walk, quick while the two
// are alike. reach holds how far into a each diagonal got
func changesBetween(a, b []string) int {
	most := len(a) + len(b)
	reach := make([]int, 2*most+3)
	for changes := 0; ; changes++ {
		for k := -changes; k <= changes; k += 2 {
			at := most + 1 + k
			x := reach[at-1] + 1
			if k == -changes || k != changes && reach[at-1] < reach[at+1] {
				x = reach[at+1]
			}
			for x < len(a) && x-k < len(b) && a[x] == b[x-k] {
				x++
			}
			if reach[at] = x; x >= len(a) && x-k >= len(b) {
				return changes
			}
		}
	}
}
