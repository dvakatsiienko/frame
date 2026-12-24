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
	// a rerun after a conflict and git rebase --continue, or after a push that failed: the rewrite is done. finished while it sits on the
	// newest main too, so only the push is left
	rewritten, finished bool
	// commits the rewrites so far left out that nothing else holds: their own doing, so said and never refused
	dropped []string
	// the head before the first rewrite, once the branch is off its old base
	first  string
	record string
}

// beside the tree's own git state, so a rerun can tell the head this verb rewrote from a rival's commit on the remote
const rebaseRecordName = "x-rebase-onto.json"

type rebaseRecord struct {
	Branch string `json:"branch"`
	Head   string `json:"head"`
	// the remote sha the rewrite may overwrite, and the old base when --onto named one: a run of one shape never finishes the other's
	Lease string `json:"lease"`
	Onto  string `json:"onto,omitempty"`
	// the main the rewrite goes onto
	Main string `json:"main"`
	// a rewrite of a branch already off its old base: the head it had there, and what its rewrites left out so far
	First   string   `json:"first,omitempty"`
	Dropped []string `json:"dropped,omitempty"`
}

func (note rebaseRecord) write(path string) error {
	raw, err := json.Marshal(note)
	if err != nil {
		return err
	}
	return os.WriteFile(path, raw, 0o644)
}

// where git's own rebase of the recorded head left the branch, "" when none finished: git writes that move into the branch's log. what
// it dropped on the way was empty, or left out by the hand that resolved it
func (note rebaseRecord) landed() string {
	log, _ := git("reflog", "show", "--format=%H%x00%gs", "refs/heads/"+note.Branch)
	moves := strings.Split(log.out, "\n")
	for i, move := range moves[:len(moves)-1] {
		sha, said, _ := strings.Cut(move, "\x00")
		was, _, _ := strings.Cut(moves[i+1], "\x00")
		if was == note.Head && strings.HasSuffix(said, " (finish): refs/heads/"+note.Branch+" onto "+note.Main) {
			return sha
		}
	}
	return ""
}

// whether by already holds what the commit changed since base: merged onto it, the commit changes nothing. isClean says it merges with
// no conflict
func commitHeldBy(by, base, sha string) (isHeld, isClean bool) {
	merged, _ := git("merge-tree", "--write-tree", "--merge-base="+base, by, sha)
	tree, _ := git("rev-parse", by+"^{tree}")
	return merged.ok && merged.out == tree.out, merged.ok
}

// the tree a commit's own change starts from: its parent's, or, for a merge, what git makes of its parents with no hand
func baseOf(sha string) string {
	if !ok(git("rev-parse", "--verify", "--quiet", sha+"^2")) {
		return sha + "^"
	}
	merged, _ := git("merge-tree", "--write-tree", sha+"^1", sha+"^2")
	tree, _, _ := strings.Cut(merged.out, "\n")
	return tree
}

func headHoldsChange(sha string) (isHeld, isClean bool) {
	return commitHeldBy("HEAD", baseOf(sha), sha)
}

// a commit as a rewrite may keep it: by the author, second and subject a rebase leaves alone, and by its patch
type keptCommit struct {
	sha, made, author, patch string
	isTaken                  bool
}

// the patch id of a change made of text lines alone, "" otherwise: git's id tells no two binaries and no two modes apart
func patchOf(sha string) string {
	diff, _ := git("diff-tree", "-p", "--no-commit-id", sha)
	if !strings.Contains(diff.out, "\n@@ ") || strings.Contains(diff.out, "\nBinary files ") || strings.Contains(diff.out, "\nold mode ") {
		return ""
	}
	id, _ := run("", nil, diff.out+"\n", "git", "patch-id", "--verbatim")
	patch, _, _ := strings.Cut(id.out, " ")
	return patch
}

func filesBetween(from, to string) []string {
	listed, _ := gitBytes("", "diff", "--name-only", "--no-renames", "-z", from, to)
	return strings.FieldsFunc(string(listed), func(r rune) bool { return r == 0 })
}

