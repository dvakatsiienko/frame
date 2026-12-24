package main

import (
	"errors"
	"os"
	"slices"
	"strings"
	"time"
)

func mergeAutoPlan(r *Run, args []string, flags Flags) (plan any, err error) {
	form, err := mergeAutoForm(r, args, flags)
	if err != nil || form.isPlanned {
		return form.plan, err
	}
	r.Open("#" + form.pr + " " + form.repo)
	if flags["wait-ci"] == true {
		r.steps = append(slices.Clone(r.steps), "github")
		if deployGated(form.repo) {
			r.steps = append(r.steps, "live")
		}
	}

	var override *overrideUsed
	if grant, on := overrideOn(overrideScopePrs, ""); on {
		override = &overrideUsed{Scope: overrideScopePrs, By: grant.By, At: grant.At, DevBuild: isDevBuild()}
	}
	// the tier reads before any refusal, so a dry run names its checks before a sign is asked; every refusal carries it
	var read mergeRead
	var d *mergeDecision
	defer func() {
		if f, failed := errors.AsType[*Fail](err); failed && f.Data == nil {
			f.Data = read.tier
			if d != nil {
				f.Data = d
			}
		}
	}()
	if read, err = readMergeTier(r, form, override != nil); err != nil {
		return nil, err
	}
	if err := readMergePr(r, form, override != nil, &read); err != nil {
		return nil, err
	}
	d = &mergeDecision{Repo: form.repo, PR: form.pr, Head: read.pr.Head.Sha, Risky: []string{}, Tier: read.tier.Tier, Asks: read.tier.Asks, title: read.pr.Title, body: read.pr.Body, headRef: read.pr.Head.Ref, signs: map[string]chunkSign{}, dimaOK: form.word != ""}
	if override != nil {
		d.Override, d.Sign = override, override.named()
	}
	trunk, err := gateLayers(r, d, read)
	if err != nil {
		return nil, err
	}
	checks, err := readMergeChecks(r, d, read, trunk)
	if err != nil {
		return nil, err
	}
	selfWait, err := riskyStep(r, d, read)
	if err != nil {
		return nil, err
	}
	brake, err := brakeStep(r, d, trunk)
	if err != nil {
		return nil, err
	}
	// an unread warning holds the merge even under override, which skips only his approval
	unread := unreadCheck(os.Getenv("CLAUDE_CODE_SESSION_ID"), ticketOfPr(read.pr), isMergeCheck, time.Now())
	_ = r.Step("unread", "the delivery ledger of the merger and the lane coordinator", func() (string, error) { return unread.Detail, nil })
	d.Checks = append(d.Checks, unread)

	if d.Override != nil && brake == "" {
		d.Decision = "merge"
	} else {
		d.Decision, d.Wait = decide(brake, selfWait, checks.inWaitOrder()...)
	}
	if d.Decision != "wait" && !unread.OK {
		d.Decision, d.Wait = "wait", unread.Detail
	}
	if d.Decision == "wait" {
		// --apply could only refuse a wait, so it never prints as a plan to confirm
		return nil, &Fail{Refused: true, Msg: "wait: " + d.Wait + "\n" + d.summary(), Next: "x lane land-on-main " + form.pr, Data: d}
	}
	return d, nil
}

// what the argv asks: a plan its form alone makes, or a pr to read, with dima's word on it
type mergeForm struct {
	repo, pr, word string
	plan           any
	isPlanned      bool
}

func plannedForm(plan any, err error) (mergeForm, error) {
	return mergeForm{plan: plan, isPlanned: true}, err
}

// isLandNamedFirst reads the words as x-mod-guard does, whose tick a brake release needs: cobra also finds the verb past a flag's value,
// where the guard sees no release
func isLandNamedFirst(words []string) bool {
	isFlag := func(word string) bool { return strings.HasPrefix(word, "-") }
	lane := slices.Index(words, "lane")
	if lane < 0 || slices.ContainsFunc(words[:lane], func(word string) bool { return !isFlag(word) }) {
		return false
	}
	verb := slices.IndexFunc(words[lane+1:], func(word string) bool { return !isFlag(word) })
	return verb >= 0 && slices.Contains([]string{"land-on-main", "merge-auto"}, words[lane+1+verb])
}

