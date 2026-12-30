package main

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"runtime/debug"
	"slices"
	"sort"
	"strings"
	"syscall"
	"time"

	"charm.land/fang/v2"
	"charm.land/log/v2"
	"github.com/charmbracelet/x/term"
	"github.com/spf13/cobra"
	"github.com/spf13/pflag"
)

var exits = map[string]int{"ok": 0, "failed": 1, "usage": 2, "late": 3, "confirm": 4}

type Flags map[string]any

// Impl is the go half of a registry entry: the entry says what a verb takes, this says what it does.
// a verb that publishes or destroys splits into Plan (read-only, the dry run) and Apply
type Impl struct {
	Run    func(r *Run, args []string, flags Flags) (any, error)
	Plan   func(r *Run, args []string, flags Flags) (any, error)
	Apply  func(r *Run, args []string, flags Flags, plan any) (any, error)
	Undone string
	Ask    func(plan any) string
	// a needsApply verb's read-only mode: its plan is the answer, with nothing to apply
	ReadOnly func(flags Flags) bool
	// a needsApply verb's own guard already holds for this plan, so it applies with no --apply (docs/adr/X-0003)
	Unasked func(plan any) bool
}

var impls = map[string]Impl{
	"lane commit":      {Run: commit, Undone: "nothing was committed"},
	"lane push":        {Plan: pushPlan, Apply: push, Undone: "nothing was pushed", Ask: askPush, Unasked: ownBranchPush},
	"lane pr-open":     {Plan: prPlan, Apply: prOpen, Undone: "no pr was opened", Ask: askPR},
	"lane merge-main":  {Run: mergeMain, Undone: "nothing was merged"},
	"lane rebase-main": {Plan: rebasePlan, Apply: rebaseMain, Undone: "the branch is as it was", Ask: askRebase},
	"lane verify-tree": {Run: verifyTree, Undone: "no worktree was added"},
	"verify red":       {Run: verifyRed, Undone: "the real tree was never written"},
	"lane unlock":      {Run: unlock, Undone: "nothing was decrypted"},
	"lane decamp": {Plan: decampPlan, Apply: decamp, Undone: "the worktree is still there", Ask: askDecamp,
		ReadOnly: listingStale},
	"smn":             {Run: smn, Undone: "a thread it did start still runs"},
	"lane dispatch":   {Plan: dispatchPlanOf, Apply: laneDispatch, Undone: "a ticket before the failed one keeps its marks", Ask: askDispatch},
	"lane landed":     {Plan: landedLook, Apply: laneLanded, Undone: "a step that ran stands; the list above is read after it", Ask: askLanded},
	"lane plan-steps": {Run: lanePlanSteps},
	"lane app-link":   {Run: laneAppLink},
	"lane show":       {Run: laneShow},
	"lane takeover":   {Run: laneTakeover, Undone: "no member record moved"},
	"lane seed":       {Run: seed, Undone: "the tree is as the hook left it"},
	"lane review":     {Plan: reviewPlan, Apply: laneReview, Undone: "no review was requested", Ask: askReview, Unasked: reviewNotDue},
	"lane pr-body":    {Plan: prBodyPlan, Apply: prBody, Undone: "the pr body is unchanged", Ask: askPRBody},
	"lane land-on-main": {Plan: mergeAutoPlan, Apply: landOnMain, Undone: "nothing landed", Ask: askMergeAuto, Unasked: landsNothing,
		ReadOnly: func(flags Flags) bool {
			return flags["override-check"] == true || flags["brake-check"] == true
		}},
	"plugin bump":                 {Plan: pluginBumpPlan, Apply: pluginBump, Undone: "the cache holds the old version", Ask: askPluginBump},
	"mods edit pull":              {Run: modsEditPull, Undone: "the copies sit in scratch, the mod untouched"},
	"mods edit status":            {Run: modsEditStatus, Undone: "a read"},
	"mods edit test":              {Run: modsEditTest, Undone: "a read; the overlay is gone"},
	"mods edit push":              {Run: modsEditPush, Undone: "a refused push wrote nothing; a failed write was restored"},
	"lane gate":                   {Run: laneGate},
	"handoff list":                {Run: handoffList},
	"handoff peek":                {Run: handoffPeek},
	"handoff ingest":              {Run: handoffIngest},
	"handoff write":               {Run: handoffWrite, Undone: "nothing was written"},
	"handoff delete":              {Run: handoffDelete, Undone: "nothing was deleted"},
	"brief summon":                {Plan: briefSummonPlan, Apply: briefSummonApply, Undone: "no thread record was written", Ask: askSummon},
	"brief check":                 {Run: briefCheck, Undone: "nothing was stamped"},
	"brief preflight":             {Run: briefPreflight},
	"as":                          {Run: as, Undone: "the command did not run"},
	"gh ci":                       {Run: ghCi},
	"gh pr":                       {Run: ghPr},
	"operator-updates":            {Run: onHisList(operatorUpdates)},
	"operator-updates add":        {Run: onHisList(operatorUpdatesAdd)},
	"operator-updates seen":       {Run: onHisList(operatorUpdatesSeen)},
	"thread list":                 {Run: threadList},
	"thread search":               {Run: threadSearchRun},
	"thread after-compaction":     {Run: threadAfterCompaction},
	"thread rename":               {Run: threadRenameRun, Undone: "the record keeps its name"},
	"thread sync":                 {Run: threadSyncRun},
	"gh pr-review-comments-list":  {Run: ghReviewCommentsList},
	"gh pr-review-comments-reply": {Run: ghReviewCommentsReply, Undone: "nothing was posted"},
	"linear read":                 {Run: linearRead},
	"linear list":                 {Run: linearList},
	"linear body":                 {Run: linearBody, Undone: "nothing was written"},
	"linear sign-check":           {Run: linearSignCheck},
	"linear create":               {Run: linearCreate, Undone: "nothing was created"},
	"linear set":                  {Run: linearSet, Undone: "nothing was changed"},
	"linear link":                 {Run: linearLink, Undone: "no relation was made"},
	"linear unlink":               {Run: linearUnlink, Undone: "no relation was removed"},
	"patch-md add-line":           {Run: patchAddLine, Undone: "nothing was written"},
	"patch-md change-line":        {Run: patchChangeLine, Undone: "nothing was written"},
	"linear comment":              {Run: linearComment, Undone: "nothing was posted"},
	"linear update":               {Run: linearUpdate, Undone: "nothing was posted"},
	"linear api":                  {Run: linearAPI},
	"linear archive":              {Plan: archivePlanOf, Apply: archiveApply, Undone: "nothing was archived", Ask: askArchive},
	"fleet flow":                  {Run: fleetFlow},
	"fleet audit-codie":           {Run: fleetAuditCodie},
	"fleet growth":                {Run: fleetGrowth},
	"fleet stats":                 {Run: fleetStats},
	"hang-heal tick":              {Run: hangHealTick},
	"hang-heal status":            {Run: hangHealStatus},
	"hang-heal events":            {Run: hangHealEvents},
	"probe bare":                  {Run: probeBare, Undone: "no answer came back"},
	"knowledge list":              {Run: knowledgeList},
	"knowledge read":              {Run: knowledgeRead},
	"schema":                      {Run: schema},
	"completion":                  {Run: completion},
	"stats":                       {Run: stats},
	"trace record":                {Run: traceRecord},
	"gate run":                    {Run: gateRun, Undone: "the command did not run"},
	"gate status":                 {Run: gateStatus},
}

