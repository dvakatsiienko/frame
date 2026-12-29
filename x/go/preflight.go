package main

import (
	"cmp"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
)

// preflight reads a ticket the way a lane plan should before it spawns anyone: exit lines sixth sense can
// grade, nothing the plan would build twice, and no redesign slipping into an unattended lane (FRM-355)

var (
	numbered   = regexp.MustCompile(`^\s*\d+[.)]\s`)
	postMerge  = regexp.MustCompile(`(?i)\bpost-merge\b`)
	grillWord  = regexp.MustCompile(`(?i)\b(simplif(?:y|ies|ied|ying|ication)|re-?design(?:s|ed|ing)?|re-?work(?:s|ed|ing)?)\b`)
	clioWord   = regexp.MustCompile(`(?i)\bclio\b`)
	quotedText = regexp.MustCompile("`[^`\n]*`|«[^»\n]*»|\"[^\"\n]*\"")
	// a <placeholder> or quoted string is one ignored argument, spaces and separators inside included
	argument = regexp.MustCompile(`<[^<>\n]*>|"[^"\n]*"|'[^'\n]*'`)
	shellSep = regexp.MustCompile(`\|\||&&|[|;&]`)
)

var (
	signHash    = regexp.MustCompile(`\bbody ([0-9a-f]{6,})\b`)
	ticketNamed = regexp.MustCompile(`\b(?:FRM|BYT|PK)-\d+\b`)
)

func briefPreflight(r *Run, args []string, flags Flags) (any, error) {
	id := args[0]
	if !ticketShape.MatchString(id) {
		return nil, usageFail(id+" is not a ticket id", "x brief preflight <FRM-N|BYT-N>")
	}
	repo, err := repoRoot(flags, "x brief preflight "+id+" --repo <path>")
	if err != nil {
		return nil, err
	}
	r.Open(id)

	var body string
	if err := r.Step("read", "the ticket body", func() (string, error) {
		actor, err := actorOf(Flags{})
		if err != nil {
			return "", err
		}
		issue, err := fetchBody(actor, id)
		if issue.Description != nil {
			body = *issue.Description
		}
		return plural(strings.Count(body, "\n")+1, "line"), err
	}); err != nil {
		return nil, err
	}
	spec := ticketSpecOf(id, repo)
	paths, section := spec.binding()
	if len(paths) > 1 {
		return nil, &Fail{Refused: true, Msg: id + " has a section in " + specList(paths) + " — one spec binds a ticket",
			Next: "remove the stale section, then x brief preflight " + id + " --repo " + repo}
	}
	read, err := preflightFindings(repo, id, body, paths, section, r.Step)
	if err != nil {
		return nil, err
	}
	found, exits, from, fix := read.found, read.exits, read.from, read.fix
	// a moved text is a finding of its own; a clio step has no spec, and a ticket already sent to its lane was read as it started
	if why := spec.unsealed(id, body); why != "" && spec.bound == nil && !isLaneMain(body) && !opensLine(body, heldDispatch(body)) {
		seal := "`wish: " + id + " · body " + bodySignHash(body) + "`"
		if len(spec.sections) == 0 {
			fix = "write «## " + id + " — …» in .scratch/<feature>/spec.md, its exit lines and the line " + seal
		} else {
			fix = "write the line " + seal + " in " + from
		}
		found = append(found, finding{1 + strings.Count(section, "\n") - strings.Count(strings.TrimLeft(section, "\n"), "\n"), "seal", "spec", why + ": " + fix})
	}

	// a ticket's commit has no line, so it sorts after every line
	slices.SortStableFunc(found, func(a, b finding) int { return cmp.Compare(lineOrLast(a), lineOrLast(b)) })
	if len(found) > 0 {
		r.Show(findingRows(found, r.board.inner()-nameCell-2), nameCell+2)
		msg := []string{plural(len(found), "problem") + " in " + from}
		// on the first line, so every later line stays a finding to a reader of them
		if read.isMainStale {
			msg[0] += " (" + mainStale + ")"
		}
		for _, f := range found {
			if f.Line == 0 {
				msg = append(msg, fmt.Sprintf("%s commit %s — %s", f.Kind, f.What, f.Why))
				continue
			}
			msg = append(msg, fmt.Sprintf("line %d: %s %s — %s", f.Line, f.Kind, f.What, f.Why))
		}
		return nil, &Fail{Refused: true, Msg: strings.Join(msg, "\n"), Next: fix}
	}
	done := fmt.Sprintf("ok: %s from %s, numbered, each with a surface", plural(exits, "exit line"), from)
	data := ordered{{"ticket", id}, {"exits", exits}, {"from", from}, {"repo", repo}}
	if read.isMainStale {
		done += " — " + mainStale
		data = append(data, kv{"main", mainStale})
	}
	r.Done(done, "")
	return data, nil
}

