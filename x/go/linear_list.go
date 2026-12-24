package main

import (
	"cmp"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"

	"charm.land/lipgloss/v2"
)

type listRow struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	State     string   `json:"state"`
	StateType string   `json:"stateType"`
	Priority  int      `json:"priority"`
	Estimate  *float64 `json:"estimate"`
	Project   string   `json:"project,omitempty"`
	Labels    []string `json:"labels"`
	Sign      string   `json:"sign,omitempty"`
}

const rowFields = `identifier title priority estimate state { name type } project { name } labels(first: 20) { nodes { name } }`

// a list filtered to signed tickets reads each body against its sign; any other list stays one light query
func listsSigned(flags Flags) bool {
	labels, _ := flags["label"].(string)
	for label := range strings.SplitSeq(labels, ",") {
		if strings.EqualFold(strings.TrimSpace(label), "signed") {
			return true
		}
	}
	return false
}

// listFilter is linear's own IssueFilter: every name resolves on linear's side, in the same request
func listFilter(flags Flags) map[string]any {
	filter := map[string]any{}
	named := func(value string) map[string]any {
		return map[string]any{"name": map[string]any{"eqIgnoreCase": value}}
	}
	if team, _ := flags["team"].(string); team != "" {
		filter["team"] = map[string]any{"key": map[string]any{"eqIgnoreCase": team}}
	}
	if state, _ := flags["state"].(string); state != "" {
		filter["state"] = named(state)
	} else if search, _ := flags["search"].(string); search == "" {
		filter["state"] = map[string]any{"type": map[string]any{"nin": []string{"completed", "canceled"}}}
	}
	if project, _ := flags["project"].(string); project != "" {
		filter["project"] = named(project)
	}
	if milestone, _ := flags["milestone"].(string); milestone != "" {
		filter["projectMilestone"] = named(milestone)
	}
	// each label must be on the ticket: one `some` clause per name
	if labels, _ := flags["label"].(string); labels != "" {
		var all []map[string]any
		for label := range strings.SplitSeq(labels, ",") {
			if label = strings.TrimSpace(label); label != "" {
				all = append(all, map[string]any{"labels": map[string]any{"some": named(label)}})
			}
		}
		filter["and"] = all
	}
	return filter
}

// a list past this says it is capped: five pages, in the time a boot hook gives it
const listMost, listPage = 250, 50

type listedIssue struct {
	Identifier  string   `json:"identifier"`
	Title       string   `json:"title"`
	Priority    int      `json:"priority"`
	Estimate    *float64 `json:"estimate"`
	Description *string  `json:"description"`
	State       struct {
		Name string `json:"name"`
		Type string `json:"type"`
	} `json:"state"`
	Project *named            `json:"project"`
	Labels  connection[named] `json:"labels"`
}

// listedIssues reads page after page; one that fails fails the list, since half of one reads like all of it
func listedIssues(actor, field, query string, vars map[string]any) (issues []listedIssue, capped bool, err error) {
	for {
		data, _, err := gql(actor, query, vars)
		if err != nil {
			return nil, false, err
		}
		var page connection[listedIssue]
		if err := json.Unmarshal(data[field], &page); err != nil {
			return nil, false, &Fail{Msg: "linear answered no " + field + " list", Next: "x linear api to see the raw reply"}
		}
		issues = append(issues, page.Nodes...)
		if !page.PageInfo.HasNextPage || page.PageInfo.EndCursor == "" || len(issues) >= listMost {
			return issues, page.PageInfo.HasNextPage, nil
		}
		vars["after"] = page.PageInfo.EndCursor
	}
}

