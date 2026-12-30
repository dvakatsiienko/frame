package main

import (
	"bytes"
	"cmp"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	searchLimit = 20
	// the one --since that is no time
	sinceHandoff = "last-handoff"
	// a hit's text without --full: what a transcript holds can be a secret, and this answer lands in another transcript
	searchCut = 300
)

var (
	sessionStart  = regexp.MustCompile(`^[0-9a-f]{8}(?:-[0-9a-f-]*)?$`)
	entryTimes    = regexp.MustCompile(`"timestamp":"([^"]{20,35})"`)
	searchedNames = []string{"dima", "thread", "sent", "tool"}
)

// one search: the words, whose lines, and the window; a zero time is open
type threadSearch struct {
	words        string
	who          string
	since, until time.Time
	// the first byte read: where the thread's last own handoff left off
	from           int64
	isSinceHandoff bool
	handoff        string
	limit          int
	isFull         bool
	// the longest run of letters and digits in the words, lower case: what a line's bytes must hold, however a row joins or unescapes them
	raw []byte
}

type searchHit struct {
	saidRow
	file string
}

func threadSearchRun(r *Run, args []string, flags Flags) (any, error) {
	search, files, err := readThreadSearch(args, flags, time.Now())
	if err != nil {
		return nil, err
	}
	r.Open(plural(len(files), "transcript"))
	var hits []searchHit
	found, seen := 0, map[string]bool{}
	for _, file := range files {
		rows, count, err := search.in(file, seen)
		if err != nil {
			return nil, &Fail{Msg: home(file) + " did not read: " + err.Error(), Next: "ls -la " + quote(file)}
		}
		found += count
		for _, row := range slices.Backward(rows) {
			hits = append(hits, searchHit{row, file})
		}
	}
	slices.SortStableFunc(hits, func(a, b searchHit) int { return a.At.Compare(b.At) })
	hits = hits[max(0, len(hits)-search.limit):]
	rows := make([]ordered, len(hits))
	lines := make([]string, len(hits))
	for i, hit := range hits {
		text, isCut := search.cut(hit.Text)
		row := ordered{{"at", sinceStamp(hit.At)}, {"who", hit.Who}, {"text", text}}
		if hit.Via != "" {
			row = append(row, kv{"via", hit.Via})
		}
		if hit.About != "" {
			about := []rune(oneLine(hit.About))
			row = append(row, kv{"about", string(about[:min(len(about), searchCut)])})
		}
		if isCut {
			row = append(row, kv{"isCut", true})
		}
		if flags["all"] == true {
			row = append(row, kv{"session", strings.TrimSuffix(filepath.Base(hit.file), ".jsonl")})
		}
		rows[i] = row
		lines[i] = ui.dim.Render(hit.At.Local().Format("2 Jan 15:04")) + "  " + hit.Who + "  " + strings.Join(strings.Fields(text), " ")
	}
	if r.human && len(lines) > 0 {
		r.Show(lines, 0)
	}
	answer := ordered{{"rows", rows}}
	if search.isSinceHandoff {
		answer = append(answer, kv{"handoff", search.handoff})
	}
	if len(files) == 1 {
		answer = append(answer, kv{"file", files[0]})
	}
	// with words the whole file was read, so the count is true; the last rows alone stop at the limit
	if found > len(hits) {
		answer = append(answer, kv{"found", found}, kv{"isCapped", true})
	}
	r.Done(plural(len(hits), "row"), "")
	return answer, nil
}

