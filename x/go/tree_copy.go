package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

const (
	changedStay = "changes in "
	savedIn     = ", its changes saved in "
)

// the whole name before the number, so verify-1234567 names no ticket
var ticketInName = regexp.MustCompile(`(?i)\b(?:FRM|BYT)-\d+\b`)

// a swept tree's dirt: changes a landed lane left behind hold it no more, since removeTree saves them in a copy first
func (reads *laneReads) sweptDirt(e worktreeEntry) string {
	dirt := treeDirt(e.path, reads.main)
	if !strings.HasPrefix(dirt, changedStay) {
		return dirt
	}
	if why := reads.notLandedStay(e); why != "" {
		return dirt + ", " + why
	}
	if at := strings.Index(dirt, ignoredStay); at >= 0 {
		return dirt[at:]
	}
	return ""
}

// why a tree's changes are not yet leftovers: a lane may land one piece and go on with the next, so only a ticket closed as done
// says that nobody comes back for them, or the landing of that ticket by its name. a tree no ticket names is somebody's, never judged landed
func (reads *laneReads) notLandedStay(e worktreeEntry) string {
	tickets := ticketInName.FindAllString(e.branch, -1)
	if len(tickets) == 0 {
		tickets = ticketInName.FindAllString(filepath.Base(e.path), -1)
	}
	if len(tickets) == 0 {
		return "no ticket names it, so it is dima's to settle"
	}
	for _, id := range tickets {
		if id = strings.ToUpper(id); id == e.landing {
			continue
		}
		switch state, err := reads.ticketState(id); {
		case err != nil:
			return "its ticket " + id + " did not read"
		case state != "completed":
			return "its ticket " + id + " is not done"
		}
	}
	return ""
}

func (reads *laneReads) ticketState(id string) (string, error) {
	type answer struct {
		state string
		err   error
	}
	if read, isRead := reads.tickets.Load(id); isRead {
		return read.(answer).state, read.(answer).err
	}
	state, err := ticketStateOf(id)
	reads.tickets.Store(id, answer{state, err})
	return state, err
}

func ticketStateOf(id string) (string, error) {
	actor, err := actorOf(Flags{})
	if err != nil {
		return "", err
	}
	data, _, err := gql(actor, `query($id: String!) { issue(id: $id) { state { type } } }`, map[string]any{"id": id})
	if err != nil {
		return "", err
	}
	var issue struct{ State struct{ Type string } }
	if err := json.Unmarshal(data["issue"], &issue); err != nil || issue.State.Type == "" {
		return "", errors.New("linear sent no state of " + id)
	}
	return issue.State.Type, nil
}

func copiesDir() string { return filepath.Join(stateDir(), "tree-copies") }

// treeCopy is one patch that holds every change of a tree, and the git tree it brings back
type treeCopy struct{ path, holds string }

// saveChanges writes the tree's changes, new files too, into one patch and proves it: applied to the tree's commit it must give
// the same git tree, and every file it gives must be the file on disk, byte for byte. what fails any of it leaves no copy
func saveChanges(main, tree string, changed []string) (saved treeCopy, err error) {
	if why := uncopiable(tree); why != "" {
		return treeCopy{}, errors.New(why)
	}
	scratch, err := os.MkdirTemp("", "x-tree-copy-*")
	if err != nil {
		return treeCopy{}, err
	}
	defer os.RemoveAll(scratch)
	if saved.holds, err = treeOnDisk(tree, scratch); err != nil {
		return treeCopy{}, err
	}
	files, err := filesChanged(tree, saved.holds)
	if err != nil {
		return treeCopy{}, err
	}
	if err := isWhole(changed, files); err != nil {
		return treeCopy{}, err
	}
	if err := isStagedInIt(tree, saved.holds); err != nil {
		return treeCopy{}, err
	}
	head, err := mustGitIn(tree, "rev-parse", "rev-parse", "HEAD")
	if err != nil {
		return treeCopy{}, err
	}
	name := filepath.Base(main) + "-" + filepath.Base(tree) + "-" + clock().UTC().Format("20060102-150405")
	patch := filepath.Join(scratch, "patch")
	if _, err := mustGitIn(tree, "diff-tree", "diff-tree", "-p", "-r", "--binary", "--full-index", "--no-renames", "--no-ext-diff", "--no-textconv",
		"--src-prefix=a/", "--dst-prefix=b/", "--output="+patch, head, saved.holds); err != nil {
		return treeCopy{}, err
	}
	body, err := os.ReadFile(patch)
	if err != nil {
		return treeCopy{}, err
	}
	saved.path = filepath.Join(copiesDir(), name+".patch")
	if err := errors.Join(os.MkdirAll(copiesDir(), 0o700), writeNew(saved.path, copyHead(tree, head, saved.path)+string(body))); err != nil {
		return treeCopy{}, err
	}
	if err := isProven(tree, scratch, saved, files); err != nil {
		return treeCopy{}, errors.Join(err, os.Remove(saved.path))
	}
	// a squash leaves the commit on no branch, and git's gc would take the ground the patch stands on
	if !isAncestor(main, head, "origin/main") {
		if _, err := mustGitIn(main, "update-ref", "update-ref", saved.ref(), head); err != nil {
			return treeCopy{}, errors.Join(err, os.Remove(saved.path))
		}
	}
	return saved, nil
}