func linearList(r *Run, _ []string, flags Flags) (any, error) {
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	vars := map[string]any{"filter": listFilter(flags)}
	signed, fields := listsSigned(flags), rowFields
	if signed {
		fields += " description"
	}
	const paged = "first: $first, after: $after, filter: $filter"
	vars["first"] = listPage
	field, query := "issues", "query($first: Int!, $after: String, $filter: IssueFilter) { issues("+paged+") { nodes { "+fields+" } pageInfo { hasNextPage endCursor } } }"
	if search, _ := flags["search"].(string); search != "" {
		vars["term"] = search
		field, query = "searchIssues", "query($term: String!, $first: Int!, $after: String, $filter: IssueFilter) { searchIssues(term: $term, "+paged+") { nodes { "+fields+" } pageInfo { hasNextPage endCursor } } }"
	}
	var issues []listedIssue
	var capped bool
	r.Wait("listing as "+actor, func() { issues, capped, err = listedIssues(actor, field, query, vars) })
	if err != nil {
		return nil, err
	}
	rows := make([]listRow, 0, len(issues))
	for _, node := range issues {
		row := listRow{ID: node.Identifier, Title: node.Title, State: node.State.Name, StateType: node.State.Type,
			Priority: node.Priority, Estimate: node.Estimate, Labels: []string{}}
		if node.Project != nil {
			row.Project = node.Project.Name
		}
		if signed {
			body := ""
			if node.Description != nil {
				body = *node.Description
			}
			row.Sign, _, _ = bodySign(body)
		}
		for _, label := range node.Labels.Nodes {
			row.Labels = append(row.Labels, label.Name)
		}
		rows = append(rows, row)
	}
	// a typo filters to nothing exactly like a real empty result; only an empty list pays for the check
	if len(rows) == 0 {
		if err := unknownName(r.verb, actor, flags); err != nil {
			return nil, err
		}
	}
	if capped {
		r.next = narrowerList(r.verb, flags)
	}
	if r.human {
		r.Page(listBoardOf(rows, capped, actor))
	}
	return ordered{{"actor", actor}, {"capped", capped}, {"count", len(rows)}, {"tickets", rows}}, nil
}

// the same list with one more filter
func narrowerList(verb Verb, flags Flags) string {
	for _, flag := range []string{"state", "project", "label", "milestone"} {
		if flagString(flags, flag) == "" {
			return callAsTyped(verb, nil, flags) + " --" + flag + " <name>"
		}
	}
	return callAsTyped(verb, nil, flags) + " --search <words>"
}

// the root query that finds each kind of name, the comparator its filter takes, and the filter its known names are read with
var nameKinds = []struct{ flag, kind, root, field string }{
	{"team", "team", "teams", "key"},
	{"state", "state", "workflowStates", "name"},
	{"project", "project", "projects", "name"},
	{"milestone", "milestone", "projectMilestones", "name"},
	{"label", "label", "issueLabels", "name"},
}

type unknown struct{ flag, kind, root, field, name string }

// unknownName asks linear for every name the flags gave, one alias each, in one request; a name it does not know is refused with the
// ones it does
func unknownName(verb Verb, actor string, flags Flags) error {
	var questions []unknown
	var params, fields []string
	vars := map[string]any{}
	for _, k := range nameKinds {
		names := []string{flagString(flags, k.flag)}
		if k.flag == "label" {
			names = splitNames(flags[k.flag])
		}
		for _, name := range names {
			if name == "" {
				continue
			}
			alias := fmt.Sprintf("q%d", len(questions))
			questions = append(questions, unknown{k.flag, k.kind, k.root, k.field, name})
			params = append(params, "$"+alias+": String!")
			fields = append(fields, fmt.Sprintf("%s: %s(first: 1, filter: { %s: { eqIgnoreCase: $%s } }) { nodes { id } }", alias, k.root, k.field, alias))
			vars[alias] = name
		}
	}
	if questions == nil {
		return nil
	}
	data, _, err := gql(actor, "query("+strings.Join(params, ", ")+") { "+strings.Join(fields, " ")+" }", vars)
	if err != nil {
		return err
	}
	var missed []unknown
	for i, q := range questions {
		var found connection[struct {
			ID string `json:"id"`
		}]
		if json.Unmarshal(data[fmt.Sprintf("q%d", i)], &found) == nil && len(found.Nodes) == 0 {
			missed = append(missed, q)
		}
	}
	if missed == nil {
		return nil
	}
	return unknownFail(verb, actor, flags, missed)
}

