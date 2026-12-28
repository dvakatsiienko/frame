package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var (
	runMarker = regexp.MustCompile(`(?m)^⸻ 🪪 \S+·\d{8}·\S+`)
	// the id that opens a wish line whose ticket had no number yet: none after a list mark, or a placeholder
	unnumberedWish = regexp.MustCompile(`^(\s*(?:(?:[*+-]|\d+[.)])\s+)?\**)((?:FRM|BYT)-(?:N{1,3}|NEW):)?(W\d+\b)`)
)

type createLookup struct {
	Teams connection[struct {
		idName
		States connection[idName] `json:"states"`
	}] `json:"teams"`
	Labels   connection[groupedLabel] `json:"labels"`
	Projects connection[projectRef]   `json:"projects"`
}

type groupedLabel struct {
	labelNode
	Parent *named `json:"parent"`
}

type createdIssue struct {
	bodyIssue
	Identifier string `json:"identifier"`
	URL        string `json:"url"`
	State      named  `json:"state"`
	Trashed    bool   `json:"trashed"`
}

// what x keeps of a create before it is sent: linear takes the ticket's id from the caller, so the same call again finds that ticket
type createRecord struct {
	ID string    `json:"id"`
	At time.Time `json:"at"`
	// the sum of every field it was sent with, so a repeat with others is told
	Fields string `json:"fields"`
}

// linearCreate is born whole: every field resolves, and every one that lacks is named, before the one request that writes
func linearCreate(r *Run, args []string, flags Flags) (any, error) {
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	given := func(name string) string { value, _ := flags[name].(string); return strings.TrimSpace(value) }
	var body, source string
	if source = given("body-file"); source != "" {
		if body, err = readBodyFile(flags, "linear create"); err != nil {
			return nil, err
		}
		if isStream(source) {
			// a pipe is gone by the next try, so the way back names the text x keeps
			if flags["body-file"], err = keepPipedBody(body); err != nil {
				return nil, err
			}
		}
	}
	verb, _, _ := findVerb([]string{"linear", "create"})
	again := callAsTyped(verb, args, flags)
	input, lacks, err := createInput(r, actor, given, flags, body)
	if err != nil {
		if isStream(source) {
			return nil, &Fail{Msg: err.Error() + "; nothing was created, and the piped text is kept in " + given("body-file"), Next: again}
		}
		if fail, isFail := errors.AsType[*Fail](err); isFail && fail.Next == "" {
			return nil, &Fail{Msg: fail.Msg + "; nothing was created", Next: again}
		}
		return nil, err
	}
	if len(lacks) > 0 {
		return nil, &Fail{Refused: true, Msg: "nothing was created: " + strings.Join(lacks, "\n"), Next: "the same call with " + plural(len(lacks), "field") + " put right, --body-file " + quote(cmp.Or(given("body-file"), "<file>")) + "; x linear create --help"}
	}

	key := fmt.Sprintf("%x", sha256.Sum256([]byte(input["teamId"].(string)+"\x00"+given("title")+"\x00"+body)))[:24]
	release, err := lockTicket("create-" + key)
	if err != nil {
		return nil, err
	}
	defer release()
	fields := fieldsSum(input)
	record, isRepeat, err := keepCreate(key, fields)
	if err != nil {
		return nil, &Fail{Msg: "the new ticket's id could not be kept on disk, so nothing was sent: " + err.Error(), Next: "ls -l " + quote(createdDir()) + ", then " + again}
	}
	var born createdIssue
	if isRepeat {
		if born, err = issueByUUID(r, actor, record.ID); err != nil {
			return nil, &Fail{Msg: "an earlier try of this call may have made the ticket, and linear did not say: " + err.Error(), Next: again}
		}
	}
	wasTried := isRepeat
	isRepeat = born.Identifier != ""
	if err := born.endedFail(); err != nil {
		return nil, err
	}
	if !isRepeat {
		// with two tries out, a ticket found later may hold the fields of either: no call's own sum is kept until linear answers one
		if wasTried && record.Fields != fields {
			record.Fields = "of several tries"
			if err := writeCreateRecord(key, record); err != nil {
				return nil, &Fail{Msg: "the new ticket's fields could not be kept on disk, so nothing was sent: " + err.Error(), Next: again}
			}
		}
		input["id"] = record.ID
		var isFound bool
		if born, isFound, err = sendCreate(r, actor, input, again); err != nil {
			return nil, err
		}
		// a ticket found and not answered may be the earlier try's, come late
		if isRepeat = isFound && wasTried; !isRepeat && record.Fields != fields {
			record.Fields = fields
			_ = writeCreateRecord(key, record)
		}
	}
	out, err := finishCreate(r, actor, body, born, isRepeat, again)
	if err == nil && isRepeat && record.Fields != "" && record.Fields != fields {
		out = append(out, kv{"fieldsNotSet", "an earlier try had other fields, and its ticket may be the one that stands: x linear set " + born.Identifier + " with each that should change"})
	}
	return out, err
}

