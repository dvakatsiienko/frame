package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

type rebaseTarget struct {
	Branch string `json:"branch"`
	Lease  string `json:"lease"`
	Main   string `json:"main"`
	From   string `json:"from"`
	Onto   string `json:"onto,omitempty"`
	// a low sha reads like a true old base, and no shape tells them apart: the plan shows what stays
	Replays string `json:"replays,omitempty"`
	// a rerun after a conflict and git rebase --continue, or after a push that failed: the rewrite is done, only the push is left
	finished bool
	record   string
}

// beside the tree's own git state, so a rerun can tell the head this verb rewrote from a rival's commit on the remote
const rebaseRecordName = "x-rebase-onto.json"

type rebaseRecord struct {
	Branch string `json:"branch"`
	Head   string `json:"head"`
	// the remote sha the rewrite may overwrite, and the old base when --onto named one: a run of one shape never finishes the other's
	Lease string `json:"lease"`
	Onto  string `json:"onto,omitempty"`
	// where git's own rebase left the branch, "" while a conflict holds it
	Rebased string `json:"rebased,omitempty"`
}

func (note rebaseRecord) write(path string) error {
	raw, err := json.Marshal(note)
	if err != nil {
		return err
	}
	return os.WriteFile(path, raw, 0o644)
}

// what the recorded head held that is gone from HEAD and that main never got: a reset since, never a rebase, which keeps a commit's
// author, date and subject. what HEAD descends from is not lost, nor is a commit --onto left behind on purpose
func (note rebaseRecord) lost() ([]string, error) {
	const identity = "%H%x00%an <%ae>%x00%at%x00%s"
	gone := []string{"log", "--no-merges", "--format=" + identity, note.Head, "^HEAD", "^origin/main"}
	if note.Onto != "" {
		gone = append(gone, "^"+note.Onto)
	}
	was, err := mustGit("log", gone...)
	if err != nil {
		return nil, err
	}
	held, err := mustGit("log", "log", "--format="+identity, "HEAD", "^origin/main")
	if err != nil {
		return nil, err
	}
	kept := map[string]bool{}
	for line := range strings.SplitSeq(held, "\n") {
		_, made, _ := strings.Cut(line, "\x00")
		kept[made] = true
	}
	var lost []string
	for line := range strings.SplitSeq(was, "\n") {
		sha, made, _ := strings.Cut(line, "\x00")
		// an amend of its words alone keeps its patch
		isHeld := func(by string) bool {
			twin, _ := git("cherry", by, sha, sha+"^")
			return twin.ok && strings.HasPrefix(twin.out, "-")
		}
		if sha != "" && !kept[made] && !isHeld("HEAD") && !isHeld("origin/main") && !mainCarries("")(sha) {
			lost = append(lost, sha)
		}
	}
	return lost, nil
}

func readRebaseRecord(path, branch string) (rebaseRecord, bool) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return rebaseRecord{}, false
	}
	var note rebaseRecord
	if json.Unmarshal(raw, &note) != nil || note.Branch != branch {
		return rebaseRecord{}, false
	}
	return note, true
}

// the branch a stopped rebase rewrites; any stopped rebase or am is codie's to finish, never the verb's
func pausedRebase() (name string, paused bool) {
	for _, dir := range gitPaths("", "rebase-merge", "rebase-apply") {
		if exists(dir) {
			head := strings.TrimSpace(firstLine(filepath.Join(dir, "head-name")))
			return cmp.Or(strings.TrimPrefix(head, "refs/heads/"), "a detached HEAD"), true
		}
	}
	return "", false
}