// set by -ldflags at build; a dev run falls back to the executable's own tree
var srcDir string

// set to "1" by the shim when the x/go it built differs from its merge base with origin/main
var devBuild string

var (
	logger   = log.NewWithOptions(os.Stderr, log.Options{Prefix: "x", Level: logLevel()})
	rootCmd  *cobra.Command
	exitCode int
)

func logLevel() log.Level {
	if os.Getenv("X_DEBUG") != "" {
		return log.DebugLevel
	}
	return log.WarnLevel
}

func main() {
	dropShimGC()
	code := execute(os.Args[1:])
	if start := execAfterTrace; code == exits["ok"] && start != nil {
		err := os.Chdir(start.folder)
		if err == nil {
			_ = os.Setenv("PWD", start.folder)
			err = syscall.Exec(start.argv[0], append([]string{"claude"}, start.argv[1:]...), os.Environ())
		}
		fmt.Fprintln(os.Stderr, "x: the thread did not start:", err)
		code = exits["failed"]
	}
	os.Exit(code)
}

// the shim turns the collector off for x alone; the runtime read it at start, so the env goes before x spawns anything
func dropShimGC() {
	if os.Getenv("X_GC_FROM_SHIM") == "" {
		return
	}
	for _, name := range []string{"GOGC", "GOMEMLIMIT", "X_GC_FROM_SHIM"} {
		_ = os.Unsetenv(name)
	}
}

