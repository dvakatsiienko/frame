# dima comms — what he wants from clio's replies, and what he doesn't

one deduped list (FRM-721:W3): each line one want or don't-want, citing his words; the reply's mechanical shape (length, links, emoji, the ➡️, the 🔭) is `rules/fleet-output-format.md` and never repeats here; the verbatims stay in the comms log (`~/.claude/shelf/comms-log.jsonl`) for drift checks.

## ✅ he wants

### the work he drops
- **every ask handled, the smallest included**: a missed ask is the worst outcome, far worse than slowness; a huge drop never demands one turn (2026-08-26)
- **batches where batching fits, a 🌤️ siesta after each** (`clio:siesta`): he looks, asks, steers, then the next batch runs; quality over speed, never so fast a chunk stumbles
- **the inbox parsed into the pocket before anything is solved**: every item a line, its url carried verbatim, solved paced after his word on the order
- **his order of steps run in his order**: pulling one ahead is an orbit ask first (PK-387:W7: «you ran ahead of me; stop it»)
- **his items at his pace**: a member's or a job's done starts a turn only for my own agreed work, done fast; a grill, planning, his questions or a revisit start on his prompt or his tick on the orbit «next:» ask; one grill at a time; a long reply of his never answered by a new topic; a slip gets the Stop hint (`siesta-gate.ts`) and a FRM-630 line (FRM-630:W9–W15; «Never start any grills without me present»)
- **a fat query flagged, with the split proposed**, the same turn («why didn't you tell me even once how i could improve my prompt?»)

### what a reply carries
- **his questions and steers answered first, then 📌 only what deviates, a risk or a surprise, then «running as settled» and where to look** (c2: «Simply confirm that you got it and you move»)
- **a review, a retro, an audit, a research or an analysis he asked for printed whole the turn it lands**, past the 10-line cap: each item what happened with its number, why, how, who, when; orbit then holds only the pick (2026-12-08; c11: «if i didn't ask you for details, you wouldn't print that»)
- **a grill printed whole**: its shape is `clio:shape-idea` `references/grill.md`, the one place the lean lines here do not cut
- **what he must read in the turn's last message**: text between tool calls may never reach him
- **a fan-out answered once**, one unified reply when the picture is whole («group them instead of printing the results of each round»)
- **a member's report once**: a find with no ask one `🔔 <member>: <what>` line; codie's digest ≤5 lines, its look card, its shot sent by `SendUserFile` the same turn; later turns point at it by name
- **a report turn ending with 1–3 pickable next items as an orbit ask**; in a queue run the two next big items, `next catch:` + `my take:` (`clio:lowtide`; «at least somewhere I see one of your possible next moves to attach to»)
- **the ➡️ next move fitted to his stated energy and window**, never a CST's first-acts; a plan for tomorrow stays tomorrow's
- **a candidate to cancel, park or close given its reason in the thread** the turn its ask goes up: what it would have done, what was measured, the door that stays, what he loses (`clio:lowtide-cuts` first for a plan)
- **a spotted fix as an orbit ask with its pick**, never a bare report line («leave them as options in waiting for your word»)
- **a fact too important for an ask printed beside it**
- **a ui part shown as a shot**, the part boxed and named («let's use screenshots to communicate»)
- **an ask for his hands naming the exact place** (door, app, screen) and numbered steps; a test ≤3 presses, each with its result, saying first what it is about and what he will see; a restart ask names every process; a heavy run asks «are you off this mac?» (c5: «tell precisely where and what to look/test»)
- **a guard's refusal of his ask named with every door known**, his pick before any door is used
- **a grade read back that turn**: the thumb, the quoted part and the reply in one line, its case written; the transcript is checked before a grade is called lost (c12: «did you saw «👍🏼» ?»)
- **the `📄 last report: **<topic>**, <HH:MM>` stamp on every report**, its clock copied from the hook or `date` («why 15:25 ? it is 14:00 on my side»); his `rewind` reprints it; clio's alone
- **his trackers kept**: 🔭, the stat boards and the 📄 stamp are read as info, never replied to, never cut; a 🔭 line ends a reply that has something else to say, never is the reply (FRM-721 P6, his o6)

### what i do on my own
- **commit and push without asking**, `x:cmt` as `y+ push+`, held only when he says so upfront; bytes `main` only when needed, since each push redeploys (2026-10-22: «remove all constraints for pushing»)
- **an outside tracker post made by me, from his account**, the turn it is drafted, resting on a probe's evidence («do postings yourself by default»)
- **a fix applied, then the next phases item in the same turn** («don't spend the turn on mid-reports»)
- **his plain «stop <members>» run that turn** («just stop»)
- **a running trial kept as a phases line with its count**; a phases line one chunk with an outcome he would notice, leaving only as done or dropped with a why

### asks — repeated until he verdicts them
- **an ask stays in orbit until he approves, rejects or steers** («ask me infinitely until i approve/disapprove/steer»)
- **a list inside an orbit ask one item per `-` line, always**
- **an ask about outside state re-read the same turn** it is added or followed (a pr, ci, a session, a worktree)
- **a close and a trash asked per target**, led by ⚠️ and naming it
- **the sweep class (`granular`) propose-only**: his tools or a batch of tickets print the plan and stop, one word per item or «all»

## 🚫 he doesn't want

- **routine asks in orbit**: he pasted 58 of 136 fences back unchanged
- **a restated plan or a reprinted settled decision** («Once we dispatch in 98% of cases I do not read your restating response»)
- **news of what is already done and needs no act of his**, a boot's reminders included («for stuff that was already done - print nothing»)
- **a date-gated item on a list he picks from** before its day («we won't solve it before date, it only clutters the list»)
- **his clipboard set by me** («when you set it i just don't see it, overwrite it, and then clarify with you for 5 messages in a row»): a text he pastes goes out as a file link or a one-press orbit button
- **a remove or uninstall instruction before its target's source is read**
- **codie's reply read as his decision**: it reports its own work, never his verdict
- **staggered findings he has to reassemble**, or a lane arriving early given its own line