// what the checks read of a ticket's text against its lane spec: the findings, the exit lines counted, and where they were read from
type preflightRead struct {
	found     []finding
	exits     int
	from, fix string
	// the fetch failed, so the main checks read the last one
	isMainStale bool
}

// the runner a check's steps go through: a verb's own board in preflight, none in a dispatch
type stepFunc func(name, doing string, work func() (string, error)) error

// preflightFindings runs every check of a ticket's text, `x brief preflight` and `x lane dispatch` both: the exit lines bind where
// the seal wrote them, the lane spec's section for this ticket, else the ticket's own text; paths names every spec holding a section
func preflightFindings(repo, id, body string, paths []string, section string, step stepFunc) (preflightRead, error) {
	exitText, from, fix := body, id, "x linear body "+id
	if section != "" {
		exitText, from, fix = section, home(paths[0])+" § "+id, "edit "+home(paths[0])
	}
	lines := briefLines(exitText)

	var found []finding
	exits := 0
	if err := step("lint", "the exit lines, the done test's numbers and the grill words", func() (string, error) {
		// the raw lines, headings included: a heading is the likeliest place for «redesign»; the spec's section too
		// the ticket's closing ## signed block is its history, which may name another ticket's redesign
		plan := body
		if above, _, ok := signedBlock(body); ok {
			plan = above
		}
		sources := []struct{ text, where string }{{plan, ""}}
		if exitText != body {
			sources = append(sources, struct{ text, where string }{exitText, " (spec)"})
			sources[0].where = " (ticket)"
		}
		for _, source := range sources {
			for i, text := range strings.Split(source.text, "\n") {
				// a W-line quotes dima's wish, whose words may name a redesign the lane was shaped from
				if wishItem.MatchString(text) {
					continue
				}
				if grill := grillWord.FindString(quotedText.ReplaceAllString(text, "")); grill != "" {
					found = append(found, finding{i + 1, "grill", grill + source.where, "a simplify / redesign / rework wants a grill before a lane"})
				}
			}
		}
		for _, line := range lines {
			if !line.exit {
				continue
			}
			exits++
			if !numbered.MatchString(line.text) {
				found = append(found, finding{line.n, "lint", "exit line", "has no number for sixth sense to grade it by"})
			}
			if !namesSurface(line.group) {
				found = append(found, finding{line.n, "lint", "exit line", "names no surface (a path, a port or a command in backticks) and no «post-merge»"})
			}
			if twoOwners(line.group) {
				found = append(found, finding{line.n, "lint", "exit line", "has two owners, clio and codie: sixth sense cannot read clio's half, so split it"})
			}
		}
		if exits == 0 {
			found = append(found, finding{1, "lint", "## exit", "the ticket has no exit lines"})
		}
		found = append(found, doneTestFindings(body, lines, exitText != body)...)
		if line, recorded, signed := sealDrift(section, id, body); recorded != "" {
			found = append(found, finding{line, "seal", "wish: line", "records body " + recorded + ", the ticket's text hashes to body " + signed + ": the ticket's text moved since the seal: read what changed, fold it into the section, then set the hash"})
		}
		if len(paths) == 1 {
			if spec, err := os.ReadFile(paths[0]); err == nil && !strings.Contains(string(spec), "## Problem Statement") {
				found = append(found, finding{1, "lint", "## Problem Statement", "the spec never ran matt's to-spec: read its SKILL.md and add its sections"})
			}
		}
		return plural(exits, "exit line"), nil
	}); err != nil {
		return preflightRead{}, err
	}

	if err := step("verbs", "each x verb and flag the exit lines name", func() (string, error) {
		before := len(found)
		found = append(found, xCommandFindings(exitText, verbs)...)
		return plural(len(found)-before, "finding"), nil
	}); err != nil {
		return preflightRead{}, err
	}

	if err := step("resolve", "each exit-line command resolves here, none is run", func() (string, error) {
		before := len(found)
		found = append(found, resolveFindings(exitText, repo)...)
		return plural(len(found)-before, "finding"), nil
	}); err != nil {
		return preflightRead{}, err
	}

	var shipped []string
	var isMainStale bool
	ticketLog := sync.OnceValue(func() []touchedCommit { return touchedCommits(repo, id) })
	if err := step("main", "what origin/main already holds", func() (string, error) {
		isMainStale = !fetchMain(repo)
		before := len(found)
		verbsOnMain := mainVerbs(repo)
		landed := landedCommits(repo, exitText)
		shipped = slices.DeleteFunc(ticketCommits(repo, id), func(commit string) bool { return isLanded(landed, commit) })
		for _, line := range lines {
			if !line.exit {
				continue
			}
			for _, at := range codeSpan.FindAllStringSubmatchIndex(line.group, -1) {
				token := strings.TrimSpace(line.group[at[2]:at[3]])
				if verb := verbOf(token, verbsOnMain); verb != "" {
					if !claimsToAdd(line.group, at[0], at[1]) {
						continue
					}
					found = append(found, finding{line.n, "main", "x " + verb, "is already a verb on main — does this line already hold?"})
				} else if isPathLike(token) && len(shipped) > 0 {
					if commit := touchedBy(ticketLog(), token); commit != "" {
						found = append(found, finding{line.n, "main", token, "already changed on main for " + id + " in " + commit})
					}
				}
			}
		}
		for _, commit := range shipped {
			found = append(found, finding{0, "main", commit, "main already carries a commit for " + id})
		}
		note := fmt.Sprintf("%s, %s on main", plural(len(found)-before, "finding"), plural(len(shipped), "commit"))
		if isMainStale {
			note += ", " + mainStale
		}
		return note, nil
	}); err != nil {
		return preflightRead{}, err
	}
	return preflightRead{found, exits, from, fix, isMainStale}, nil
}

