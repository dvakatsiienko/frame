package main

import (
	"cmp"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"time"
	"unicode"

	"charm.land/bubbles/v2/spinner"
	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
)

// Fail carries the command that moves the caller forward; Log is tool output shown under the step.
// Refused marks a hazard check that said no, so a trace never counts a guard as a broken tool
type Fail struct {
	Msg     string
	Next    string
	IsUsage bool
	Refused bool
	// a wait that passed its deadline: neither yes nor no
	IsLate bool
	Log    []string
	// what the verb read before it refused, for an agent to act on
	Data any
	// the other side's answer never came whole, so what it did is not known (ghWrite)
	isLost bool
}

func (f *Fail) Error() string { return f.Msg }

func (f *Fail) kind() string {
	switch {
	case f.IsUsage:
		return "usage"
	case f.Refused:
		return "refused"
	}
	return "external"
}

// stoodFail is a failure once the verb's main work stands: it opens with what stands, and a next names the way on, never that work again
func stoodFail(err error, opened string, done any, next string) error {
	fail, isFail := errors.AsType[*Fail](err)
	if !isFail {
		fail = &Fail{Msg: err.Error(), Next: next}
	}
	told := *fail
	told.Msg, told.Data, told.Next = opened+fail.Msg, done, cmp.Or(next, fail.Next)
	return &told
}

func usageFail(msg, next string) *Fail { return &Fail{Msg: msg, Next: next, IsUsage: true} }

// Run is one verb's session: in the human view it draws the run board step by step,
// in agent mode every call here is silent and only the returned data matters
type Run struct {
	verb        Verb
	human       bool
	interactive bool
	board       frame
	opened      bool
	steps       []string
	ran         int
	started     time.Time
	failed      string
	// what a failure left done, in place of the verb's own «nothing was …»
	stands string
	result string
	next   string
	output string
	long   *frame
	// a passthrough verb's stdout is its child's: no envelope, no board, the child's exit code
	passthrough bool
	code        int
}

// Open starts the run board; its steps are the registry entry's, the same names every arm draws
func (r *Run) Open(right string) {
	r.steps = r.verb.Steps
	r.started = time.Now()
	if !r.human || r.opened {
		return
	}
	r.opened = true
	r.board = frame{width: frameWidth(), titleLeft: titleOf(r.verb.Name), titleRight: ui.dim.Render(right)}
	fmt.Println(r.board.top())
}

const nameCell = 12

// Step runs one unit of work; the human view spins in the family colour with the time so far while it
// runs, then leaves one still line: ✓ or ✗
func (r *Run) Step(name, doing string, work func() (string, error)) error {
	started := time.Now()
	err := r.step(name, doing, work)
	traced.Steps = append(traced.Steps, step{name, time.Since(started).Milliseconds()})
	if _, missed := errors.AsType[notHeld](err); missed {
		return nil
	}
	if err != nil && r.failed == "" {
		r.failed = name
	}
	return err
}

// a check that ran and does not hold: its step draws ✗, and the run goes on
type notHeld string

func (n notHeld) Error() string { return string(n) }

func (r *Run) step(name, doing string, work func() (string, error)) error {
	if !r.human {
		_, err := work()
		r.ran++
		return err
	}
	if !r.opened {
		r.Open("")
	}
	accent := lipgloss.NewStyle().Foreground(ui.familyColor(r.verb.Family()))
	model := stepModel{work: work, started: time.Now(),
		spin: spinner.New(spinner.WithSpinner(spinner.MiniDot), spinner.WithStyle(accent))}
	model.running = func(mark string, took time.Duration) string {
		// under a second the clock is noise; after it, the wait is worth naming
		clock := ""
		if took >= time.Second {
			clock = fmt.Sprintf("%.0fs", took.Seconds())
		}
		return r.stepLine(mark, accent.Bold(true).Render(name), ui.fg.Render(doing), clock)
	}
	model.finish = func(detail string, err error, took time.Duration) string {
		if err == nil {
			return r.stepLine(ui.ok.Render("✓"), ui.fg.Render(name), ui.dim.Render(detail), elapsed(took))
		}
		lines := []string{r.stepLine(ui.er.Render("✗"), ui.er.Bold(true).Render(name), ui.fg.Render(err.Error()), elapsed(took))}
		if fail, ok := err.(*Fail); ok && len(fail.Log) > 0 {
			lines = append(lines, r.board.row(""))
			for _, log := range lastLines(fail.Log, 8) {
				lines = append(lines, r.board.row(strings.Repeat(" ", nameCell+2)+ui.fg.Render(clip(log, r.board.inner()-nameCell-2))))
			}
			lines = append(lines, r.board.row(""))
		}
		return strings.Join(lines, "\n")
	}

	program := tea.NewProgram(model, tea.WithInput(nil), tea.WithOutput(os.Stdout))
	final, runErr := program.Run()
	r.ran++
	if runErr != nil {
		return runErr
	}
	// bubbletea v2's inline renderer erases its last frame on close, so the program ends on an
	// empty view and the still line is printed after it, once
	done := final.(stepModel)
	// a kill ends the program with no error while the work still runs
	if !done.done {
		cut := &Fail{Msg: "cut off before it ended", Next: "x " + r.verb.Name}
		fmt.Println(model.finish("", cut, time.Since(model.started)))
		return cut
	}
	fmt.Println(done.line)
	return done.err
}