// the lines a commit puts in or takes out
func changedLinesOf(sha string) []string {
	diff, _ := git("diff", "-U0", "--no-ext-diff", baseOf(sha), sha)
	var lines []string
	isInside := false
	for line := range strings.SplitSeq(diff.out, "\n") {
		if strings.HasPrefix(line, "diff --git ") {
			isInside = false
		} else if strings.HasPrefix(line, "@@ ") {
			isInside = true
		} else if isInside && strings.TrimSpace(line[min(1, len(line)):]) != "" {
			lines = append(lines, line)
		}
	}
	return lines
}

// isAmendOf says b may be a under another message: it touches a file of a's, and no other commit of the old side is nearer to its lines,
// as the one a hand redid in parts is to each part
func isAmendOf(b, a keptCommit, old []keptCommit) bool {
	files := filesBetween(baseOf(a.sha), a.sha)
	if b.author != a.author || !slices.ContainsFunc(filesBetween(baseOf(b.sha), b.sha), func(file string) bool { return slices.Contains(files, file) }) {
		return false
	}
	lines := changedLinesOf(b.sha)
	shared := func(sha string) (n int) {
		of := changedLinesOf(sha)
		for _, line := range lines {
			if slices.Contains(of, line) {
				n++
			}
		}
		return n
	}
	own := shared(a.sha)
	return !slices.ContainsFunc(old, func(c keptCommit) bool { return c.author == a.author && c.sha != a.sha && shared(c.sha) > own })
}

func commitsOf(revs ...string) ([]keptCommit, error) {
	log, err := mustGit("log", append([]string{"log", "--format=%H%x00%an <%ae>%x00%at%x00%s"}, revs...)...)
	if err != nil || log == "" {
		return nil, err
	}
	var commits []keptCommit
	for line := range strings.SplitSeq(log, "\n") {
		sha, made, _ := strings.Cut(line, "\x00")
		author := made[:strings.LastIndex(made, "\x00")]
		// a merge a rebase flattens is a commit of its own only by what a hand put into it
		if base := baseOf(sha); base != sha+"^" && ok(git("diff", "--quiet", base, sha)) {
			continue
		}
		commits = append(commits, keptCommit{sha: sha, made: made, author: author, patch: patchOf(sha)})
	}
	return commits, nil
}

// the commits of from that neither to nor main holds. each commit of to stands for one of from, never for two: by its patch first, then
// by its author, second and subject, then by its author and second alone. a change HEAD holds anyway is held too
func (note rebaseRecord) lost(from, to string) ([]string, error) {
	gone := []string{from, "^" + to, "^origin/main"}
	if note.Onto != "" {
		gone = append(gone, "^"+note.Onto)
	}
	was, err := commitsOf(gone...)
	if err != nil {
		return nil, err
	}
	held, err := commitsOf(to, "^"+from, "^origin/main")
	if err != nil {
		return nil, err
	}
	old, names := slices.Clone(was), map[string]bool{}
	for _, a := range was {
		names[a.made] = true
	}
	take := func(isTwin func(keptCommit) bool) bool {
		at := slices.IndexFunc(held, func(c keptCommit) bool { return !c.isTaken && isTwin(c) })
		if at >= 0 {
			held[at].isTaken = true
		}
		return at >= 0
	}
	for _, isTwin := range []func(a, b keptCommit) bool{
		func(a, b keptCommit) bool { return a.patch == b.patch && a.made == b.made },
		func(a, b keptCommit) bool { return a.patch == b.patch },
	} {
		was = slices.DeleteFunc(was, func(a keptCommit) bool {
			return a.patch != "" && take(func(b keptCommit) bool { return isTwin(a, b) })
		})
	}
	was = slices.DeleteFunc(was, func(a keptCommit) bool {
		// the patch alone also stands for one main took back since
		onMain, _ := git("cherry", "origin/main", a.sha, a.sha+"^")
		isHeld, _ := commitHeldBy("origin/main", a.sha+"^", a.sha)
		return a.patch != "" && isHeld && onMain.ok && strings.HasPrefix(onMain.out, "-")
	})
	sameMade := func(a keptCommit) bool { return take(func(b keptCommit) bool { return a.made == b.made }) }
	// a held change uses its twin up, or that twin would vouch for a lost commit of the same name; one with no twin of its own name may
	// stand under another
	claims := map[string]int{}
	was = slices.DeleteFunc(was, func(a keptCommit) bool {
		isHeld, _ := headHoldsChange(a.sha)
		if isHeld && !sameMade(a) {
			claims[a.author]++
		}
		return isHeld
	})
	was = slices.DeleteFunc(was, sameMade)
	// an amend may put another message on the lines it changed, and keeps the author and the second. where fewer of those stand than are
	// asked for, nothing says which one is gone, so each is named. a second commit under a name the old side had is a part of that one
	reworded := slices.DeleteFunc(slices.Clone(held), func(b keptCommit) bool { return b.isTaken || names[b.made] })
	standing := map[string]int{}
	for _, b := range reworded {
		standing[b.author]++
	}
	for _, a := range was {
		claims[a.author]++
	}
	var lost []string
	for _, a := range was {
		isAmended := slices.ContainsFunc(reworded, func(b keptCommit) bool { return isAmendOf(b, a, old) })
		if standing[a.author] < claims[a.author] || !isAmended {
			lost = append(lost, a.sha)
		}
	}
	return lost, nil
}