// endedFail refuses to answer a repeat with a ticket nobody works on any more: Done, given up, or in the trash
func (born createdIssue) endedFail() error {
	state := born.State.Name
	isEnded := slices.ContainsFunc([]string{"Done", "Canceled", "Duplicate"}, func(end string) bool { return strings.EqualFold(state, end) })
	if born.Trashed {
		state = "in linear's trash"
	} else if !isEnded {
		return nil
	}
	return &Fail{Refused: true, Msg: "an earlier try of this call made " + born.Identifier + ", and it is " + state + " now; no second one was made", Next: "x linear read " + born.Identifier + ", then bring it back, or give a new ticket another title"}
}

// fieldsSum tells two calls apart by what they set, whatever order their labels came in
func fieldsSum(input map[string]any) string {
	fields := maps.Clone(input)
	if labels, isList := fields["labelIds"].([]string); isList {
		fields["labelIds"] = slices.Sorted(slices.Values(labels))
	}
	raw, _ := json.Marshal(fields)
	return shortHash(string(raw))
}

// createInput resolves the names in one read. lacks holds a line for each field that is missing or unknown
func createInput(r *Run, actor string, given func(string) string, flags Flags, body string) (input map[string]any, lacks []string, err error) {
	owner := callerOwnerLabel()
	var data map[string]json.RawMessage
	var errs []gqlError
	r.Wait("resolving the new ticket's fields", func() {
		data, errs, err = gql(actor, `query($team: String!, $project: String!) {
			teams(filter: { key: { eqIgnoreCase: $team } }) { nodes { id name: key states { nodes { id name } } } }
			labels: issueLabels(first: 250) { nodes { id name team { id } parent { name } } }
			projects(first: 5, filter: { name: { eqIgnoreCase: $project } }) { nodes { id name projectMilestones { nodes { id name } } } } }`,
			map[string]any{"team": given("team"), "project": given("project")})
	})
	if err != nil {
		return nil, nil, err
	}
	// half an answer would read as «linear has no such label»
	if len(errs) > 0 {
		return nil, nil, &Fail{Msg: "linear did not resolve the fields: " + errs[0].Message}
	}
	var found createLookup
	raw, _ := json.Marshal(data)
	if err := json.Unmarshal(raw, &found); err != nil {
		return nil, nil, &Fail{Msg: "linear answered the lookup in a shape x cannot read: " + err.Error(), Next: "x linear create --help"}
	}
	lack := func(field, why string) { lacks = append(lacks, field+": "+why) }
	input = map[string]any{"title": given("title"), "description": body}
	if given("title") == "" {
		lack("title", "--title")
	}
	switch _, _, isSigned := signedBlock(body); {
	case body == "":
		lack("body", "--body-file")
	case isSigned:
		lack("body", "it holds a ## signed heading, and a new ticket is never born signed")
	}
	if body != "" && !runMarker.MatchString(body) {
		lack("run marker", "the body has no line «⸻ 🪪 <surface>·<yyyymmdd>·<slug> · agent run stamp — please keep 🙏»")
	}
	teamID := ""
	switch {
	case given("team") == "":
		lack("team", "--team FRM or BYT")
	case len(found.Teams.Nodes) == 0:
		lack("team", "linear has no team "+given("team"))
	default:
		team := found.Teams.Nodes[0]
		teamID = team.ID
		// never left to linear's default: an app's own ticket may skip the triage
		triage, err := pickByName(team.States.Nodes, "Triage", "state")
		if err != nil {
			lack("state", err.Error())
		}
		input["teamId"], input["stateId"] = team.ID, triage.ID
	}
	labels := createLabels(splitNames(flags["label"]), owner, teamID, found.Labels.Nodes, lack)
	input["labelIds"] = labels.ids
	createPlace(given, flags, found.Projects.Nodes, input, lack)
	for field, options := range map[string]string{"priority": "0 none, 1 urgent, 2 high, 3 medium, 4 low", "estimate": strings.Join(sizes, " · ")} {
		value := given(field)
		switch number, err := ticketNumber(field, value); {
		case value == "" && field == "estimate" && labels.needsHuman:
		case value == "" && field == "estimate":
			lack("size", "--estimate "+options+", or --label 'needs human' while it is not known")
		case value == "":
			lack(field, "--"+field+" "+options)
		case err != nil:
			lack(field, err.Error())
		default:
			input[field] = number
		}
	}
	slices.Sort(lacks)
	if parent := given("parent"); parent != "" {
		var held bodyIssue
		err := checkIDs([]string{parent}, "linear create")
		if err == nil {
			r.Wait("reading "+parent, func() { held, err = fetchBody(actor, parent) })
		}
		if err != nil {
			lack("parent", err.Error())
		}
		input["parentId"] = held.ID
	}
	return input, lacks, nil
}

