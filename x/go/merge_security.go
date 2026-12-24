package main

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// a risky path's one /security-review, run by codie before sixth sense's first round and recorded by sixth sense's stamp
// beside the clean; it carries to a new head by the clean's own rule (FRM-548)
func securityCheck(repo, n, head, base, ref string) mergeCheck {
	c := mergeCheck{Name: "security"}
	stamp := "~/frame/_clio/.claude/hooks/watch-pr.sh --verified " + repo + " " + n + " " + head + " --security <sha>"
	store, path, _ := verifiedStore()
	passed := store[repo+"#"+n+":security"]
	switch {
	case store == nil:
		c.Detail = "no sixth sense store at " + path
	case passed == "":
		c.Detail = "no security pass recorded for " + repo + "#" + n + ": a risky path asks codie's /security-review before sixth sense's first round, then its stamp: " + stamp
	case passed == head:
		c.OK, c.Detail = true, "security pass on "+short(head)
	// the store value reaches git as a revision, so a ref name like origin/main is refused before it can pass a pr
	case !shaValue.MatchString(passed):
		c.Detail = "the security pass recorded for " + repo + "#" + n + " is not a commit sha: " + passed + "; a new pass and its stamp: " + stamp
	// one pass a risky pr, never the whole piece again (dima, grill 2 Q6): a pass on the head's history holds after a later
	// push that changed no risky file, but only on the pr's own commits: a base commit sits in every pr's history and holds
	// none of its code
	case ok(gitIn("", "fetch", "-q", "origin", "refs/heads/"+base, "refs/heads/"+ref)) && isAncestor("", passed, head) &&
		!isAncestor("", passed, "origin/"+base):
		held := "security pass on " + short(passed) + ", on the history of " + short(head)
		late, files, err := riskySince(passed, head, base)
		switch {
		case err != nil:
			c.Detail = held + ", but what changed since does not read: " + err.Error()
		case len(files) > 0:
			c.Detail = held + ", but " + plural(len(files), "risky file") + " changed since: " + strings.Join(files, ", ") +
				"; read that difference alone: git show --remerge-diff " + strings.Join(late, " ") + " -- " + quoteAll(files) +
				"; then its stamp: " + strings.Replace(stamp, "<sha>", head, 1)
		default:
			c.OK, c.Detail = true, held
		}
	default:
		if c.OK, c.Detail = carried(passed, "the security pass", head, base, ref); !c.OK {
			c.Detail += "; a new pass and its stamp: " + stamp
		}
	}
	return c
}

// the pr's own commits past the pass that touch a risky path, and those paths; a commit of the base is none of its own. a
// merge counts by what was typed into it: the paths where it differs from git's own merge of its two sides
func riskySince(passed, head, base string) (late, files []string, err error) {
	listed, err := mustGit("log", "rev-list", "--reverse", "--parents", passed+".."+head, "--not", "origin/"+base)
	if err != nil {
		return nil, nil, err
	}
	for _, line := range nonBlank(listed) {
		commit := strings.Fields(line)
		if len(commit) > 3 {
			return nil, nil, fmt.Errorf("%s merges more than two sides", short(commit[0]))
		}
		changed, err := gitBytes(".", "show", "--remerge-diff", "--no-renames", "--ignore-submodules=none", "--name-only", "-z", "--format=", commit[0])
		if err != nil {
			return nil, nil, err
		}
		risky, _ := riskyOf(strings.FieldsFunc(string(changed), func(c rune) bool { return c == 0 }))
		if len(risky) > 0 {
			late, files = append(late, short(commit[0])), append(files, risky...)
		}
	}
	slices.Sort(files)
	return late, slices.Compact(files), nil
}

var shaValue = regexp.MustCompile(`^[0-9a-f]{8,40}$`)