// what a preflight says when its fetch failed, so «nothing on main» is read as old data
const mainStale = "main not refreshed"

// how long a fetch of main serves the preflights after it, so one queue check fetches once
const mainFreshFor = time.Minute

// fetchMain refreshes origin/main unless FETCH_HEAD shows a fetch of it inside mainFreshFor; false when the fetch failed
func fetchMain(repo string) bool {
	if head, _ := gitIn(repo, "rev-parse", "--git-path", "FETCH_HEAD"); head.ok {
		file := head.out
		if !filepath.IsAbs(file) {
			file = filepath.Join(repo, file)
		}
		if info, err := os.Stat(file); err == nil && time.Since(info.ModTime()) < mainFreshFor {
			if raw, err := os.ReadFile(file); err == nil && strings.Contains(string(raw), "branch 'main' of ") {
				return true
			}
		}
	}
	got, _ := gitIn(repo, "fetch", "-q", "origin", "main")
	return got.ok
}

// the specs a ticket has a section in, named by path
func specList(paths []string) string {
	shown := make([]string, len(paths))
	for i, p := range paths {
		shown[i] = home(p)
	}
	return plural(len(paths), "lane spec") + ": " + strings.Join(shown, ", ")
}

// sealRecorded is the hash the spec section's `wish:` line records for a ticket and the line it sits on, "" when it records none: the
// one after the ticket's own id, else the line's first, which an umbrella's section holds. a joint section seals each ticket its
// heading names by its own hash, `wish: FRM-1 · body <hash> · FRM-2 · body <hash>`
func sealRecorded(section, id string) (line int, recorded string) {
	heading := ""
	for i, text := range strings.Split(section, "\n") {
		if heading == "" {
			heading = text
		}
		if !strings.HasPrefix(text, "wish:") {
			continue
		}
		named := ticketNamed.FindAllStringIndex(text, -1)
		for at, name := range named {
			own := text[name[1]:]
			if at+1 < len(named) {
				own = text[name[1]:named[at+1][0]]
			}
			if found := signHash.FindStringSubmatch(own); found != nil && text[name[0]:name[1]] == id {
				return i + 1, found[1]
			}
		}
		if head := chunkHeading.FindStringSubmatch(heading); head != nil && strings.Contains(head[1], " + ") {
			return 0, ""
		}
		if found := signHash.FindStringSubmatch(text); found != nil {
			return i + 1, found[1]
		}
		break
	}
	return 0, ""
}