type createdLabels struct {
	ids        []string
	needsHuman bool
}

// createLabels wants one label of who does the work and one of its kind, and takes any other that linear holds
func createLabels(names []string, owner, teamID string, nodes []groupedLabel, lack func(field, why string)) (out createdLabels) {
	plain, groupOf := make([]labelNode, len(nodes)), map[string]string{}
	options := map[string][]string{}
	for i, node := range nodes {
		plain[i] = node.labelNode
		if node.Parent != nil {
			groupOf[node.ID] = node.Parent.Name
			options[node.Parent.Name] = append(options[node.Parent.Name], node.Name)
		}
	}
	inGroup := map[string][]string{}
	add := func(label idName) {
		if !slices.Contains(out.ids, label.ID) {
			out.ids = append(out.ids, label.ID)
			inGroup[groupOf[label.ID]] = append(inGroup[groupOf[label.ID]], label.Name)
		}
	}
	for _, name := range names {
		label := labelNamed(name, teamID, plain)
		if label.ID == "" {
			lack("label", "linear has no label «"+name+"»")
			continue
		}
		add(label)
		out.needsHuman = out.needsHuman || strings.EqualFold(label.Name, "needs human")
	}
	for _, group := range []struct{ name, asks string }{{"executor", "who does the work"}, {"type", "the kind of work"}} {
		slices.Sort(options[group.name])
		if taken := inGroup[group.name]; len(taken) != 1 {
			why := "none given"
			if len(taken) > 1 {
				why = strings.Join(taken, " and ") + " exclude each other"
			}
			lack(group.name+" label", group.asks+", "+why+": one --label of "+strings.Join(options[group.name], ", "))
		}
	}
	// a clio's new ticket is hers, as one she writes is
	if isOwnerLabel(owner) && !slices.ContainsFunc(names, isOwnerLabel) {
		if label := labelNamed(owner, teamID, plain); label.ID != "" {
			add(label)
		}
	}
	return out
}

func createPlace(given func(string) string, flags Flags, projects []projectRef, input map[string]any, lack func(field, why string)) {
	name, milestone := given("project"), given("milestone")
	for _, field := range []string{"project", "milestone"} {
		switch isNone := flags["no-"+field] == true; {
		case isNone && given(field) != "":
			lack(field, "--"+field+" and --no-"+field+" say two things")
		case !isNone && given(field) == "" && (field == "project" || flags["no-project"] != true):
			lack(field, "--"+field+" '<name>', or --no-"+field)
		}
	}
	if name == "" {
		if milestone != "" {
			lack("milestone", "«"+milestone+"» needs its --project")
		}
		return
	}
	if len(projects) == 0 {
		lack("project", "linear has no project «"+name+"»")
		return
	}
	if len(projects) > 1 {
		lack("project", plural(len(projects), "project")+" of linear read «"+name+"», and x cannot tell which: rename one, or --no-project and set it in linear")
		return
	}
	input["projectId"] = projects[0].ID
	if milestone != "" {
		chosen, err := pickByName(projects[0].Milestones.Nodes, milestone, "milestone")
		if err != nil {
			lack("milestone", err.Error())
		}
		input["projectMilestoneId"] = chosen.ID
	}
}

