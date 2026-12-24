package main

import (
	"cmp"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"charm.land/glamour/v2"
	"charm.land/glamour/v2/ansi"
	"charm.land/glamour/v2/styles"
	"charm.land/lipgloss/v2"
)

// under 100 cols the takes column folds away and help becomes one column
func isNarrow() bool { return termCols() < 100 }

func takes(verb Verb) string {
	var parts []string
	if verb.NeedsApply {
		parts = append(parts, "--apply")
	}
	for _, own := range verb.OwnFlags() {
		spec := verb.Flags[own]
		if spec.Type == "string" {
			parts = append(parts, fmt.Sprintf("--%s <%s>", own, spec.Value))
		} else {
			parts = append(parts, "--"+own)
		}
	}
	for _, arg := range verb.Args {
		parts = append(parts, arg.Usage())
	}
	return strings.Join(parts, "  ")
}

// bare x: one row per family, so the whole cli fits one screen; the verbs live one call deeper
func familiesBoard() string {
	b := frame{width: frameWidth(), titleLeft: ui.bold.Render("x"),
		titleRight: ui.dim.Render(fmt.Sprintf("%d verbs, %d families", len(verbsUnder("")), len(families()))),
		footLeft:   ui.dim.Render("x <family> for its verbs, x --all for every verb"), footRight: ui.dim.Render("json when piped"), padRows: true}
	widths := []int{13, 46, b.inner() - 59}
	if isNarrow() {
		widths = []int{13, b.inner() - 13}
	}
	head := []string{ui.label.Render("family"), ui.label.Render("what it is")}
	if !isNarrow() {
		head = append(head, ui.label.Render("verbs"))
	}
	b.rows = append(b.rows, columns(widths, head...)...)
	for _, family := range families() {
		chip := ui.tag(family)
		var names []string
		for _, verb := range verbsUnder(family) {
			if verb.Short() != "" {
				names = append(names, verb.Short())
			}
		}
		verbs := ui.verb(family, strings.Join(names, "  "))
		cells := []string{chip, ui.fg.Render(familyOf(family).Gist), verbs}
		if isNarrow() {
			cells = []string{chip, ui.fg.Render(familyOf(family).Gist)}
			// the verbs ride the gist's row when both fit, so the overview stays one screen as families grow
			if len(names) > 0 {
				gap := "\n"
				if lipgloss.Width(cells[1]+"  "+verbs) <= widths[1] {
					gap = "  "
				}
				cells[1] += gap + verbs
			}
		}
		// a name wider than its column takes the room it needs, never a second row
		own := slices.Clone(widths)
		if over := lipgloss.Width(chip) + 2 - own[0]; over > 0 {
			own[0], own[1] = own[0]+over, own[1]-over
		}
		b.rows = append(b.rows, columns(own, cells...)...)
	}
	// a board past one screen gives up its two blank rows, then its head, before any family
	if len(b.rows)+4 > overviewRows {
		b.padRows = false
	}
	if len(b.rows)+2 > overviewRows {
		b.rows = b.rows[1:]
	}
	return b.String()
}

// the screen the bare overview fits
const overviewRows = 30