// sealDrift is the spec section's recorded seal hash when the ticket's current text, above its closing ## signed, hashes to another
// in none of the forms a sign holds; signed is the hash a re-seal would set
func sealDrift(section, id, ticket string) (line int, recorded, signed string) {
	line, recorded = sealRecorded(section, id)
	text := ticket
	if above, _, ok := signedBlock(ticket); ok {
		text = above
	}
	if recorded == "" || slices.Contains(signForms(text), recorded) {
		return 0, "", ""
	}
	return line, recorded, bodySignHash(ticket)
}

// the section of a lane spec, `.scratch/<feature>/spec.md`, headed by the ticket's id, blank lines standing in
// for the file above it so a finding's line is the spec's own; paths names every spec holding one
func laneSpecSection(repo, id string) (paths []string, section string) {
	hits := specSections(repo, id)
	for _, hit := range hits {
		if !slices.Contains(paths, hit.path) {
			paths = append(paths, hit.path)
		}
	}
	if len(hits) > 0 {
		section = hits[0].section
	}
	return paths, section
}

// one section of a spec, and the file it sits in
type specHit struct{ path, section string }

// specSections is every section a repo's lane specs hold for id, in file order: an h2 of the id wins over an h1 in one file, and a
// repeated heading counts again; a worktree reads the main checkout's specs beside its own, since .scratch/ is gitignored
func specSections(repo, id string) []specHit {
	specs, _ := filepath.Glob(filepath.Join(repo, ".scratch", "*", "spec.md"))
	// a stale copy of the same section in both refuses as two specs
	if common, linked, err := worktreeOf(repo); err == nil && linked {
		main, _ := filepath.Glob(filepath.Join(filepath.Dir(common), ".scratch", "*", "spec.md"))
		specs = append(specs, main...)
	}
	h2, h1 := specHeadAt("##", id), specHeadAt("#", id)
	var hits []specHit
	for _, spec := range specs {
		raw, err := os.ReadFile(spec)
		if err != nil {
			continue
		}
		text := string(raw)
		heads, next := h2.FindAllStringIndex(text, -1), nextH1OrH2
		if heads == nil {
			heads, next = h1.FindAllStringIndex(text, -1), nextH1
		}
		for _, at := range heads {
			rest := text[at[1]:]
			if end := next.FindStringIndex(rest); end != nil {
				rest = rest[:end[0]]
			}
			hits = append(hits, specHit{spec, strings.Repeat("\n", strings.Count(text[:at[0]], "\n")) + text[at[0]:at[1]] + rest})
		}
	}
	return hits
}

// a spec heading of id, an h1 or an h2, a joint one included: `## FRM-436 + FRM-424 — …` heads both tickets' section
func specHead(id string) *regexp.Regexp { return specHeadAt("##?", id) }

func specHeadAt(marks, id string) *regexp.Regexp {
	return regexp.MustCompile(`(?m)^` + marks + ` (?:(?:FRM|BYT|PK)-\d+ \+ )*` + regexp.QuoteMeta(id) + `\b.*$`)
}