func readThreadSearch(args []string, flags Flags, now time.Time) (threadSearch, []string, error) {
	const verb = "x thread search"
	s := threadSearch{limit: searchLimit, isFull: flags["full"] == true}
	s.who, _ = flags["who"].(string)
	if s.who != "" && !slices.Contains(searchedNames, s.who) {
		return s, nil, usageFail("--who takes one of "+strings.Join(searchedNames, ", "), verb+" --help")
	}
	if limit, _ := flags["limit"].(string); limit != "" {
		n, err := strconv.Atoi(limit)
		if err != nil || n < 1 {
			return s, nil, usageFail("--limit is a whole number of rows, 1 or more", verb+" --help")
		}
		s.limit = n
	}
	for _, edge := range []struct {
		flag string
		at   *time.Time
	}{{"since", &s.since}, {"until", &s.until}} {
		raw, _ := flags[edge.flag].(string)
		if s.isSinceHandoff = s.isSinceHandoff || edge.flag == "since" && raw == sinceHandoff; raw == "" || raw == sinceHandoff && edge.flag == "since" {
			continue
		}
		at, ok := searchTime(raw, now)
		// a clock time ends the window that began before it: the first one after --since, or today's
		if clock, err := time.Parse("15:04", raw); err == nil && edge.flag == "until" {
			from := s.since.Local()
			if s.since.IsZero() {
				from = now.Local().Truncate(0)
				from = time.Date(from.Year(), from.Month(), from.Day(), 0, 0, 0, 0, time.Local)
			}
			at = time.Date(from.Year(), from.Month(), from.Day(), clock.Hour(), clock.Minute(), 0, 0, time.Local)
			if at.Before(from) {
				at = at.AddDate(0, 0, 1)
			}
		}
		if !ok {
			return s, nil, usageFail("--"+edge.flag+" takes a clock time like 14:30, "+sinceForms, verb+" --help")
		}
		*edge.at = at
	}
	if !s.until.IsZero() && s.until.Before(s.since) {
		return s, nil, usageFail("--until is before --since", verb+" --help")
	}
	isAll := flags["all"] == true
	var words []string
	if words = args; !isAll && len(args) > 0 {
		words = args[1:]
	}
	switch {
	case !isAll && len(args) == 0:
		return s, nil, usageFail("name a thread by its name or its session id, or search every thread by --all and a word", verb+" --help")
	case len(words) > 1:
		return s, nil, usageFail("the words searched are one quoted argument", verb+" --help")
	case isAll && (len(words) == 0 || strings.TrimSpace(words[0]) == ""):
		return s, nil, usageFail("--all needs a word to search for", verb+" --help")
	case isAll && s.isSinceHandoff:
		return s, nil, usageFail("--since "+sinceHandoff+" is one thread's own, never every thread's", verb+" --help")
	case isAll && s.isFull:
		return s, nil, usageFail("--full prints one thread's lines whole, never every thread's", verb+" --help")
	}
	if len(words) == 1 {
		s.words = words[0]
		runs := strings.FieldsFunc(s.words, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
		s.raw = []byte(strings.ToLower(slices.MaxFunc(append(runs, ""), func(a, b string) int { return cmp.Compare(len(a), len(b)) })))
	}
	if isAll {
		if s.since.IsZero() {
			s.since = now.Add(-24 * time.Hour)
		}
		return s, sessionFiles(s.since), nil
	}
	file, err := threadTranscript(args[0], now)
	if err == nil && s.isSinceHandoff {
		err = s.fromHandoff(file)
	}
	return s, []string{file}, err
}

// fromHandoff starts the search where the thread's last own handoff left off; a thread that wrote none is read from its start
func (s *threadSearch) fromHandoff(file string) error {
	mark, err := readHandoffMark(strings.TrimSuffix(filepath.Base(file), ".jsonl"))
	if err != nil {
		return &Fail{Msg: "where its last handoff left off does not read: " + err.Error(), Next: "ls -la " + quote(handoffMarksDir())}
	}
	if _, err := os.Stat(file); err != nil {
		return &Fail{Msg: err.Error(), Next: "x thread list"}
	}
	s.from, s.since = mark.start(file)
	s.handoff = mark.Handoff
	return nil
}

// searchTime also reads a bare clock time, the last one of it: what a person has when they look for something said
func searchTime(raw string, now time.Time) (time.Time, bool) {
	clock, err := time.Parse("15:04", raw)
	if err != nil {
		return sinceTime(raw, now)
	}
	day := now.Local()
	at := time.Date(day.Year(), day.Month(), day.Day(), clock.Hour(), clock.Minute(), 0, 0, time.Local)
	if at.After(now) {
		at = at.AddDate(0, 0, -1)
	}
	return at, true
}

// a thread's transcript: by its session id or the id's start, running or not, or by the name a live one carries. the thread
// store is read, never rewritten
func threadTranscript(key string, now time.Time) (string, error) {
	const list = "x thread list"
	if sessionStart.MatchString(key) {
		files, _ := filepath.Glob(filepath.Join(hangProjectsDir(), "*", key+"*.jsonl"))
		var ids []string
		for _, file := range files {
			ids = append(ids, strings.TrimSuffix(filepath.Base(file), ".jsonl"))
		}
		slices.Sort(ids)
		switch ids = slices.Compact(ids); len(ids) {
		case 0:
			return "", &Fail{Refused: true, Msg: "no transcript here has the session id " + key, Next: list}
		case 1:
			return hangTranscript(ids[0]), nil
		}
		return "", &Fail{Refused: true, Msg: key + " starts " + strconv.Itoa(len(ids)) + " session ids: " + strings.Join(ids, ", "), Next: "x thread search " + ids[0]}
	}
	store, err := readThreadStore(threadStorePath())
	if err != nil {
		return "", &Fail{Msg: err.Error(), Next: list}
	}
	var ids []string
	for _, t := range joinThreads(now, store.Threads, store.Reserved...) {
		if sameName(key, t.Name) || sameName(key, t.Display) || sameName(key, threadDisplay(t)) {
			ids = append(ids, t.SessionID)
		}
	}
	switch len(ids) {
	case 0:
		return "", &Fail{Refused: true, Msg: "no live thread is named so: a stopped one is found by its session id", Next: list}
	case 1:
		if file := hangTranscript(ids[0]); file != "" {
			return file, nil
		}
		return "", &Fail{Refused: true, Msg: "that thread, " + ids[0] + ", has no transcript yet", Next: list}
	}
	return "", &Fail{Refused: true, Msg: "that name is worn by " + strings.Join(ids, " and ") + ": name one by its session id", Next: "x thread search " + ids[0]}
}

// the newest hits of one file, newest first, and how many there are; with no words it stops once it holds the limit. seen holds every row
// a search took, by its block and by its moment: a forked thread carries its parent's lines
func (s threadSearch) in(file string, seen map[string]bool) (hits []saidRow, found int, err error) {
	info, err := os.Stat(file)
	if err != nil {
		return nil, 0, err
	}
	err = linesBackward(file, s.from, info.Size(), func(line []byte) bool {
		if !s.mayHold(line) {
			return true
		}
		var entry transcriptEntry
		// a live file's last line can be half-written
		if json.Unmarshal(line, &entry) != nil {
			return true
		}
		for _, row := range slices.Backward(saidIn(entry)) {
			moment := row.At.Format(time.RFC3339Nano) + " " + row.Who + " " + row.Text
			if !s.isHit(row) || seen[row.Key] || seen[moment] {
				continue
			}
			seen[row.Key], seen[moment] = true, true
			if found++; len(hits) < s.limit {
				hits = append(hits, row)
			}
		}
		return s.words != "" || found < s.limit
	})
	return hits, found, err
}

// the cheap look at a line's bytes before it is parsed: the words, and a time inside the window
func (s threadSearch) mayHold(line []byte) bool {
	if !s.since.IsZero() || !s.until.IsZero() {
		isInside := func(stamp [][]byte) bool {
			at, err := time.Parse(time.RFC3339, string(stamp[1]))
			return err != nil || s.isInWindow(at)
		}
		if !slices.ContainsFunc(entryTimes.FindAllSubmatch(line, -1), isInside) {
			return false
		}
	}
	return len(s.raw) == 0 || bytes.Contains(bytes.ToLower(line), s.raw)
}

func (s threadSearch) isInWindow(at time.Time) bool {
	return !at.Before(s.since) && (s.until.IsZero() || !at.After(s.until))
}

func (s threadSearch) isHit(row saidRow) bool {
	return (s.who == "" || s.who == row.Who) && s.isInWindow(row.At) && s.wordsAt([]rune(row.Text)) >= 0
}

// where the words stand, in runes, case aside
func (s threadSearch) wordsAt(text []rune) int {
	fold := func(r []rune) string { return strings.Map(unicode.ToLower, string(r)) }
	folded, words := fold(text), fold([]rune(s.words))
	before, _, ok := strings.Cut(folded, words)
	if !ok {
		return -1
	}
	return utf8.RuneCountInString(before)
}

// a hit's text: whole with --full, else the characters around the words
func (s threadSearch) cut(text string) (string, bool) {
	runes := []rune(text)
	if s.isFull || len(runes) <= searchCut {
		return text, false
	}
	from := max(0, min(s.wordsAt(runes)-(searchCut-len([]rune(s.words)))/2, len(runes)-searchCut))
	if s.words == "" {
		from = 0
	}
	cut := string(runes[from:min(len(runes), from+searchCut)])
	if from > 0 {
		cut = "…" + cut
	}
	if from+searchCut < len(runes) {
		cut += "…"
	}
	return cut, true
}