type mode struct{ json, interactive bool }

func detect(argv []string) mode {
	options := optionsOf(argv)
	// cobra takes a boolean as `--x` or `--x=true`, so the mode reads both
	on := func(flag string) bool {
		return slices.Contains(options, flag) || slices.Contains(options, flag+"=true")
	}
	// --board asks for the human view where json is the default: an agent env, a pipe. --json still wins
	if on("--board") && !on("--json") {
		return mode{}
	}
	asked := on("--json") || os.Getenv("CLAUDECODE") != "" || os.Getenv("AI_AGENT") != ""
	// a verb whose human view is raw text stays raw on a pipe: `source <(x completion zsh)` is a pipe
	if words := wordsOf(argv); len(words) > 0 && words[0] == "completion" && !asked {
		return mode{}
	}
	isJSON := asked || !term.IsTerminal(os.Stdout.Fd())
	return mode{json: isJSON, interactive: !isJSON && term.IsTerminal(os.Stdin.Fd())}
}

// the dispatcher writes the trace, so a verb is traced without a line of telemetry in it
func execute(argv []string) (code int) {
	traced = newSpan(argv)
	// cobra's tab completion runs on every Tab press; tracing it would bury the real calls
	if len(argv) > 0 && strings.HasPrefix(argv[0], "__complete") {
		traced.skip = true
	}
	defer func() {
		// a panic is our bug: its stack goes to stderr, the caller still gets an ending and a non-zero exit
		if p := recover(); p != nil {
			fmt.Fprintf(os.Stderr, "panic: %v\n%s", p, debug.Stack())
			code = finishFail(detect(argv), traced.Name, nil, fmt.Errorf("panic: %v", p))
		}
		traced.Exit = code
		traced.write()
	}()
	return dispatchArgv(argv)
}

func dispatchArgv(argv []string) int {
	m := detect(argv)
	options := optionsOf(argv)
	asksHelp := slices.Contains(options, "--help") || slices.Contains(options, "-h")
	if words := wordsOf(argv); m.interactive && !asksHelp && len(words) > 0 && words[0] == "smn" && smnReadsKeys(words[1:]) {
		ui = themeOf(os.Getenv("X_THEME") != "light")
	} else if !m.json {
		ui = newTheme()
	}
	if asksHelp {
		return help(m, wordsOf(argv))
	}

	rootCmd = buildRoot(m)
	rootCmd.SetArgs(argv)
	err := fang.Execute(context.Background(), rootCmd,
		fang.WithoutCompletions(),
		fang.WithVersion("v1-go"),
		fang.WithNotifySignal(os.Interrupt),
		fang.WithErrorHandler(func(io.Writer, fang.Styles, error) {}),
	)
	if err != nil {
		var fail *Fail
		if !errors.As(err, &fail) {
			fail = &Fail{Msg: err.Error(), Next: "report it to clio with the command you ran"}
		}
		return finishFail(m, nameOf(wordsOf(argv)), nil, fail)
	}
	return exitCode
}