// an h1 section runs to the next h1, so its own h2s stay inside it; an h2 one to the next h2 or h1
var (
	nextH1     = regexp.MustCompile(`(?m)^# `)
	nextH1OrH2 = regexp.MustCompile(`(?m)^##? `)
)

// xCommandFindings checks every `x …` command the exit lines name against the registry, statically:
// nothing in the ticket runs. a span the ticket marks (new) is exempt, and so is a flag marked (new)
func xCommandFindings(body string, registry []Verb) []finding {
	var found []finding
	seen := map[string]bool{}
	refs, newSpans, newFlags := exitCommands(body)
	for _, ref := range refs {
		if declaredNew(ref.text, newSpans) {
			continue
		}
		for _, f := range xSegmentFindings(ref, registry, newFlags) {
			if key := fmt.Sprint(f.Line, f.Kind, f.What); !seen[key] {
				seen[key] = true
				found = append(found, f)
			}
		}
	}
	return found
}

// `x lane dispatch FRM-1 --session s1` is the lane's own once `x lane dispatch <ticket> --session <sid>` (new)
// sits anywhere in the spec: the declared verb path is its words before the first placeholder, option or flag
func declaredNew(span string, newSpans map[string]bool) bool {
	words := strings.Fields(span)
	for declared := range newSpans {
		path := strings.Fields(declared)
		if cut := slices.IndexFunc(path, func(w string) bool { return strings.ContainsAny(w[:1], "<[-") }); cut >= 0 {
			path = path[:cut]
		}
		if len(path) >= 2 && len(words) >= len(path) && slices.Equal(words[:len(path)], path) {
			return true
		}
	}
	return false
}

// a placeholder or a quoted argument, as one word no file check reads
const argMark = "\x00arg\x00"

var (
	// the first words that make a span a command; any other span (`match`, `## signed`, `spec:`) is a value
	commandHeads = []string{"node", "go", "git", "gh", "rg", "jq"}
	// a remote-tracking ref (`origin/main`) is a git revision, never a file
	remoteRef = regexp.MustCompile(`^(?:origin|upstream)/`)
)

// a word preflight checks on disk: a path with a slash, never a placeholder, a glob, a go package pattern,
// a git ref (`HEAD:x/go/main.go`), a range (`origin/main..HEAD`) or a variable left after ~ and $HOME expand
func fileArgument(word string) bool {
	switch {
	case strings.Contains(word, argMark), strings.ContainsAny(word, "*"), strings.Contains(word, ".."),
		strings.Contains(expandHome(word), "$"), strings.Contains(word, ":") && !lineRef.MatchString(word):
		return false
	}
	return strings.Contains(word, "/") && isPathLike(word)
}

// fileRun is the path `bun <file>` or `bun run <file>` starts; empty for a script, a builtin or a flag first
func fileRun(words []string) string {
	i := 1
	if i < len(words) && words[i] == "run" {
		i++
	}
	if i < len(words) && scriptFileRun.MatchString(words[i]) && fileArgument(words[i]) {
		return words[i]
	}
	return ""
}

