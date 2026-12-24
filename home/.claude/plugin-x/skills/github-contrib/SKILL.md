---
name: github-contrib
description: Load BEFORE any `gh pr` / `gh issue` command, before writing a PR title or description, before filing or editing an issue, and whenever asked to watch or babysit a PR.
---

# github contributions

conventions for pull requests and issues — the `gh` mechanics under the lanes in `x:cmt` and
`x:crew-codie` (codie's assignment lands as a PR by default; dima's own lane is `main`).

## pull requests

- titles follow the target repo's conventions — simple, clear; conventional-commit style where
  the repo uses it: `fix(web): new threads no longer spike CPU`.
- descriptions: the target repo's own pr template or `CONTRIBUTING.md` shape wins; with none,
  the body follows `mattpocock-skills:pr` (summary diagram, before/after evidence, merge danger:
  door + blast radius). in our repos the squash-merge message is still `x:cmt`-shaped — a diagram
  stays in the pr body, never in git history. end with a blurb naming the model and harness.
- **one concern per PR** — if the description says «also», split it.
- **never a draft.** a PR opens real at the first push and stays the review surface while the
  work continues; review bots and dima read it as it grows.
- rebase onto latest main before opening; stale branches waste a review round.
- UI changes need before/after images; motion or timing needs a short video. upload evidence to
  GitHub — never commit PR-only screenshots or assets into the repo.
- **babysitting** a pr, its review, checks or merge: `gh event listen --resource <pr url> --event <types> --timeout 25m 2>&1`
  (`--help` names the types) in the background, never a poll. read `x gh pr <n> --since <the last read field>` once it
  says «Listening», at each event and at exit 8, the timeout (an edited comment sends no event), then listen again.
  verify a bot finding against the source; fix real ones and CI breaks, dismiss false ones in writing.
  nothing new → stay quiet. stop when the bots are green on the head.
- **the ci reviewer reads the diff and runs nothing** — no `node`, no tests. it finds reading bugs sixth sense misses; sixth sense stays the runtime check.
- **the ci reviewer lands its verdict by editing its «working…» comment in place**: `x gh pr --since` times a comment by its last edit.
- **reading a reviewer, measured 2026-09-11**: the ci reviewer posts to a different endpoint per
  round — read all three (`issues/N/comments`, `pulls/N/reviews`, `pulls/N/comments`; `x gh pr <n>`
  is the one read), never the workflow run (an `issue_comment` workflow runs on the default branch;
  `gh run list --branch` never shows it).
  an inline thread is answered only through `POST /pulls/{n}/comments/{id}/replies`; a
  top-level comment does not count as a reply.
- **the bytes review lane**: `gh pr edit <n> --add-label '🤖 review:requested'` starts the ci
  reviewer on this head; `x lane land-on-main` needs its reviewer job finished on the head or an ancestor, no required check holds it.
  `x lane review <pr>` names the judged commit and counts the rounds (one per pr, at «final»); past that cap, another round is dima's label. a round that posted nothing reads red and counts as none.
  📌 a green round means a review ran; the findings live in its threads and comment — read those.
- a claude-code-action pr that edits a workflow already on the default branch IS reviewed (#79, two rounds
  with verdict lines); only a pr that edits `claude.yml` itself is unproven.
- `performed_via_github_app` exists on issue comments only — absent on `pulls/N/comments` and
  `pulls/N/reviews`; identity of an inline thread comes from `user.login` + `user.type`.
- a `gh api …/runs` waiter keys on `id > <last seen>`, never on `status == completed` with
  `per_page=1` — that matches the PREVIOUS run and returns instantly (two false «done» reads).
- `gh pr review …` without a checkout needs `--repo <o>/<r>`, or it dies on «not a git
  repository».
- **`--delete-branch` on a merge auto-closes every pr based on that branch** — `gh pr list
  --base <branch>` before the merge; retarget the stacked prs first.
- **when main moves under an open pr, merge it into the branch within the hour** — github creates
  no `pull_request` run while a pr is CONFLICTING (no merge ref), and `gh pr checks` reads «no
  checks reported» as calm; a red run beats no run
- **a merge that changes a `package.json` is followed, in the same turn, by `bun install` in the main
  checkout and a restart of every live dev server it feeds** (`launchctl kickstart -k gui/$(id -u)/<label>`) —
  vite keeps a failed resolution until it restarts — then `/run` on every app the merge touched.
- **`x lane land-on-main` squashes the pr's title and body as written, with no `--subject`, so the pr
  body is the commit message**: it describes what landed, never the plan, and carries no session-url
  trailer (the commit contract bans it; the harness's pr-body ask smuggles it in through the squash)
- **a push to main after a pr opened does not refresh that pr's base** — the diff keeps showing the
  coordinator's commits until `gh api -X PATCH repos/<o>/<r>/pulls/<n>
  -f base=main` nudges github to recompute; run it after every main push while a pr is open.
- a merged PR is the implementation record: keep no second checklist in the repo.
- merge only per the disposition given (merge-when-green, or stop and report). none given →
  report and ask.

## issues

- **before filing**: read the repo's issue templates and `CONTRIBUTING.md`, run
  `gh label list`, search open issues for a dupe. dupe found → comment there instead.
- **a claude-code bug reproduces in a bare cc first** (`rules/fleet-tooling.md` § a bare cc): it
  still breaks there → file it with that repro; it doesn't → it is ours, fix it here.
- **labels are mandatory** — pick from the repo's actual set, or say in the issue why none
  fits. never file bare.
- on a repo we do not own, labels are the maintainers' to set: `gh issue edit --add-label`
  answers «failed to update» without saying why. name the labels you would pick in the body
  instead, and never report them as set.
- fill the template's fields; a bug report carries repro steps and a version/environment block.
- write it easy to read by a human and easy to resolve by an agent.

## completion criterion

done when the PR or issue is in the state the request named — labeled, templated, and you have
said which state that is. a PR left open when the request said merge-when-green is not done,
and neither is one merged when the request said report and ask.

## github api reads

- **a push's ci is waited for by `x lane push --wait-ci --apply`**, never `gh run watch`: github creates the run seconds after the push, and an early ask dies on a 404
- **a file from another repo reads raw with one header** — `gh api -H "Accept: application/vnd.github.raw+json" repos/<o>/<r>/contents/<path>` prints the file itself, no base64 and no jq (proven on cli/cli's README); a dir still answers a json list
- `gh api --paginate` emits one json array PER PAGE — `.[0]` reads the first 30 items and looks
  complete; fold with `jq -s add`
- a poller that seeds its window at «now» is blind to everything that made it worth starting —
  seed two hours back

## posting under dima's account outside our repos

an issue, pr or comment on a repo we do not own, written by an agent and posted with dima's `gh`,
ends with one footer line so the maintainer knows who typed it and that dima stands behind it:

    — printed by Claude Code, signed by me.

his account carries the accountability, the footer carries the honesty. the text itself is
written through `x:writing-for-humans` — load it before the first draft. the post goes up the turn it is written, and the reply links it (his 26 Nov word: «do postings yourself by default»); only when he says he posts himself does the final body print for his tick first, posted exactly as printed. never a `[bot]`
impersonation, never silent. outside our repos, and in job work, the text
names no fleet member: it says «the agent» or «a review». inside our own repos the app identities (`x-codie-cc`,
`x-reviewer-cc`) do this job instead.
