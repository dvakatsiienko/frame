package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"slices"
	"strings"
	"time"
)

const (
	checkFirst = 24 * time.Hour
	// two clocks, and an answer on its way: what stands this near is the same event
	checkSlack = 10 * time.Minute
	// a landing's record may wait for its push: it is looked at this long, and its sha tells it once
	landingsKept = 14 * 24 * time.Hour
	// what a source that hangs may cost his first screen, and a title a door's end
	githubLimit = 20 * time.Second
	titleLimit  = 3 * time.Second
)

type closedTicket struct {
	Identifier  string     `json:"identifier"`
	Title       string     `json:"title"`
	CompletedAt *time.Time `json:"completedAt"`
	CanceledAt  *time.Time `json:"canceledAt"`
}

// at is its last close: a done ticket canceled later may keep both times
func (c closedTicket) at() (last time.Time) {
	for _, at := range []*time.Time{c.CompletedAt, c.CanceledAt} {
		if at != nil && at.After(last) {
			last = *at
		}
	}
	return last
}

type landedPull struct {
	Number      int       `json:"number"`
	Title       string    `json:"title"`
	HeadRefName string    `json:"headRefName"`
	MergedAt    time.Time `json:"mergedAt"`
	MergeCommit struct {
		Oid string `json:"oid"`
	} `json:"mergeCommit"`
}

// checkUpdates adds what happened since the last check that read every source and no door told: a landing by its sha, a close by
// its ticket and time. a source that does not answer is named, and the next check looks from the same time again
func checkUpdates(r *Run, flags Flags) (ordered, error) {
	actor, err := actorOf(flags)
	if err != nil {
		return nil, err
	}
	began := time.Now()
	events, err := readEvents(updatesPath())
	if err != nil {
		return nil, updatesUnread(err)
	}
	since := began.Add(-checkFirst)
	for _, event := range events {
		if event.Kind == "checked" {
			since = time.UnixMilli(event.At)
		}
	}
	since = since.Add(-checkSlack)

	var happened []updateEvent
	unread := []string{}
	read := func(source string, look func() ([]updateEvent, error)) {
		var found []updateEvent
		var err error
		r.Wait("reading "+source, func() { found, err = look() })
		if err != nil {
			unread = append(unread, source+": "+oneLine(err.Error()))
		}
		happened = append(happened, found...)
	}
	read("the landings", func() ([]updateEvent, error) { return landingsSince(began.Add(-landingsKept)) })
	for _, repo := range flowRepos {
		read("github "+repo.Repo, func() ([]updateEvent, error) { return pullsSince(repo.Repo, since) })
	}
	read("linear", func() ([]updateEvent, error) { return closesSince(actor, since) })

	release, err := lockUpdates()
	if err != nil {
		return nil, updatesUnread(err)
	}
	defer release()
	// a door may have told it while the sources were read
	if events, err = readEvents(updatesPath()); err != nil {
		return nil, updatesUnread(err)
	}
	var added []updateEvent
	for _, one := range happened {
		if slices.ContainsFunc(slices.Concat(events, added), one.isSameNews) {
			continue
		}
		one.Kind, one.ID, one.Home, one.Found, one.Away = "added", randomUUID()[:13], "", true, true
		added = append(added, one)
	}
	notes := slices.Clone(added)
	if len(unread) == 0 {
		notes = append(notes, updateEvent{Kind: "checked", At: began.UnixMilli()})
	}
	if err := appendEvents(updatesPath(), notes...); err != nil {
		return nil, updatesUnread(err)
	}
	return ordered{{"checkedSince", sinceStamp(since)}, {"found", len(added)}, {"unread", unread}}, nil
}

func (u updateEvent) isSameNews(old updateEvent) bool {
	if old.Kind != "added" || old.Source != u.Source {
		return false
	}
	if u.Sha != "" {
		return old.Sha == u.Sha
	}
	gap := time.Duration(max(old.At-u.At, u.At-old.At)) * time.Millisecond
	return old.Ticket == u.Ticket && gap <= checkSlack
}