// resolveFindings reds an exit-line command that cannot run here: a bun or pnpm script its package lacks, a head off
// the PATH, a file argument or script that does not exist. it resolves and never executes: an unattended
// preflight must not write. `x` spans are the verbs step's
func resolveFindings(body, repo string) []finding {
	var found []finding
	files := repoFiles(repo)
	refs, newSpans, _ := exitCommands(body)
	for _, ref := range refs {
		if declaredNew(ref.text, newSpans) {
			continue
		}
		// a placeholder or a quoted argument becomes one marked word no file check reads; «_» stays a name's own
		for _, segment := range shellSep.Split(argument.ReplaceAllString(ref.text, argMark), -1) {
			words := strings.Fields(segment)
			if len(words) == 0 {
				continue
			}
			head := words[0]
			switch {
			case head == "x":
				continue
			case head == "bun" || head == "pnpm":
				if _, err := exec.LookPath(head); err != nil {
					found = append(found, finding{ref.line, "command", head, "not on the PATH"})
				} else if kind, why := scriptMissing(strings.Join(words, " "), repo); kind != "" {
					found = append(found, finding{ref.line, kind, strings.Join(words[:min(2, len(words))], " "), why})
				} else if file := fileRun(words); file != "" {
					if kind, why := pathMissing(file, repo, files); kind != "" {
						found = append(found, finding{ref.line, kind, file, why})
					}
				}
				continue
			case slices.Contains(commandHeads, head):
				if _, err := exec.LookPath(head); err != nil {
					found = append(found, finding{ref.line, "command", head, "not on the PATH"})
					continue
				}
			// a lone `docs/nope.md` or `/clear` names a thing; only a script runs
			case strings.Contains(head, "/") && scriptFile.MatchString(head):
				if kind, why := pathMissing(head, repo, files); kind != "" {
					found = append(found, finding{ref.line, kind, head, why})
				}
			default:
				continue
			}
			for i, word := range words {
				if i == 0 || strings.HasPrefix(word, "-") || valueFlags[words[i-1]] || !fileArgument(word) ||
					(head == "git" && remoteRef.MatchString(word)) {
					continue
				}
				if kind, why := pathMissing(word, repo, files); kind != "" {
					found = append(found, finding{ref.line, kind, word, why})
				}
			}
		}
	}
	return found
}

type commandRef struct {
	line int
	text string
}

// the commands of the exit sections: backticked spans and fenced lines. a span followed by (new) is
// declared by the ticket anywhere in its body, not only under exit
func exitCommands(body string) (refs []commandRef, newSpans, newFlags map[string]bool) {
	newSpans, newFlags = map[string]bool{}, map[string]bool{}
	inExit := false
	fenced := fencedLines(body)
	for i, line := range strings.Split(body, "\n") {
		if fenced[i] {
			if inExit && !fenceLine.MatchString(line) {
				refs = append(refs, commandRef{i + 1, strings.TrimPrefix(strings.TrimSpace(line), "$ ")})
			}
			continue
		}
		if heading.MatchString(line) {
			inExit = strings.Contains(strings.ToLower(line), "exit")
			continue
		}
		for _, at := range codeSpan.FindAllStringSubmatchIndex(line, -1) {
			span := strings.TrimSpace(line[at[2]:at[3]])
			switch {
			case newMark.MatchString(line[at[1]:]) && strings.HasPrefix(span, "x "):
				newSpans[span] = true
			case newMark.MatchString(line[at[1]:]):
				for word := range strings.FieldsSeq(span) {
					if name := flagName(word); name != "" {
						newFlags[name] = true
					}
				}
			case inExit:
				refs = append(refs, commandRef{i + 1, span})
			}
		}
	}
	return refs, newSpans, newFlags
}

// `--dry=yes` → dry; "" for a word that is no flag, a bare - or the -- that ends the flags
func flagName(word string) string {
	if !strings.HasPrefix(word, "-") {
		return ""
	}
	name, _, _ := strings.Cut(strings.TrimLeft(word, "-"), "=")
	return name
}

func xSegmentFindings(ref commandRef, registry []Verb, newFlags map[string]bool) []finding {
	var found []finding
	for _, segment := range shellSep.Split(argument.ReplaceAllString(ref.text, "_"), -1) {
		words := strings.Fields(segment)
		if len(words) == 0 || words[0] != "x" {
			continue
		}
		found = append(found, xWalk(ref.line, words[1:], registry, newFlags)...)
	}
	return found
}

