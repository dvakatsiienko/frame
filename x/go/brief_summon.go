package main

import (
	"bytes"
	"cmp"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var (
	roleSkill   = regexp.MustCompile(`^/x:crew-(codie|sixth-sense|designer)\b`)
	wishLine    = regexp.MustCompile(`(?m)^wish:`)
	briefOfCat  = regexp.MustCompile(`^\$\((?:cat\s+|<\s*)['"]?([^)'"\s]+)['"]?\s*\)$`)
	ticketArg   = regexp.MustCompile(`^(?:FRM|BYT)-\d+$`)
	reviewedArg = regexp.MustCompile(`^(?:https://github\.com/\S+/pull/\d+|main:[0-9a-f]{7,40})$`)
	appOfBrief  = regexp.MustCompile(`\bapps/([\w-]+)/`)
	// a lane is named by its own spec's dir (the path after spec:), the name x lane dispatch and the lane plan share
	laneSpecDir  = regexp.MustCompile(`\bspec:\s*['"]?[^\s'"]*?\.scratch/([\w.-]+)/spec\.md\b`)
	laneKindLine = regexp.MustCompile(`(?m)^[-\s]*lane:\s*(side|quick|shift)\b`)
)

// summonCheck is one mechanical preflight step a summon command fails
type summonCheck struct{ step, why, next string }

// a summon check's answer: what a caller reads, and the record --apply writes (a check writes none)
type summonPlanned struct {
	ordered
	record  thread
	isFresh bool
	// the command to run, for --apply alone: one printed by a check would start a thread no record holds
	argv string
	// a member home whose trust key --apply sets true before the member starts, "" when there is none
	trustHome string
	// the --reserve flags, zero for a start now
	reserve reservation
}

func askSummon(plan any) string {
	return "record the thread " + plan.(summonPlanned).record.Display + "?"
}

// briefSummonApply writes the record a check planned, then prints the command that starts the thread under the recorded id
func briefSummonApply(r *Run, _ []string, _ Flags, planned any) (any, error) {
	plan := planned.(summonPlanned)
	if plan.reserve.isCancel {
		return cancelReservationApply(r, plan)
	}
	if plan.trustHome != "" {
		if err := setTrust(plan.trustHome); err != nil {
			if fail, isFail := errors.AsType[*Fail](err); isFail {
				return nil, fail
			}
			return nil, &Fail{Msg: "the trust key of " + plan.trustHome + " was not set: " + err.Error(), Next: "x brief summon"}
		}
	}
	write := func() error { return writeThreadRecord(plan.record, time.Now(), plan.isFresh) }
	if !plan.reserve.until.IsZero() {
		write = func() error {
			return reserveThreadRecord(plan.record, time.Now(), plan.reserve.from, plan.reserve.until)
		}
	}
	if err := write(); err != nil {
		if fail, isFail := errors.AsType[*Fail](err); isFail {
			return nil, fail
		}
		return nil, &Fail{Msg: "the thread record was not written: " + err.Error(), Next: "x thread list"}
	}
	answer := plan.ordered
	if plan.isFresh {
		answer = append(ordered{{"argv", plan.argv}, {"sessionId", plan.record.SessionID}}, answer...)
		if r.human {
			fmt.Println(plan.argv)
		}
	}
	r.Done("ok: "+plan.record.SessionID+" is "+threadDisplay(plan.record), "")
	return answer, nil
}

// briefSummonPlan checks a summon command the way x:crew-lead § preflight would by hand, and never launches it:
// the judgment steps (reuse or summon, the model pick) stay the coordinator's; --apply writes the thread's record
func briefSummonPlan(r *Run, args []string, flags Flags) (any, error) {
	standing, err := standingRoleFlag(flags)
	if err != nil {
		return nil, err
	}
	reserve, err := reserveFlags(flags, standing, time.Now())
	if err != nil {
		return nil, err
	}
	if sid := flagString(flags, "session"); sid != "" || reserve.isCancel {
		return commandlessPlan(r, args, standing, reserve, sid)
	}
	if len(args) == 0 {
		return nil, usageFail("no summon command", "x brief summon <the summon command>")
	}
	command := args[0]
	words := shellWords(command)
	r.Open("summon")

	// a summon without a cd starts in the cwd, so the cwd is the home whose trust key counts
	home, claude := "", -1
	for i, word := range words {
		// an `hc run --cwd <dir>` starts its terminal there, as a cd does
		if (word == "cd" || word == "--cwd") && i+1 < len(words) && home == "" && claude < 0 {
			home = filepath.Clean(expandHome(words[i+1]))
		}
		if word == "claude" && claude < 0 {
			claude = i
		}
	}
	if claude < 0 {
		return nil, usageFail("no claude call in the summon command", `x brief summon "hc run --bg --no-parent --no-notify --keep --name <short> --cwd <home> -- env HERDR_RESUME_FLAGS='<its flags>' claude -n '<name>' … \"$(cat <brief>)\" --remote-control"`)
	}
	if home == "" {
		home, _ = os.Getwd()
	}
	if standing.Role != "" {
		if flagString(flags, "lane-kind") != "" || flagString(flags, "area") != "" {
			return nil, usageFail("--lane-kind and --area name a lane member's thread; a standing role draws its whole display from roles.json", "x brief summon --role "+flagString(flags, "role")+" …")
		}
		return summonStandingPlan(r, command, words[claude:], home, standing, reserve)
	}
	argv := words[claude:]
	prompt := slices.IndexFunc(argv, isSummonPrompt)

	var failed []summonCheck
	mendHome := ""
	// next is the command that fixes the step; a step fixed in the command itself reruns the check
	fail := func(step, why string, next ...string) {
		failed = append(failed, summonCheck{step, why, strings.Join(next, "")})
	}
	step := func(name, detail string, check func()) {
		before := len(failed)
		_ = r.Step(name, detail, func() (string, error) {
			check()
			if len(failed) > before {
				return plural(len(failed)-before, "finding"), nil
			}
			return "ok", nil
		})
	}

	step("herdr", "a herdr summon runs through hc run --keep and names the flags its thread resumes with", func() {
		for _, why := range herdrFindings(words[:claude], argv, prompt, os.Getenv("HC_TERMINAL_ID") != "") {
			fail("herdr", why, "x brief summon "+quote(herdrLine(home, argv, prompt, command)))
		}
	})
	step("argv", "-n before the prompt, the prompt before --remote-control", func() {
		name, rc := slices.Index(argv, "-n"), slices.Index(argv, "--remote-control")
		switch {
		case prompt < 0:
			fail("argv", `no prompt: pass the brief as "$(cat <file>)" or the role skill line in quotes`)
		case name < 0 || name > prompt:
			fail("argv", "-n <registry name> comes before the prompt")
		case rc >= 0 && rc < prompt:
			fail("argv", "the prompt comes before --remote-control, or the flag eats it as its label")
		}
	})
	if prompt < 0 {
		return nil, summonRefused(failed, command)
	}

	text, brief := argv[prompt], ""
	if m := briefOfCat.FindStringSubmatch(argv[prompt]); m != nil {
		brief = filepath.Clean(expandHome(m[1]))
		if !filepath.IsAbs(brief) && home != "" {
			brief = filepath.Join(home, brief)
		}
		raw, err := os.ReadFile(brief)
		if err != nil {
			return nil, usageFail("no brief at "+brief, "x brief summon <the summon command>")
		}
		text = string(raw)
	}
	first, _, _ := strings.Cut(text, "\n")
	role := ""
	if m := roleSkill.FindStringSubmatch(first); m != nil {
		role = m[1]
	}

	step("role", "the first line names the role skill", func() {
		if role == "" {
			fail("role", "the first line opens with the role skill, /x:crew-codie <id> …", restamp(brief))
		}
	})
	// sixth sense's argv is inline by design; any other role's brief is a file x brief check stamped
	if brief == "" && role != "" && role != "sixth-sense" {
		step("stamp", "x brief check passed the brief", func() {
			fail("stamp", "an inline "+role+" prompt skips x brief check: write the brief to a file, check it, pass it as \"$(cat <file>)\"", "x brief check <brief file>")
		})
	}
	if brief != "" {
		step("wish", "a wish: line in the first 10 lines", func() {
			lines := strings.SplitN(text, "\n", 11)
			if !wishLine.MatchString(strings.Join(lines[:min(10, len(lines))], "\n")) {
				fail("wish", "a wish: line (or wish: none) sits in the first 10 lines", restamp(brief))
			}
		})
		step("stamp", "x brief check passed these bytes", func() {
			if _, stamp := briefStamp([]byte(text)); !exists(stamp) {
				fail("stamp", "no x brief check stamp for these bytes", restamp(brief))
			}
		})
	}
	step("trials", "every live trial that fits is named or skipped", func() {
		if why := trialGate(command); why != "" {
			fail("trials", why, restamp(brief))
		}
	})
	{
		step("trust", "the summon home's trust key", func() {
			var isTrusted bool
			if isTrusted, mendHome = trustOf(home); !isTrusted && mendHome == "" {
				fail("trust", home+" has no hasTrustDialogAccepted in ~/.claude.json: a --bg summon there stalls on the dialog",
					"jq '.projects[\""+home+"\"].hasTrustDialogAccepted = true' ~/.claude.json > /tmp/claude.json && mv /tmp/claude.json ~/.claude.json")
			}
		})
	}
	step("spare", "no pre-warmed spare older than a day", func() {
		if staleSpare() {
			fail("spare", "a claude bg-spare is older than a day and once booted a member without AGENTS.md", "claude daemon stop --keep-workers")
		}
	})
	// a bytes checkout or worktree is known by its essentials script
	if exists(filepath.Join(home, "script/apps-essentials.ts")) {
		if m := appOfBrief.FindStringSubmatch(text); m != nil {
			step("essentials", "the app essentials of "+m[1], func() {
				if _, err := runCmd(cmdIn(home, "node", "script/apps-essentials.ts", "--app", m[1])); err != nil {
					fail("essentials", m[1]+" fails its essentials", "node script/apps-essentials.ts --app "+m[1])
				}
			})
		}
	}
	if role == "sixth-sense" {
		step("sixth sense", "the four arguments, then spec:", func() {
			if why := sixthSenseArgs(text); why != "" {
				fail("sixth sense", why)
			}
		})
	}

	if len(failed) > 0 {
		return nil, summonRefused(failed, command)
	}
	if err := coordinatorOnly("x brief summon"); err != nil {
		return nil, err
	}
	// the thread's identity is its session id, minted here so the record exists before the thread runs
	area, err := areaRequired(flags, "brief summon")
	if err != nil {
		return nil, err
	}
	kind, err := laneKindFlag(flags)
	if err != nil {
		return nil, err
	}
	record := thread{Role: role, Area: area, Coordinator: callerOwnerLabel()}
	if words := strings.Fields(first); len(words) > 1 && ticketArg.MatchString(words[1]) {
		record.Ticket = words[1]
	}
	if m := laneSpecDir.FindStringSubmatch(text); m != nil {
		record.Lane = m[1]
	}
	// the ticket's lane: line is the mode, the one lane dispatch reads, so a member is born with the name its
	// dispatch would draw; --lane-kind says it for a thread with no ticket, or one whose ticket names none. a brief naming
	// no spec takes the lane of the ticket's 🚀 line, so a member summoned onto a dispatched ticket is born in it
	var lane string
	if kind == "" && record.Ticket != "" {
		if err := r.Step("lane kind", "the lane: and 🚀 lines of "+record.Ticket, func() (string, error) {
			kind, lane, err = ticketLane(flags, record.Ticket)
			return cmp.Or(kind, "none named"), err
		}); err != nil {
			next := "x brief summon " + quote(command) + " --area " + area + " --lane-kind <side|quick|shift>"
			if flags["apply"] == true {
				next += " --apply"
			}
			return nil, &Fail{Msg: record.Ticket + "'s lane: line was not read, so the name has no mode: " + err.Error(), Next: next}
		}
	} else if record.Ticket != "" && record.Lane == "" {
		// the mode is given, so the lane is a best-effort read: a linear miss leaves the member laneless, never refused
		_, lane, _ = ticketLane(flags, record.Ticket)
	}
	record.Lane = cmp.Or(record.Lane, lane)
	record.LaneKind = cmp.Or(kind, laneKindOf(text))
	// a sixth sense's inline argv names no lane kind: with none on its ticket it takes its lane's, from the codie record
	if record.LaneKind == "" && record.Lane != "" {
		if store, err := readThreadStore(threadStorePath()); err == nil {
			for _, t := range store.Threads {
				if t.Lane == record.Lane && t.LaneKind != "" {
					record.LaneKind = t.LaneKind
				}
			}
		}
	}
	// a lane member works from its brief: cc's grey prompt suggestion in its box would only block a rename (x thread rename)
	command, err = withoutPromptSuggestions(command)
	if err == nil {
		command, err = withResumeFlags(command)
	}
	if err != nil {
		return nil, err
	}
	out, record, err := summonArgv(command, record)
	if err != nil {
		return nil, err
	}
	return summonPlanned{ordered{{"brief", brief}, {"home", home}, {"role", role}, {"display", threadDisplay(record)}}, record, true, out, mendHome, reservation{}}, nil
}

// the four standing roles start by a door of their own, never a lane brief, so their summon checks only what a start
// needs: a claude call and the trusted home; a --bg start records after cc prints its job, through --session
func summonStandingPlan(r *Run, command string, words []string, home string, record thread, reserve reservation) (any, error) {
	var failed []summonCheck
	step := func(name, detail, next string, check func() string) {
		_ = r.Step(name, detail, func() (string, error) {
			if why := check(); why != "" {
				failed = append(failed, summonCheck{name, why, next})
				return "1 finding", nil
			}
			return "ok", nil
		})
	}
	byHand := "x brief summon --role " + standingRoleWord(record) + " --session <sid>"
	step("argv", "a pane start, whose session id x picks", byHand, func() string {
		if slices.Contains(words, "--bg") {
			return "claude --bg ignores --session-id: start it, then record its session: " + byHand
		}
		return ""
	})
	mendHome := ""
	step("trust", "the summon home's trust key", "cd "+quote(home)+" && claude", func() string {
		if isTrusted, mend := trustOf(home); !isTrusted && mend == "" {
			return home + " has no hasTrustDialogAccepted in ~/.claude.json: start claude there once and accept its trust question"
		} else {
			mendHome = mend
		}
		return ""
	})
	if len(failed) > 0 {
		return nil, summonRefused(failed, command)
	}
	if err := standingGate("x brief summon", record); err != nil {
		return nil, err
	}
	// crow works unprompted, so a grey suggestion would only block a rename; clio and her wings keep theirs
	if record.Role == "adviser" {
		var err error
		if command, err = withoutPromptSuggestions(command); err != nil {
			return nil, err
		}
	}
	out, record, err := summonArgv(command, record)
	if err != nil {
		return nil, err
	}
	return summonPlanned{ordered{{"home", home}, {"role", record.Role}, {"display", threadDisplay(record)}}, record, true, out, mendHome, reserve}, nil
}

// a thread already running gets its standing role: a --bg start once cc printed its job, or the cutover's backfill;
// the session must be live and hold no other role (threadRoleRefusal)
func recordRunningPlan(r *Run, record thread, sid string) (any, error) {
	r.Open("summon")
	if err := standingGate("x brief summon --session", record); err != nil {
		return nil, err
	}
	record.SessionID = sid
	return summonPlanned{ordered{{"sessionId", sid}, {"role", record.Role}, {"display", threadDisplay(record)}}, record, false, "", "", reservation{}}, nil
}

// the caller gate, plus round 2's pane rule: a coordinator or wing record is never written for a caller in a herdr
// terminal with no registered claude above it, since a member's `hc run` pane looks like dima's own; dima's herdr
// layout starts clio with HC_TERMINAL_ID unset (a known gap: `env -u` strips it as easily, FTR)
func standingGate(verb string, record thread) error {
	if err := coordinatorOnly(verb); err != nil {
		return err
	}
	if !roleOf(record.Role).IsCoordinator || os.Getenv("HC_TERMINAL_ID") == "" {
		return nil
	}
	if chain, err := callers(); err == nil && len(chain) > 0 {
		return nil
	}
	// dima, 15:47: while no coordinator record is live, his herdr layout still starts clio, warned; a dead clio's
	// record a halt left behind is none, or the next morning's start is refused
	if store, err := readThreadStore(powerThreadStorePath()); err == nil && !slices.ContainsFunc(joinThreads(time.Now(), store.Threads), func(t thread) bool {
		return t.Role == "coordinator" && !t.Fallback
	}) {
		fmt.Fprintln(os.Stderr, "x: a herdr terminal gets a coordinator's record while no live thread holds one (the pane fallback)")
		return nil
	}
	return &Fail{Refused: true, Msg: verb + " gives a coordinator's role, never to a herdr terminal with no claude above it", Next: roleRefusalNext}
}

// --role's word: coordinator, wing:<n> or adviser, the ids roles.json gives a display of their own
func standingRoleFlag(flags Flags) (thread, error) {
	word := flagString(flags, "role")
	if word == "" {
		return thread{}, nil
	}
	id, number, hasNumber := strings.Cut(word, ":")
	r := roleOf(id)
	if r.Display == "" {
		return thread{}, usageFail("no standing role "+word, "x brief summon --role coordinator|wing:<n>|adviser …")
	}
	n, err := strconv.Atoi(number)
	needsNumber := strings.Contains(r.Display, "{n}")
	if needsNumber != hasNumber || (needsNumber && (err != nil || n < 1)) {
		return thread{}, usageFail(word+": a wing takes its number, wing:<n>, and no other role takes one", "x brief summon --role wing:<n> …")
	}
	return thread{Role: id, Wing: n}, nil
}

func standingRoleWord(t thread) string {
	if t.Wing > 0 {
		return t.Role + ":" + strconv.Itoa(t.Wing)
	}
	return t.Role
}

// the argv --apply prints: the name the record draws, which the command's own -n must already be, and the session id
// after the claude call
func summonArgv(command string, record thread) (string, thread, error) {
	at := claudeCallAt(command)
	if at == nil {
		return "", record, usageFail("the claude call is quoted, so x cannot add its --session-id", "x brief summon "+quote(herdrClaude(command)))
	}
	display := threadDisplay(record)
	from, to := flagValueAt(command, at[1], "-n")
	if to < 0 {
		return "", record, &Fail{Refused: true, Msg: "x found no name it can read in the claude call: write -n " + quote(display) + " right after claude", Next: "x brief summon " + quote(command[:at[1]]+"-n "+quote(display)+" "+command[at[1]:])}
	}
	if second, end := flagValueAt(command, to, "-n"); second >= 0 {
		return "", record, &Fail{Refused: true, Msg: "the claude call names its thread twice, the second time " + command[second:max(second, end)] + ": leave one -n", Next: "x brief summon '…'"}
	}
	if typed := unquoted(command[from:to]); typed != display {
		fixed := command[:from] + quote(display) + command[to:]
		return "", record, &Fail{Refused: true, Msg: "-n names «" + typed + "», and x draws «" + display + "» for this thread: one thread, one name on every surface. another area word is --area <word>", Next: "x brief summon " + quote(fixed)}
	}
	// the id the command carries, else a fresh one; one x can't read would start a thread its record does not know
	if from, to := flagValueAt(command, at[1], "--session-id"); from >= 0 {
		if to < 0 || !sessionID.MatchString(unquoted(command[from:to])) {
			return "", record, &Fail{Refused: true, Msg: "--session-id " + command[from:max(from, to)] + " is no session id x can read: leave it out, x adds one", Next: "x brief summon '…'"}
		}
		record.SessionID = unquoted(command[from:to])
	} else {
		record.SessionID = randomUUID()
		command = command[:at[1]] + "--session-id " + record.SessionID + " " + command[at[1]:]
	}
	return command, record, nil
}

var sessionID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func randomUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}

