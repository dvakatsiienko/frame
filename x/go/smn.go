package main

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"charm.land/bubbles/v2/textinput"
	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
)

// x smn asks, draws and holds every start dima types: `startIn` is the one table, `smn` his alias for it

type smnChoice struct{ key, label string }

var (
	smnWho   = []smnChoice{{"c", "🦉 clio"}, {"k", "💻 cc"}, {"l", "🫧 lean"}, {"t", "🪼 tilde"}}
	smnWhere = []smnChoice{{"t", "this terminal"}, {"h", "herdr"}}
)

type smnAnswers struct {
	who, where, name, folder string
	// a typed word skips its question, and a typed name the folder's too
	asksName, asksFolder bool
}

type smnStart struct {
	argv []string
	// the thread's working folder; "" for a start script, which knows its own
	folder string
	// the name of the herdr tab a claude line gets; "" runs the line as it is
	tab string
}

// the start main becomes once the trace is written: the thread takes this terminal over
var execAfterTrace *smnStart

func (a smnAnswers) startIn(folder string) smnStart {
	userHome, _ := os.UserHomeDir()
	frame := filepath.Join(userHome, "frame")
	named := func(name string, flags ...string) []string {
		return append([]string{"claude", "-n", name, "--remote-control", name}, flags...)
	}
	name := cmp.Or(a.name, smnDefaultName)
	// no memory, plugins, hooks or mcp
	const isSafe, noMCP, leanName = "--safe-mode", "--strict-mcp-config", "🫧 lean"

	switch a.who + a.where {
	case "ct":
		return smnStart{argv: named("🦉 clio"), folder: filepath.Join(frame, "_clio")}
	case "ch":
		return smnStart{argv: []string{filepath.Join(frame, "_clio/script/clio-start.sh")}}
	case "kt":
		return smnStart{argv: named(name), folder: folder}
	case "kh":
		return smnStart{argv: named(name), folder: folder, tab: name}
	case "lt":
		return smnStart{argv: []string{"claude", isSafe, noMCP}, folder: folder}
	case "lh":
		return smnStart{argv: named(leanName, isSafe, noMCP), folder: folder, tab: leanName}
	default:
		return smnStart{argv: []string{filepath.Join(frame, "_tilde/script/tilde-start.sh")}}
	}
}

// the folder he named, as a whole path that stands; a lean's own is a fresh temp one
func (a smnAnswers) folderPath() (string, error) {
	if !a.takesFolder() {
		return "", nil
	}
	if a.folder == "" && a.who == "l" {
		return os.MkdirTemp("", "tmp.")
	}
	path, err := os.Getwd()
	if err != nil {
		return "", err
	}
	if a.folder != "" {
		named := a.folder
		if rest, isHome := strings.CutPrefix(named, "~"); isHome {
			userHome, _ := os.UserHomeDir()
			named = userHome + rest
		}
		if !filepath.IsAbs(named) {
			named = filepath.Join(path, named)
		}
		path = filepath.Clean(named)
	}
	if info, err := os.Stat(path); err != nil || !info.IsDir() {
		return "", &Fail{Msg: "no folder «" + home(path) + "»", Next: "x smn"}
	}
	return path, nil
}

// the words typed after smn, the first that names no choice refused
func smnAnswersOf(args []string) (smnAnswers, error) {
	word := func(i int) string {
		if i < len(args) {
			return args[i]
		}
		return ""
	}
	a := smnAnswers{who: word(0), where: word(1), name: word(2), folder: word(3)}
	a.asksName, a.asksFolder = a.name == "", a.name == "" && a.folder == ""
	for _, q := range []struct {
		asked, typed string
		choices      []smnChoice
	}{{"who", a.who, smnWho}, {"where", a.where, smnWhere}} {
		if q.typed != "" && choiceOf(q.choices, q.typed) == "" {
			return a, usageFail("«"+q.typed+"»: "+q.asked+" is "+lettersOf(q.choices), "x smn")
		}
	}
	a.settle()
	return a, nil
}

