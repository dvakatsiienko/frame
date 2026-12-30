package main

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

// one after-merge chore: met, or red with the command or edit that meets it
type landedLine struct {
	name, detail, fix string
	ok                bool
	// a line that holds no landing and still leaves work
	isChore bool
}

func (l landedLine) String() string {
	if l.ok {
		return "✅ " + l.name + " — " + l.detail
	}
	return "🔴 " + l.name + " — " + l.detail + " · fix: " + l.fix
}

type landedPlan struct {
	Lines   []string `json:"lines"`
	lines   []landedLine
	id, pr  string
	flags   Flags
	specDir string
	archive string
	main    string
	clean   []laneTree
	// the lane's trees that stay, a line each: one line for them all drops with its clean tree when the list does not read again
	staying []landedLine
	// the merged line, the first one printed; --apply runs only past it
	merged landedLine
	noSpec bool
	// a quick lane landed on main with no pr: no land-on-main read its unread messages, so --apply does
	quick     bool
	wishCover *landedLine
	// the lane plan whose closing slice for this ticket is still open, ticked on --apply
	openClosing string
	// the merged pr's branch, when one stands; --apply takes it
	mergedRef, mergedHead, ghRepo string
	// the merged lane-family branches, each with the tips its delete leases on
	worktreeDrops []worktreeDrop
	// the other lanes' trees the plan named as swept: --apply takes only these, each read again first
	swept []laneTree
	// why the plan's fetch or the ticket did not read
	fetchErr, issueErr error
	// why the sweep read nothing, "" when it read
	sweepErr string
}

type worktreeDrop struct {
	ref  string
	tips branchTips
}

// landedPlanOf reads every after-merge chore of a ticket's lane; nothing here writes
func landedPlanOf(r *Run, args []string, flags Flags) (any, error) {
	id := args[0]
	if !ticketShape.MatchString(id) {
		return nil, usageFail(id+" is not a ticket id", "x lane landed <FRM-N|BYT-N> [--pr <n>]")
	}
	r.Open(id)
	var issue landedRead
	var issueErr error
	if err := r.Step("ticket", "its body and comments, and the repo its repo: line names", func() (string, error) {
		issue, issueErr = landedIssue(flags, id)
		// --repo wins, then the ticket's repo: line, then the cwd: a bytes lane landed from frame reads bytes
		if flagString(flags, "repo") != "" || issueErr != nil {
			return "", nil
		}
		path, err := ticketRepo(id, issue.Description)
		if path != "" {
			flags["repo"] = path
		}
		return home(path), err
	}); err != nil {
		return nil, err
	}
	repo, err := repoRoot(flags, "x lane landed "+id+" --repo <path>")
	if err != nil {
		return nil, err
	}
	plan := landedPlan{id: id, pr: flagString(flags, "pr"), flags: flags}
	var lines []landedLine
	if err := r.Step("read", "the pr, the spec, the review line, the trees, the wish", func() (string, error) {
		lines, err = landedLines(repo, &plan, issue, issueErr)
		return plural(len(lines), "line"), err
	}); err != nil {
		return nil, err
	}
	plan.lines = lines
	for _, line := range lines {
		plan.Lines = append(plan.Lines, line.String())
	}
	return plan, nil
}

// landedLook is the verb's own plan: a lane that has not landed, or a wish no slice cites, refuses here with the whole list, so
// no plan offers an --apply that must refuse. a close reads landedPlanOf and only warns
func landedLook(r *Run, args []string, flags Flags) (any, error) {
	planned, err := landedPlanOf(r, args, flags)
	if err != nil {
		return nil, err
	}
	plan := planned.(landedPlan)
	refuse := func(why string, line landedLine) error {
		return &Fail{Refused: true, Msg: why + ": " + line.detail + "\n" + strings.Join(plan.Lines, "\n"), Next: line.fix, Data: plan}
	}
	if !plan.merged.ok {
		return nil, refuse("the lane has not landed, so nothing is archived or decamped", plan.merged)
	}
	// a lost ask is the worst close
	if line := plan.wishCover; line != nil && !line.ok {
		return nil, refuse(plan.id+" holds W-lines no slice cites, so nothing is closed", *line)
	}
	return plan, nil
}

// the red lines `x lane landed id` would print, read silently; none for a ticket no lane spec holds. a read that failed is one
// line for a ticket a spec holds: a close outside a lane, or outside a repo, has nothing to hear
func landedReds(r *Run, id string) []string {
	planned, err := landedPlanOf(&Run{verb: r.verb}, []string{id}, Flags{})
	if err != nil {
		if len(ticketSpecOf(id).sections) == 0 && archivedSpec(mainCheckout(frameRoot()), id) == "" {
			return nil
		}
		why, _, _ := strings.Cut(err.Error(), "\n")
		return []string{landedLine{name: "landed", detail: "the landing was not read: " + why, fix: "x lane landed " + id}.String()}
	}
	return redsOf(planned.(landedPlan))
}