var ansiEscape = regexp.MustCompile(`\\(['"\\])`)

// a shell word as the program gets it: its quotes gone, its escapes read; a $NAME or a $( ) in it stays as typed
func unquoted(word string) string {
	var out strings.Builder
	var quote byte
	for i := 0; i < len(word); i++ {
		c := word[i]
		// $'…', where only a hidden quote or backslash is read; any other escape stays as typed
		if quote == 0 && strings.HasPrefix(word[i:], "$'") {
			end := pastEscaped(word, i+2, '\'')
			inside := word[i+2:]
			if end >= 0 {
				inside = word[i+2 : end-1]
			}
			out.WriteString(ansiEscape.ReplaceAllString(inside, "$1"))
			i += len("$'") + len(inside)
			continue
		}
		isEscape := c == '\\' && i+1 < len(word) && (quote == 0 || quote == '"' && strings.IndexByte("$`\"\\\n", word[i+1]) >= 0)
		switch {
		case isEscape:
			i++
			if word[i] != '\n' {
				out.WriteByte(word[i])
			}
		case quote != 0 && c == quote:
			quote = 0
		case quote == 0 && (c == '\'' || c == '"'):
			quote = c
		default:
			out.WriteByte(c)
		}
	}
	return out.String()
}

// flagValueAt is the byte span of the word after the first flag of that name past from, quotes included; a flag named inside a quoted
// word or a $( ), or past the command's own end, is text. -1 for start when there is none, for end when the word never closes
func flagValueAt(command string, from int, flag string) (start, end int) {
	isValue := false
	for at := from; ; {
		at = nextWord(command, at)
		if at < 0 {
			return -1, -1
		}
		stop := wordEnd(command, at)
		if isValue {
			return at, stop
		}
		if stop < 0 {
			return -1, -1
		}
		if strings.HasPrefix(command[at:stop], flag+"=") {
			return at + len(flag) + 1, stop
		}
		// the shell drops the quotes of a flag too
		isValue = slices.Contains(flagSpellings(flag), unquoted(command[at:stop]))
		at = stop
	}
}

