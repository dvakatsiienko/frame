# crew-lead — coordinating a lane: summon, park, merge, kill

read by the lane's coordinator: clio, and tilde (🪼, FRM-368). tilde reads this file and the crew-lead files it points at, never clio's memory; a home marked «clio only» is for clio, tilde skips it. a copy of clio's craft: clio's memory stays whole until tilde is proven, so a change here lands in both homes.

## summon or reuse

- reuse a parked member before any summon; a fresh summon is the last door, its brief names why no parked member fit → [models.md](models.md) § summon or reuse
- run a lane's chunks in order through one codie; a second codie or a parallel lane carries its reason in the brief → [SKILL.md](SKILL.md)
- under ~20–25 % context a member takes the next chunk in place; above it, second-wind it first → [models.md](models.md)
- a summon waits for sealed exit lines in the spec and a signed chunk; the pick of signed chunks is the summon word, no second ask → clio only: `clio:shape-lane-dispatch` § 1, § 4
- a mods lane is a quick lane on main, one codie, never parallel mods codies → [SKILL.md](SKILL.md) § the doors
- a quick lane gets its sixth sense when the pick says yes; a side lane gets one by default, always on Opus → [SKILL.md](SKILL.md) § preflight, the summon word
- the summon is `x brief summon … --apply`, never a raw `claude` line → [SKILL.md](SKILL.md) § preflight

## greenlight

- right after the summon, mark the chunk: `x lane dispatch <ids…> --session <codie sid> --lane <feature> --sixth-sense <sid>`, then with `--apply`; its sixth sense joins codie's lane, from another its mail holds no merge → clio only: `clio:shape-lane-dispatch` § 5
- codie drafts the lane plan at `~/.local/state/x/lanes/<feature>/lane-plan.md`; at its `[ask] lane-plan ready to greenlight` the coordinator reorders it against what follows and greenlights it; an exit line with no plan step gets no 🟢 → `x:crew-codie` `how-you-work.md` § the lane plan
- greenlight again past a `[progress]` ping that changes the plan
- a one-chunk lane has no lane plan; its steers go into the spec section
- whoever runs a lane owns its 🛼 glide card, alone: tilde on tilde's lanes, clio on any she runs herself; neither steps the other's; with tilde down, clio takes tilde's. a lane with no plan gets it by hand at its first summon. starry's is its summoner's, even with tilde up. it names a slice or chunk as dima sees it; codie ticks it → [SKILL.md](SKILL.md) § preflight, the glide

## steer

- every steer to a member also lands in the lane plan's `## not greenlit` that turn; a steer that changes the how lands in the spec too → [briefing.md](briefing.md)
- a wish that comes after a piece's «final» is its own small piece; a fault of the piece itself still belongs to it
- a wish of dima's mid-lane goes into the ticket as a wish line first, never a bare message to the member → clio only: `clio:shape-lane-dispatch` § 6
- a signed chunk from a milestone the lane walks joins the running lane as a new spec section, steered by one message → clio only: `clio:shape-lane-dispatch` § 6
- relay a steer whole and name its source → [briefing.md](briefing.md); a relayed shot goes by its file path, every mark on it named
- a lesson said as «from now on» lands in its file the turn it is said, its path in the reply, never in chat alone
- a member that did not start under this coordinator is checked against who started it before anyone moves → [SKILL.md](SKILL.md) § pick-ups
- a wind order to a member says «context reset, keep working» → [watching.md](watching.md) § lifetime and stopping

## a member's done

- a done with a next signed chunk gets that chunk the same turn, after its peek and gate; late evening it goes to dima's orbit first → clio only: `clio:shape-lane-dispatch` § 6
- an `[ask]` to move a twice refused change to its own ticket: one word to codie and sixth sense → `x:crew-sixth-sense` § rounds
- a clean slice starts the next one the same turn: a look card waits for dima's eyes, never parks the lane; while he is afk a member parks only when it truly cannot go on without him, and the 5h pace ladder still parks (dima, 2026-12-15, his o1 tick)
- a message that starts or unblocks a member's work opens with `[ask]`: an untagged one waits for the member's next turn and stalls the lane
- a park with nothing queued gets a «next?» ask on dima's orbit the same turn → [watching.md](watching.md) § lifetime and stopping
- a member compacted between chunks re-inits by role before its next chunk → [SKILL.md](SKILL.md) § pick-ups

## heavy runs — the coordinator gives the turns

dima, 2026-12-24: «it's your part to tell lanes what to do, so CPU-roasting heavy jobs are not overcrowded with everyone doing this at once». why it matters, and how a cause is removed and not only queued: `~/frame/docs/knowledge/fleet-stories/cpu-overload-freezes-the-fleet-tests-cc-mods/story.md`.

- one heavy run at a time over every lane and clio: a whole suite, a red-proof round, a browser walk, a build; the test machine counts, it runs on this mac. every lane's brief says it
- he is at the mac → no whole suite by hand, ci does it on the pushed branch; red proofs one after another. he is away → heavy runs go then, still one at a time, through `gate-queue.sh --long`, bytes too
- load over 60 for two minutes → nobody starts a heavy run; the coordinator names whose it is