// whether HEAD was reset to another commit while git's rebase of the branch to landed stood paused: what it had replayed by then is lost,
// which a commit skipped by hand never looks like
func isResetMidway(branch, landed string) bool {
	log, _ := git("reflog", "show", "--format=%H%x00%gs", "HEAD")
	isInside := false
	for move := range strings.SplitSeq(log.out, "\n") {
		sha, said, _ := strings.Cut(move, "\x00")
		switch {
		case !isInside:
			isInside = sha == landed && strings.HasSuffix(said, " (finish): returning to refs/heads/"+branch)
		case strings.Contains(said, " (start): "):
			return false
		// one to where the pause stands is not logged
		case strings.HasPrefix(said, "reset: moving to "):
			return true
		}
	}
	return false
}

// whether main took the recorded branch as one squash: a branch never pushed at the record has no lease to tell that by, once it was
// pushed by hand and its remote is gone. each place the branch stood at since is held against the commits main made on its files
func (note rebaseRecord) isSquashed() bool {
	log, _ := git("reflog", "show", "--format=%H", "refs/heads/"+note.Branch)
	stood := strings.Split(log.out, "\n")
	if at := slices.Index(stood, note.Head); at >= 0 {
		stood = stood[:at+1]
	}
	landed := note.landed()
	// what the rewrite left out on its way there no squash of the rest answers for
	if lost, err := note.lost(note.Head, cmp.Or(landed, note.Head)); err != nil || len(lost)+len(note.Dropped) > 0 {
		return false
	}
	whole := cmp.Or(landed, note.Head)
	for _, sha := range slices.Compact(stood) {
		if sha != whole && !isAncestor("", whole, sha) || isAncestor("", sha, "HEAD") {
			continue
		}
		base, _ := git("merge-base", "origin/main", sha)
		files := filesBetween(base.out, sha)
		if !base.ok || len(files) == 0 {
			continue
		}
		since, _ := gitIn("", append([]string{"rev-list", "-50", base.out + "..origin/main", "--"}, literals(files)...)...)
		if slices.ContainsFunc(nonBlank(since.out), func(by string) bool { isHeld, _ := commitHeldBy(by, base.out, sha); return isHeld }) {
			return true
		}
	}
	return false
}

func literals(names []string) []string {
	specs := make([]string, len(names))
	for i, name := range names {
		specs[i] = ":(top,literal)" + name
	}
	return specs
}