func landingsSince(since time.Time) ([]updateEvent, error) {
	landed, err := readEvents(landingsPath())
	return slices.DeleteFunc(landed, func(u updateEvent) bool {
		return u.At < since.UnixMilli() || u.Home != "" && !isAncestor(u.Home, u.Sha, "origin/main")
	}), err
}

// renovate's own merges are no news to him
func pullsSince(repo string, since time.Time) ([]updateEvent, error) {
	ctx, cancel := context.WithTimeout(context.Background(), durationEnv("X_GITHUB_LIMIT", githubLimit))
	defer cancel()
	list := exec.CommandContext(ctx, "gh", "pr", "list", "--repo", "dvakatsiienko/"+repo, "--state", "merged",
		"--search", "merged:>="+since.UTC().Format(time.RFC3339)+" -author:app/renovate", "--limit", "500", "--json", "number,title,headRefName,mergedAt,mergeCommit")
	// a child of it may hold the pipe past its own end
	list.WaitDelay = time.Second
	got, _ := runCmd(list)
	if ctx.Err() != nil {
		return nil, fmt.Errorf("no answer in %s", durationEnv("X_GITHUB_LIMIT", githubLimit))
	}
	var pulls []landedPull
	if !got.ok || json.Unmarshal([]byte(got.out), &pulls) != nil {
		first, _, _ := strings.Cut(cmp.Or(strings.TrimSpace(got.log), "no answer"), "\n")
		return nil, errors.New(first)
	}
	var found []updateEvent
	for _, pull := range pulls {
		found = append(found, updateEvent{At: pull.MergedAt.UnixMilli(), Ticket: laneTicket(pull.HeadRefName), Text: pull.Title, Source: "landing", Sha: pull.MergeCommit.Oid, NoWords: true})
	}
	return found, nil
}

func closesSince(actor string, since time.Time) ([]updateEvent, error) {
	stamp := map[string]any{"gte": since.UTC().Format(time.RFC3339)}
	filter := map[string]any{"or": []any{map[string]any{"completedAt": stamp}, map[string]any{"canceledAt": stamp}}}
	var found []updateEvent
	for after := any(nil); ; {
		data, errs, err := gql(actor, `query($filter: IssueFilter, $after: String) { issues(first: 100, after: $after, filter: $filter, includeArchived: true) {
			nodes { identifier title completedAt canceledAt } pageInfo { hasNextPage endCursor } } }`, map[string]any{"filter": filter, "after": after})
		if err == nil && len(errs) > 0 {
			err = errors.New(errs[0].Message)
		}
		if err != nil {
			return found, err
		}
		var page struct {
			Nodes    []closedTicket `json:"nodes"`
			PageInfo struct {
				HasNextPage bool   `json:"hasNextPage"`
				EndCursor   string `json:"endCursor"`
			} `json:"pageInfo"`
		}
		if err := json.Unmarshal(data["issues"], &page); err != nil {
			return found, err
		}
		for _, ticket := range page.Nodes {
			found = append(found, updateEvent{At: ticket.at().UnixMilli(), Ticket: ticket.Identifier, Text: ticket.Title, Source: "close", NoWords: true})
		}
		if !page.PageInfo.HasNextPage {
			return found, nil
		}
		after = page.PageInfo.EndCursor
	}
}

// laneTicket is the ticket a lane's branch is named after, "" for none
func laneTicket(ref string) string {
	if m := ticketOfBranch.FindStringSubmatch(ref); m != nil {
		return strings.ToUpper(m[1])
	}
	return ""
}

// ticketTitle is what stands in for the words a door was not given; "" when linear does not say in a moment
func ticketTitle(id string) string {
	if id == "" || os.Getenv("X_TEST") != "" && os.Getenv("X_LINEAR_URL") == "" {
		return ""
	}
	answer := make(chan string, 1)
	go func() {
		data, _, err := gql("codie", `query($id: String!) { issue(id: $id) { title } }`, map[string]any{"id": id})
		var issue struct {
			Title string `json:"title"`
		}
		if err == nil {
			_ = json.Unmarshal(data["issue"], &issue)
		}
		answer <- issue.Title
	}()
	select {
	case title := <-answer:
		return title
	case <-time.After(titleLimit):
		return ""
	}
}