// claude takes a name by either flag
func flagSpellings(flag string) []string {
	if flag == "-n" {
		return []string{"-n", "--name"}
	}
	return []string{flag}
}

// the command's next word, past blanks, a line joined by a backslash, and a redirect with its target; -1 where the command ends:
// at a separator, a comment or the text's end
func nextWord(command string, at int) int {
	for at >= 0 && at < len(command) {
		rest := command[at:]
		switch {
		case rest[0] == ' ' || rest[0] == '\t':
			at++
		case strings.HasPrefix(rest, "\\\n"):
			at += 2
		case strings.HasPrefix(rest, "<(") || strings.HasPrefix(rest, ">("):
			return at
		case redirectOp.MatchString(rest):
			target := at + len(redirectOp.FindString(rest))
			if at = wordEnd(command, target); at == target {
				return -1
			}
		case strings.IndexByte("\n;&|()#", rest[0]) >= 0:
			return -1
		default:
			return at
		}
	}
	return -1
}

var (
	redirectOp = regexp.MustCompile(`^(?:&>>?|<<<|<<-?|[<>]&|>>|>\||<>|[<>])[ \t]*`)
	// a here-string's `<<<` is none: its caller steps over it first
	heredocOpen = regexp.MustCompile(`^<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|([^\s'"<>;&|()]+))`)
)

