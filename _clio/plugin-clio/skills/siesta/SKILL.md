---
description: load at every siesta — a lane member's done lands, a ticket closed or signed, 6 claims to dima, 40 files of clio's or 8 memory, rule or skill text files, or dima says «siesta». the pause between batches as one fixed flow; it ends with what to do next, never a dead stop.
---

# /clio:siesta — the pause between batches

dima, 2026-10-10: a siesta should be useful with the least noise — once we kick off from it, the next thing is already picked. this skill is the whole flow and its «when» is the one trigger list; `fleet-vibe` holds the word.

🪽 **every clio runs it, on its own stamp** (PK-351:W78): the gate finds the thread. a wing's batch, tickets, lanes and flyway are its own, and it never moves or touches main's; step 3.2 and the chores line are main's alone; 3.3 runs in every thread (o76).

## when

- a codie's, sixth sense's or designer's `[done]` or `final` lands; a progress line never
- clio closes, cancels or signs a ticket, or lands a lane (`siesta-gate.ts` reads them); a lone one inside 30 min of the last siesta waits
- 6 replies to dima claiming a state (merged, landed, pushed, live, passed, fixed); a backstop: 40 files of clio's or 8 memory, rule or skill `.md` files; a memory sweep: `recipes/nurture-memory/recipe.md` § the run
- dima says «siesta»
- a lane he steers live (a piece of its name on a line of `~/.local/state/clio/live-lanes`) batches its bare `[done]`s: three, or the oldest an hour old; its «final» beside a sha still counts at once (dima's tick, 2026-11-10)
- **the full wishkeeper read, its pace** (dima, 2027-01-01: «it's your main safety net … what I don't want is to lower wishkeeper usage too much»): a targeted one at the end of each piece of work, before its «done» reaches him, a full one never over 2 hours of work unread; rounds as in the passport. **each piece in my phases ends on its own 🐬 line**, written when the piece starts, so the read is a step I walk into. I pick the point, no timer does (dima, 2027-01-01 16:20, a self-start turned down; 2026-12-14 13:07: «you still should run wishkeeper yourself, pick a good efficient point … if the wishkeeper trigger is fully mechanized, it just runs in some redundant useless moments»)

`siesta-gate.ts` hints once a siesta is due, again each hour it stays ignored, and rides his prompts; it closes on dima's own next prompt after the card, on his 💨 once each high is settled; a card left an hour stops pausing the count.

## the flow, in one turn

0. `bun ~/frame/_clio/script/siesta-gate.ts open` prints `<last siesta>` for 1, 2.5, 2.6, 3.5, the `last full read` a wishkeeper's window starts from (a skip never moves it), and any high left open by the last card, which joins this one; it stamps and opens

1. **the cheap pass, then wishkeeper** (FRM-680): `bun ~/frame/_clio/script/siesta-checks.ts --since <last full read>`, never skipped, its output sent to a file and read whole. wishkeeper runs at § when's pace, sooner on a hit: a red section of the checks, a claim trigger, a close or merge of a ticket carrying his words, or dima's ask; `siesta-gate.ts skip '<why>'` only when nothing was told, closed or sealed since the last full read. a high an earlier card holds is passed as known, never re-read. spawn the `wishkeeper` agent 🐬 in the background, its prompt opening «Siesta mode.» (only those words move the `last full read` stamp; a one-chunk read opens «Siesta mode, targeted»), with:
   - the `last full read` stamp, local with its UTC offset, and clio's transcript path (it finds the claims to dima there itself)
   - the open findings: the open highs step 0 printed, each answered `fixed` or `still open`
   - the checks' output, the commit range since the last full read, the ticket ids and pocket items touched
   - each chunk a `[done]` named with its pr unmerged: its base..head, and the head of its last wishkeeper read, so an unchanged chunk is not read twice
   - the open orbit asks, so it skips what is already asked
   - nothing more
2. **meanwhile, the pick, in this order**: due reminders first (the checks' «reminders fired»), then In Progress tickets (W37), then the pocket (a red pocket-check section puts it before the main lane), then the main lane. the one exception: a pocket left with only small items runs the main lane plus one pocket item per batch
2.2 **a freebie while wishkeeper reads, done, not listed** — the hunt starts in the same message as the wishkeeper spawn, since wishkeeper runs 5–7 min (dima, 2026-10-16: «while wishkeeper is waiting, you could pick up some stuff to do in the meantime for each siesta»). the sources, first hit wins: a line of my flyway solvable now, solved in place (step 1's flyway homes section names the dead ones; his o181 steer), a small fix spotted this batch, an xs or s pocket item, a trial due within 3 days (`bun test-drive:check`) logging a round. an inbox answer dima asked for runs beside it, never in its place; never a file wishkeeper is reading.
2.3 **ten old tickets, the day's first siesta only**: `clio:lowtide` `references/false-open-hunt.md` § ten a day
2.4 **the close net**: `x linear list --state "In Progress"`; step 1's close net section; a red ticket is closed now by `clio:pm` `references/closing.md`, or gets its `⏰ due:` line or its orbit ask this turn (`craft-fleet-flow` stage 8)
2.5 **finished lanes end here**: every 🛼 glide whose items are all done, or whose last member stopped, gets orbit op `glide` act `end` with its id; a lane merged since the last siesta runs `x lane landed <ticket> --pr <n> --apply` (a quick lane drops `--pr`), the one decamp door, and so goes each quick lane's `verify-<sha>` tree whose sha is on origin/main (a sixth sense's probes are throwaway, its `[done]` names a kept one); a dirty one is an ⚠️ ask
2.6 **the boards**: a mapped area whose files changed since the last siesta gets its board redrawn in vellum (`clio:author-blueprint`), once this batch's steers and tweaks land; `bun ~/frame/_clio/script/blueprint-drift.ts` names them
2.7 ⏭️ **the retros, paused** (dima, 2026-11-07): a filed one waits for `clio:boot`'s weekly card
3. **5h window**, unless paused (`habit-ctx-load-balancing`); back on pace, each spec holding a pace-park line resumes: its codie gets one «resume» message, the line gets `resumed <HH:MM>`
3.2 **ci reds**: step 1's tails section, its «🔴 ci» lines; a red gets one card line and a fix or an ask
3.25 **changedetector's unread changes**, read here too (dima, 2026-12-23): step 1's unread changes section prints them and the marking line; a find gets a card line
3.3 **the groom check**: step 1's groom check section; each red prompt groomed or given `prompt-groom.ts --no-wish <HH:MM|oN> '<why>'`, each homeless W-line its home; then `bun ~/frame/_clio/script/prompt-groom.ts --day` again, the card closes on its green
3.4 **tilde's lanes** (dima's o6, 2026-12-15): step 1's tilde lanes section; one card line, a ping held past an hour taken up that turn
3.5 **the helper count**: step 1's helper count section: `helper` and `helper-lite` spawns per live session; a member with real work and zero is nudged the same turn, and the count joins the card
4. **check before acting** — wishkeeper owns the files, the tracker and whether a claim to dima holds at HEAD; crow owns intent, process and a claim with no receipt as it is made; every high finding from either, and any finding that would change a rule or a claim made to dima, is opened at its cited spot first; one not checked is printed as `unchecked`; a high's fix names its cause, «fixed» or «ticketed FRM-N», before its commit
5. **the card is a file, never a reply** (dima, 2026-11-23, comms case c7: «print only actionable items»): in `~/.local/state/clio/siesta/<stamp>.md` when wishkeeper is back; in a turn he did not start: 💤 alone, what needs him goes on his list; in his own, only lines that need his action (a wrong claim made to him, a decision that is his), one line each; none → no siesta line; a full read adds one short line: she ran, what she found. the file holds, after `bun ~/frame/_clio/script/siesta-gate.ts card '<high 1>' …` (one quoted arg each; a high settled later: `… high <n> fixed|parked <why>`):
   - 🐬 **wishkeeper**: its top 5 and the count of the rest, or the skip's why; one `## rounds` row of `docs/test-drive/pre-merge-siesta.md` per run: tokens, findings by severity, highs real y/n, acted or dropped (FRM-491's remeasure reads them); main commits her row the turn she writes it, a wing writes its row in its own tree (dima o10: an uncommitted row blocks a wing's land)
   - 🎀 **chores**: the lines of `… card-lines <transcript>`
   - 🍀 **freebie**: what step 2.2 got done, or the sources checked when all were empty; a duplication finding offers `/simplify` here
## boot

the same agent runs once at boot, in boot mode, beside crow's board review (`clio:boot` step 8): dima's boot prompt, his raw inbox text and where each item landed. its findings fold before the opening board prints.

