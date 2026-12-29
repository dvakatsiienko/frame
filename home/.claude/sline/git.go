package main

import (
	"fmt"
	"strconv"
	"strings"
)

// GitStatus is every git fact sline renders, read through this one seam. Callers
// never spawn git themselves — a caller that did would report on its own cwd
// instead of repoDir, which is how the branch and the diff counts once ended up
// describing two different repositories.
type GitStatus struct {
	IsRepo      bool
	Head        string // branch name; empty when detached
	HasUpstream bool
	Ahead       int
	Behind      int
	Staged      int // entries with a staged change
	Modified    int // entries with an unstaged change (incl. unmerged)
	Untracked   int
	Entries     int // unique tracked paths with any change
	Stash       int
}

// gitArgs prefixes -C so every git call lands in the session's repo. An empty
// repoDir falls back to the process cwd, which is only right when nothing told
// us where the session lives.
func gitArgs(repoDir string, args ...string) []string {
	if repoDir == "" {
		return args
	}
	return append([]string{"-C", repoDir}, args...)
}

// readGitStatus reports on repoDir in one git call. No optional locks: a redraw
// must never hold the index a commit is waiting for. Line counts stay out, a diff
// on every redraw cost more than the rest of the line.
func readGitStatus(repoDir string) GitStatus {
	out := runCommand("git", gitArgs(repoDir, "--no-optional-locks", "status", "--porcelain=v2", "--branch", "--show-stash")...)
	if out == "" {
		// Distinguish "not a repo" from "clean repo": a repo always emits headers.
		return GitStatus{}
	}

	return parseGitStatusV2(out)
}

func parseGitStatusV2(out string) GitStatus {
	st := GitStatus{IsRepo: true}
	for _, line := range strings.Split(out, "\n") {
		switch {
		case strings.HasPrefix(line, "# branch.head "):
			if head := strings.TrimPrefix(line, "# branch.head "); head != "(detached)" {
				st.Head = head
			}
		case strings.HasPrefix(line, "# branch.ab "):
			st.HasUpstream = true
			fmt.Sscanf(strings.TrimPrefix(line, "# branch.ab "), "+%d -%d", &st.Ahead, &st.Behind)
		case strings.HasPrefix(line, "# stash "):
			st.Stash = parseIntSafe(strings.TrimPrefix(line, "# stash "))
		case strings.HasPrefix(line, "1 "), strings.HasPrefix(line, "2 "):
			st.Entries++
			if len(line) >= 4 {
				if line[2] != '.' {
					st.Staged++
				}
				if line[3] != '.' {
					st.Modified++
				}
			}
		case strings.HasPrefix(line, "u "):
			st.Entries++
			st.Modified++
		case strings.HasPrefix(line, "? "):
			st.Untracked++
		}
	}
	return st
}

// branchLabel resolves the display name; tag/hash lookups only run on the
// rare detached-HEAD path.
func branchLabel(st GitStatus) string {
	if st.Head != "" {
		return "🌿 " + hyperlink(branchURL(st.Head), st.Head)
	}
	if tag := runCommand("git", "describe", "--exact-match", "HEAD"); tag != "" {
		return "🏷️  " + tag
	}
	if hash := runCommand("git", "rev-parse", "--short", "HEAD"); hash != "" {
		return "📍 " + hash
	}
	return "📍 detached"
}

// branchURL builds the web URL for the branch on the origin forge, or "" when
// there is no http-mappable origin.
func branchURL(branch string) string {
	if branch == "" {
		return ""
	}
	remote := normalizeRemoteURL(runCommand("git", "remote", "get-url", "origin"))
	if remote == "" {
		return ""
	}
	return remote + "/tree/" + branch
}

func normalizeRemoteURL(remote string) string {
	remote = strings.TrimSuffix(strings.TrimSpace(remote), ".git")
	if strings.HasPrefix(remote, "git@") {
		remote = "https://" + strings.Replace(strings.TrimPrefix(remote, "git@"), ":", "/", 1)
	}
	if !strings.HasPrefix(remote, "https://") && !strings.HasPrefix(remote, "http://") {
		return ""
	}
	return remote
}

// editorURL opens a path in Cursor, which registers the vscode:// family's
// cursor:// scheme. Works on files and directories alike (click-tested
// 2026-08-16), so sline never needs a second scheme for Finder.
func editorURL(path string) string {
	if path == "" {
		return ""
	}
	return "cursor://file" + path
}

// hyperlink wraps text in an OSC 8 sequence; terminals without support ignore
// the escapes and render the bare text.
func hyperlink(url, text string) string {
	if url == "" {
		return text
	}
	return "\033]8;;" + url + "\033\\" + text + "\033]8;;\033\\"
}

func formatSyncIndicator(st GitStatus) string {
	if !st.HasUpstream {
		return ""
	}
	switch {
	case st.Ahead > 0 && st.Behind > 0:
		return fmt.Sprintf("%s↑%s%s%s↓%s%s",
			SyncAheadColor, toSuperscript(st.Ahead), Reset,
			SyncBehindColor, toSuperscript(st.Behind), Reset)
	case st.Ahead > 0:
		return fmt.Sprintf("%s↑%s%s", SyncAheadColor, toSuperscript(st.Ahead), Reset)
	case st.Behind > 0:
		return fmt.Sprintf("%s↓%s%s", SyncBehindColor, toSuperscript(st.Behind), Reset)
	}
	return ""
}

func parseIntSafe(s string) int {
	val, err := strconv.Atoi(s)
	if err != nil {
		return 0
	}
	return val
}