// where the shell word that starts at at ends; -1 when a quote or a $( ) in it never closes
func wordEnd(command string, at int) int {
	for at >= 0 && at < len(command) {
		rest := command[at:]
		isProcess := strings.HasPrefix(rest, "<(") || strings.HasPrefix(rest, ">(")
		if !isProcess && strings.IndexByte(" \t\n;&|()<>", rest[0]) >= 0 {
			return at
		}
		at = pastUnit(command, at)
	}
	return at
}

// a heredoc the line opened: its body starts at the next line and ends at the line that is its word
type heredoc struct {
	word  string
	isTab bool
}

// the heredoc that opens at at, and past its opening word; at itself when none does
func opensHeredoc(command string, at int) (heredoc, int) {
	m := heredocOpen.FindStringSubmatch(command[at:])
	if m == nil {
		return heredoc{}, at
	}
	return heredoc{m[2] + m[3] + unquoted(m[4]), m[1] == "-"}, at + len(m[0])
}

// past the bodies of the heredocs a line opened, from the start of the next one, their quotes being text; -1 when one never closes
func pastBodies(command string, at int, open []heredoc) int {
	for _, doc := range open {
		for isClosed := false; !isClosed; {
			if at >= len(command) {
				return -1
			}
			line, _, _ := strings.Cut(command[at:], "\n")
			isClosed = line == doc.word || doc.isTab && strings.TrimLeft(line, "\t") == doc.word
			at += len(line) + 1
		}
	}
	return min(at, len(command))
}

