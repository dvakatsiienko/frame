package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// brief check reads a spawn brief the way codie will: every backticked thing it names must exist in
// the repo, and its exit lines must be checkable. prose is never checked. a pass writes a stamp keyed
// by the brief's hash, which a spawn guard can ask for (FRM-311)

type finding struct {
	Line int    `json:"line"`
	Kind string `json:"kind"`
	What string `json:"what"`
	Why  string `json:"why"`
}

type briefLine struct {
	n    int
	text string
	exit bool
	// an exit line with its indented given/when/then children, checked as one
	group string
}

// «message», «report», «reply» and «answer» are nouns too, so they count only with someone after them
const sendWord = `\b(?:(?:send|ping|tell)s?\b|(?:message|report|reply|answer)s? (?:to )?(?:me|us|clio|the coordinator|back|with)\b|\b(?:write|give|update|notify)s? (?:me|us|clio|the coordinator)\b|\blets? (?:me|us|clio|the coordinator) know\b|\bkeeps? (?:me|us|clio|the coordinator) (?:posted|updated|informed)\b)`

var (
	codeSpan   = regexp.MustCompile("`([^`\n]+)`")
	ticketID   = regexp.MustCompile(`\b(?:FRM|BYT|DOT)-\d+\b`)
	heading    = regexp.MustCompile(`^\s*(#{1,6}\s|\*\*[^*]+\*\*\s*:?\s*$)`)
	listItem   = regexp.MustCompile(`^\s*(?:[-*+]|\d+[.)])\s+`)
	rate       = regexp.MustCompile(`\d+(?:\.\d+)?\s?%`)
	sampleSize = regexp.MustCompile(`(?i)\bn\s*(?:=|≥|>=|>)\s*\d|\bminimum n\b|\bn of\b|\bof\s+\d+\b|\bout of\b|\d+\s*/\s*\d+|\b\d+\s+(?:runs?|calls?|samples?|sessions?|prs?|tickets?|briefs?)\b`)
	surface    = regexp.MustCompile("`[^`]+`|https?://|localhost:\\d+|:\\d{2,5}\\b")
	// a path into clio's home, a glob or brace one too; the fence naming `_clio/` alone, a quote, paren or sentence's
	// end after it, is no path into it
	clioPath  = regexp.MustCompile("(?:^|[^\\w])_clio/(?:[^\\s`'\")»,;:.]|\\.[^\\s])")
	relayed   = regexp.MustCompile(`(?i)\bdima\b[^.\n]{0,24}\b(?:approved|approves|said yes|agreed|signed off|ok'?d)\b`)
	stampTime = regexp.MustCompile(`\b\d{1,2}:\d{2}\b|\d{4}-\d{2}-\d{2}`)
	newMark   = regexp.MustCompile(`^\s*\((?:new|to build)\)`)
	fileLike  = regexp.MustCompile(`^[\w.@~-]+\.(?:md|mdx|ts|tsx|js|mjs|go|json|jsonc|sh|zsh|yml|yaml|toml|swift|css|html|txt|plist|py|svg|png)$`)
	lineRef   = regexp.MustCompile(`(:\d+(?:-\d+)?|#[\w-]+)$`)
	npmScoped = regexp.MustCompile(`^@[a-z0-9][\w.-]*/[a-z0-9][\w.-]*(?:@[\w.^~-]+)?$`)
	// a cc slash command (`/clear`, `/clio:boot`) is one segment from the root: never a path to check
	slashCommandToken = regexp.MustCompile(`^/[a-z][\w:-]*$`)
	// a file or dir of one mod, never the mods dir alone: a fence names that
	modPath     = regexp.MustCompile(`plugin-x/mods/x-mod-[\w-]+`)
	branchShape = regexp.MustCompile(`^(?:scratch|codie|worktree|claude)/[\w.+-]+$`)
	jevWord     = regexp.MustCompile(`(?i)\bjev\b`)
	reuseWord   = regexp.MustCompile(`(?i)\breus(?:e|es|ed|ing)\b`)
	keepWord    = regexp.MustCompile(`(?i)\bkeep(?:s|ing)?\b`)
	// the fleet's messaging contract (FRM-686): a member sends a question, a finished chunk or a block, never a receipt or a
	// per-step line; a line that says «never» or «no» states the rule
	receiptAsk = regexp.MustCompile(`(?i)(?:` + sendWord + `)[^.;\n]{0,50}?\b(?:receipts?|acks?|progress|sw done|status (?:line|ping|update)s?|(?:per|each|every) (?:step|commit|push|slice|edit))\b|\b(?:report|post|share|give)s? (?:(?:me|us|clio|the coordinator) )?(?:a |the |your )?(?:step-by-step )?(?:status|progress)\b|\bconfirms? (?:the )?receipt\b|\backnowledges? (?:every|each|all|the) messages?\b|\b(?:per|each|every) (?:step|commit|push|slice|edit)\b[^.;\n]{0,50}(?:` + sendWord + `)`)
	noAsk      = regexp.MustCompile(`(?i)\b(?:no|never|not|nothing|without|only|unless)\b|n['’]t\b`)
	doneAsk    = regexp.MustCompile(`(?i)\b(?:send|ping|message|report|reply|answer)s?\b[^.;\n]{0,50}\[done\]`)
	inProgress = regexp.MustCompile(`(?i)\bin progress\b`)
	helgaHead  = regexp.MustCompile(`(?i)^[^\pL\d]*helga(?:[^\pL\d'’]|$)|(?:use the (?:x:)?|/x:)crew-helga\b`)
	clauseHead = regexp.MustCompile(`(?:[^.;:]|:[^ .;:]){0,60}$`)
	// the brief marks itself: on its first line, at a line's start or in backticks
	blocking   = regexp.MustCompile("(?i)^\\W*blocking\\b|`blocking`")
	firstBlock = regexp.MustCompile(`(?i)\bblocking\b`)
	nonBlock   = regexp.MustCompile(`(?i)(?:\bnon[- ]?|\bnot |n['’]t )blocking\b`)
	otherPush  = regexp.MustCompile(`(?i)\b(?:clio|the coordinator|dima)\s+(?:will\s+|then\s+)?push(?:es)?\b`)
	// a skill however it is named: prefixed, a slash command, «the <name> skill», or any hyphenated word (`to-tickets`);
	// a word naming no skill reads no file
	skillName  = regexp.MustCompile("(?:\\b(?:x:|mattpocock-skills:|matt's `?)|(?:^|\\s)/(?:x:)?)([a-z][\\w-]*)|\\b([a-z][\\w-]*)`? skill\\b|\\b([a-z]+(?:-[a-z]+)+)\\b")
	userQuiz   = regexp.MustCompile(`(?i)quiz the user|until the user approves`)
	quizSkip   = regexp.MustCompile(`(?i)\bskip\b[^\n]*\bquiz`)
	scriptCall = regexp.MustCompile(`^(bun|pnpm)\s+(run\s+)?(?:(?:-s|--silent)\s+)?(?:(-C|--dir|--cwd|--filter)\s+(\S+)\s+)?(?:(?:-s|--silent)\s+)?(run\s+)?([\w:./-]+)`)
	// `bun <file>` and `bun run <file>` run a file, never a script, so no script is looked up for them
	scriptFileRun = regexp.MustCompile(`/|\.[cm]?[jt]sx?$`)
)