// the fleet's one force-push door: codie/* only, leased on the sha read before the rebase (dima, o87)
func rebasePlan(r *Run, _ []string, flags Flags) (any, error) {
	if name, paused := pausedRebase(); paused {
		next := "git rebase --continue"
		if note, recorded := readRebaseRecord(rebaseRecordPath(), name); recorded {
			next = continueThen(note.Onto)
		}
		return nil, &Fail{Refused: true, Msg: "a rebase of " + name + " is stopped here; nothing was touched — resolve, git add, then git rebase --continue, or git rebase --abort",
			Next: next}
	}
	name, err := branch()
	if err != nil {
		return nil, err
	}
	if !isLaneBranch(name) {
		return nil, usageFail(name+" is not a codie/* branch: rebase-main force-pushes only those", "git switch -c codie/<ticket>-<slug>")
	}
	r.Open(name)
	t := &rebaseTarget{Branch: name, record: rebaseRecordPath()}
	if onto, _ := flags["onto"].(string); onto != "" {
		sha, err := mustGit("rev-parse", "rev-parse", "--verify", "--quiet", onto+"^{commit}")
		if err != nil || sha == "" {
			return nil, usageFail(onto+" is no commit here", "x lane rebase-main --onto <the old base's sha> --apply")
		}
		t.Onto = sha
	}
	if err := r.Step("plan", "reading the remote branch and origin/main", func() (string, error) {
		current, err := head()
		if err != nil {
			return "", err
		}
		if _, err := mustGit("fetch", "fetch", "-q", "origin", "main"); err != nil {
			return "", err
		}
		if t.Main, err = mustGit("rev-parse", "rev-parse", "origin/main"); err != nil {
			return "", err
		}
		note, recorded := readRebaseRecord(t.record, name)
		recorded = recorded && note.Onto == t.Onto
		// the recorded head off HEAD's history is a rewrite done since, or a reset, which would leave the remote with less
		isMoved := recorded && !isAncestor("", note.Head, "HEAD")
		if isMoved && (note.Rebased == "" || !isAncestor("", note.Rebased, "HEAD")) {
			lost, err := note.lost()
			if err != nil {
				return "", err
			}
			if len(lost) > 0 {
				return "", lostCommits(note, lost)
			}
		}
		// a later commit or an amend after an abort still sits on the old base; a plain one off the newest main is rebased again
		if t.Onto != "" {
			t.finished = isMoved && !isAncestor("", t.Onto, "HEAD")
		} else {
			t.finished = isMoved && isAncestor("", t.Main, "HEAD")
		}
		if t.Lease, err = remoteBranch(".", name); err != nil {
			return "", err
		}
		if t.Lease != "" {
			if _, err := mustGit("fetch", "fetch", "-q", "origin", name); err != nil {
				return "", err
			}
			// a matching lease alone would still overwrite a teammate's push from before this run; the head this
			// verb recorded before it rewrote is its own, so it is no such push
			isOurs := recorded && (t.Lease == note.Lease || isAncestor("", t.Lease, note.Head)) || isAncestor("", t.Lease, "HEAD")
			switch {
			case isOurs:
			case t.finished:
				return "", &Fail{Refused: true, Msg: "origin/" + name + " holds " + short(t.Lease) + ", past the " + short(note.Head) + " this verb rewrote: a push this branch has not taken in",
					Next: "git log " + note.Head + ".." + t.Lease}
			default:
				return "", &Fail{Refused: true, Msg: "origin/" + name + " holds " + short(t.Lease) + ", a commit HEAD lacks: a push this branch has not taken in",
					Next: "git log HEAD.." + t.Lease}
			}
		}
		if t.Onto != "" && !t.finished && t.Onto == current {
			return "", &Fail{Refused: true, Msg: short(t.Onto) + " is HEAD itself: nothing would replay, and the layer's commits would leave the remote", Next: "git log --oneline origin/main..HEAD"}
		}
		if t.Onto != "" && !t.finished && !isAncestor("", t.Onto, "HEAD") {
			return "", &Fail{Refused: true, Msg: short(t.Onto) + " is not an ancestor of HEAD, so it is not this layer's old base", Next: "git log --oneline origin/main..HEAD"}
		}
		if t.From, _, err = pushHome(); err != nil {
			return "", err
		}
		if t.Onto != "" && !t.finished {
			kept, _ := git("rev-list", "--count", "--no-merges", t.Onto+"..HEAD", "^origin/main")
			total, _ := git("rev-list", "--count", "--no-merges", "origin/main..HEAD")
			t.Replays = "replays " + kept.out + " of " + total.out + " commits past origin/main, the rest leave the branch"
		}
		behind, _ := git("rev-list", "--count", "HEAD..origin/main")
		return fmt.Sprintf("%s behind origin/main %s, lease on %s", behind.out, short(t.Main), cmp.Or(short(t.Lease), "a new branch")), nil
	}); err != nil {
		return nil, err
	}
	return t, nil
}

func (t *rebaseTarget) rerun() string { return rebaseRerun(t.Onto) }

func rebaseRerun(onto string) string {
	if onto != "" {
		return "x lane rebase-main --onto " + onto + " --apply"
	}
	return "x lane rebase-main --apply"
}

// git's own --continue opens an editor for each message, where an agent has none
func continueThen(onto string) string {
	return "git -c core.editor=true rebase --continue && " + rebaseRerun(onto)
}

func rebaseRecordPath() string {
	for _, path := range gitPaths("", rebaseRecordName) {
		return path
	}
	return ""
}

// a commit dropped on purpose is told by an empty one under its own name, so no flag can wave the rest through
func lostCommits(note rebaseRecord, lost []string) error {
	named := make([]string, len(lost))
	for i, sha := range lost {
		subject, _ := git("log", "-1", "--format=%s", sha)
		named[i] = short(sha) + " «" + subject.out + "»"
	}
	slices.Reverse(lost)
	return &Fail{Refused: true, Msg: plural(len(lost), "commit") + " of " + short(note.Head) + ", the head this verb rewrote, neither HEAD nor main holds, so nothing was pushed: " + strings.Join(named, ", ") +
		"; one dropped on purpose: git commit --allow-empty -C <its sha>", Next: "git cherry-pick " + strings.Join(lost, " ")}
}