// past one byte of shell text, or past the whole quote, backtick, ${ }, $( ) or <( ) that opens there; -1 when it never closes
func pastUnit(command string, at int) int {
	rest := command[at:]
	switch {
	case rest[0] == '\\':
		return min(at+2, len(command))
	case rest[0] == '\'':
		if end := strings.IndexByte(rest[1:], '\''); end >= 0 {
			return at + end + 2
		}
		return -1
	case rest[0] == '`':
		return pastEscaped(command, at+1, '`')
	case strings.HasPrefix(rest, "$'"):
		return pastEscaped(command, at+2, '\'')
	case rest[0] == '"':
		return pastDoubled(command, at+1, '"')
	case strings.HasPrefix(rest, "${"):
		for at += 2; at >= 0 && at < len(command); {
			if command[at] == '}' {
				return at + 1
			}
			at = pastUnit(command, at)
		}
		return -1
	case strings.HasPrefix(rest, "$("):
		return pastGroup(command, at+2, strings.HasPrefix(rest, "$(("))
	case strings.HasPrefix(rest, "<(") || strings.HasPrefix(rest, ">("):
		return pastGroup(command, at+2, false)
	}
	return at + 1
}

// past the closing byte of a double-quoted span, or of a ${ } inside one, where an apostrophe is text
func pastDoubled(command string, at int, closing byte) int {
	for at >= 0 && at < len(command) {
		rest := command[at:]
		switch {
		case rest[0] == closing:
			return at + 1
		case strings.HasPrefix(rest, "${"):
			at = pastDoubled(command, at+2, '}')
		case strings.IndexByte("\\`\"", rest[0]) >= 0 || strings.HasPrefix(rest, "$("):
			at = pastUnit(command, at)
		default:
			at++
		}
	}
	return -1
}

