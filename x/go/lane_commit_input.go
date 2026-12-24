package main

import (
	"bytes"
	"cmp"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// what the caller asked, and where from
type commitCall struct {
	msgFile, message, startCwd, repo, bumpName string
	// the branch the caller stood on: a peer may switch the checkout while the call waits
	branch    string
	paths     []string
	dry, push bool
	// filled once the commit is made
	landed *landedCommit
}

// with --repo it enters that repo, so top() after it reads that tree
func readCommitCall(args []string, flags Flags) (call commitCall, err error) {
	call = commitCall{msgFile: args[0], paths: args[1:], dry: flags["dry"] == true, push: flags["push"] == true, landed: &landedCommit{}}
	if call.dry && call.push {
		return call, usageFail("--dry commits nothing, so --push has nothing to push", "x lane commit --dry <msg-file> -- <paths…>")
	}
	// `-` takes the message on stdin, so no message file is kept or reused (a reused one glued two messages, 2026-10-14)
	if call.msgFile == "-" {
		if call.msgFile, err = stdinMessage(); err != nil {
			return call, err
		}
	}
	if _, err := os.Stat(call.msgFile); err != nil {
		return call, usageFail("no message file at "+call.msgFile, "x lane commit <msg-file> -- <paths…>")
	}
	call.bumpName, _ = flags["bump"].(string)
	if len(call.paths) == 0 && call.bumpName == "" {
		return call, usageFail("no paths — name what goes into the commit", "x lane commit "+quote(call.msgFile)+" -- <paths…>")
	}
	call.message, _ = filepath.Abs(call.msgFile)
	call.startCwd, _ = os.Getwd()
	call.repo, _ = flags["repo"].(string)
	if call.repo != "" {
		if call.dry {
			return call, usageFail("--dry reads this tree's hook, never another repo's", "x lane commit --dry "+quote(call.msgFile)+" -- <paths…>")
		}
		if err := enterMain(call.repo); err != nil {
			return call, err
		}
	}
	return call, nil
}

// the gate turn's label, and what a retry this run names carries: the flag and the caller's own paths, never the manifest the
// bump adds
type commitRetry struct {
	verb, head, paths string
	// the paths as the caller typed them, and each by its root form
	typed   []string
	typedAs map[string]string
}

func commitRetryLines(call commitCall) commitRetry {
	bumpFlag := ""
	if call.bumpName != "" {
		bumpFlag = "--bump " + quote(call.bumpName) + " "
	}
	verb := "x lane commit "
	if call.repo != "" {
		verb += "--repo " + quote(call.repo) + " "
	}
	if call.dry {
		verb += "--dry "
	}
	if call.push {
		verb += "--push "
	}
	return commitRetry{verb: verb, head: bumpFlag + quote(call.msgFile), paths: quoteAll(call.paths), typed: call.paths, typedAs: map[string]string{}}
}

// the call with other words in one path's place, as the caller types it
func (retry commitRetry) with(typed string, words ...string) string {
	var paths []string
	for _, path := range retry.typed {
		if path == typed {
			paths = append(paths, words...)
		} else {
			paths = append(paths, path)
		}
	}
	return retry.verb + retry.head + " -- " + quoteAll(paths)
}

// all after the verb
func (retry commitRetry) rest() string {
	return strings.TrimSuffix(retry.head+" -- "+retry.paths, " -- ")
}

// a worktree codie's other-repo half lands on that repo's main and nowhere else
func enterMain(repo string) error {
	root, _ := gitIn(repo, "rev-parse", "--show-toplevel")
	if !root.ok {
		return usageFail(repo+" is not a git repo", "x lane commit --repo <git repo on main> <msg-file> -- <paths…>")
	}
	name, _ := gitIn(root.out, "symbolic-ref", "--quiet", "--short", "HEAD")
	if name.out != "main" {
		return &Fail{Refused: true, Msg: fmt.Sprintf("%s is on %s, not main", root.out, cmp.Or(name.out, "a detached HEAD")),
			Next: "switch " + root.out + " to main, then rerun"}
	}
	if err := refuseStandingOnMain(root.out, name.out); err != nil {
		return err
	}
	return os.Chdir(root.out)
}

// a commit mid-merge takes no paths, so on the shared main it would conclude somebody's merge under this message, and git refuses
// one beside a cherry-pick or a revert only once this commit's files are staged into it; x cannot tell whose it is, so its owner ends it with git. a merge on a lane's own branch is that lane's, and lane commit concludes it
// refuseSwitched stops a commit that would land on the branch a peer switched the checkout to
func refuseSwitched(call commitCall, retry string) error {
	on, _ := git("symbolic-ref", "--quiet", "--short", "HEAD")
	if on.out == call.branch {
		return nil
	}
	return &Fail{Refused: true, Msg: "this checkout went from " + cmp.Or(call.branch, "a detached HEAD") + " to " + cmp.Or(on.out, "a detached HEAD") + " while the commit waited — nothing was committed",
		Next: "whoever switched it brings it back, or commit from a tree of " + cmp.Or(call.branch, "your own") + ", then " + retry}
}

func refuseStandingOnMain(root, branch string) error {
	if branch != "main" {
		return nil
	}
	if standing := standingIn(root); standing != "" {
		return standingOnMainFail(root, standing)
	}
	return nil
}

func standingOnMainFail(root, standing string) *Fail {
	var unread error
	files := func(args ...string) []string {
		listed, err := gitBytes(root, append([]string{"diff", "--name-only", "--no-renames", "-z"}, args...)...)
		unread = errors.Join(unread, err)
		return strings.FieldsFunc(string(listed), func(r rune) bool { return r == 0 })
	}
	at := "git -C " + quote(root) + " "
	conflicts := files("--diff-filter=U")
	msg, resolve := "", ""
	if len(conflicts) > 0 {
		var quoted []string
		for _, file := range conflicts {
			quoted = append(quoted, quote(file))
		}
		msg, resolve = "; conflicts: "+strings.Join(conflicts, ", "), "resolve the conflicts, `"+at+"add "+strings.Join(quoted, " ")+"`, then "
	}
	staged := slices.DeleteFunc(files("--cached"), func(file string) bool { return slices.Contains(conflicts, file) })
	if unread != nil {
		return &Fail{Refused: true, Msg: root + " is mid-" + standing + " on main, and git could not list what is staged there: " + unread.Error(), Next: at + "status"}
	}
	end := "commit --no-edit"
	if standing != "merge" {
		end = standing + " --continue"
	}
	return &Fail{Refused: true, Msg: root + " is mid-" + standing + " on main, and only the " + standing + "'s owner ends it" + msg + "; staged there, all of it goes into the " + standing + ": " + cmp.Or(strings.Join(staged, ", "), "nothing"),
		Next: "its owner: " + resolve + "`" + at + end + "`; anyone else: wait for it or ask them, then rerun"}
}

// a message taken on stdin stands in a file of its own until its commit lands, so a refusal's next, which names that file, runs as
// printed; stdin is empty the second time. the newest stay when none lands, as the commit logs do
const messagesKept = 20

var keptMessageName = regexp.MustCompile(`^x-msg-\d+\.txt$`)

func keptMessagesDir() string { return filepath.Join(stateDir(), "commit-messages") }

func isKeptMessage(path string) bool {
	return keptMessageName.MatchString(filepath.Base(path)) && resolved(filepath.Dir(path)) == resolved(keptMessagesDir())
}

// stdinMessage saves the message piped on stdin to the file the commit reads, refusing an empty one
func stdinMessage() (string, error) {
	raw, err := io.ReadAll(os.Stdin)
	if err != nil {
		return "", err
	}
	if len(bytes.TrimSpace(raw)) == 0 {
		return "", usageFail("an empty message on stdin", "x lane commit - -- <paths…> <<'MSG' … MSG")
	}
	dir := keptMessagesDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	keepNewest(dir, messagesKept, keptMessageName)
	file, err := os.CreateTemp(dir, "x-msg-*.txt")
	if err != nil {
		return "", err
	}
	defer file.Close()
	if _, err := file.Write(raw); err != nil {
		return "", errors.Join(err, os.Remove(file.Name()))
	}
	return file.Name(), nil
}

func midOperation() bool {
	return slices.ContainsFunc(gitPaths("", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"), exists)
}

// what stops a dry run before it waits for its turn
func dryRefusal(tree string, call commitCall) error {
	if call.dry && !exists(filepath.Join(tree, gateCopyRun)) {
		return usageFail("--dry reads a frame-shaped hook: this tree has no "+gateCopyRun, "x lane commit "+quote(call.msgFile)+" -- <paths…>")
	}
	if call.dry && midOperation() {
		return usageFail("--dry cannot mirror a commit mid-merge, mid-cherry-pick, mid-revert or mid-rebase", "x lane commit "+quote(call.msgFile)+" -- <paths…>")
	}
	return nil
}