func buildRoot(m mode) *cobra.Command {
	root := &cobra.Command{
		Use: "x", Short: "the fleet cli", Args: cobra.ArbitraryArgs,
		RunE: func(c *cobra.Command, args []string) error {
			all, _ := c.Flags().GetBool("all")
			return overview(m, args, all)
		},
		CompletionOptions: cobra.CompletionOptions{DisableDefaultCmd: true},
	}
	root.SetHelpCommand(&cobra.Command{Hidden: true})
	root.PersistentFlags().Bool("json", false, "json on stdout even on a tty")
	root.PersistentFlags().Bool("board", false, globalFlags["board"].Description)
	root.Flags().Bool("all", false, "every verb in one table, with its purpose and what it takes")
	root.SetFlagErrorFunc(func(c *cobra.Command, err error) error {
		return usageFail(flagMessage(c, err), strings.TrimSpace(c.CommandPath()+" --help"))
	})

	groups := map[string]*cobra.Command{}
	for _, verb := range verbs {
		parent := root
		if verb.Short() != "" {
			family := verb.Family()
			if groups[family] == nil {
				groups[family] = &cobra.Command{
					Use: family, Short: familyOf(family).Gist, Args: cobra.ArbitraryArgs, Hidden: !slices.Contains(families(), family),
					RunE: func(_ *cobra.Command, args []string) error {
						return overview(m, append([]string{family}, args...), false)
					},
				}
				root.AddCommand(groups[family])
			}
			parent = groups[family]
			// a verb three words deep (`mods edit push`) sits under a group per middle word
			words := strings.Fields(verb.Name)
			for depth := 2; depth < len(words); depth++ {
				key := strings.Join(words[:depth], " ")
				if groups[key] == nil {
					prefix := words[:depth]
					groups[key] = &cobra.Command{
						Use: words[depth-1], Args: cobra.ArbitraryArgs,
						RunE: func(_ *cobra.Command, args []string) error {
							return overview(m, append(slices.Clone(prefix), args...), false)
						},
					}
					parent.AddCommand(groups[key])
				}
				parent = groups[key]
			}
		}
		command := leaf(m, verb)
		parent.AddCommand(command)
		// a family that is a verb itself (`operator-updates`) holds its other verbs under it
		if verb.Short() == "" {
			groups[verb.Family()] = command
		}
	}
	return root
}

func leaf(m mode, verb Verb) *cobra.Command {
	words := strings.Fields(verb.Name)
	name := words[len(words)-1]
	c := &cobra.Command{
		Use: name, Short: gist(verb.Purpose), Args: cobra.ArbitraryArgs, Hidden: verb.Hidden,
		RunE: func(c *cobra.Command, args []string) error {
			flags := Flags{}
			c.Flags().VisitAll(func(f *pflag.Flag) { flags[f.Name] = flagValue(f) })
			flags[argsBeforeDash] = c.ArgsLenAtDash()
			c.Flags().Visit(func(f *pflag.Flag) { flags[typedFlag+f.Name] = true })
			exitCode = dispatch(m, verb, args, flags)
			return nil
		},
	}
	if verb.NeedsApply {
		c.Flags().Bool("apply", false, verb.Flags["apply"].Description)
	}
	for _, own := range verb.OwnFlags() {
		spec := verb.Flags[own]
		if spec.Type == "boolean" {
			c.Flags().Bool(own, false, spec.Description)
		} else if spec.Repeats {
			c.Flags().StringArray(own, nil, spec.Description)
		} else {
			c.Flags().String(own, "", spec.Description)
		}
	}
	complete(c, verb)
	return c
}

func dispatch(m mode, verb Verb, args []string, flags Flags) int {
	r := &Run{verb: verb, human: !m.json, interactive: m.interactive}
	impl := impls[verb.Name]

	if m.interactive {
		filled, err := askArgs(verb, args)
		if err != nil {
			return finishFail(m, verb.Name, r, err)
		}
		args = filled
	}
	traced.Ids = idsOf(verb, args, flags)
	if err := checkArity(verb, args, flags); err != nil {
		return finishFail(m, verb.Name, r, err)
	}

	if !verb.NeedsApply {
		data, err := impl.Run(r, args, flags)
		if err != nil {
			return finishFail(m, verb.Name, r, err)
		}
		return finishOK(m, verb.Name, r, data)
	}

	plan, err := impl.Plan(r, args, flags)
	if err != nil {
		return finishFail(m, verb.Name, r, err)
	}
	if impl.ReadOnly != nil && impl.ReadOnly(flags) {
		return finishOK(m, verb.Name, r, plan)
	}
	if flags["apply"] != true && (impl.Unasked == nil || !impl.Unasked(plan)) {
		approved := false
		if m.interactive {
			if approved, err = confirm(r, impl.Ask(plan)); err != nil {
				return finishFail(m, verb.Name, r, err)
			}
		}
		if !approved {
			return finishConfirm(m, verb, r, impl, plan, args, flags)
		}
	}
	data, err := impl.Apply(r, args, flags, plan)
	if err != nil {
		return finishFail(m, verb.Name, r, err)
	}
	return finishOK(m, verb.Name, r, data)
}