// past the closing byte of a span where a backslash hides the next one
func pastEscaped(command string, at int, closing byte) int {
	for ; at < len(command); at++ {
		switch command[at] {
		case '\\':
			at++
		case closing:
			return at + 1
		}
	}
	return -1
}

// past the `)` of the group whose inside starts at at; `<<` in arithmetic is a shift, never a heredoc
func pastGroup(command string, at int, isMath bool) int {
	var open []heredoc
	for at >= 0 && at < len(command) {
		if command[at] == ')' {
			return at + 1
		}
		at, open = pastStep(command, at, isMath, open)
	}
	return -1
}

// past the next thing of a command list: a group, a here-string, a heredoc's opening, a comment, a line's end with the bodies it
// opened, or one unit of a word
func pastStep(command string, at int, isMath bool, open []heredoc) (int, []heredoc) {
	rest := command[at:]
	switch {
	case rest[0] == '(':
		return pastGroup(command, at+1, isMath || strings.HasPrefix(rest, "((")), open
	case isMath:
	case strings.HasPrefix(rest, "<<<"):
		return at + 3, open
	case rest[0] == '#' && (at == 0 || strings.IndexByte(" \t\n;&|(", command[at-1]) >= 0):
		line, _, _ := strings.Cut(rest, "\n")
		return at + len(line), open
	case rest[0] == '\n':
		return pastBodies(command, at+1, open), nil
	default:
		if doc, past := opensHeredoc(command, at); past > at {
			return past, append(open, doc)
		}
	}
	return pastUnit(command, at), open
}

// whether the shell puts something else in the word's place: a $NAME, a $( ), a backtick outside single quotes, a leading ~
func isExpanded(word string) bool {
	isQuoted := false
	for i := 0; i < len(word); i++ {
		switch c := word[i]; {
		case c == '\\':
			i++
		case c == '\'' && !isQuoted:
			i += 1 + max(strings.IndexByte(word[i+1:], '\''), 0)
		case c == '"':
			isQuoted = !isQuoted
		case c == '`' || c == '$' && expansion.MatchString(word[i:]) && !(isQuoted && word[i+1] == '\''):
			return true
		}
	}
	return strings.HasPrefix(word, "~")
}

var expansion = regexp.MustCompile(`^\$[\w{('@*#?$!-]`)

func summonRefused(failed []summonCheck, command string) error {
	msg := []string{plural(len(failed), "step") + " the summon skips"}
	for _, f := range failed {
		msg = append(msg, "step "+f.step+": "+f.why)
	}
	next := cmp.Or(failed[0].next, "x brief summon "+quote(command))
	return &Fail{Refused: true, Msg: strings.Join(msg, "\n"), Next: next}
}

// trialGate asks the trial list's own spawn hook, the one source of which trials fit a member
func trialGate(command string) string {
	input, _ := json.Marshal(map[string]any{"tool_input": map[string]string{"command": command}})
	c := exec.Command("bun", filepath.Join(frameRoot(), "script/test-drive-list.ts"), "--spawn-hook")
	c.Stdin = bytes.NewReader(input)
	out, err := c.Output()
	if err != nil {
		return "the trial list did not answer (bun script/test-drive-list.ts --spawn-hook): " + err.Error()
	}
	var verdict struct {
		Hook struct {
			Decision string `json:"permissionDecision"`
			Reason   string `json:"permissionDecisionReason"`
		} `json:"hookSpecificOutput"`
	}
	if json.Unmarshal(out, &verdict) == nil && verdict.Hook.Decision == "deny" {
		return verdict.Hook.Reason
	}
	return ""
}

// a spare's elapsed time reads [[dd-]hh:]mm:ss, so a day or more holds a dash; a test stands in X_SPARES for ps
func staleSpare() bool {
	listing := os.Getenv("X_SPARES")
	if os.Getenv("X_TEST") == "" {
		out, _ := runCmd(exec.Command("ps", "-o", "etime=,command=", "-ax"))
		listing = out.out
	}
	for line := range strings.Lines(listing) {
		if elapsed, rest, _ := strings.Cut(strings.TrimSpace(line), " "); strings.Contains(rest, "bg-spare") && strings.Contains(elapsed, "-") {
			return true
		}
	}
	return false
}