// the refusal of names linear does not know: each with the names of its kind, a state's of the team asked and a milestone's of the project
func unknownFail(verb Verb, actor string, flags Flags, missed []unknown) error {
	var params, fields []string
	vars, asked := map[string]any{}, map[string]bool{}
	// a name linear does not know narrows nothing: its filter would empty the list it should help with
	isKnown := func(flag string) bool {
		return flagString(flags, flag) != "" && !slices.ContainsFunc(missed, func(q unknown) bool { return q.flag == flag })
	}
	for _, m := range missed {
		if asked[m.kind] {
			continue
		}
		asked[m.kind] = true
		filter := ""
		switch {
		case m.kind == "state" && isKnown("team"):
			filter = ", filter: { team: { key: { eqIgnoreCase: $team } } }"
			params, vars["team"] = append(params, "$team: String!"), flagString(flags, "team")
		case m.kind == "milestone" && isKnown("project"):
			filter = ", filter: { project: { name: { eqIgnoreCase: $project } } }"
			params, vars["project"] = append(params, "$project: String!"), flagString(flags, "project")
		}
		fields = append(fields, fmt.Sprintf("%s: %s(first: 250%s) { nodes { name: %s } pageInfo { hasNextPage } }", m.kind, m.root, filter, m.field))
	}
	query := "{ " + strings.Join(fields, " ") + " }"
	if params != nil {
		query = "query(" + strings.Join(params, ", ") + ") " + query
	}
	// the names are a help: a miss is said without them too
	data, _, _ := gql(actor, query, vars)
	left := maps.Clone(flags)
	var said, again []string
	for _, m := range missed {
		var known connection[named]
		_ = json.Unmarshal(data[m.kind], &known)
		var names []string
		for _, node := range known.Nodes {
			names = append(names, node.Name)
		}
		line := fmt.Sprintf("no %s named %q in linear", m.kind, m.name)
		if names != nil {
			line += " — " + knownNames(m.kind, names, known.PageInfo.HasNextPage)
		}
		said = append(said, line)
		// the last of two --label wins, so the labels it does know stay in the one flag
		rest := slices.DeleteFunc(splitNames(flags[m.flag]), func(name string) bool {
			return slices.ContainsFunc(missed, func(q unknown) bool { return q.flag == m.flag && q.name == name })
		})
		delete(left, m.flag)
		kept := ""
		if len(rest) > 0 {
			kept = quote(strings.Join(rest, ",")) + ","
		}
		again = append(again, "--"+m.flag+" "+kept+"<one of them>")
	}
	return usageFail(strings.Join(said, "\n"), callAsTyped(verb, nil, left)+" "+strings.Join(slices.Compact(again), " "))
}

const namesShown = 60

// «the states are: …», each name once, a long list cut and saying so
func knownNames(kind string, names []string, hasMore bool) string {
	names = slices.Clone(names)
	slices.SortFunc(names, func(a, b string) int { return cmp.Compare(strings.ToLower(a), strings.ToLower(b)) })
	names = slices.Compact(names)
	tail := ""
	if len(names) > namesShown || hasMore {
		tail = ", and more: these are the first " + fmt.Sprint(min(len(names), namesShown))
		names = names[:min(len(names), namesShown)]
	}
	return "the " + kind + "s are: " + strings.Join(names, ", ") + tail
}

func signStyle(sign string) lipgloss.Style {
	switch sign {
	case signMatch:
		return ui.ok
	case signDrifted:
		return ui.er
	}
	return ui.dim
}

func listBoardOf(rows []listRow, capped bool, actor string) frame {
	count := fmt.Sprintf("%d tickets, as %s", len(rows), actor)
	if capped {
		count = fmt.Sprintf("first %d — capped, narrow the filter, as %s", len(rows), actor)
	}
	b := frame{width: frameWidth(), titleLeft: titleOf("linear list"), titleRight: ui.dim.Render(count), padRows: true}
	w := b.inner()
	for _, row := range rows {
		state := stateStyle(row.StateType).Render(fmt.Sprintf("%-12s", clip(row.State, 12)))
		labels := ui.dim.Render(strings.Join(row.Labels, " "))
		head := ui.bold.Render(fmt.Sprintf("%-9s", row.ID)) + " " + state + " "
		if row.Sign != "" {
			head += signStyle(row.Sign).Render(fmt.Sprintf("%-8s", row.Sign)) + " "
		}
		room := w - lipgloss.Width(head) - lipgloss.Width(labels) - 2
		b.rows = append(b.rows, head+ui.fg.Render(clip(row.Title, max(room, 10)))+"  "+labels)
	}
	if len(rows) == 0 {
		b.rows = append(b.rows, ui.dim.Render("no tickets match"))
	}
	b.footLeft = ui.dim.Render("read one:") + " " + cmd("x linear read <id>")
	return b
}