// a package manager's own commands are not scripts; bun's count only without `run`
var bunBuiltins = []string{"install", "i", "add", "remove", "update", "outdated", "x", "pm", "ci", "test", "build", "create", "init", "link", "publish", "upgrade", "why", "info", "patch", "exec"}
var pnpmBuiltins = []string{"install", "i", "add", "remove", "update", "exec", "dlx", "create", "link", "outdated", "why", "list", "ls", "store", "env", "view", "info"}

// a pass's stamp is keyed by the sha256 of the brief's raw bytes; brief summon reads the same path
func briefStamp(raw []byte) (sum, stamp string) {
	sum = fmt.Sprintf("%x", sha256.Sum256(raw))
	return sum, filepath.Join(stateDir(), "briefs", sum+".json")
}

func briefCheck(r *Run, args []string, flags Flags) (any, error) {
	path := args[0]
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, usageFail("no brief at "+path, "x brief check <brief.md> --repo <path>")
	}
	repo, err := repoRoot(flags, "x brief check <brief.md> --repo <path>")
	if err != nil {
		return nil, err
	}
	abs, _ := filepath.Abs(path)
	sum, stamp := briefStamp(raw)
	r.Open(home(repo))

	var lines []briefLine
	tokens := map[string]int{}
	var order []string
	ids := map[string]int{}
	if err := r.Step("read", "the backticked names and ticket ids", func() (string, error) {
		lines = briefLines(string(raw))
		for _, line := range lines {
			for _, at := range codeSpan.FindAllStringSubmatchIndex(line.text, -1) {
				token := strings.TrimSpace(line.text[at[2]:at[3]])
				if token == "" || newMark.MatchString(line.text[at[1]:]) {
					continue
				}
				if _, seen := tokens[token]; !seen {
					tokens[token] = line.n
					order = append(order, token)
				}
			}
			for _, id := range ticketID.FindAllString(line.text, -1) {
				if _, seen := ids[id]; !seen {
					ids[id] = line.n
				}
			}
		}
		return fmt.Sprintf("%s, %s", plural(len(order), "name"), plural(len(ids), "ticket id")), nil
	}); err != nil {
		return nil, err
	}

	var found []finding
	unchecked := []string{}
	if err := r.Step("exist", "each name in "+home(repo), func() (string, error) {
		files := repoFiles(repo)
		for _, token := range order {
			if kind, why := missing(token, repo, files); kind != "" {
				found = append(found, finding{tokens[token], kind, token, why})
			}
		}
		absent, err := missingTickets(ids)
		if err != nil {
			unchecked = append(unchecked, "ticket ids: "+err.Error())
		}
		for _, id := range absent {
			found = append(found, finding{ids[id], "ticket", id, "no such ticket in linear"})
		}
		detail := fmt.Sprintf("%d of %d found", len(order)+len(ids)-len(found), len(order)+len(ids))
		if len(unchecked) > 0 {
			detail += ", ids unchecked"
		}
		return detail, nil
	}); err != nil {
		return nil, err
	}

	lintFound := lint(lines, pluginSkill)
	if err := r.Step("lint", "the exit lines and the rates", func() (string, error) {
		return plural(len(lintFound), "finding"), nil
	}); err != nil {
		return nil, err
	}
	found = append(found, lintFound...)
	slices.SortStableFunc(found, func(a, b finding) int { return a.Line - b.Line })

	if len(found) > 0 {
		r.skip("stamp")
		r.Show(findingRows(found, r.board.inner()-nameCell-2), nameCell+2)
		msg := []string{plural(len(found), "problem") + " in the brief"}
		for _, f := range found {
			msg = append(msg, fmt.Sprintf("line %d: %s %s — %s", f.Line, f.Kind, f.What, f.Why))
		}
		msg = append(msg, "a thing the brief asks to build passes with (new) right after it")
		return nil, &Fail{Refused: true, Msg: strings.Join(msg, "\n"), Next: strings.TrimSpace("x brief check " + quote(path) + " " + repoFlag(flags))}
	}

	if err := r.Step("stamp", "the pass, keyed by the brief's hash", func() (string, error) {
		if err := os.MkdirAll(filepath.Dir(stamp), 0o700); err != nil {
			return "", err
		}
		body, _ := json.Marshal(ordered{{"at", time.Now().UTC().Format(time.RFC3339)}, {"brief", abs}, {"repo", repo}, {"sha256", sum}})
		return home(stamp), os.WriteFile(stamp, body, 0o600)
	}); err != nil {
		return nil, err
	}
	r.Done(fmt.Sprintf("clean: %s checked", plural(len(order)+len(ids), "name")), "")
	return ordered{{"brief", abs}, {"checked", len(order) + len(ids)}, {"repo", repo}, {"sha256", sum}, {"stamp", stamp}, {"unchecked", unchecked}}, nil
}