// /x:crew-sixth-sense <ticket> <pr url | main:sha> <codie> <clio> … spec: <path>
func sixthSenseArgs(prompt string) string {
	words := strings.Fields(prompt)
	at := slices.Index(words, "spec:")
	switch {
	case len(words) < 5 || !ticketArg.MatchString(words[1]) || !reviewedArg.MatchString(words[2]):
		return "the argv names the ticket, then the pr url or main:<sha>, then codie and clio by registry name"
	case at < 0 || at+1 >= len(words):
		return "spec: <the lane spec path> follows the four arguments, so sixth sense grades the spec's exit lines"
	case at < 5:
		return "spec: comes after all four arguments"
	}
	return ""
}

// a brief edit changes its bytes, so the fix ends in a fresh stamp; no brief file means the fix is in the command
func restamp(brief string) string {
	if brief == "" {
		return ""
	}
	return "x brief check " + quote(brief)
}

// the claude call as typed, quotes kept, as a herdr terminal runs it: in a pane of its own, so no --bg
func herdrClaude(command string) string {
	at := claudeCallAt(command)
	if at == nil {
		return "claude -n '<name>' … \"$(cat <brief>)\" --remote-control"
	}
	return strings.TrimSpace(bgFlag.ReplaceAllString(command[at[0]:], " "))
}

const resumeFlagsKey = "HERDR_RESUME_FLAGS="

// the flags a resumed thread starts with: its own, past claude, minus the prompt (a resume never re-sends its first
// task), its --session-id (a resume names its own) and -n with its name: a resumed session keeps its name (the probe's
// revived pid read it back in ~/.claude/sessions/<pid>.json's name), and a -n here would undo a later /rename
func resumeFlagList(argv []string, prompt int) []string {
	var flags []string
	for i := 1; i < len(argv); i++ {
		switch {
		case i == prompt, argv[i] == "--bg":
		case argv[i] == "-n", argv[i] == "--session-id":
			i++
		default:
			flags = append(flags, argv[i])
		}
	}
	return flags
}

func resumeFlags(argv []string, prompt int) string {
	return strings.Join(resumeFlagList(argv, prompt), " ")
}

func resumeEnv(argv []string, prompt int) string {
	return resumeFlagsKey + quote(resumeFlags(argv, prompt))
}

// the hook splits the env on spaces, so a flag value holding one cannot ride it; "" when none does
func spacedFlag(flags []string) string {
	if at := slices.IndexFunc(flags, func(f string) bool { return strings.ContainsAny(f, " \t\n") }); at >= 0 {
		return "the flag value " + quote(flags[at]) + " holds a space, which " + resumeFlagsKey + " cannot carry: write it without one"
	}
	return ""
}

func isSummonPrompt(word string) bool {
	return briefOfCat.MatchString(word) || roleSkill.MatchString(word)
}

// the env word set to the flags of the claude call as x will print it, so a resumed thread keeps what x merged in
// (its --settings, a settings file's json inlined); a command with no env word is returned as it is
func withResumeFlags(command string) (string, error) {
	call, at := claudeCallAt(command), strings.Index(command, resumeFlagsKey)
	if call == nil || at < 0 || at > call[0] {
		return command, nil
	}
	if at > 0 && strings.IndexByte("'\"", command[at-1]) >= 0 {
		return "", usageFail("the env word is quoted whole, so x cannot set its flags: write "+resumeFlagsKey+"''", "x brief summon …")
	}
	start := at + len(resumeFlagsKey)
	end := wordEnd(command, start)
	if end < 0 {
		return command, nil
	}
	argv := shellWords(command[call[0]:])
	flags := resumeFlagList(argv, slices.IndexFunc(argv, isSummonPrompt))
	if why := spacedFlag(flags); why != "" {
		return "", usageFail(why, "x brief summon … --settings '{…}'")
	}
	return command[:start] + quote(strings.Join(flags, " ")) + command[end:], nil
}

// the summon line a herdr thread runs, its terminal kept and its resume flags named for the SessionStart hook
func herdrLine(home string, argv []string, prompt int, command string) string {
	return "hc run --bg --no-parent --no-notify --keep --name <short> --cwd " + home + " -- env " + resumeEnv(argv, prompt) + " " + herdrClaude(command)
}

// what a summon's head lacks: hc run from a herdr thread (FRM-574 decided 5), and on an hc run line the keep and the
// env naming the thread's own flags, so herdr-core resumes it from what the SessionStart hook announces (FRM-730)
func herdrFindings(head, argv []string, prompt int, inHerdr bool) []string {
	if !slices.Contains(head, "hc") || !slices.Contains(head, "run") {
		if inHerdr {
			return []string{"this thread runs in herdr, so its summon starts in a herdr terminal: hc run … -- claude …"}
		}
		return nil
	}
	var findings []string
	if !slices.Contains(head, "--keep") {
		findings = append(findings, "no --keep: a lost terminal comes back as a shell, never the thread")
	}
	value, ok := "", false
	if slices.Contains(head, "env") {
		for _, word := range head {
			if value, ok = strings.CutPrefix(word, resumeFlagsKey); ok {
				break
			}
		}
	}
	if why := spacedFlag(resumeFlagList(argv, prompt)); why != "" {
		return append(findings, why)
	}
	switch want := resumeFlags(argv, prompt); {
	case !ok:
		findings = append(findings, "no env "+resumeEnv(argv, prompt)+" before claude: the thread announces no resume command")
	case strings.Join(strings.Fields(value), " ") != want:
		findings = append(findings, resumeFlagsKey+quote(value)+" is not the thread's own flags: "+resumeEnv(argv, prompt))
	}
	return findings
}