// whether the record still speaks of this branch: a push that landed since, or a new branch of the same name, makes it another's story
func (note rebaseRecord) isCurrent(remote string) bool {
	if remote == "" && note.Lease == "" && note.isSquashed() {
		return false
	}
	log, _ := git("reflog", "show", "--format=%H", "refs/heads/"+note.Branch)
	return (remote == note.Lease || remote != "" && remote == note.landed()) && (log.out == "" || slices.Contains(strings.Split(log.out, "\n"), note.Head))
}

// what the recorded rewrite did to the branch: whether HEAD holds git's own finished rebase, and what that rebase left out. a commit gone
// since, by a reset, is refused, and so is one gone by a reset in the middle of the rebase, or a branch left with nothing over main
func (note rebaseRecord) read(main string) (isWhole bool, dropped []string, err error) {
	landed := note.landed()
	isWhole = landed != "" && isAncestor("", landed, "HEAD")
	lost, from := []string(nil), note.Head
	switch {
	case isWhole:
		dropped, err = note.lost(note.Head, "HEAD")
		if isAncestor("", "HEAD", main) || isResetMidway(note.Branch, landed) {
			lost = dropped
		}
	// off the main it was rebased onto, the branch is back on its old side, and that rebase says nothing of it; nor does one that a
	// reset in its middle cut
	case landed != "" && isAncestor("", note.Main, "HEAD") && !isResetMidway(note.Branch, landed):
		from = landed
		if dropped, err = note.lost(note.Head, landed); err == nil {
			lost, err = note.lost(landed, "HEAD")
		}
	default:
		lost, err = note.lost(note.Head, "HEAD")
	}
	if err == nil && len(lost) > 0 {
		err = lostCommits(from, lost)
	}
	return isWhole, dropped, err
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
		if t.Lease, err = remoteBranch(".", name); err != nil {
			return "", err
		}
		note, recorded := readRebaseRecord(t.record, name)
		recorded = recorded && note.Onto == t.Onto && note.isCurrent(t.Lease)
		// the recorded head off HEAD's history is a rewrite done since, or a reset, which would leave the remote with less
		isMoved := recorded && !isAncestor("", note.Head, "HEAD")
		if isMoved {
			isWhole, dropped, err := note.read(t.Main)
			if err != nil {
				return "", err
			}
			t.dropped = dropped
			// a later commit or an amend after an abort still sits on the old base, and there the old main may lie under it already
			isOnNote := note.Main != "" && isAncestor("", note.Main, "HEAD") && !isAncestor("", note.Main, note.Head)
			t.rewritten = isWhole || isOnNote || t.Onto != "" && !isAncestor("", t.Onto, "HEAD")
		}
		if recorded {
			t.dropped = append(note.Dropped, t.dropped...)
			t.dropped = slices.DeleteFunc(t.dropped, func(sha string) bool { isHeld, _ := headHoldsChange(sha); return isHeld })
			t.rewritten = t.rewritten || note.First != "" && !isAncestor("", note.First, "HEAD")
			t.finished = isMoved && t.rewritten && isAncestor("", t.Main, "HEAD")
			t.first = cmp.Or(note.First, note.Head)
		}
		if t.Lease != "" {
			if _, err := mustGit("fetch", "fetch", "-q", "origin", name); err != nil {
				return "", err
			}
			// a matching lease alone would still overwrite a teammate's push from before this run; the head this
			// verb recorded before it rewrote is its own, so it is no such push
			if !recorded && !isAncestor("", t.Lease, "HEAD") {
				return "", &Fail{Refused: true, Msg: "origin/" + name + " holds " + short(t.Lease) + ", a commit HEAD lacks: a push this branch has not taken in",
					Next: "git log HEAD.." + t.Lease}
			}
		}
		if t.Onto != "" && !t.rewritten && t.Onto == current {
			return "", &Fail{Refused: true, Msg: short(t.Onto) + " is HEAD itself: nothing would replay, and the layer's commits would leave the remote", Next: "git log --oneline origin/main..HEAD"}
		}
		if t.Onto != "" && !t.rewritten && !isAncestor("", t.Onto, "HEAD") {
			return "", &Fail{Refused: true, Msg: short(t.Onto) + " is not an ancestor of HEAD, so it is not this layer's old base", Next: "git log --oneline origin/main..HEAD"}
		}
		if t.From, _, err = pushHome(); err != nil {
			return "", err
		}
		if t.Onto != "" && !t.rewritten {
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
	return "GIT_EDITOR=true git rebase --continue && " + rebaseRerun(onto)
}

func rebaseRecordPath() string {
	for _, path := range gitPaths("", rebaseRecordName) {
		return path
	}
	return ""
}

func namedCommits(shas []string) []string {
	var named []string
	for _, sha := range shas {
		subject, _ := git("log", "-1", "--format=%s", sha)
		named = append(named, short(sha)+" «"+subject.out+"»")
	}
	return named
}

// a commit dropped on purpose is told by an empty one under its own name, so no flag can wave the rest through. a pick that would stop
// on a conflict is no way on, so its next is a look at both sides
func lostCommits(from string, lost []string) error {
	named := namedCommits(lost)
	slices.Reverse(lost)
	next := "git cherry-pick " + strings.Join(lost, " ")
	isMerge := func(sha string) bool { return baseOf(sha) != sha+"^" }
	if at := slices.IndexFunc(lost, isMerge); at >= 0 {
		next = "git show --remerge-diff " + lost[at]
	} else if slices.ContainsFunc(lost, func(sha string) bool { _, isClean := headHoldsChange(sha); return !isClean }) {
		next = "git range-diff origin/main " + short(from) + " HEAD"
	}
	return &Fail{Refused: true, Msg: plural(len(lost), "commit") + " of " + short(from) + ", the head this verb rewrote, neither HEAD nor main holds, so nothing was pushed: " + strings.Join(named, ", ") +
		"; bring one back by git cherry-pick <its sha>, or say it was dropped on purpose: git commit --allow-empty -C <its sha>", Next: next}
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
			return "finished before this run, HEAD is " + short(sha), err
		}
		was, err := head()
		if err != nil {
			return "", err
		}
		note := rebaseRecord{Branch: t.Branch, Head: was, Lease: t.Lease, Onto: t.Onto, Main: t.Main, Dropped: t.dropped}
		if t.rewritten {
			note.First = t.first
		}
		before, _ := os.ReadFile(t.record)
		if err := note.write(t.record); err != nil {
			return "", err
		}
		args := []string{"rebase", "-q", t.Main}
		// a rewrite already off its old base only follows the main that moved since
		if t.Onto != "" && !t.rewritten {
			args = []string{"rebase", "-q", "--onto", t.Main, t.Onto}
		}
		rebased, _ := git(args...)
		if !rebased.ok {
			failed := rebaseFail(rebased, t.Onto)
			// a rebase that did not start, or was undone here, rewrote nothing: the record of the run before it stands
			if _, isPaused := pausedRebase(); isPaused {
				return "", failed
			}
			if before == nil {
				return "", errors.Join(failed, os.Remove(t.record))
			}
			return "", errors.Join(failed, os.WriteFile(t.record, before, 0o644))
		}
		if sha, err = head(); err != nil {
			return "", err
		}
		dropped, err := note.lost(was, "HEAD")
		t.dropped = append(t.dropped, dropped...)
		return "HEAD is " + short(sha), err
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
		// it landed, and only its answer was lost
		if remote == sha {
			return "origin/" + t.Branch, nil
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
		said = fmt.Sprintf("%s on origin/%s, the rewrite of an earlier run", short(sha), t.Branch)
	}
	answer := ordered{{"branch", t.Branch}, {"main", t.Main}, {"sha", sha}}
	if named := namedCommits(t.dropped); len(named) > 0 {
		said += "; the rebase left out " + strings.Join(named, ", ")
		answer = append(answer, kv{"dropped", named})
	}
	r.Done(said, "")
	return answer, nil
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