// Wait spins in the family colour while work runs, then leaves no row: a wait before a picker,
// with no step to name and nothing to keep on screen
func (r *Run) Wait(doing string, work func()) {
	if !r.human || !r.interactive {
		work()
		return
	}
	accent := lipgloss.NewStyle().Foreground(ui.familyColor(r.verb.Family()))
	model := stepModel{work: func() (string, error) { work(); return "", nil }, started: time.Now(),
		spin: spinner.New(spinner.WithSpinner(spinner.MiniDot), spinner.WithStyle(accent))}
	model.running = func(mark string, _ time.Duration) string {
		return strings.Repeat(" ", inset) + mark + " " + ui.dim.Render(doing)
	}
	model.finish = func(string, error, time.Duration) string { return "" }
	_, _ = tea.NewProgram(model, tea.WithInput(nil), tea.WithOutput(os.Stdout)).Run()
}

func (r *Run) stepLine(mark, name, detail, took string) string {
	left := mark + " " + name + strings.Repeat(" ", max(nameCell-lipgloss.Width(name), 1)) + detail
	room := r.board.inner() - lipgloss.Width(left) - lipgloss.Width(took)
	if room < 1 {
		left = clip(left, r.board.inner()-lipgloss.Width(took)-1)
		room = 1
	}
	return r.board.row(left + strings.Repeat(" ", room) + ui.dim.Render(took))
}

// an instant step shows no time
func elapsed(took time.Duration) string {
	if took < 50*time.Millisecond {
		return ""
	}
	return fmt.Sprintf("%.1fs", took.Seconds())
}

// the board shows a tool's last lines; the whole log is the Fail's, and agents get it on stderr
func lastLines(lines []string, n int) []string { return lines[max(len(lines)-n, 0):] }

func clip(text string, width int) string {
	if lipgloss.Width(text) <= width {
		return text
	}
	return lipgloss.NewStyle().MaxWidth(width-1).Render(text) + "…"
}

// wrapped is a line to be read or copied whole, over as many rows as it takes
func wrapped(text string, width int) []string {
	return strings.Split(lipgloss.Wrap(text, width, ""), "\n")
}

// printable shows a control character as its escape: a file's name or a commit's subject can hold one that redraws the board
func printable(text string) string {
	var shown strings.Builder
	for _, r := range text {
		if r != '\n' && unicode.IsControl(r) {
			fmt.Fprintf(&shown, "\\x%02x", r)
		} else {
			shown.WriteRune(r)
		}
	}
	return shown.String()
}

// Show prints rows inside the open board, indented under the step names
func (r *Run) Show(lines []string, indent int) {
	if !r.human || len(lines) == 0 {
		return
	}
	fmt.Println(r.board.row(""))
	for _, line := range lines {
		fmt.Println(r.board.row(strings.Repeat(" ", indent) + line))
	}
	fmt.Println(r.board.row(""))
}

// skip drops steps a flag turned off, so the board never lists them as not run
func (r *Run) skip(names ...string) {
	r.steps = slices.DeleteFunc(slices.Clone(r.steps), func(step string) bool { return slices.Contains(names, step) })
}

func (r *Run) Done(result, next string) { r.result, r.next = result, next }

// Board sets a whole human view for a verb that draws no steps
func (r *Run) Board(text string) { r.output = text }

// close draws what is left of the run board: unrun steps, the result row, the footer
func (r *Run) close(word string, wordStyle lipgloss.Style, text, right, footer string) {
	for _, name := range r.steps[min(r.ran, len(r.steps)):] {
		fmt.Println(r.stepLine(ui.dim.Render("○"), ui.dim.Render(name), ui.dim.Render("not run"), ""))
	}
	b := r.board
	b.footLeft = footer
	fmt.Println(strings.Join([]string{
		b.row(""), b.separator(), b.row(""),
		b.row(resultRow(b.inner(), wordStyle.Bold(true).Render(word), text, right)),
		b.bottom(),
	}, "\n"))
}

func resultRow(width int, word, text, right string) string {
	// the result is one row: a long text gives up its tail, never the frame its right edge
	text = clip(text, max(width-16-lipgloss.Width(right)-2, 8))
	left := word + strings.Repeat(" ", max(16-lipgloss.Width(word), 1)) + ui.fg.Render(text)
	return left + strings.Repeat(" ", max(width-lipgloss.Width(left)-lipgloss.Width(right), 1)) + ui.bold.Render(right)
}

type stepDone struct {
	detail string
	err    error
	took   time.Duration
}

type stepModel struct {
	spin    spinner.Model
	started time.Time
	running func(mark string, took time.Duration) string
	line    string
	done    bool
	work    func() (string, error)
	finish  func(string, error, time.Duration) string
	err     error
}

func (m stepModel) Init() tea.Cmd {
	return tea.Batch(m.spin.Tick, func() tea.Msg {
		start := time.Now()
		detail, err := m.work()
		return stepDone{detail, err, time.Since(start)}
	})
}

func (m stepModel) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case stepDone:
		m.line, m.err, m.done = m.finish(msg.detail, msg.err, msg.took), msg.err, true
		return m, tea.Quit
	case spinner.TickMsg:
		var cmd tea.Cmd
		m.spin, cmd = m.spin.Update(msg)
		return m, cmd
	}
	return m, nil
}

// the program ends on an empty view: the inline renderer erases its last frame on quit
func (m stepModel) View() tea.View {
	if m.done {
		return tea.NewView("")
	}
	return tea.NewView(m.running(m.spin.View(), time.Since(m.started)))
}