func createdDir() string { return filepath.Join(stateDir(), "linear", "created") }

func keepPipedBody(body string) (string, error) {
	path := filepath.Join(createdDir(), fmt.Sprintf("%x", sha256.Sum256([]byte(body)))[:24]+".md")
	if err := os.MkdirAll(createdDir(), 0o755); err != nil {
		return "", err
	}
	return path, writeWhole(path, []byte(body))
}

// keepCreate gives this text's ticket its id, the one an earlier try kept when there was one in the last pullKept
func keepCreate(key, fields string) (record createRecord, isRepeat bool, err error) {
	if err := os.MkdirAll(createdDir(), 0o755); err != nil {
		return record, false, err
	}
	old, _ := filepath.Glob(filepath.Join(createdDir(), "*"))
	for _, path := range old {
		if info, err := os.Stat(path); err == nil && time.Since(info.ModTime()) >= pullKept {
			_ = os.Remove(path)
		}
	}
	path := filepath.Join(createdDir(), key+".json")
	raw, err := os.ReadFile(path)
	if err == nil {
		if err := json.Unmarshal(raw, &record); err != nil || !sessionID.MatchString(record.ID) {
			return record, false, fmt.Errorf("%s does not read as x's own record: look in linear whether the ticket is there, then trash that file", home(path))
		}
		return record, true, nil
	}
	if !os.IsNotExist(err) {
		return record, false, err
	}
	record = createRecord{ID: randomUUID(), At: time.Now().UTC(), Fields: fields}
	return record, false, writeCreateRecord(key, record)
}

func writeCreateRecord(key string, record createRecord) error {
	raw, _ := json.Marshal(record)
	return writeWhole(filepath.Join(createdDir(), key+".json"), raw)
}

const createdFields = `id identifier url description updatedAt trashed state { name }`

// issueByUUID answers an empty ticket when linear holds none under the id, and an error when it did not say
func issueByUUID(r *Run, actor, uuid string) (issue createdIssue, err error) {
	var data map[string]json.RawMessage
	var errs []gqlError
	r.Wait("looking for an earlier try", func() {
		data, errs, err = gql(actor, "query($id: String!) { issue(id: $id) { "+createdFields+" } }", map[string]any{"id": uuid})
	})
	if err != nil {
		return issue, err
	}
	if len(errs) > 0 {
		if strings.Contains(strings.ToLower(errs[0].Message), "not found") {
			return issue, nil
		}
		return issue, &Fail{Msg: errs[0].Message}
	}
	_ = json.Unmarshal(data["issue"], &issue)
	return issue, nil
}

func sendCreate(r *Run, actor string, input map[string]any, again string) (born createdIssue, isFound bool, err error) {
	var data map[string]json.RawMessage
	var errs []gqlError
	r.Wait("creating the ticket as "+actor, func() {
		data, errs, err = gql(actor, "mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { "+createdFields+" } } }", map[string]any{"input": input})
	})
	var result struct {
		Success bool         `json:"success"`
		Issue   createdIssue `json:"issue"`
	}
	if err == nil && json.Unmarshal(data["issueCreate"], &result) == nil && result.Success && result.Issue.Identifier != "" {
		return result.Issue, false, nil
	}
	// the answer may be what was lost, never the ticket
	born, lookErr := issueByUUID(r, actor, input["id"].(string))
	if lookErr == nil && born.Identifier != "" {
		return born, true, nil
	}
	why := "linear took no ticket"
	if err != nil {
		why = err.Error()
	} else if len(errs) > 0 {
		why = "linear: " + errs[0].Message
	}
	if lookErr != nil {
		return createdIssue{}, false, &Fail{Msg: why + "; linear did not say whether the ticket is there: the same call again finds it, or makes it, never a second one", Next: again}
	}
	return createdIssue{}, false, &Fail{Msg: why + "; the ticket is not there as far as x can see, and the same call again makes no second one", Next: again}
}