// the --repo the caller typed, so the next command reads like theirs
func repoFlag(flags Flags) string {
	if repo, _ := flags["repo"].(string); repo != "" {
		return "--repo " + quote(repo)
	}
	return ""
}

func repoRoot(flags Flags, usage string) (string, error) {
	repo, _ := flags["repo"].(string)
	if repo == "" {
		top, err := mustGit("rev-parse", "rev-parse", "--show-toplevel")
		if err != nil {
			return "", usageFail("not in a repo — name one with --repo <path>", usage)
		}
		return top, nil
	}
	abs, err := filepath.Abs(expandHome(repo))
	if err != nil || !exists(abs) {
		return "", usageFail("no repo at "+repo, usage)
	}
	return abs, nil
}

// fenced blocks are code, not names; a list item under a heading that says exit is an exit line
func briefLines(text string) []briefLine {
	var lines []briefLine
	fenced, inExit, exitAt := false, false, -1
	for i, line := range strings.Split(text, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "```") {
			fenced = !fenced
			continue
		}
		if fenced {
			continue
		}
		if heading.MatchString(line) {
			inExit = strings.Contains(strings.ToLower(line), "exit")
			continue
		}
		indented := strings.HasPrefix(line, " ") || strings.HasPrefix(line, "\t")
		if inExit && indented && exitAt >= 0 {
			lines[exitAt].group += "\n" + line
			lines = append(lines, briefLine{n: i + 1, text: line})
			continue
		}
		isExit := inExit && !indented && listItem.MatchString(line)
		if isExit {
			exitAt = len(lines)
		}
		lines = append(lines, briefLine{i + 1, line, isExit, line})
	}
	return lines
}