// git skips every line before the first diff
func copyHead(tree, head, path string) string {
	return "x saved the uncommitted changes of " + home(tree) + " before it removed the tree.\n" +
		"to bring them back, in a clean tree at " + head + ":\n" +
		"  git apply --index --whitespace=nowarn " + quote(path) + "\n\n"
}

// what a patch can't carry: a merge half done, or files a sparse checkout left out, which would read as deleted
func uncopiable(tree string) string {
	if slices.ContainsFunc(gitPaths(tree, "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"), exists) {
		return "a merge, a cherry-pick or a revert is half done in it"
	}
	if sparse, _ := gitIn(tree, "config", "--bool", "core.sparseCheckout"); sparse.out == "true" {
		return "its checkout is sparse"
	}
	return ""
}

// git would drop the \r of a line end where the config says so, and the copy keeps every byte
var asIs = []string{"-c", "core.autocrlf=false"}

// treeOnDisk is the git tree of all that stands on disk but the ignored files, read through an index of its own, so neither a stale date nor a
// flag that hides an edit counts, and the tree's own index stays as it is
func treeOnDisk(tree, scratch string) (string, error) {
	index := []string{"GIT_INDEX_FILE=" + filepath.Join(scratch, "snapshot")}
	defer os.Remove(filepath.Join(scratch, "snapshot"))
	return indexTree(tree, index, []string{"-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", asIs[0], asIs[1], "add", "-A", "."})
}

// indexTree starts an index at the tree's commit, runs one git call on it and answers the git tree it holds
func indexTree(tree string, index, change []string) (string, error) {
	var got result
	for _, args := range [][]string{{"read-tree", "HEAD"}, change, {"write-tree"}} {
		if got, _ = run(tree, index, "", "git", args...); !got.ok {
			return "", errors.New("git " + strings.Join(args, " ") + ": " + oneLine(got.log))
		}
	}
	return got.out, nil
}

type changedFile struct{ path, mode string }

const (
	modeGone = "000000"
	modeLink = "120000"
	modeRepo = "160000"
)

func filesChanged(tree, holds string) (files []changedFile, err error) {
	return rawFiles(gitIn(tree, "diff-tree", "-r", "--raw", "-z", "--no-renames", "HEAD", holds))
}

// git's raw diff, `:<mode> <mode> <sha> <sha> <status>` and a path in turn; the mode is the later side's
func rawFiles(got result, err error) (files []changedFile, _ error) {
	if err != nil {
		return nil, errors.New("git's list of changes: " + oneLine(got.log))
	}
	fields := strings.Split(strings.TrimSuffix(got.out, "\x00"), "\x00")
	for i := 0; i+1 < len(fields); i += 2 {
		files = append(files, changedFile{path: fields[i+1], mode: strings.Fields(fields[i])[1]})
	}
	return files, nil
}

// each path git status calls changed must be in the patch, and no repo of its own, which git keeps as a bare commit id
func isWhole(changed []string, files []changedFile) error {
	for _, path := range changed {
		if !slices.ContainsFunc(files, func(f changedFile) bool {
			return f.path == path || strings.HasSuffix(path, "/") && strings.HasPrefix(f.path+"/", path)
		}) {
			return errors.New("the copy would lack " + path)
		}
	}
	for _, file := range files {
		if file.mode == modeRepo {
			return errors.New(file.path + " is a repo of its own")
		}
	}
	return nil
}

