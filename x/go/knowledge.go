package main

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// the shelf is docs/knowledge of the frame tree this binary was built from. under X_TEST a test names its own shelf, or there is none:
// a test never reads the live one, so a shelf edit never reruns the go suite
func knowledgeRoot() string {
	if root := os.Getenv("X_KNOWLEDGE_ROOT"); root != "" || os.Getenv("X_TEST") != "" {
		return root
	}
	return filepath.Join(sourceDir(), "../../docs/knowledge")
}

func stateDir() string {
	if dir := os.Getenv("X_STATE"); dir != "" {
		return dir
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".local/state/x")
}

type shelfFile struct {
	Name        string  `json:"name"`
	Purpose     string  `json:"purpose"`
	Verified    *string `json:"verified"`
	RefreshWhen *string `json:"refreshWhen"`
	Bytes       int     `json:"bytes"`
	path        string
	body        string
}

var (
	isoDate = regexp.MustCompile(`\d{4}-\d{2}-\d{2}`)
	h1      = regexp.MustCompile(`(?m)^# (.+)$`)
)

// the verified date is the date a file was last checked against the world: `verified-against` says so outright,
// `researched` is the next best; a file with neither is unverified, and the board says that
func readShelfFile(root, rel string) (shelfFile, error) {
	path := filepath.Join(root, rel)
	raw, err := os.ReadFile(path)
	if err != nil {
		return shelfFile{}, err
	}
	body := string(raw)
	front := map[string]string{}
	if rest, ok := strings.CutPrefix(body, "---\n"); ok {
		if head, _, ok := strings.Cut(rest, "\n---"); ok {
			for line := range strings.SplitSeq(head, "\n") {
				if key, value, ok := strings.Cut(line, ":"); ok {
					front[strings.TrimSpace(key)] = strings.TrimSpace(value)
				}
			}
		}
	}
	f := shelfFile{Name: strings.TrimSuffix(rel, ".md"), Bytes: len(raw), path: path, body: body}
	// the H1 is the line a reader picks a file by
	if match := h1.FindStringSubmatch(body); match != nil {
		f.Purpose = strings.ReplaceAll(strings.TrimSpace(match[1]), "`", "")
	}
	for _, key := range []string{"verified-against", "verified", "researched"} {
		if date := isoDate.FindString(front[key]); date != "" {
			f.Verified = &date
			break
		}
	}
	if when, ok := front["refresh-when"]; ok {
		f.RefreshWhen = &when
	}
	return f, nil
}

// every markdown file under the shelf, by its path from the shelf's root
func shelfPaths(root string) ([]string, error) {
	var paths []string
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err == nil && !entry.IsDir() && strings.HasSuffix(path, ".md") {
			rel, _ := filepath.Rel(root, path)
			paths = append(paths, rel)
		}
		// a folder that does not open leaves the rest of the shelf readable
		if path != root {
			return nil
		}
		return err
	})
	return paths, err
}

// a folder's own memory loads by itself, so the shelf leaves it out
func isFolderMemory(rel string) bool {
	base := filepath.Base(rel)
	return base == "AGENTS.md" || base == "CLAUDE.md"
}

// the files a word names: the one whose path it is, else those at the top that hold it, else those in the folders
func shelfMatches(names []string, word string) []string {
	word = strings.TrimSuffix(word, ".md")
	if slices.Contains(names, word) {
		return []string{word}
	}
	var top, nested []string
	for _, name := range names {
		switch {
		case !strings.Contains(strings.ToLower(name), strings.ToLower(word)):
		case strings.Contains(name, "/"):
			nested = append(nested, name)
		default:
			top = append(top, name)
		}
	}
	if len(top) > 0 {
		return top
	}
	return nested
}

func shelf() ([]shelfFile, error) {
	root := knowledgeRoot()
	if root == "" {
		return nil, &Fail{Refused: true, Msg: "no knowledge shelf under X_TEST", Next: "set X_KNOWLEDGE_ROOT to a fixture shelf"}
	}
	paths, err := shelfPaths(root)
	paths = slices.DeleteFunc(paths, isFolderMemory)
	if err != nil || len(paths) == 0 {
		return nil, &Fail{Refused: true, Msg: "no knowledge shelf at " + knowledgeRoot(), Next: "x knowledge list --help"}
	}
	// the files at the top first, then the folders'
	slices.SortStableFunc(paths, func(a, b string) int { return min(strings.Count(a, "/"), 1) - min(strings.Count(b, "/"), 1) })
	files := make([]shelfFile, 0, len(paths))
	for _, path := range paths {
		f, err := readShelfFile(root, path)
		if err != nil {
			return nil, err
		}
		files = append(files, f)
	}
	return files, nil
}