// a question's view or the thread itself reads this terminal next: a read of its colours before it would eat a key typed right
// after «x smn»
func smnReadsKeys(args []string) bool {
	a, err := smnAnswersOf(args)
	return err == nil && (a.question() != "" || a.where == "t")
}

func smn(r *Run, args []string, _ Flags) (any, error) {
	a, err := smnAnswersOf(args)
	if err != nil {
		return nil, err
	}
	if !r.interactive {
		return nil, usageFail("x smn starts a thread for a person at a terminal", "x brief summon --help")
	}
	if a.question() != "" {
		final, err := tea.NewProgram(newSmnModel(a)).Run()
		if err != nil {
			return nil, err
		}
		done := final.(smnModel)
		// a kill ends the view with no error and a question still open
		if done.isLeft || done.answers.question() != "" {
			r.Board(ui.dim.Render("nothing started"))
			return nil, nil
		}
		a = done.answers
	}

	folder, err := a.folderPath()
	if err != nil {
		return nil, err
	}
	start := a.startIn(folder)
	if a.where == "t" {
		claude, err := startProgram(start.argv[0])
		if err != nil {
			return nil, err
		}
		start.argv[0] = claude
		execAfterTrace = &start
		return nil, nil
	}
	r.Open("")
	r.Show(clipped(a.rows(), r.board.inner()), 0)
	said := ""
	if err := r.Step("start", "opening its herdr tab", func() (string, error) {
		var err error
		if start.tab == "" {
			said, err = start.byScript()
		} else {
			said, err = start.inHerdr()
		}
		return "", err
	}); err != nil {
		// its thread may stand already, so a look comes before a rerun
		if fail, ok := errors.AsType[*Fail](err); ok {
			fail.Next = "hc ls"
		}
		return nil, err
	}
	r.Done(said, "")
	return nil, nil
}

// a start script's last line is the answer, a failed one's too
func (s smnStart) byScript() (string, error) {
	var out bytes.Buffer
	err := runStart(&out, &out, s.argv...)
	if isFail(err) {
		return "", err
	}
	lines := nonBlank(ansi.Strip(out.String()))
	said := ""
	if len(lines) > 0 {
		said = lines[len(lines)-1]
	}
	if err != nil {
		return "", &Fail{Msg: cmp.Or(said, filepath.Base(s.argv[0])+" ended with no word: "+err.Error()), Log: lines}
	}
	return said, nil
}

// a kept terminal, so a lost core or a reboot resumes it (FRM-730), then its tab: `hc run` alone leaves it tabless
func (s smnStart) inHerdr() (string, error) {
	folder, err := filepath.EvalSymlinks(s.folder)
	if err != nil {
		return "", &Fail{Msg: err.Error()}
	}
	var out, errs bytes.Buffer
	line := append([]string{
		"hc", "run", "--bg", "--no-parent", "--no-notify", "--keep", "--json", "--name", "cc-" + time.Now().Format("150405"),
		"--cwd", folder, "--", "env", "HERDR_RESUME_FLAGS=--remote-control",
	}, s.argv...)
	var made struct{ Address string }
	if err := runStart(&out, &errs, line...); isFail(err) {
		return "", err
	} else if err != nil || json.Unmarshal(out.Bytes(), &made) != nil || made.Address == "" {
		return "", &Fail{Msg: "hc run gave no terminal", Log: nonBlank(errs.String() + out.String())}
	}
	userHome, _ := os.UserHomeDir()
	tabScript := filepath.Join(userHome, "frame/home/.claude/plugin-x/skills/herdr/scripts/thread-tab.ts")
	errs.Reset()
	if err := standInOnly(tabScript); err != nil {
		return "", err
	}
	if err := runStart(&out, &errs, "bun", tabScript, made.Address, s.tab); isFail(err) {
		return "", err
	} else if err != nil {
		return "", &Fail{Msg: made.Address + " runs but got no herdr tab", Log: nonBlank(errs.String())}
	}
	said := s.tab + " is open in herdr as " + made.Address
	// a tab that took no name is told on stderr alone
	if warned := nonBlank(errs.String()); len(warned) > 0 {
		said += ", " + warned[len(warned)-1]
	}
	return said, nil
}