// today's table: every verb with its purpose and what it takes, grouped by family
func tableBoard(members []Verb) string {
	count := map[string]bool{}
	for _, verb := range members {
		count[verb.Family()] = true
	}
	b := frame{width: frameWidth(), titleLeft: ui.bold.Render("x"),
		titleRight: ui.dim.Render(fmt.Sprintf("%d verbs, %d families", len(members), len(count))),
		footLeft:   ui.dim.Render("x <family> <verb> --help"), footRight: ui.dim.Render("json when piped, or with --json"), padRows: true}
	if len(count) == 1 {
		family := members[0].Family()
		b.titleLeft += " " + ui.chip(family) + "  " + ui.dim.Render(familyOf(family).Gist)
		b.titleRight = ui.dim.Render(fmt.Sprintf("%d verbs", len(members)))
	}
	narrow := isNarrow()
	widths := []int{13, 13, b.inner() - 26}
	if !narrow {
		widths = []int{13, 13, b.inner() - 26 - 30, 30}
	}
	head := []string{ui.label.Render("family"), ui.label.Render("verb"), ui.label.Render("what it does")}
	if !narrow {
		head = append(head, ui.label.Render("takes"))
	}
	b.rows = append(b.rows, columns(widths, head...)...)
	for _, f := range familyList {
		family := f.Name
		var group []Verb
		for _, verb := range members {
			if verb.Family() == family {
				group = append(group, verb)
			}
		}
		if group == nil {
			continue
		}
		chip := ui.chip(family)
		for _, headed := range underHeadings(group) {
			b.rows = append(b.rows, "")
			if headed.heading != "" {
				b.rows = append(b.rows, strings.Repeat(" ", widths[0])+ui.label.Render(headed.heading))
			}
			for _, verb := range headed.members {
				cells := []string{chip, ui.verb(family, verb.Short()), ui.fg.Render(gist(verb.Purpose))}
				chip = ""
				if !narrow {
					cells = append(cells, ui.dim.Render(takes(verb)))
				}
				b.rows = append(b.rows, columns(widths, cells...)...)
			}
		}
	}
	return b.String()
}

func familyBoard(family string, members []Verb) string {
	b := frame{width: frameWidth(), titleLeft: ui.bold.Render("x") + " " + ui.chip(family) + "  " + ui.dim.Render(familyOf(family).Gist),
		footLeft: ui.dim.Render("x " + family + " <verb> --help"), padRows: true}
	label := func(text string) string { return ui.label.Render(text) }
	left := []string{}
	pane := b.inner()
	if !isNarrow() {
		pane = b.inner() - splitRight - 3
	}
	add := func(section string, rows [][2]string) {
		for i, row := range rows {
			name := ""
			if i == 0 {
				name = label(section)
			}
			if row[1] == "" {
				left = append(left, columns([]int{10, pane - 10}, name, row[0])...)
				continue
			}
			left = append(left, columns([]int{10, 18, pane - 28}, name, row[0], row[1])...)
		}
		left = append(left, "")
	}

	add("usage", [][2]string{{"x " + family + " " + ui.verb(family, "<verb>") + " [flags]", ""}})
	for _, group := range underHeadings(members) {
		var rows [][2]string
		for _, verb := range group.members {
			rows = append(rows, [2]string{ui.verb(family, cmp.Or(verb.Short(), verb.Name)), ui.fg.Render(gist(verb.Purpose))})
		}
		add(cmp.Or(group.heading, "verbs"), rows)
	}
	var flagRows [][2]string
	seen := map[string]bool{}
	for _, verb := range members {
		for _, name := range append(verb.OwnFlags(), globalFlagNames...) {
			if seen[name] || name == "help" || (name == "apply" && !verb.NeedsApply) {
				continue
			}
			seen[name] = true
			flagRows = append(flagRows, [2]string{ui.verb(family, "--"+name), ui.fg.Render(gist(verb.Flags[name].Description))})
		}
	}
	add("flags", flagRows)
	exitRows := exitLines()
	if isNarrow() {
		add("exits", exitRows)
	}
	example := familyOf(family).Example
	add("example", [][2]string{{example, ""}})
	left = left[:len(left)-1]

	if isNarrow() {
		b.rows = left
		return b.String()
	}
	right := []string{label("exit codes"), ""}
	for _, row := range exitRows {
		right = append(right, row[0]+"   "+row[1])
	}
	return splitBoard(b, left, right)
}

func exitLines() [][2]string {
	return [][2]string{
		{ui.bold.Render("0"), ui.fg.Render("done")},
		{ui.bold.Render("1"), ui.fg.Render("a step failed")},
		{ui.bold.Render("2"), ui.fg.Render("bad usage")},
		{ui.bold.Render("3"), ui.fg.Render("a wait ran out")},
		{ui.bold.Render("4"), ui.fg.Render("stopped, needs --apply")},
	}
}

// the wide help: the left pane carries usage and flags, the right pane the exit codes
const splitRight = 30