func askRebase(plan any) string {
	t := plan.(*rebaseTarget)
	if t.Onto != "" {
		return fmt.Sprintf("move %s off %s onto origin/main %s, %s, and force-push it with a lease?", t.Branch, short(t.Onto), short(t.Main), cmp.Or(t.Replays, "finishing the push"))
	}
	return fmt.Sprintf("rebase %s onto origin/main %s and force-push it with a lease?", t.Branch, short(t.Main))
}

func rebaseMain(r *Run, _ []string, _ Flags, plan any) (any, error) {
	t := plan.(*rebaseTarget)
	var sha string
	if err := r.Step("rebase", "git rebase origin/main", func() (string, error) {
		if t.finished {
			var err error
			sha, err = head()
			return "finished by git rebase --continue, HEAD is " + short(sha), err
		}
		was, err := head()
		if err != nil {
			return "", err
		}
		note := rebaseRecord{Branch: t.Branch, Head: was, Lease: t.Lease, Onto: t.Onto}
		if err := note.write(t.record); err != nil {
			return "", err
		}
		args := []string{"rebase", "-q", t.Main}
		if t.Onto != "" {
			args = []string{"rebase", "-q", "--onto", t.Main, t.Onto}
		}
		rebased, _ := git(args...)
		if !rebased.ok {
			return "", rebaseFail(rebased, t.Onto)
		}
		if sha, err = head(); err != nil {
			return "", err
		}
		note.Rebased = sha
		return "HEAD is " + short(sha), note.write(t.record)
	}); err != nil {
		return nil, err
	}
	if err := r.Step("push", "git push --force-with-lease", func() (string, error) {
		// an empty lease means the branch must not exist on the remote yet
		pushed, _ := pushRetrying(t.From, "--force-with-lease=refs/heads/"+t.Branch+":"+t.Lease, sha+":refs/heads/"+t.Branch)
		if pushed.ok {
			return "origin/" + t.Branch, nil
		}
		remote, err := remoteBranch(".", t.Branch)
		if err != nil {
			return "", err
		}
		if remote != t.Lease {
			return "", &Fail{Msg: fmt.Sprintf("origin/%s moved to %s since the read at %s, and the lease kept that push",
				t.Branch, short(remote), cmp.Or(short(t.Lease), "nothing")), Next: "git log HEAD.." + remote, Log: nonBlank(pushed.log)}
		}
		return "", &Fail{Msg: "push failed — the git and hook output is above", Next: t.rerun(), Log: nonBlank(pushed.log)}
	}); err != nil {
		return nil, err
	}
	if err := r.Step("verify", "reading the remote back", func() (string, error) {
		remote, err := remoteBranch(".", t.Branch)
		if err != nil {
			return "", err
		}
		if remote != sha {
			return "", &Fail{Msg: fmt.Sprintf("remote is %s, HEAD is %s", cmp.Or(remote, "empty"), sha), Next: t.rerun()}
		}
		return "the remote holds " + short(remote), nil
	}); err != nil {
		return nil, err
	}
	if err := os.Remove(t.record); err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	said := fmt.Sprintf("%s on origin/%s, rebased onto main %s", short(sha), t.Branch, short(t.Main))
	if t.finished {
		said = fmt.Sprintf("%s on origin/%s, the rewrite git rebase --continue finished", short(sha), t.Branch)
	}
	r.Done(said, "")
	return ordered{{"branch", t.Branch}, {"main", t.Main}, {"sha", sha}}, nil
}

// a conflict leaves the tree mid-rebase for codie; a stop with no conflict is undone only when this
// run's rebase is the one paused, and the message says what really happened
func rebaseFail(rebased result, onto string) error {
	conflicts, _ := git("diff", "--name-only", "--diff-filter=U")
	if conflicts.out != "" {
		files := strings.Split(conflicts.out, "\n")
		return &Fail{Msg: "conflicts in " + strings.Join(files, ", ") + " — resolve them, git add, then git rebase --continue, or git rebase --abort",
			Next: continueThen(onto), Log: files}
	}
	if _, paused := pausedRebase(); !paused {
		return &Fail{Msg: "the rebase did not start: " + gitReason(rebased.log), Next: "git status", Log: nonBlank(rebased.log)}
	}
	aborted, _ := git("rebase", "--abort")
	if !aborted.ok {
		return errors.Join(&Fail{Msg: "the rebase stopped without conflicts and is still paused: " + gitReason(rebased.log), Next: "git status", Log: nonBlank(rebased.log)},
			fmt.Errorf("git rebase --abort failed: %s", logLine(aborted.log)))
	}
	return &Fail{Msg: "the rebase stopped without conflicts, so it was aborted: " + gitReason(rebased.log), Next: "git status", Log: nonBlank(rebased.log)}
}