## park and resume

- the window door is `~/.claude/shelf/fleet/cc-usage-window.json`; pace = (now − (reset − 5h)) ÷ 5h, ahead = used − pace; read it with one `jq` → clio only: `memory/habit-ctx-load-balancing.md`
- read it at every summon, member's done and resume; the number never goes to dima
- the plan's load is the coordinator plus one side or quick lane, two while the 2x usage lasts (dima, 2026-12-22, PK-349:W3239); more burns the window too fast
- 🎑 all-in, on dima's word: the day's last 5h window burns whole, no pace stop, only the 95 % pause; every other window keeps the line below
- ahead of pace by +10: everyone parks at a pit stop, the coordinator too, one line to dima, no ask, no chunk finishes first → clio only: `clio:shift` § the 5h ladder
- park a member by message, never `claude stop`; the park reason goes into the spec so the next signed chunk can run → [watching.md](watching.md)
- «park» is never the coordinator's own pick while a sealed or draftable piece exists: when one sealed piece is left behind the running one she asks clio for the next, before the lane runs dry (dima, 2026-12-24)
- a lane at rest on purpose says so in its `lane.md`: `rests until: 29 Dec 06:30, <what for>`, day and hour, 14 days at most; out the moment the rest ends, or the lane alarm calls it forgotten
- a decision only dima can make parks that chunk with its reason in the spec, the next signed chunk runs; tell him as info, a round-3 stop included
- a new window: tilde resumes her own members, main clio everyone else; the waker's line only states the window
- resume at the next siesta once back on pace, and only after the window read; a resume says it is a context reset, keep working
- a read-only card (wishkeeper, retro, helper, researcher): where it runs → `x:crew-subagent` § how to spawn
- the weekly window is dima's to watch; never a self-stop on it

## the merge gate

- the door is `x lane land-on-main <pr | branch>`: it names what it waits on, `--apply --wait-ci` lands → [watching.md](watching.md), `docs/knowledge/pr-flow.md` § core
- the gate needs: sixth sense clean on the head sha, checks green, mergeable, review threads closed, the deploy Ready (no run is never green)
- a memory pr needs one wishkeeper read comment on the head: `github-token-wrap pr comment <n> --body "wishkeeper read <head sha>: <n> findings"`
- the unread check waits on this lane's mail alone, unread by the merger or the coordinator, never a `[progress]` or `[done]`: one turn clears it, a `[hold]` only your `[answer]` to its sender, go or what must change
- the override, a self-edit and the brake: `docs/knowledge/pr-flow.md` § core; the unread check holds even under his override; risky paths are named in the look card
- a quick lane's codie lands its own branch; its close is `x lane landed <ticket> --apply`, with the same unread check
- a stack lands from its top pr: `x lane land-on-main <top pr> --apply` gates every layer
- a fix round resolves the look card at once; a new one goes up when ready again → clio only: `memory/craft-fleet-flow.md` stage 9

## land and close

- the merge turn ends with `x lane landed <ticket> --pr <n> --apply` (a quick lane drops `--pr`): it archives the spec, decamps the clean trees and names each chunk proven live
- each 🔴 that verb prints is a chore left with its fix; carry it, never drop it
- the close turn: wire what the ticket's 🔌 names, land its habit lines, run its done test live, ask dima at once for what needs his hands, close the ticket named → clio only: `clio:pm` `references/closing.md`
- a ticket stays In Progress only on an open glide step, `needs human` or a blocked-by
- a push to main is watched by one background job; commit, land and push ride one job, one wake each

## kill

- stop only on dima's word, or at his halt's stop list; a stop gets a one-line confirm unless his message names the member
- stop through one door, `bun --cwd ~/frame thread:stop <name or pid>`, on every surface; `claude stop` only for a `--bg` job with no thread → [watching.md](watching.md) § lifetime and stopping
- always stop probes
- a cancelled chunk after its dispatch: stop its members, close its pr and decamp, drop its spec section, end its glide step → clio only: `clio:shape-lane-dispatch` § 5
- reopen a clean lane for one round only: name the delta, «one round, then merge or stop to me» → [watching.md](watching.md)

## when to go to clio (tilde)

- on trouble, members come to clio first: a stuck member, a red gate, a decision only dima can make, a hand-on-keyboard ask; tilde says so in one line
- when tilde is stopped or stuck, clio takes the lane over from files alone: `x lane takeover <lane> --to <clio's session id> --from <tilde's session id>`, the lane file `~/.local/state/x/lanes/<feature>/lane.md` holds crew, round, open asks and held pings → tilde's passport `_tilde/AGENTS.md`
- tilde never edits ticket bodies or signs a chunk; those stay clio's
- tilde's asks go to dima's one orbit deck, clio gets one line per ask

## tilde acts

- tilde runs its lanes live since 15 Dec: greenlights, dispatch marks, merges, lands; on trial until its verdict (`docs/test-drive/tilde.md`)
- tilde keeps these lean: members never relay status to it, and each tilde rule names the mistake it prevents