func redsOf(plan landedPlan) []string {
	if plan.noSpec {
		return nil
	}
	var reds []string
	for _, line := range plan.lines {
		if !line.ok {
			reds = append(reds, line.String())
		}
	}
	return reds
}

func askLanded(plan any) string {
	return "archive " + plan.(landedPlan).id + "'s lane spec, decamp its clean trees and sweep every other done tree the trees line names?"
}

// laneLanded moves the spec dir into the archive and decamps the clean trees, then reads the list again
func laneLanded(r *Run, args []string, flags Flags, planned any) (any, error) {
	plan := planned.(landedPlan)
	// a message left for a stopped session passes the check: it is named here and in the result, so the stamper sees it
	left := ""
	if plan.quick {
		unread := unreadCheck(os.Getenv("CLAUDE_CODE_SESSION_ID"), plan.id, isLandedCheck, time.Now())
		if !unread.OK {
			return nil, &Fail{Refused: true, Msg: "nothing was stamped, archived or decamped: " + unread.Detail, Next: "x lane landed " + plan.id + " --apply"}
		}
		if strings.Contains(unread.Detail, "left for a stopped session") {
			left = unread.Detail
			_ = r.Step("unread", "the delivery ledger of the merger", func() (string, error) { return left, nil })
		}
	}
	if plan.openClosing != "" {
		if err := r.Step("closing", plan.id+"'s closing slice in "+home(plan.openClosing), func() (string, error) {
			return "ticked", tickClosing(plan.openClosing, plan.id)
		}); err != nil {
			return nil, err
		}
	}
	// the unit follows the lane's life: a chunk that merged leaves its thread's name with no ticket until the next dispatch
	var extra []landedLine
	if err := r.Step("thread", "the thread record's ticket "+plan.id, func() (string, error) { return clearThreadTicket(plan.id) }); err != nil {
		extra = append(extra, landedLine{name: "thread", detail: "its record still names " + plan.id + ": " + oneLine(err.Error()), fix: landedAgain(plan.id, flags) + " --apply"})
	}
	if plan.specDir != "" {
		if err := r.Step("archive", "the spec dir into .scratch/"+archived, func() (string, error) {
			if exists(plan.archive) {
				return "", &Fail{Refused: true, Msg: home(plan.archive) + " already exists: two lanes share the feature name", Next: "mv " + home(plan.specDir) + " " + home(plan.archive) + "-" + strings.ToLower(plan.id)}
			}
			if err := os.MkdirAll(filepath.Dir(plan.archive), 0o755); err != nil {
				return "", err
			}
			return home(plan.archive), os.Rename(plan.specDir, plan.archive)
		}); err != nil {
			return nil, err
		}
	}
	kept, saved, err := decampPlanned(r, plan)
	if err != nil {
		// a tree that went before the failure is named nowhere else
		if fail, isFail := errors.AsType[*Fail](err); isFail {
			fail.Msg = strings.Join(append([]string{fail.Msg}, withCopy(saved)...), "\n")
		}
		return nil, err
	}
	// every other tree landed's clean read passes goes too, so a finished lane leaves no clutter; a tree that will not go
	// is named and never fails the landing (FRM-729 F)
	var swept sweepRows
	sweepErr := r.Step("sweep", "every other tree landed's clean read passes", func() (string, error) {
		var err error
		swept, err = takeSweep(plan.main, sweepRows{trees: plan.swept}, false)
		return strings.Join(swept.lines("gone"), "\n"), err
	})
	if sweepErr != nil {
		extra = append(extra, sweepFailed("the sweep did not finish ("+strings.Join(swept.lines("gone"), "; ")+")", sweepErr.Error()))
	} else if _, held := swept.split("gone"); len(held) > 0 {
		extra = append(extra, landedLine{name: "sweep", ok: true, detail: strings.Join(held, "; ")})
	}
	going, _ := swept.split("gone")
	for _, line := range withCopy(slices.Concat(saved, going)) {
		extra = append(extra, landedLine{name: "copy", ok: true, detail: line})
	}
	if left != "" {
		extra = append(extra, landedLine{name: "unread", ok: true, detail: left})
	}
	if plan.mergedRef != "" {
		_ = r.Step("branch", plan.mergedRef, func() (string, error) {
			note, gone := laneBranchNote(asCodie, plan.main, plan.ghRepo, plan.mergedRef, plan.mergedHead)
			// a branch that stays is the re-read's own red line; a gone one leaves no trace there, so it is named here
			if gone {
				extra = append(extra, landedLine{name: "branch", ok: true, detail: note})
			} else if note != "" {
				kept = append(kept, landedLine{name: "branch", detail: note, fix: landedAgain(plan.id, flags) + " --apply"})
			}
			return note, nil
		})
	}
	for _, drop := range plan.worktreeDrops {
		_ = r.Step("branch", drop.ref, func() (string, error) {
			// read afresh: since the plan a stash or an open pr may name it, or a tree the sweep read as finished may have stayed
			why, tips := newLaneReads(plan.main).finishedBranchStay(asCodie, drop.ref, nil, originNow(plan.main))
			note, isMet := drop.ref+" stays: "+why, true
			if why == "" && tips == (branchTips{}) {
				note = drop.ref + " is gone already"
			} else if why == "" {
				note, isMet = branchDrop(plan.main, drop.ref, tips)
			}
			extra = append(extra, landedLine{name: "branch", ok: isMet, detail: note, fix: "x lane decamp --list-stale"})
			return note, nil
		})
	}
	tellOperator(flags, updateEvent{Ticket: plan.id, Source: "landed"}, func() string { return ticketTitle(plan.id) })
	again, err := landedPlanOf(r, args, flags)
	if err != nil {
		why, _, _ := strings.Cut(err.Error(), "\n")
		lines := []landedLine{{name: "landed", detail: "every step above ran, and the list did not read again: " + why, fix: landedAgain(plan.id, flags)}}
		// a red line this verb's own --apply settles is settled by now; any other stood before and stands still
		for _, line := range plan.lines {
			if line.name == "trees" && len(plan.staying)+len(plan.clean) > 0 {
				lines = append(lines, plan.staying...)
			} else if line.isChore || !line.ok && line.name != "branch" && !(strings.HasPrefix(line.fix, "x lane landed ") && strings.HasSuffix(line.fix, " --apply")) {
				lines = append(lines, line)
			}
		}
		return landedDone(r, slices.Concat(lines, kept, extra)), nil
	}
	lines := again.(landedPlan).lines
	return landedDone(r, slices.Concat(lines, keptUnsaid(kept, lines), extra)), nil
}