// finishCreate gives the wish lines the ticket's own number, and leaves the text pulled for the next edit
func finishCreate(r *Run, actor, body string, born createdIssue, isRepeat bool, again string) (ordered, error) {
	id, text := born.Identifier, deref(born.Description)
	release, err := lockTicket(id)
	if err != nil {
		return nil, err
	}
	defer release()
	updatedAt := born.UpdatedAt
	// what linear made of the text, told before the numbers go in: an earlier try may have put them there
	var notes ordered
	if sent, now := textLines(numberedWishes(id, body)), textLines(numberedWishes(id, text)); !slices.Equal(sent, now) {
		notes = writtenBody{differs: linesChanged(strings.Join(sent, "\n"), strings.Join(now, "\n"))}.notes()
	}
	if numberedWishes(id, text) != text {
		wrote, err := writeBody(r, bodyWrite{actor: actor, id: id, source: "the numbered text", next: again,
			text: func(held bodyIssue) (string, error) { return numberedWishes(id, deref(held.Description)), nil }})
		if err != nil {
			return nil, &Fail{Msg: id + " is created, " + born.URL + ", and its wish lines have no number yet: " + err.Error(), Next: again}
		}
		notes = append(notes, wrote.notes()...)
		text, updatedAt = wrote.sent, wrote.stamp
		if wrote.savedBody.updatedAt == updatedAt {
			text = wrote.savedBody.text
		}
	}
	file := pullFile(id)
	isEdit, pullErr := writePull(pull{ID: id, File: file, UpdatedAt: updatedAt, Size: len(text), Base: &text}, text)
	if noted := noteText(id, updatedAt, text, setterName()); noted != nil || pullErr != nil || isEdit {
		fmt.Fprintln(os.Stderr, "the ticket is created, but its text was not pulled: x linear body "+id)
	}
	words := "created "
	if isRepeat {
		words = "found, made by an earlier try, "
	}
	r.Board(ui.ok.Render("✓ ") + ui.fg.Render(words+id+" in "+born.State.Name+" as "+actor+"  ") + ui.dim.Render(born.URL))
	return append(ordered{{"actor", actor}, {"id", id}, {"url", born.URL}, {"state", born.State.Name}, {"isRepeat", isRepeat}, {"file", file}}, notes...), nil
}

// numberedWishes names the ticket in each line of its wish section that opens with no number, or with a placeholder for one
func numberedWishes(id, text string) string {
	lines, fenced := strings.Split(text, "\n"), fencedLines(text)
	for _, i := range sectionAt(text, "wish") {
		if m := unnumberedWish.FindStringSubmatch(lines[i]); m != nil && !fenced[i] && (m[2] != "" || wishItem.MatchString(lines[i])) {
			lines[i] = m[1] + id + ":" + strings.TrimPrefix(lines[i], m[1]+m[2])
		}
	}
	return strings.Join(lines, "\n")
}

// ticketNumber reads a priority or a size as linear stores it
func ticketNumber(field, value string) (float64, error) {
	if field == "estimate" {
		if i := slices.Index(sizes, strings.ToUpper(value)); i >= 0 {
			return float64(i + 1), nil
		}
	}
	number, err := strconv.ParseFloat(value, 64)
	switch {
	case field == "estimate" && err != nil:
		return 0, fmt.Errorf("--estimate takes a size, %s, or a number — not %q", strings.Join(sizes, " · "), value)
	case field == "priority" && (err != nil || number < 0 || number > 4 || number != float64(int(number))):
		return 0, fmt.Errorf("--priority takes a number 0–4, not %q", value)
	case number < 0 || math.IsNaN(number) || math.IsInf(number, 0):
		return 0, fmt.Errorf("--%s takes a number, not %q", field, value)
	}
	return number, nil
}