// the one way to a program that opens a thread
func startProgram(name string) (string, error) {
	path, err := exec.LookPath(name)
	if err != nil {
		return "", &Fail{Msg: "no " + home(name) + " to run", Next: "which " + name}
	}
	return path, standInOnly(path)
}

// a test names the folder its stand-ins live in; anything else would open a real thread in dima's herdr
func standInOnly(path string) error {
	if os.Getenv("X_TEST") == "" {
		return nil
	}
	if folder := os.Getenv("X_SMN_STANDINS"); folder == "" || !strings.HasPrefix(path, folder+"/") {
		return &Fail{Msg: "a test reached a real start: " + path, Next: "set X_SMN_STANDINS"}
	}
	return nil
}

func isFail(err error) bool {
	_, isFail := errors.AsType[*Fail](err)
	return isFail
}

func runStart(stdout, stderr *bytes.Buffer, argv ...string) error {
	program, err := startProgram(argv[0])
	if err != nil {
		return err
	}
	child := exec.Command(program, argv[1:]...)
	// x gives a coordinator's role only to a caller with a terminal
	child.Stdin = os.Stdin
	child.Stdout, child.Stderr = stdout, stderr
	// what the start leaves running may hold its output open
	child.WaitDelay = time.Second
	if err := child.Run(); !errors.Is(err, exec.ErrWaitDelay) {
		return err
	}
	return nil
}

func choiceOf(choices []smnChoice, key string) string {
	for _, c := range choices {
		if c.key == key {
			return c.label
		}
	}
	return ""
}

func lettersOf(choices []smnChoice) string {
	named := make([]string, len(choices))
	for i, c := range choices {
		named[i] = c.key + " " + c.label
	}
	return strings.Join(named, ", ")
}

// tilde has no terminal version, so where is never asked
func (a *smnAnswers) settle() {
	if a.who == "t" {
		a.where = "h"
	}
	if a.who != "" {
		a.asksName = a.asksName && a.who == "k"
		a.asksFolder = a.asksFolder && a.takesFolder()
	}
}

func (a smnAnswers) takesFolder() bool { return a.who == "k" || a.who == "l" }

// the next question, "" when none is left
func (a smnAnswers) question() string {
	switch {
	case a.who == "":
		return "who"
	case a.where == "":
		return "where"
	case a.asksName:
		return "name"
	case a.asksFolder:
		return "folder"
	}
	return ""
}

const smnDefaultName = "💻 cc"

func (a smnAnswers) defaultFolder() string {
	if a.who == "l" {
		return "a temp folder"
	}
	here, _ := os.Getwd()
	return home(here)
}

// the answered rows, as they stand while the next question is asked and after
func (a smnAnswers) rows() []string {
	var rows []string
	add := func(name, answer string) {
		rows = append(rows, ui.ok.Render("✓")+" "+ui.dim.Render(pad(name, nameCell))+ui.fg.Render(answer))
	}
	if a.who != "" {
		add("who", choiceOf(smnWho, a.who))
	}
	if a.where != "" {
		add("where", choiceOf(smnWhere, a.where))
	}
	if a.who == "k" && a.where != "" && !a.asksName {
		add("name", cmp.Or(a.name, smnDefaultName))
	}
	if a.takesFolder() && a.where != "" && !a.asksName && !a.asksFolder {
		add("folder", cmp.Or(a.folder, a.defaultFolder()))
	}
	return rows
}

func pad(text string, width int) string {
	return text + strings.Repeat(" ", max(width-lipgloss.Width(text), 1))
}

type smnModel struct {
	answers smnAnswers
	input   textinput.Model
	// what the last key was not
	note           string
	isLeft, isDone bool
}

