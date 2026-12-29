- **the ci reviewer reads the diff and runs nothing** — no `node`, no tests. it finds reading bugs sixth sense misses; sixth sense stays the runtime check.
- **the ci reviewer lands its verdict by editing its «working…» comment in place**: `x gh pr --since` times a comment by its last edit.
- **reading a reviewer, measured 2026-09-11**: the ci reviewer posts to a different endpoint per
  round — read all three (`issues/N/comments`, `pulls/N/reviews`, `pulls/N/comments`; `x gh pr <n>`
  is the one read), never the workflow run (an `issue_comment` workflow runs on the default branch;
  `gh run list --branch` never shows it).
  an inline thread is answered only through `POST /pulls/{n}/comments/{id}/replies`; a
  top-level comment does not count as a reply.
- **the bytes review lane**: in frame and bytes alone, `x lane review --apply <pr>` starts the ci
  reviewer on this head; `x lane land-on-main` needs its reviewer job finished on the head or an ancestor, no required check holds it.
  `x lane review <pr>` names the judged commit and counts the rounds (one per pr, at «final»); past that cap, another round is dima's label. a round that posted nothing reads red and counts as none.
  📌 a green round means a review ran; the findings live in its threads and comment — read those.
- a claude-code-action pr that edits a workflow already on the default branch IS reviewed (#79, two rounds
  with verdict lines); only a pr that edits `claude.yml` itself is unproven.