func expandHome(path string) string {
	for _, prefix := range []string{"~/", "$HOME/", "${HOME}/"} {
		if rest, ok := strings.CutPrefix(path, prefix); ok {
			userHome, _ := os.UserHomeDir()
			return filepath.Join(userHome, rest)
		}
	}
	return path
}

// every tracked and untracked file of the repo once, so a bare file name can match at any depth
func repoFiles(repo string) []string {
	out, err := runCmd(cmdIn(repo, "rg", "--files", "--hidden", "-g", "!.git", "-g", "!node_modules"))
	if err != nil && out.out == "" {
		return nil
	}
	return strings.Split(out.out, "\n")
}

func cmdIn(dir, name string, args ...string) *exec.Cmd {
	c := exec.Command(name, args...)
	c.Dir = dir
	return c
}

// missing names the kind of thing a token is and why it was not found; "" when it exists
func missing(token, repo string, files []string) (kind, why string) {
	switch {
	case strings.Contains(token, "<") || strings.Contains(strings.Fields(token)[0], "://"):
		return "", ""
	case slashCommandToken.MatchString(token):
		return "", ""
	case strings.HasPrefix(token, "x "):
		words := wordsOf(strings.Fields(token)[1:])
		if _, _, ok := findVerb(words); ok || len(words) == 0 || (len(words) == 1 && slices.Contains(families(), words[0])) {
			return "", ""
		}
		return "verb", "no such x verb (x --help lists them)"
	case strings.HasPrefix(token, "bun "), strings.HasPrefix(token, "pnpm "):
		return scriptMissing(token, repo)
	case isPathLike(token):
		kind, why := pathMissing(token, repo, files)
		// a bare file name is a path only when some file carries it: `Explore.md` names a card, never a repo file
		if kind == "" || strings.Contains(token, "/") {
			return kind, why
		}
	}
	first := strings.Fields(token)[0]
	if strings.Contains(token, " ") && !strings.HasPrefix(first, "-") {
		if _, err := exec.LookPath(first); err == nil {
			return "", ""
		}
	}
	if found, _ := runCmd(cmdIn(repo, "rg", "-F", "-q", "--hidden", "-g", "!.git", "-g", "!node_modules", "--", token)); found.ok {
		return "", ""
	}
	return "term", "appears nowhere in the repo"
}

// `brief.go:37` and `FTR.md#brief` name a file, so the line or the anchor comes off first
func isPathLike(token string) bool {
	bare := lineRef.ReplaceAllString(token, "")
	if npmScoped.MatchString(bare) || (branchShape.MatchString(bare) && !fileLike.MatchString(filepath.Base(bare))) {
		return false
	}
	return !strings.Contains(bare, " ") && (strings.Contains(bare, "/") || fileLike.MatchString(bare))
}

func pathMissing(token, repo string, files []string) (string, string) {
	path := strings.TrimSuffix(lineRef.ReplaceAllString(token, ""), "/")
	path = expandHome(path)
	if filepath.IsAbs(path) {
		if matches, _ := filepath.Glob(path); len(matches) > 0 || exists(path) {
			return "", ""
		}
		return "path", "no such path"
	}
	if matches, _ := filepath.Glob(filepath.Join(repo, path)); len(matches) > 0 || exists(filepath.Join(repo, path)) {
		return "", ""
	}
	// a path from a sub-app's root, or a bare file name, matches a file ending in it anywhere
	for _, file := range files {
		if file == path || strings.HasSuffix(file, "/"+path) || strings.HasPrefix(file, path+"/") || strings.Contains(file, "/"+path+"/") {
			return "", ""
		}
	}
	return "path", "no such path in the repo"
}