func newSmnModel(a smnAnswers) smnModel { return smnModel{answers: a}.asked() }

// readies the box of a question that takes text
func (m smnModel) asked() smnModel {
	keeps := map[string]string{"name": smnDefaultName, "folder": m.answers.defaultFolder()}[m.answers.question()]
	if keeps == "" {
		return m
	}
	m.input = textinput.New()
	m.input.Prompt = ""
	m.input.Placeholder = "enter keeps " + keeps
	m.input.SetWidth(max(frameWidth()-2-2*inset-nameCell-4, 10))
	m.input.Focus()
	return m
}

// the terminal's colours are asked here, beside the keys: asked before the view, the read would take a key typed right after «x smn»
func (m smnModel) Init() tea.Cmd {
	if os.Getenv("X_THEME") != "" {
		return nil
	}
	return tea.RequestBackgroundColor
}

func (m smnModel) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.BackgroundColorMsg:
		ui = themeOf(msg.IsDark())
		return m, nil
	case tea.KeyPressMsg:
		if m.isDone {
			return m, nil
		}
		m.note = ""
		switch key := msg.String(); {
		case key == "esc" || key == "ctrl+c":
			m.isLeft, m.isDone = true, true
			return m, tea.Quit
		case m.answers.question() == "who" || m.answers.question() == "where":
			return m.picked(strings.ToLower(key))
		case key == "enter":
			return m.typed(strings.TrimSpace(m.input.Value()))
		}
	}
	var cmd tea.Cmd
	m.input, cmd = m.input.Update(msg)
	return m, cmd
}

func (m smnModel) picked(key string) (tea.Model, tea.Cmd) {
	choices, answer := smnWho, &m.answers.who
	if m.answers.question() == "where" {
		choices, answer = smnWhere, &m.answers.where
	}
	if choiceOf(choices, key) == "" {
		m.note = "«" + key + "» is none of them"
		return m, nil
	}
	*answer = key
	m.answers.settle()
	return m.next()
}

func (m smnModel) typed(value string) (tea.Model, tea.Cmd) {
	if m.answers.question() == "name" {
		m.answers.name, m.answers.asksName = value, false
	} else {
		m.answers.folder, m.answers.asksFolder = value, false
	}
	return m.next()
}

func (m smnModel) next() (tea.Model, tea.Cmd) {
	if m.answers.question() == "" {
		m.isDone = true
		return m, tea.Quit
	}
	return m.asked(), nil
}

// the program ends on an empty view: the inline renderer erases its last frame on quit
func (m smnModel) View() tea.View {
	if m.isDone {
		return tea.NewView("")
	}
	b := frame{width: frameWidth(), titleLeft: titleOf("smn"), footLeft: ui.dim.Render("esc starts nothing"), padRows: true}
	if m.note != "" {
		b.footLeft = ui.er.Render(m.note)
	}
	b.rows = clipped(append(m.answers.rows(), m.asking(b.inner())...), b.inner())
	return tea.NewView(b.String())
}

func clipped(rows []string, width int) []string {
	for i, row := range rows {
		rows[i] = clip(row, width)
	}
	return rows
}

// a choice that does not fit starts a row of its own under the first, so no letter is ever cut off
func (m smnModel) asking(width int) []string {
	question := m.answers.question()
	row := ui.bold.Render("› " + pad(question, nameCell))
	choices := map[string][]smnChoice{"who": smnWho, "where": smnWhere}[question]
	if choices == nil {
		return []string{row + m.input.View()}
	}
	var rows []string
	for i, c := range choices {
		key := lipgloss.NewStyle().Background(ui.p.family[i]).Foreground(ui.p.bg).Bold(true).Padding(0, 1).Render(c.key)
		choice := key + " " + ui.fg.Render(c.label)
		if i > 0 && lipgloss.Width(row+choice) > width {
			rows = append(rows, strings.TrimRight(row, " "))
			row = pad("", nameCell+2)
		}
		row += choice + "   "
	}
	return append(rows, strings.TrimRight(row, " "))
}