func checkArity(verb Verb, args []string, flags Flags) error {
	required := 0
	variadic := false
	for _, arg := range verb.Args {
		if !arg.IsOptional {
			required++
		}
		variadic = variadic || arg.IsVariadic
	}
	var missing, left []string
	for _, own := range verb.OwnFlags() {
		if spec := verb.Flags[own]; spec.IsRequired && flagString(flags, own) == "" {
			missing = append(missing, fmt.Sprintf("--%s <%s>, %s", own, spec.Value, spec.Description))
			left = append(left, "--"+own+" <"+spec.Value+">")
		}
	}
	if len(args) < required || (!variadic && len(args) > len(verb.Args)) {
		said := "expected " + verb.Usage
		if len(missing) > 0 {
			said += "; it also needs " + strings.Join(missing, "; ")
		}
		return usageFail(said, "x "+verb.Name+" --help")
	}
	if len(missing) > 0 {
		return usageFail("x "+verb.Name+" needs "+strings.Join(missing, "; ")+" — expected "+verb.Usage, callAsTyped(verb, args, flags)+" "+strings.Join(left, " "))
	}
	return nil
}

/* Endings */
func finishOK(m mode, name string, r *Run, data any) int {
	if r.passthrough {
		return r.code
	}
	if m.json {
		fields := []kv{{"data", data}}
		if r.next != "" {
			fields = append(fields, kv{"next", r.next})
		}
		emit(name, append(fields, kv{"ok", true}, kv{"status", "ok"})...)
		return exits["ok"]
	}
	switch {
	case r.opened:
		footer := ""
		if r.next != "" {
			footer = ui.dim.Render("next") + " " + cmd(r.next)
		}
		r.close("done", ui.ok, r.result, elapsed(time.Since(r.started)), footer)
	case r.long != nil:
		// the pager leaves the alt screen; the rules stay behind as a still of what was read
		if err := page(*r.long); err != nil {
			fmt.Println(r.output)
		} else {
			fmt.Println(r.long.top() + "\n" + r.long.bottom())
		}
	case r.output != "":
		fmt.Println(r.output)
	}
	return exits["ok"]
}

func finishConfirm(m mode, verb Verb, r *Run, impl Impl, plan any, args []string, flags Flags) int {
	next := confirmCommand(verb, args, flags)
	if m.json {
		emit(verb.Name, kv{"next", next}, kv{"ok", false}, kv{"plan", plan}, kv{"status", "confirm"})
		return exits["confirm"]
	}
	r.close("stopped", ui.fg, "a dry run; "+impl.Undone, "exit 4", ui.dim.Render("confirm with:")+" "+cmd(next))
	return exits["confirm"]
}

func finishFail(m mode, name string, r *Run, err error) int {
	var fail *Fail
	if !errors.As(err, &fail) {
		fail = &Fail{Msg: err.Error(), Next: "report it to clio with the command you ran"}
		logger.Error("unexpected", "err", err)
		traced.Kind = "bug"
	} else {
		traced.Kind = fail.kind()
	}
	status := "failed"
	if fail.IsUsage {
		status = "usage"
	}
	if fail.IsLate {
		status = "late"
	}
	if m.json {
		// "the hook output is above" must be true for an agent too: the tool's own words go to stderr
		for _, line := range fail.Log {
			fmt.Fprintln(os.Stderr, line)
		}
		fields := []kv{{"error", fail.Msg}, {"next", fail.Next}, {"ok", false}, {"status", status}}
		if fail.Data != nil {
			fields = append([]kv{{"data", fail.Data}}, fields...)
		}
		emit(name, fields...)
		return exits[status]
	}
	code := fmt.Sprintf("exit %d", exits[status])
	if r != nil && r.opened {
		// a step that failed names itself; a verb that fails after its steps passed names why
		head, _, _ := strings.Cut(fail.Msg, "\n")
		r.close("failed", ui.er, cmp.Or(r.failed, head)+"; "+cmp.Or(r.stands, impls[name].Undone), code, ui.dim.Render("fix, then")+" "+cmd(fail.Next))
		return exits[status]
	}
	title := ui.bold.Render("x")
	if name != "" {
		title = titleOf(name)
	}
	b := frame{width: frameWidth(), titleLeft: title, footLeft: ui.dim.Render("next") + " " + cmd(fail.Next), padRows: true}
	head, rest, _ := strings.Cut(fail.Msg, "\n")
	b.rows = append(b.rows, resultRow(b.inner(), ui.er.Bold(true).Render(status), clip(head, b.inner()-26), code))
	for line := range strings.SplitSeq(rest, "\n") {
		if line != "" {
			b.rows = append(b.rows, strings.Repeat(" ", 16)+ui.fg.Render(clip(line, b.inner()-16)))
		}
	}
	for _, line := range lastLines(fail.Log, 8) {
		b.rows = append(b.rows, strings.Repeat(" ", 16)+ui.dim.Render(line))
	}
	fmt.Fprintln(os.Stderr, b.String())
	return exits[status]
}