// what was staged one way and then edited another stands in the index alone, and goes with it
func isStagedInIt(tree, holds string) error {
	staged, err := rawFiles(gitIn(tree, "diff-index", "--cached", "--raw", "-z", "--no-renames", "HEAD"))
	if err != nil {
		return err
	}
	unlike, err := rawFiles(gitIn(tree, "diff-index", "--cached", "--raw", "-z", "--no-renames", holds))
	if err != nil {
		return err
	}
	for _, file := range staged {
		if file.mode != modeGone && slices.ContainsFunc(unlike, func(f changedFile) bool { return f.path == file.path }) {
			return errors.New(file.path + " is staged one way and stands on disk another")
		}
	}
	return nil
}

func isProven(tree, scratch string, saved treeCopy, files []changedFile) error {
	index := []string{"GIT_INDEX_FILE=" + filepath.Join(scratch, "proof")}
	back, err := indexTree(tree, index, []string{"apply", "--cached", "--whitespace=nowarn", saved.path})
	if err != nil {
		return err
	}
	if back != saved.holds {
		return errors.New("applied back it gives other files")
	}
	for _, file := range files {
		if err := isAsOnDisk(tree, back, file); err != nil {
			return err
		}
	}
	return nil
}

// git writes a file through its filters, git-crypt's among them, so the bytes it would write are what is compared
func isAsOnDisk(tree, holds string, file changedFile) error {
	path := filepath.Join(tree, file.path)
	switch file.mode {
	case modeGone:
		if _, err := os.Lstat(path); err == nil {
			return errors.New(file.path + " stands on disk and not in the copy")
		}
		return nil
	case modeLink:
		target, err := os.Readlink(path)
		held, heldErr := exactGit(tree, "cat-file", "blob", holds+":"+file.path)
		if err != nil || heldErr != nil || string(held) != target {
			return errors.New(file.path + " comes back another link")
		}
		return nil
	}
	onDisk, err := os.ReadFile(path)
	held, heldErr := exactGit(tree, asIs[0], asIs[1], "cat-file", "--filters", holds+":"+file.path)
	if err != nil || heldErr != nil || !bytes.Equal(held, onDisk) {
		return errors.New(file.path + " comes back with other bytes")
	}
	return nil
}

// run trims what a program prints, and here every byte counts
func exactGit(dir string, args ...string) ([]byte, error) {
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	return cmd.Output()
}

func writeNew(path, body string) error {
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	_, err = file.WriteString(body)
	return errors.Join(err, file.Sync(), file.Close())
}

// isStill says the tree holds what its copy holds, read again right before it goes
func (saved treeCopy) isStill(tree string) bool {
	scratch, err := os.MkdirTemp("", "x-tree-copy-*")
	if err != nil {
		return false
	}
	defer os.RemoveAll(scratch)
	now, err := treeOnDisk(tree, scratch)
	return err == nil && now == saved.holds
}

// copyBefore saves a changed tree's work where its door lets the tree go as it is; a copy that is not whole keeps the tree
func copyBefore(main, tree string, changed []string, stays func() string) (treeCopy, error) {
	if len(changed) == 0 {
		return treeCopy{}, nil
	}
	if why := stays(); why != "" {
		return treeCopy{}, &Fail{Refused: true, Msg: why, Next: settledThenDecamp(tree, why)}
	}
	saved, err := saveChanges(main, tree, changed)
	if err != nil {
		return treeCopy{}, &Fail{Refused: true, Msg: changedStay + strings.Join(changed, ", ") + ", and no copy holds them whole: " + oneLine(err.Error()), Next: "commit or stash in " + home(tree)}
	}
	return saved, nil
}

// a tree that stays after all needs no copy
func (saved treeCopy) drop(main string) {
	if saved.path == "" {
		return
	}
	_ = os.Remove(saved.path)
	_, _ = gitIn(main, "update-ref", "-d", saved.ref())
}

func (saved treeCopy) ref() string {
	return "refs/tree-copies/" + strings.TrimSuffix(filepath.Base(saved.path), ".patch")
}

func (saved treeCopy) note() string {
	if saved.path == "" {
		return ""
	}
	return savedIn + home(saved.path)
}

func changesNote(tree string) string {
	if _, changed, _ := treeStatus(tree); len(changed) > 0 {
		return fmt.Sprintf(", its %s saved in a copy first", plural(len(changed), "change"))
	}
	return ""
}