// the claude the command runs: the first claude word outside quotes and $( ), so a quoted name holding the word
// never takes the --session-id; its start and the index past its space
func claudeCallAt(command string) []int {
	var open []heredoc
	for i := 0; i >= 0 && i < len(command); {
		if strings.HasPrefix(command[i:], "claude") && len(command) > i+6 && strings.IndexByte(" \t\n", command[i+6]) >= 0 &&
			(i == 0 || strings.IndexByte(" \t\n;&|(", command[i-1]) >= 0) {
			return []int{i, i + 7}
		}
		if command[i] == '(' && !strings.HasPrefix(command[i:], "((") {
			i++
			continue
		}
		i, open = pastStep(command, i, false, open)
	}
	return nil
}

var bgFlag = regexp.MustCompile(`\s--bg(?:\s|$)`)

// laneKindOf is the one reader of a lane: line, a ticket's or a brief's: side, quick or shift, "" when it names none
func laneKindOf(text string) string {
	if m := laneKindLine.FindStringSubmatch(text); m != nil {
		return m[1]
	}
	return ""
}

// the mode a ticket's own lane: line names and the lane its 🚀 line holds, read as the caller's linear actor
func ticketLane(flags Flags, id string) (kind, lane string, err error) {
	actor, err := actorOf(flags)
	if err != nil {
		return "", "", err
	}
	issue, err := fetchBody(actor, id)
	if err != nil || issue.Description == nil {
		return "", "", err
	}
	if m := dispatchLineOf.FindStringSubmatch(heldDispatch(*issue.Description)); m != nil {
		lane = m[1]
	}
	return laneKindOf(*issue.Description), lane, nil
}

// --lane-kind: the mode the summoned member's name opens with, side (🌗), quick (⚡) or shift (🌘)
func laneKindFlag(flags Flags) (string, error) {
	kind := flagString(flags, "lane-kind")
	if _, isKnown := laneKindMark[kind]; kind != "" && !isKnown {
		return "", usageFail(kind+" is no lane kind: side, quick or shift", "x brief summon … --lane-kind quick")
	}
	return kind, nil
}

// withoutPromptSuggestions puts promptSuggestionEnabled: false into the claude call's --settings json: the one flag the
// command carries, merged into when it has one (a quick lane's worktree setting), added when it has none; a value the
// command already gave the key stays; a --settings file is read and merged into the one inline flag that replaces it
func withoutPromptSuggestions(command string) (string, error) {
	at := claudeCallAt(command)
	if at == nil {
		return command, nil
	}
	const key = "promptSuggestionEnabled"
	from, to := flagValueAt(command, at[1], "--settings")
	if second, _ := flagValueAt(command, max(to, at[1]), "--settings"); to >= 0 && second >= 0 {
		return "", usageFail("the claude call carries two --settings, and x merges one", "x brief summon … --settings '{…}'")
	}
	if from < 0 {
		return command[:at[1]] + `--settings '{"` + key + `":false}' ` + command[at[1]:], nil
	}
	if to < 0 {
		return "", usageFail("the --settings json is not closed", "x brief summon … --settings '{…}'")
	}
	if isExpanded(command[from:to]) {
		return "", usageFail("the --settings value "+command[from:to]+" holds a word the shell replaces, which x can't read: write its value out, in single quotes", "x brief summon … --settings '{…}'")
	}
	// a value not opening with { is a settings file: its json is read and merged into the one inline flag that replaces it
	value := unquoted(command[from:to])
	raw := []byte(value)
	if !strings.HasPrefix(strings.TrimSpace(value), "{") {
		// x reads the file from its own cwd, not the command's cd, so only an absolute path names one file
		if !filepath.IsAbs(value) {
			return "", usageFail("the --settings file "+value+" is a relative path, which x would read from its own cwd: name it absolute", "x brief summon … --settings /abs/path/settings.json")
		}
		var err error
		if raw, err = os.ReadFile(value); err != nil {
			return "", usageFail("the --settings file "+value+" does not read: "+err.Error(), "x brief summon … --settings '{…}'")
		}
	}
	var settings map[string]any
	if err := json.Unmarshal(raw, &settings); err != nil {
		return "", usageFail("the --settings json "+value+" does not parse: "+err.Error(), "x brief summon … --settings '{…}'")
	}
	if settings == nil {
		return "", usageFail("the --settings json "+value+" is not a json object", "x brief summon … --settings '{…}'")
	}
	if _, isSet := settings[key]; !isSet {
		settings[key] = false
	} else if strings.HasPrefix(strings.TrimSpace(value), "{") {
		return command, nil
	}
	merged, _ := json.Marshal(settings)
	return command[:from] + quote(string(merged)) + command[to:], nil
}