// the walk consumes registry tokens: after a family the next word must be one of its verbs
func xWalk(line int, words []string, registry []Verb, newFlags map[string]bool) []finding {
	hasPrefix := func(name string) bool {
		return slices.ContainsFunc(registry, func(v Verb) bool { return v.Name == name || strings.HasPrefix(v.Name, name+" ") })
	}
	isVerb := func(name string) bool {
		return slices.ContainsFunc(registry, func(v Verb) bool { return v.Name == name })
	}
	current := ""
	for _, word := range words {
		if strings.HasPrefix(word, "-") {
			continue
		}
		next := strings.TrimSpace(current + " " + word)
		if hasPrefix(next) {
			current = next
			continue
		}
		if isVerb(current) || word == "_" {
			break
		}
		if first, _, _ := strings.Cut(current, " "); familyOf(first).RawDoor != "" {
			return nil
		}
		return []finding{{line, "verb", strings.TrimSpace("x " + next), "no such x verb (x --help lists them)"}}
	}
	verb, _, ok := findVerb(strings.Fields(current))
	if !ok || verb.Name != current {
		return nil
	}
	var found []finding
	for _, word := range words {
		if word == "--" {
			break
		}
		name := flagName(word)
		if name == "" || name == "h" || slices.Contains(globalFlagNames, name) || newFlags[name] {
			continue
		}
		if _, own := verb.Flags[name]; !own {
			found = append(found, finding{line, "flag", strings.SplitN(word, "=", 2)[0], "x " + verb.Name + " has no such flag (x schema " + verb.Name + " lists them)"})
		}
	}
	return found
}

// the verb names on origin/main, read from git: the running x may be a worktree's, which already
// holds the verbs a ticket asks for. the ticket's repo holds x when it is frame; any other repo reads frame's
func mainVerbs(repo string) []string {
	got, _ := gitIn(repo, "show", "origin/main:x/go/registry.json")
	if !got.ok {
		got, _ = gitIn(frameRoot(), "show", "origin/main:x/go/registry.json")
	}
	var registry struct {
		Verbs []struct {
			Name string `json:"name"`
		} `json:"verbs"`
	}
	if !got.ok || json.Unmarshal([]byte(got.out), &registry) != nil {
		return nil
	}
	names := make([]string, 0, len(registry.Verbs))
	for _, verb := range registry.Verbs {
		names = append(names, verb.Name)
	}
	return names
}

// a verb already on main is a finding only where the line claims to add it; a verb named as a tool is not
var addClaim = regexp.MustCompile(`(?i)\b(?:adds?|new verb|introduc(?:e|es|ed))\b`)

// the claim word sits within 40 bytes of the span, on either side
func claimsToAdd(group string, from, to int) bool {
	before := group[max(0, from-40):from]
	after := group[to:min(len(group), to+40)]
	return addClaim.MatchString(before) || addClaim.MatchString(after)
}

// verbOf answers the verb an `x …` token calls, two words before one: `x lane review <pr>` → lane review
func verbOf(token string, verbs []string) string {
	words := strings.Fields(token)
	if len(words) < 2 || words[0] != "x" {
		return ""
	}
	for n := min(2, len(words)-1); n >= 1; n-- {
		if name := strings.Join(words[1:1+n], " "); slices.Contains(verbs, name) {
			return name
		}
	}
	return ""
}

// what an exit line is graded by: a surface to look at, or a word that it is read after the merge
func namesSurface(group string) bool {
	return surface.MatchString(group) || postMerge.MatchString(group)
}

// clio's half beside a surface outside _clio/ (FRM-355's exit 6 always graded «pending»)
func twoOwners(group string) bool {
	// a quoted «clio» is a word, never an owner; a backticked _clio/ path or clio:* skill is clio's half
	clios, others := clioWord.MatchString(quotedText.ReplaceAllString(group, "")), false
	for _, match := range codeSpan.FindAllStringSubmatch(group, -1) {
		if span := strings.TrimSpace(match[1]); span == "clio" || strings.HasPrefix(span, "_clio/") || strings.HasPrefix(span, "clio:") {
			clios = true
		} else {
			others = true
		}
	}
	return clios && others
}

func lineOrLast(f finding) int {
	if f.Line == 0 {
		return math.MaxInt
	}
	return f.Line
}

// the line that says whose a commit is: «step 3 of», «step 53a of», «steps 51 to 52g of»; «slice C of», «slice 6b of»,
// «slices B and C of», «slice D rider of»; the id and its not-a-digit end follow
const (
	stepWords      = `steps? [0-9]+[a-z]?( to [0-9]+[a-z]?)? of `
	sliceWords     = `slices? [A-Z0-9][0-9]*[a-z]?( (and|to) [A-Z0-9][0-9]*[a-z]?)?( rider)? of `
	stepLinePrefix = `(` + stepWords + `|` + sliceWords + `)`
)