/* Envelope */
type kv struct {
	key   string
	value any
}

// key order is the contract's: verb, x, then the rest alphabetically, the way the TS arm prints it
func emit(name string, fields ...kv) {
	var buf bytes.Buffer
	buf.WriteString("{")
	for i, field := range append([]kv{{"verb", name}, {"x", sourceDir()}}, fields...) {
		if i > 0 {
			buf.WriteString(",")
		}
		buf.WriteString(marshal(field.key) + ":" + marshal(field.value))
	}
	buf.WriteString("}\n")
	_, _ = os.Stdout.Write(buf.Bytes())
}

// encoding/json escapes <, > and & by default — `<msg-file>` would print as <msg-file>
func marshal(value any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(value); err != nil {
		panic(err)
	}
	return strings.TrimSuffix(buf.String(), "\n")
}

// ordered keeps a json object's keys in the order they were added
type ordered []kv

func (o ordered) MarshalJSON() ([]byte, error) {
	parts := make([]string, len(o))
	for i, field := range o {
		parts[i] = marshal(field.key) + ":" + marshal(field.value)
	}
	return []byte("{" + strings.Join(parts, ",") + "}"), nil
}

// the frame tree x runs from; a test points it at a fixture tree
func frameRoot() string {
	if root := os.Getenv("X_FRAME_ROOT"); root != "" && os.Getenv("X_TEST") != "" {
		return root
	}
	return filepath.Dir(filepath.Dir(sourceDir()))
}

func sourceDir() string {
	if srcDir != "" {
		return srcDir
	}
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	exe, _ = filepath.EvalSymlinks(exe)
	return filepath.Dir(filepath.Dir(exe))
}

/* Argv */

// the flags' key for how many args came before a `--`, -1 with none; no flag can take the name
const argsBeforeDash = "--"

// the flags' key prefix that says the line typed a flag, so a set but empty value is told from none
const typedFlag = "typed "

func optionsOf(argv []string) []string {
	if end := slices.Index(argv, "--"); end != -1 {
		return argv[:end]
	}
	return argv
}

func wordsOf(argv []string) []string {
	var words []string
	for _, arg := range optionsOf(argv) {
		if !strings.HasPrefix(arg, "-") {
			words = append(words, arg)
		}
	}
	return words
}

func nameOf(words []string) string {
	if verb, _, ok := findVerb(words); ok {
		return verb.Name
	}
	return strings.Join(words, " ")
}

// a leading = is a command's path to zsh
var plainArg = regexp.MustCompile(`^[\w@%+:,./-][\w@%+=:,./-]*$`)

func quote(arg string) string {
	if plainArg.MatchString(arg) {
		return arg
	}
	return "'" + strings.ReplaceAll(arg, "'", `'\''`) + "'"
}

func quoteAll(args []string) string {
	quoted := make([]string, len(args))
	for i, arg := range args {
		quoted[i] = quote(arg)
	}
	return strings.Join(quoted, " ")
}

func confirmCommand(verb Verb, args []string, flags Flags) string {
	return callAsTyped(verb, args, flags, "--apply")
}

// the call with its args and own flags again, more of them right after the verb
func callAsTyped(verb Verb, args []string, flags Flags, more ...string) string {
	parts := append([]string{"x", verb.Name}, more...)
	for _, own := range verb.OwnFlags() {
		if value, ok := flags[own].(string); ok && value != "" {
			parts = append(parts, "--"+own, quote(value))
		}
		if flags[own] == true {
			parts = append(parts, "--"+own)
		}
	}
	for _, arg := range args {
		parts = append(parts, quote(arg))
	}
	return strings.Join(parts, " ")
}