// decampPlanned takes the plan's clean trees. what stayed since the plan comes back as a line each: the closing read names it too,
// unless that read fails or git lists the tree no more
func decampPlanned(r *Run, plan landedPlan) (kept []landedLine, saved []string, err error) {
	for _, tree := range plan.clean {
		if tree.staleLock != "" {
			if err := r.Step("unlock", home(tree.path)+"'s stale lock", func() (string, error) {
				return unlockStale(plan.main, tree)
			}); err != nil {
				return kept, saved, err
			}
		}
		if err := r.Step("decamp", home(tree.path), func() (string, error) {
			said, err := removeTreeHooksHome(plan.main, tree)
			// a tree taken up since the plan stays, by x's own reading or git's; the landing goes on
			fail, isFail := errors.AsType[*Fail](err)
			switch {
			case isFail && exists(tree.path):
				kept = append(kept, landedLine{name: "trees", detail: home(tree.path) + " stays: " + fail.Msg, fix: fail.Next})
				return "", notHeld(fail.Msg)
			// another landing or a sweep took it meanwhile; a failure past the removal is no refusal
			case isFail && fail.Refused:
				return "gone already", nil
			}
			saved = append(saved, home(tree.path)+" gone, "+said)
			return said, err
		}); err != nil {
			return kept, saved, err
		}
	}
	return kept, saved, nil
}

// the kept trees that still stand and whose reason the closing read does not say: it reads one as clean when x itself could not take it, and it sees
// one no longer when git dropped its record of a tree it could not empty
func keptUnsaid(kept, read []landedLine) (unsaid []landedLine) {
	for _, line := range kept {
		path, _, isTree := strings.Cut(line.detail, " stays: ")
		says := func(what string) bool {
			return slices.ContainsFunc(read, func(l landedLine) bool { return strings.Contains(l.detail, path+what) })
		}
		if !isTree || line.name != "trees" || says(" stays: ") || !exists(expandHome(path)) {
			continue
		}
		if !says(" is clean, ") {
			line.fix = "ls -la " + path + ", then trash it: git lists it no more"
		}
		unsaid = append(unsaid, line)
	}
	return unsaid
}

// this landing asked once more, its pr and repo with it
func landedAgain(id string, flags Flags) string {
	var again strings.Builder
	again.WriteString("x lane landed " + id)
	for _, name := range []string{"pr", "repo"} {
		if value, _ := flags[name].(string); value != "" {
			again.WriteString(" --" + name + " " + quote(value))
		}
	}
	return again.String()
}

// a chore the landing leaves, as its json holds it
type landedChore struct {
	Name   string `json:"name"`
	Detail string `json:"detail"`
	Fix    string `json:"fix"`
}

// landedDone answers a landing whose every step ran: it worked, and each red line is a chore left
func landedDone(r *Run, lines []landedLine) any {
	printed, left := []string{}, []landedChore{}
	for _, line := range lines {
		printed = append(printed, line.String())
		if !line.ok || line.isChore {
			left = append(left, landedChore{line.name, line.detail, line.fix})
		}
	}
	if len(left) == 0 {
		r.Done("landed: every after-merge line is met", "")
	} else {
		r.Done("landed, "+plural(len(left), "chore")+" left\n"+strings.Join(printed, "\n"), left[0].Fix)
	}
	return ordered{{"left", left}, {"lines", printed}}
}