func scriptMissing(token, repo string) (string, string) {
	match := scriptCall.FindStringSubmatch(token)
	if match == nil {
		return "", ""
	}
	manager, flag, script := match[1], match[3], match[6]
	isRun := match[2] != "" || match[5] != ""
	builtin := slices.Contains(pnpmBuiltins, script)
	if manager == "bun" {
		builtin = !isRun && slices.Contains(bunBuiltins, script)
	}
	// a --filter names a package, not a dir, so its script is not looked up
	if builtin || flag == "--filter" || scriptFileRun.MatchString(script) {
		return "", ""
	}
	dir := expandHome(match[4])
	if !filepath.IsAbs(dir) {
		dir = filepath.Join(repo, dir)
	}
	// a package manager runs a package's bin by name as well as a script
	if exists(filepath.Join(dir, "node_modules/.bin", script)) {
		return "", ""
	}
	manifest := filepath.Join(dir, "package.json")
	raw, err := os.ReadFile(manifest)
	if err != nil {
		return "script", "no package.json at " + home(filepath.Dir(manifest))
	}
	var pkg struct {
		Scripts map[string]string `json:"scripts"`
	}
	_ = json.Unmarshal(raw, &pkg)
	if _, ok := pkg.Scripts[script]; ok {
		return "", ""
	}
	return "script", "no script " + script + " in " + home(manifest)
}

// one linear query for every id: the ones it cannot find come back as errors naming their alias
func missingTickets(ids map[string]int) ([]string, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	names := make([]string, 0, len(ids))
	for id := range ids {
		names = append(names, id)
	}
	slices.Sort(names)
	var query strings.Builder
	query.WriteString("query {")
	for i, id := range names {
		fmt.Fprintf(&query, " t%d: issue(id: %q) { identifier }", i, id)
	}
	query.WriteString(" }")
	out, err := runCmd(exec.Command("linear", "api", query.String()))
	var answer struct {
		Errors []struct {
			Message string `json:"message"`
			Path    []any  `json:"path"`
		} `json:"errors"`
	}
	if jsonErr := json.Unmarshal([]byte(out.out), &answer); jsonErr != nil {
		return nil, fmt.Errorf("linear api did not answer (%v)", cmp.Or(err, jsonErr))
	}
	var absent []string
	for _, e := range answer.Errors {
		if !strings.Contains(e.Message, "not found") || len(e.Path) == 0 {
			return nil, fmt.Errorf("linear api: %s", e.Message)
		}
		var i int
		if _, err := fmt.Sscanf(fmt.Sprint(e.Path[0]), "t%d", &i); err == nil && i < len(names) {
			absent = append(absent, names[i])
		}
	}
	return absent, nil
}

// each rule came from a brief that misled codie (FRM-311); a new miss adds a rule here. skill reads a
// named skill's SKILL.md, "" when there is none
// what a line asks, unless a refusing word stands in its clause before the ask's end
func askedIn(ask *regexp.Regexp, line string) string {
	at := ask.FindStringIndex(line)
	if at == nil {
		return ""
	}
	if noAsk.MatchString(clauseHead.FindString(line[:at[0]]) + line[at[0]:at[1]]) {
		return ""
	}
	return line[at[0]:at[1]]
}

