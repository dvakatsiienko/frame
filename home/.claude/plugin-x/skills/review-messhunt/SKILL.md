---
name: review-messhunt
description: Load on «review-messhunt», «review-mess-hunt», «mess hunt», «hunt the mess», «review the codebase as it stands», and when a lane opens with a mess hunt — a parallel read of code as it is now that ends in one fix list dima ticks. Not for a diff or a pr (that is `/code-review`).
---

# review-messhunt — hunt the mess in code as it stands

readers take one area in parallel, read-only; clio merges, dima ticks one fix list. a diff stays `/code-review`'s, cleanups `/simplify`'s. the want: [FRM-629](https://linear.app/x-com/issue/FRM-629).

what counts: real mess first (several owners of one state, duplicated rules, silent catches, hollow tests); there its cosmetics count too. no nits for their own sake.

## the run

1. **pin the base.** record `git rev-parse HEAD` of the area's repo; every finding points at that sha. the readers get it as plain files: `mkdir -p <scratchpad>/pin && git archive <sha> <area…> | tar -x -C <scratchpad>/pin`. never `git show … | cat -n`: that text is read twice, numbered twice. done: the sha and the copy's path are in the brief of every reader.
   - **the free pass first**, on that copy: `bun x jscpd@4 --min-lines 8 --min-tokens 60 --reporters consoleFull --ignore '**/*.test.*' <copy>` names the copied blocks (2 s, no tokens); they go into the brief as known facts
   - an area hunted before: only the files changed since that sha, whole, plus their callers
2. **name the area and the case.** the area is a folder or a set of files; the case is the pain that brought the hunt (the lane's tickets, the wisps, dima's words). done: one brief file holds both, read by every reader.
   - **clutter, or a whole repo: names first** (dima, 2026-12-21, proven 12-22: both rounds cost half of the hunt before them): `uv run -q python -I scripts/list-files-by-use.py <repo> <out dir>` lists every file's size, last touch and who names it, no tokens; readers open suspects alone, each with one question («what is said twice», «would a newcomer understand this»), never one folder each; memory files are graded with `x:author-memory` loaded
3. **pick the readers.** the baseline, each read-only:
   - three `messhunter` cards, one per angle, each brief naming the area, the case, the pinned sha, its angle and its findings file: **architect** (root-cause the case, then every place of the same shape), **tester** (every state, hostile order and hollow test, and each test file that no bug fix ever added to or changed, by `git log --follow`: a reason to look, no proof: the doubter breaks the code once, and only a test that stays green is a delete candidate), **bug hunter** (bugs with a failure scenario)
   - **past ~5,000 lines each file has one reader**: parts of ~400 KB of source at most, one card a part, architect first, then a separate bug pass over what it already holds. the tester reads tests, source only where a test is in doubt. a cross architect comes last: the parts' findings and `rg`, no whole file
   - **a budget in the brief**: ~200k of context a reader; at the cap it writes what it has and names the unread
   - **clio tells dima the price first**, in points of the 5h window, and picks the hour: a window's last hour with room to burn, or free api credit (`x:crew-subagent`)

   done: each reader named with its angle, and `x:crew-subagent` loaded before a card spawns.
4. **read.** every reader reads at the pinned sha in parallel and writes one file: findings as `path:line`, the failure scenario, a fix in one line, and a grade (fix now · ticket · drop); «not checked» names what it skipped. done: every reader's file exists.
   - **a doubter closes every hunt that deletes**: one more reader tries to prove each «delete» wrong (a glob, a symlink, an app, a habit, bytes); on 12-22 it saved nine things. only what survives reaches dima
5. **merge and triage — clio.** where readers agree is the root; a contradiction is settled by one probe before it reaches dima. each finding becomes fix (rides the lane), ticket (its milestone), or drop (with its why). done: one list, every finding placed.
6. **dima ticks.** the list goes to him in the chat, one line per item with «happened» or «never seen» and its size, never only as a file (dima, 2026-12-22: a file is «just in another place», and what isn't printed he misses); his ticks are the scope. done: every line ticked or dropped by him.
7. **fold.** the ticked fixes ride the lane before its next chunk; a lesson that holds for any code joins `x:guide-code`'s [review-lessons.md](../guide-code/references/review-lessons.md); the fixes get architecture exit lines in the lane's spec, so a sixth sense grades the shape and not only the behaviour. done: the fixes are in the spec or a ticket, the lessons in guide-code.
8. **log the cost.** every reader's cache writes, cache reads and output, and the points of the 5h window, go on the hunt's own ticket as one comment. the one to beat, the cli, 23 Dec: 5 readers, each file read once for both passes, no cross architect, 74 findings, 1.2M written, ~5 points. done: the comment names all of these.

## when

on dima's word, or as a lane opener, before its first chunk.