func knowledgeList(r *Run, _ []string, _ Flags) (any, error) {
	files, err := shelf()
	if err != nil {
		return nil, err
	}
	if r.human {
		r.Board(shelfBoard(files))
	}
	return ordered{{"files", files}, {"root", knowledgeRoot()}}, nil
}

func shelfBoard(files []shelfFile) string {
	unverified := 0
	for _, f := range files {
		if f.Verified == nil {
			unverified++
		}
	}
	right := fmt.Sprintf("%d files", len(files))
	if unverified > 0 {
		right += fmt.Sprintf(", %d unverified", unverified)
	}
	b := frame{width: frameWidth(), titleLeft: titleOf("knowledge list"), titleRight: ui.dim.Render(right),
		footLeft: ui.dim.Render("x knowledge read <name>"), footRight: ui.dim.Render(home(knowledgeRoot())), padRows: true}
	widths := []int{26, 12, b.inner() - 38}
	if isNarrow() {
		widths = []int{26, b.inner() - 26}
	}
	head := []string{ui.label.Render("name"), ui.label.Render("verified"), ui.label.Render("what it holds")}
	if isNarrow() {
		head = []string{head[0], head[2]}
	}
	b.rows = append(columns(widths, head...), "")
	for _, f := range files {
		verified := ui.er.Render("unverified")
		if f.Verified != nil {
			verified = ui.fg.Render(*f.Verified)
		}
		name := ui.verb("knowledge", f.Name)
		// a path is wider than its column: it takes a line of its own
		if strings.Contains(f.Name, "/") {
			b.rows = append(b.rows, columns([]int{b.inner()}, name)...)
			name = ""
		}
		cells := []string{name, verified, ui.fg.Render(f.Purpose)}
		if isNarrow() {
			cells = []string{cells[0], ui.fg.Render(f.Purpose) + "  " + verified}
		}
		b.rows = append(b.rows, columns(widths, cells...)...)
	}
	return b.String()
}

func knowledgeRead(r *Run, args []string, _ Flags) (any, error) {
	files, err := shelf()
	if err != nil {
		return nil, err
	}
	names := namesOf(files)
	matches := shelfMatches(names, args[0])
	if len(matches) == 0 {
		return nil, usageFail(fmt.Sprintf("none of the shelf's %d files matches %s", len(files), args[0]), "x knowledge list")
	}
	if len(matches) > 1 {
		return nil, usageFail("several shelf files match "+args[0]+": "+strings.Join(matches, ", "), "x knowledge list")
	}
	f := files[slices.Index(names, matches[0])]
	if r.human {
		verified := "unverified"
		if f.Verified != nil {
			verified = "verified " + *f.Verified
		}
		b := frame{width: frameWidth(), titleLeft: titleOf("knowledge read"), titleRight: ui.dim.Render(f.Name + ", " + verified),
			footLeft: ui.dim.Render(home(f.path)), padRows: true}
		if f.RefreshWhen != nil {
			b.footRight = ui.dim.Render("refresh when: " + clip(*f.RefreshWhen, 40))
		}
		b.rows = markdown(stripFront(f.body), b.inner())
		r.Page(b)
	}
	return ordered{{"body", f.body}, {"name", f.Name}, {"path", f.path}, {"verified", f.Verified}}, nil
}

func stripFront(body string) string {
	if rest, ok := strings.CutPrefix(body, "---\n"); ok {
		if _, after, ok := strings.Cut(rest, "\n---\n"); ok {
			return after
		}
	}
	return body
}

func shelfNames() []string {
	files, _ := shelf()
	return namesOf(files)
}

func namesOf(files []shelfFile) []string {
	names := make([]string, len(files))
	for i, f := range files {
		names[i] = f.Name
	}
	return names
}