func lint(lines []briefLine, skill func(name string) string) []finding {
	var found []finding
	jevAt, pushAt, modAt, hasBudget, skipsQuiz, namesAuthoring := 0, 0, 0, false, false, false
	doneAt, isHelga, isBlocking, hasText := 0, false, false, false
	var skills []string
	skillAt := map[string]int{}
	for _, line := range lines {
		text := line.text
		// a brief that quotes a rule is not breaking it
		prose := quotedText.ReplaceAllString(text, "")
		if reuseWord.MatchString(prose) && !keepWord.MatchString(prose) {
			found = append(found, finding{line.n, "lint", "reuse", "a «reuse» names what to keep (the worktree, the branch, the context) on the same line"})
		}
		if strings.TrimSpace(text) != "" {
			// a helga brief opens on her name or names her skill
			isHelga = isHelga || (helgaHead.MatchString(text) && (!hasText || strings.Contains(text, "crew-helga")))
			own := nonBlock.ReplaceAllString(text, "")
			isBlocking = isBlocking || blocking.MatchString(own) || (!hasText && firstBlock.MatchString(own))
			hasText = true
		}
		if asked := askedIn(receiptAsk, inProgress.ReplaceAllString(prose, "")); asked != "" {
			found = append(found, finding{line.n, "lint", strings.TrimSpace(asked), "a member sends no receipt and no step line: a question, a finished chunk or a block (x:crew-dna § messages to clio)"})
		}
		if doneAt == 0 && askedIn(doneAsk, text) != "" {
			doneAt = line.n
		}
		if pushAt == 0 && otherPush.MatchString(prose) {
			pushAt = line.n
		}
		for _, match := range skillName.FindAllStringSubmatch(text, -1) {
			name := cmp.Or(match[1], match[2], match[3])
			if !slices.Contains(skills, name) {
				skills = append(skills, name)
				skillAt[name] = line.n
			}
		}
		skipsQuiz = skipsQuiz || quizSkip.MatchString(text)
		if rate.MatchString(text) && !sampleSize.MatchString(text) {
			found = append(found, finding{line.n, "lint", strings.TrimSpace(rate.FindString(text)), "a rate names its minimum n"})
		}
		if line.exit && !surface.MatchString(line.group) {
			found = append(found, finding{line.n, "lint", "exit line", "names no surface: a file, a port or a command in backticks"})
		}
		if clioPath.MatchString(text) {
			found = append(found, finding{line.n, "lint", "_clio/", "a member brief never points into _clio/: a chore there is clio's or a card's"})
		}
		if relayed.MatchString(text) && !stampTime.MatchString(text) {
			found = append(found, finding{line.n, "lint", "dima's approval", "a relayed approval is quoted with its time"})
		}
		if jevAt == 0 && jevWord.MatchString(text) {
			jevAt = line.n
		}
		hasBudget = hasBudget || strings.Contains(strings.ToLower(text), "budget")
		if modAt == 0 && modPath.MatchString(text) {
			modAt = line.n
		}
		namesAuthoring = namesAuthoring || strings.Contains(text, "plugin-authoring")
	}
	// a mod's hooks contract lives in cc's own skill, which no brief router loads for a member
	if modAt > 0 && !namesAuthoring {
		found = append(found, finding{modAt, "lint", "mod path", "a brief that names a cc mod's files names the `plugin-authoring` skill to load first"})
	}
	if doneAt > 0 && isHelga && !isBlocking {
		found = append(found, finding{doneAt, "lint", "[done]", "helga logs her receipts; only a brief that says `blocking` asks her for a [done]"})
	}
	if jevAt > 0 && !hasBudget {
		found = append(found, finding{jevAt, "lint", "jev", "a brief that touches jev names its budget"})
	}
	// 4 round trips on a brief that said «cclio pushes» to a coder whose skill pushes with x lane push (2026-10-06)
	for _, name := range skills {
		if pushAt > 0 && strings.Contains(skill(name), "x lane push") {
			found = append(found, finding{pushAt, "lint", "push", "another member pushes here, but x:" + name + " names `x lane push` as the door"})
			break
		}
	}
	// a coder parked on four asks under to-tickets' «quiz the user» while dima was away (FRM-392, 2026-10-11 12:03)
	for _, name := range skills {
		if !skipsQuiz && userQuiz.MatchString(skill(name)) {
			found = append(found, finding{skillAt[name], "quiz", name, "its step waits on the user's approval; add a line that skips it («skip the quiz step of " + name + "»)"})
		}
	}
	return found
}

// a skill's SKILL.md: plugin-x's own, else matt's newest cached version; "" when there is none
func pluginSkill(name string) string {
	if raw, err := os.ReadFile(filepath.Join(frameRoot(), "home/.claude/plugin-x/skills", name, "SKILL.md")); err == nil {
		return string(raw)
	}
	home, _ := os.UserHomeDir()
	found, _ := filepath.Glob(filepath.Join(home, ".claude/plugins/cache/mattpocock/mattpocock-skills/*/skills/*", name, "SKILL.md"))
	if len(found) == 0 {
		return ""
	}
	// the newest install, never the text-largest version: 1.10.0 sorts below 1.9.0
	newest := slices.MaxFunc(found, func(a, b string) int {
		at, _ := os.Stat(a)
		bt, _ := os.Stat(b)
		if at == nil || bt == nil {
			return 0
		}
		return at.ModTime().Compare(bt.ModTime())
	})
	raw, _ := os.ReadFile(newest)
	return string(raw)
}

func findingRows(found []finding, width int) []string {
	var rows []string
	for _, f := range found {
		head := ui.er.Render("✗") + " " + ui.dim.Render(fmt.Sprintf("%-5d", f.Line)) + ui.bold.Render(clip(f.What, 36))
		rows = append(rows, clip(head+"  "+ui.fg.Render(f.Why), width))
	}
	return rows
}