func flagMessage(c *cobra.Command, err error) string {
	var valid []string
	c.Flags().VisitAll(func(f *pflag.Flag) {
		if f.Name != "version" {
			valid = append(valid, "--"+f.Name)
		}
	})
	sort.Strings(valid)
	return fmt.Sprintf("%s — %s takes %s", err.Error(), strings.TrimPrefix(c.CommandPath(), "x "), strings.Join(valid, ", "))
}

func overview(m mode, words []string, all bool) error {
	prefix := strings.Join(words, " ")
	matched := verbsUnder(prefix)
	if len(words) == 1 {
		matched = familyMembers(words[0])
	}
	if len(words) > 0 && len(matched) == 0 {
		family := verbsUnder(words[0])
		if len(family) == 0 {
			exitCode = finishFail(m, prefix, nil, usageFail(
				fmt.Sprintf("no verb or group named %s — the families are %s", prefix, strings.Join(families(), ", ")), "x --help"))
			return nil
		}
		var names []string
		for _, verb := range family {
			names = append(names, verb.Short())
		}
		exitCode = finishFail(m, prefix, nil, usageFail(
			fmt.Sprintf("no verb %s — %s has %s", prefix, words[0], strings.Join(names, ", ")), "x "+words[0]+" --help"))
		return nil
	}

	compact := len(words) == 0 && !all
	if m.json && compact {
		var rows []ordered
		for _, family := range families() {
			var names []string
			for _, verb := range verbsUnder(family) {
				names = append(names, verb.Name)
			}
			rows = append(rows, ordered{{"name", family}, {"gist", familyOf(family).Gist}, {"verbs", names}})
		}
		emit(prefix, kv{"data", ordered{{"families", rows}}}, kv{"next", "x <verb> --help"}, kv{"ok", true}, kv{"status", "ok"})
	} else if m.json {
		groups := ordered{}
		for _, family := range familyList {
			var members []ordered
			ofFamily := slices.DeleteFunc(slices.Clone(matched), func(v Verb) bool { return v.Family() != family.Name })
			for _, group := range underHeadings(ofFamily) {
				for _, verb := range group.members {
					row := ordered{{"name", verb.Name}, {"purpose", verb.Purpose}}
					if group.heading != "" {
						row = append(ordered{{"heading", group.heading}}, row...)
					}
					members = append(members, row)
				}
			}
			if members != nil {
				groups = append(groups, kv{family.Name, members})
			}
		}
		emit(prefix, kv{"data", ordered{{"groups", groups}}}, kv{"ok", true}, kv{"status", "ok"})
	} else if compact {
		fmt.Println(familiesBoard())
	} else {
		fmt.Println(tableBoard(matched))
	}
	exitCode = exits["ok"]
	return nil
}

// a hidden family stays out of the overview and completion, yet its bare name still lists its verbs
func familyMembers(family string) []Verb {
	if listed := verbsUnder(family); listed != nil {
		return listed
	}
	var hidden []Verb
	for _, verb := range verbs {
		if verb.Family() == family {
			hidden = append(hidden, verb)
		}
	}
	return hidden
}

func help(m mode, words []string) int {
	verb, _, ok := findVerb(words)
	if !ok {
		if len(words) == 1 && !m.json {
			if members := familyMembers(words[0]); members != nil {
				fmt.Println(familyBoard(words[0], members))
				return exits["ok"]
			}
		}
		_ = overview(m, words, false)
		return exitCode
	}
	if m.json {
		own := map[string]FlagSpec{}
		for _, name := range verb.OwnFlags() {
			own[name] = verb.Flags[name]
		}
		emit(verb.Name, kv{"data", ordered{{"purpose", verb.Purpose}, {"usage", verb.Usage}, {"args", verb.Args}, {"flags", own}}}, kv{"ok", true}, kv{"status", "ok"})
		return exits["ok"]
	}
	fmt.Println(verbBoard(verb))
	return exits["ok"]
}

func flagValue(f *pflag.Flag) any {
	if f.Value.Type() == "bool" {
		return f.Value.String() == "true"
	}
	if values, ok := f.Value.(pflag.SliceValue); ok {
		return strings.Join(values.GetSlice(), ",")
	}
	return f.Value.String()
}
