package main

import (
	"fmt"
	"slices"
	"strings"
)

// a pull request that is open, or held by dima whatever its state
type standingPull struct {
	Number int    `json:"number"`
	State  string `json:"state"`
	Head   struct {
		Ref  string `json:"ref"`
		Sha  string `json:"sha"`
		Repo struct {
			Slug string `json:"full_name"`
		} `json:"repo"`
	} `json:"head"`
	isHeld bool
}

// noPullHolds refuses a landing that would bring a pull request's work past its gates: one on this branch, or one that shares a commit
// the landing brings, under whatever name the branch goes
func (l *branchLanding) noPullHolds() error {
	unread := func(err error) error {
		return refuseLanding("github was not read, so nobody can say whether a pull request holds "+l.Branch+": "+oneLine(err.Error()), l.again)
	}
	api := githubBase() + "/repos/" + l.slug
	pulls, err := ghPages[standingPull](asCodie, api+"/pulls", "")
	if err != nil {
		return unread(err)
	}
	held, err := readHolds(l.slug)
	if err != nil {
		return refuseLanding("the record of held pull requests did not read: "+oneLine(err.Error()), l.again)
	}
	for _, number := range held {
		at := slices.IndexFunc(pulls, func(p standingPull) bool { return fmt.Sprint(p.Number) == number })
		if at < 0 {
			var pull standingPull
			if _, err := ghFetch(asCodie, api+"/pulls/"+number, &pull); err != nil {
				return unread(err)
			}
			at, pulls = len(pulls), append(pulls, pull)
		}
		pulls[at].isHeld = true
	}
	for _, pull := range pulls {
		shared, err := l.sharedWith(pull)
		if err != nil {
			return unread(err)
		}
		if shared == "" && !(pull.Head.Ref == l.Branch && strings.EqualFold(pull.Head.Repo.Slug, l.slug)) {
			continue
		}
		is, whose := "is open", "holds work of "+l.Branch
		if pull.isHeld {
			is = "is held"
		}
		if pull.Head.Ref == l.Branch {
			whose = "is on " + l.Branch
		}
		next := fmt.Sprintf("%s %d", landDoor, pull.Number)
		switch {
		case pull.isHeld && pull.State == "closed":
			next = fmt.Sprintf("dima's word, then %s --release-hold --dima-ok %d --apply", next, pull.Number)
		case shared != "" && l.has("refs/heads/main", shared):
			whose = "holds " + short(shared) + ", which waits on local main"
			next = "cd " + quote(l.home) + " && x lane push --wait-ci --apply, then " + l.again
		}
		return refuseLanding(fmt.Sprintf("#%d %s and %s: its gates stand before main", pull.Number, is, whose), next)
	}
	return nil
}

// sharedWith is a commit the branch and the pull request have in common that origin's main lacks, "" for none
func (l *branchLanding) sharedWith(pull standingPull) (string, error) {
	isKnown := func() bool {
		known, _ := gitIn(l.home, "cat-file", "-e", pull.Head.Sha+"^{commit}")
		return known.ok
	}
	if !isKnown() {
		if _, err := mustGitIn(l.home, "fetch", "fetch", "-q", "origin", fmt.Sprintf("refs/pull/%d/head", pull.Number)); err != nil {
			return "", err
		}
		// pushed over since the list was read
		if !isKnown() {
			return "", fmt.Errorf("#%d moved while it was read", pull.Number)
		}
	}
	bases, _ := gitIn(l.home, "merge-base", "--all", l.Sha, pull.Head.Sha)
	for _, base := range nonBlank(bases.out) {
		if !l.has("origin/main", base) {
			return base, nil
		}
	}
	return "", nil
}