func mergeAutoForm(r *Run, args []string, flags Flags) (mergeForm, error) {
	off, _ := flags["override-off"].(bool)
	shiftOnly, _ := flags["shift-only"].(bool)
	check, _ := flags["override-check"].(bool)
	switch {
	case flags["brake-check"] == true:
		alone := len(args) == 0 && !off && !shiftOnly && !check
		for _, other := range []string{"hold", "release-hold", "release-brake"} {
			alone = alone && flags[other] != true
		}
		if word, _ := flags["dima-ok"].(string); !alone || word != "" {
			return mergeForm{}, usageFail("--brake-check reads the fleet's brake: it takes no pr and no other switch", "x lane land-on-main --brake-check")
		}
		return plannedForm(brakeCheckPlan(r))
	case check && (off || shiftOnly || len(args) > 0):
		return mergeForm{}, usageFail("--override-check reads every open pr: it takes no pr and no other switch", "x lane land-on-main --override-check")
	case check:
		return plannedForm(overrideCheckPlan(r))
	case shiftOnly && !off:
		return mergeForm{}, usageFail("--shift-only narrows --override-off", "x lane land-on-main --override-off --shift-only --apply")
	case off && len(args) > 0:
		return mergeForm{}, usageFail("--override-off takes no pr: it turns the whole switch off", "x lane land-on-main --override-off --apply")
	case off:
		return plannedForm(overrideOffPlan(r, shiftOnly))
	case len(args) == 0:
		return mergeForm{}, usageFail("name the pull request or the branch", "x lane land-on-main <pr number | branch>")
	}
	n := args[0]
	if !prNumber.MatchString(n) {
		return plannedForm(landBranchPlan(r, n, flags))
	}
	word, _ := flags["dima-ok"].(string)
	if word != "" && word != n {
		return mergeForm{}, usageFail("--dima-ok names #"+word+", this merge is #"+n+": dima's word counts for the pr it names", "x lane land-on-main "+n+" --apply --dima-ok "+n)
	}
	hold, _ := flags["hold"].(bool)
	releaseHold, _ := flags["release-hold"].(bool)
	switch {
	case hold && releaseHold:
		return mergeForm{}, usageFail("--hold and --release-hold undo each other: name one", "x lane land-on-main "+n+" --hold --apply")
	case releaseHold && word == "":
		return mergeForm{}, usageFail("a hold is released only on dima's typed word", "x lane land-on-main "+n+" --release-hold --dima-ok "+n+" --apply")
	case hold:
		return plannedForm(holdPlan(r, n, "hold", flags))
	case releaseHold:
		return plannedForm(holdPlan(r, n, "release-hold", flags))
	}
	if release, _ := flags["release-brake"].(bool); release {
		if word == "" || !isLandNamedFirst(os.Args[1:]) {
			return mergeForm{}, usageFail("the brake is released only on dima's typed word, every flag after the verb", releaseBrake(n))
		}
		repo, err := repoOf(flags, "git remote -v")
		if err != nil {
			return mergeForm{}, err
		}
		r.Open("#" + n + " " + repo)
		return plannedForm(&mergeDecision{Repo: repo, PR: n, Decision: "release", Risky: []string{}}, nil)
	}
	repo, err := repoOf(flags, "git remote -v")
	return mergeForm{repo: repo, pr: n, word: word}, err
}

// what the tier and pr steps read, for the steps after
type mergeRead struct {
	pr       pullHead
	paths    []string
	pathsErr error
	tier     prTier
	layers   *prLayers
	held     []string
	holdErr  error
}

// the pr is read first and its paths after, so they are its head's or a later push's, never an older one's; a push past
// the read leaves the merge pinned to the read head, which github refuses
func readMergeTier(r *Run, form mergeForm, isOverridden bool) (read mergeRead, err error) {
	api := githubBase() + "/repos/" + form.repo
	err = r.Step("tier", "reading the checks the changed paths ask", func() (string, error) {
		if read.paths, read.pathsErr = headAndPaths(api, form.pr, &read.pr); read.pathsErr != nil {
			if isOverridden {
				// the tier only names; a read that failed stops nothing under the override
				return "the paths did not read: " + read.pathsErr.Error(), nil
			}
			return "", read.pathsErr
		}
		read.tier = tierOf(read.paths)
		return read.tier.shown(), nil
	})
	return read, err
}

func readMergePr(r *Run, form mergeForm, isOverridden bool, read *mergeRead) error {
	n := form.pr
	api := githubBase() + "/repos/" + form.repo
	return r.Step("pr", "reading the pr head", func() (string, error) {
		// read in the tier step, unless that read failed under the override
		if read.pr.Head.Sha == "" {
			if _, err := ghFetch(asDima, api+"/pulls/"+n, &read.pr); err != nil {
				return "", err
			}
		}
		state := read.pr.State
		if read.pr.Merged {
			state = "merged"
		}
		if state != "open" {
			return "", &Fail{Refused: true, Msg: "#" + n + " is " + state + ", nothing to merge", Next: "x gh pr " + n}
		}
		read.held, read.holdErr = readHolds(form.repo)
		if stop := holdStop(form.repo, n, read.held, read.holdErr); stop != "" && form.word == "" {
			return "", holdRefusal(n, stop)
		}
		if laneAddOn.layersOf != nil {
			var err error
			read.layers, err = laneAddOn.layersOf(form.repo, n, read.pr)
			switch {
			// a stack's read that failed stops nothing under the override: github refuses the plain merge of a stacked pr in its own words
			case err != nil && isOverridden && read.pr.Base.Ref == "main":
				read.layers = nil
			case err != nil:
				return "", err
			case read.layers != nil && read.layers.wait != "":
				return "", &Fail{Refused: true, Msg: "wait: " + read.layers.wait, Next: "x lane land-on-main " + n}
			}
		}
		return read.pr.Head.Ref + " at " + short(read.pr.Head.Sha), nil
	})
}

func riskyStep(r *Run, d *mergeDecision, read mergeRead) (selfWait string, err error) {
	err = r.Step("risky", "matching the changed paths on the risky list", func() (string, error) {
		own, ownSelf := riskyOf(read.paths)
		err := read.pathsErr
		if d.Override != nil {
			// the list only names; a read that failed stops nothing under the override
			if err != nil {
				return "the risky list did not read: " + err.Error(), nil
			}
			d.Risky = append(own, d.Risky...)
			return d.Override.named(), nil
		}
		if err != nil {
			return "", err
		}
		// a stack's lower layers named theirs in the layers step; the card shows every layer's
		d.Risky = append(own, d.Risky...)
		if selfWait, err = d.selfWait(read.pr, ownSelf); err != nil {
			return "", err
		}
		switch {
		case selfWait != "":
			return "", notHeld(selfWait)
		case len(ownSelf) > 0:
			return printable(strings.Join(d.Risky, ", ")) + " — " + d.Sign, nil
		case len(d.Risky) == 0:
			return "none touched", nil
		}
		return printable(strings.Join(d.Risky, ", ")), nil
	})
	return selfWait, err
}
