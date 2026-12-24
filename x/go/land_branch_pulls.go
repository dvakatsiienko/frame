package main

import (
	"fmt"
	"slices"
	"strings"
)

// a pull request that is open, or held by dima whatever its state
type standingPull struct {
	Number int `json:"number"`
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
		isShared, err := l.shares(pull)
		if err != nil {
			return unread(err)
		}
		if !isShared && !(pull.Head.Ref == l.Branch && strings.EqualFold(pull.Head.Repo.Slug, l.slug)) {
			continue
		}
		is, whose := "is open", "holds work of "+l.Branch
		if pull.isHeld {
			is = "is held"
		}
		if pull.Head.Ref == l.Branch {
			whose = "is on " + l.Branch
		}
		return refuseLanding(fmt.Sprintf("#%d %s and %s: its gates stand before main", pull.Number, is, whose), fmt.Sprintf("%s %d", landDoor, pull.Number))
	}
	return nil
}

// shares says the branch and the pull request have a commit in common that origin's main lacks
func (l *branchLanding) shares(pull standingPull) (bool, error) {
	if known, _ := gitIn(l.home, "cat-file", "-e", pull.Head.Sha+"^{commit}"); !known.ok {
		if _, err := mustGitIn(l.home, "fetch", "fetch", "-q", "origin", fmt.Sprintf("refs/pull/%d/head", pull.Number)); err != nil {
			return false, err
		}
	}
	bases, _ := gitIn(l.home, "merge-base", "--all", l.Sha, pull.Head.Sha)
	return slices.ContainsFunc(nonBlank(bases.out), func(base string) bool { return !l.has("origin/main", base) }), nil
}