func splitBoard(b frame, left, right []string) string {
	leftWidth := b.inner() - splitRight - 3
	b.divider = leftWidth + 1
	b.rows = nil
	for i := range max(len(left), len(right)) {
		l, r := "", ""
		if i < len(left) {
			l = clip(left[i], leftWidth)
		}
		if i < len(right) {
			r = right[i]
		}
		b.rows = append(b.rows, l+strings.Repeat(" ", max(leftWidth-lipgloss.Width(l), 0))+" "+ui.line.Render("│")+"  "+r)
	}
	return b.String()
}

func verbBoard(verb Verb) string {
	family := verb.Family()
	b := frame{width: frameWidth(), titleLeft: titleOf(verb.Name), footLeft: ui.dim.Render("x schema " + verb.Name + " for json"), padRows: true}
	var rows []string
	add := func(section string, pairs [][2]string) {
		for i, pair := range pairs {
			name := ""
			if i == 0 {
				name = ui.label.Render(section)
			}
			rows = append(rows, columns([]int{10, 18, b.inner() - 28}, name, pair[0], pair[1])...)
		}
		rows = append(rows, "")
	}
	add("usage", [][2]string{{verb.Usage, ""}})
	rows = append(rows[:len(rows)-1], columns([]int{10, b.inner() - 10}, "", ui.fg.Render(verb.Purpose))...)
	rows = append(rows, "")
	var args [][2]string
	for _, arg := range verb.Args {
		args = append(args, [2]string{ui.verb(family, "<"+arg.Name+">"), ui.fg.Render(arg.Description)})
	}
	if len(args) > 0 {
		add("args", args)
	}
	var flags [][2]string
	for _, name := range append(verb.OwnFlags(), globalFlagNames...) {
		spec, ok := verb.Flags[name]
		if !ok {
			continue
		}
		label := "--" + name
		if spec.Type == "string" {
			label += " <" + spec.Value + ">"
		}
		said := spec.Description
		if spec.IsRequired {
			said = "required: " + said
		}
		flags = append(flags, [2]string{ui.verb(family, label), ui.fg.Render(said)})
	}
	add("flags", flags)
	add("exits", exitLines())
	b.rows = rows[:len(rows)-1]
	return b.String()
}

// a json or markdown body rendered by glamour at the frame's inner width, margins off
func markdown(text string, width int) []string {
	style := styles.DarkStyleConfig
	if ui.p.bg == light.bg {
		style = styles.LightStyleConfig
	}
	zero := uint(0)
	style.Document.Margin = &zero
	style.CodeBlock.Margin = &zero
	// the stock style paints a purple h1 bar and red code on a grey band; T2 keeps its own tokens
	fg, accent, code := hex(ui.p.fg), hex(ui.familyColor("handoff")), hex(ui.familyColor("lane"))
	style.Document.Color = &fg
	style.Heading.Color = &accent
	for _, heading := range []*ansi.StyleBlock{&style.H1, &style.H2, &style.H3} {
		heading.Prefix, heading.Suffix, heading.BackgroundColor = "", "", nil
		heading.Color = &accent
	}
	style.H1.Color = &fg
	style.Code.BackgroundColor, style.Code.Color = nil, &code
	style.Code.Prefix, style.Code.Suffix = "", ""
	renderer, err := glamour.NewTermRenderer(glamour.WithStyles(style), glamour.WithWordWrap(width))
	if err != nil {
		return strings.Split(text, "\n")
	}
	out, err := renderer.Render(text)
	if err != nil {
		return strings.Split(text, "\n")
	}
	lines := strings.Split(strings.Trim(out, "\n"), "\n")
	for i, line := range lines {
		// glamour pads each line to the wrap width with one styled space per cell
		if trimmed := trailingPad.ReplaceAllString(line, ""); trimmed != line {
			line = trimmed + "\x1b[m"
		}
		lines[i] = line
	}
	return lines
}

var trailingPad = regexp.MustCompile(`(?:\x1b\[[0-9;]*m| )+$`)
