package main

import (
	"cmp"
	"errors"
	"os"
	"os/exec"
	"strings"
	"time"

	"charm.land/bubbles/v2/textinput"
	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
)

// x smn asks and draws; the shell function smn (home/.config/zsh-custom/aliases.zsh) stays the one table of starts, so no start
// is written twice while dima tries both

type smnChoice struct{ key, label string }

var (
	smnWho   = []smnChoice{{"c", "🦉 clio"}, {"k", "💻 cc"}, {"l", "🫧 lean"}, {"t", "🪼 tilde"}}
	smnWhere = []smnChoice{{"t", "this terminal"}, {"h", "herdr"}}
)

type smnAnswers struct {
	who, where, name, folder string
	// a typed word skips its question, and a typed name the folder's too, as in the shell
	asksName, asksFolder bool
}

// the command main becomes once the trace is written: the thread takes this terminal over
var execAfterTrace []string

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

	zsh, err := exec.LookPath("zsh")
	if err != nil {
		return nil, &Fail{Msg: "no zsh on PATH, and the starts live in its smn", Next: "brew install zsh"}
	}
	start := append([]string{"-ic", `smn "$@"`, "smn"}, a.words()...)
	if a.where == "t" {
		execAfterTrace = append([]string{zsh}, start...)
		return nil, nil
	}
	r.Open("")
	r.Show(clipped(a.rows(), r.board.inner()), 0)
	said := ""
	if err := r.Step("start", "opening its herdr tab", func() (string, error) {
		child := exec.Command(zsh, start...)
		// x gives a coordinator's role only to a caller with a terminal
		child.Stdin = os.Stdin
		// what the start leaves running may hold its output open
		child.WaitDelay = time.Second
		out, err := child.CombinedOutput()
		lines := nonBlank(ansi.Strip(string(out)))
		if len(lines) > 0 {
			said = lines[len(lines)-1]
		}
		if err != nil && !errors.Is(err, exec.ErrWaitDelay) {
			return "", &Fail{Msg: cmp.Or(said, "smn ended with no word: "+err.Error()), Log: lines}
		}
		return "", nil
	}); err != nil {
		// its thread may stand already, so a look comes before a rerun
		if fail, isFail := errors.AsType[*Fail](err); isFail {
			fail.Next = "hc ls"
		}
		return nil, err
	}
	r.Done(said, "")
	return nil, nil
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
	switch {
	case a.who == "l":
		return "a temp folder"
	case a.where == "h":
		return "~/frame"
	}
	here, _ := os.Getwd()
	return home(here)
}

// each answer its own argument, never glued into the shell's text. the name is never empty, or the shell would ask again
func (a smnAnswers) words() []string {
	words := []string{a.who, a.where}
	if a.takesFolder() {
		words = append(words, cmp.Or(a.name, smnDefaultName), a.folder)
	}
	return words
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