// a slice counts where it leads a line or a clause, never where another ticket's line only mentions it
func ticketLine(id string) string {
	return `(ticket: |` + stepWords + `|(^|[-:] )` + sliceWords + `)` + id + `([^0-9]|$)`
}

// ticketCommits lists origin/main's commits for id: a squashed pr's body carries «ticket: <id>», a quick lane's
// body «step 3 of <id>» or «slice C of <id>» (x:cmt § 3), an older one its subject's parenthetical, «(FRM-459 step 20)»
func ticketCommits(repo, id string) []string {
	var commits []string
	if got, _ := gitIn(repo, "log", "origin/main", "-E", "--grep="+ticketLine(id), "--format=%h %s"); got.ok && got.out != "" {
		commits = strings.Split(got.out, "\n")
	}
	inSubject := regexp.MustCompile(`\([^)]*\b` + regexp.QuoteMeta(id) + `([^0-9]|$)`)
	got, _ := gitIn(repo, "log", "origin/main", "-F", "--grep="+id, "--format=%h %s")
	if !got.ok || got.out == "" {
		return commits
	}
	for line := range strings.SplitSeq(got.out, "\n") {
		if _, subject, _ := strings.Cut(line, " "); inSubject.MatchString(subject) && !slices.Contains(commits, line) {
			commits = append(commits, line)
		}
	}
	return commits
}

// a commit of a ticket on origin/main: its `<hash> <subject>` line and the files it changed
type touchedCommit struct {
	line  string
	files []string
}

// touchedCommits lists origin/main's commits that carry id's ticket line, newest first, a rename as both its paths
func touchedCommits(repo, id string) []touchedCommit {
	got, _ := gitIn(repo, "-c", "core.quotepath=off", "log", "origin/main", "-E", "--grep="+ticketLine(id),
		"--format=%x00%h %s", "--name-only", "--no-renames", "--diff-merges=c")
	if !got.ok {
		return nil
	}
	var commits []touchedCommit
	for entry := range strings.SplitSeq(got.out, "\x00") {
		if entry == "" {
			continue
		}
		line, files, _ := strings.Cut(strings.TrimSpace(entry), "\n")
		commits = append(commits, touchedCommit{line, strings.Fields(strings.ReplaceAll(files, " ", "\x01"))})
	}
	return commits
}

// touchedBy is the newest of commits that changed a file the path names at any depth, as git's `:(glob)**/<path>` does
func touchedBy(commits []touchedCommit, token string) string {
	named := strings.TrimSuffix(lineRef.ReplaceAllString(token, ""), "/")
	if named == "" {
		return ""
	}
	pattern := path.Clean("**/" + named)
	for _, commit := range commits {
		for _, file := range commit.files {
			file = strings.ReplaceAll(file, "\x01", " ")
			// a `..` can clean the wildcard away: git then reads a plain path, a dir's files included
			if !strings.ContainsAny(pattern, "*?[") {
				if file == pattern || strings.HasPrefix(file, pattern+"/") {
					return commit.line
				}
			} else if globMatch(strings.Split(pattern, "/"), strings.Split(file, "/")) {
				return commit.line
			}
		}
	}
	return ""
}

// globMatch matches a whole path segment by segment: `*` and `?` stay inside one, a `**` segment spans any number
func globMatch(pattern, file []string) bool {
	if len(pattern) == 0 {
		return len(file) == 0
	}
	if pattern[0] == "**" {
		if len(pattern) == 1 {
			return len(file) > 0
		}
		for i := range file {
			if globMatch(pattern[1:], file[i:]) {
				return true
			}
		}
		return false
	}
	if len(file) == 0 {
		return false
	}
	ok, _ := path.Match(pattern[0], file[0])
	return ok && globMatch(pattern[1:], file[1:])
}
