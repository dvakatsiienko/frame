# crew-lead — coordinating a lane: summon, park, merge, kill

read by the lane's coordinator: clio, and tilde (🪼, FRM-368). tilde reads this file and the crew-lead files it points at, never clio's memory; a home marked «clio only» is for clio, tilde skips it. a copy of clio's craft: clio's memory stays whole until tilde is proven, so a change here lands in both homes.

## summon or reuse

- reuse a parked member before any summon; a fresh summon is the last door, its brief names why no parked member fit → [models.md](models.md) § summon or reuse
- run a lane's chunks one by one through one codie; a second codie or a parallel lane carries its reason in the brief → [SKILL.md](SKILL.md) (one codie by default)
- under ~20–25 % context a member takes the next chunk in place; above it, second-wind it first → [models.md](models.md)
- a summon waits for sealed exit lines in the spec and a signed chunk; the pick of signed chunks is the summon word, no second ask → clio only: `clio:shape-lane-dispatch` § 1, § 4
- read the 5h window before every summon (§ park and resume)
- a mods lane is a quick lane on main, one codie, never parallel mods codies → [SKILL.md](SKILL.md) § the doors
- a quick lane gets its sixth sense when the pick says yes; a side lane gets one by default, always on Opus → [SKILL.md](SKILL.md) § preflight, the summon word
- the summon is `x brief summon … --apply`, never a raw `claude` line → [SKILL.md](SKILL.md) § preflight

## greenlight

- right after the summon, mark the chunk: `x lane dispatch <ids…> --session <codie sid> --lane <feature>`, then the same with `--apply` → clio only: `clio:shape-lane-dispatch` § 5
- codie drafts the lane plan at `~/.local/state/x/lanes/<feature>/lane-plan.md`; at its `[ask] lane-plan ready to greenlight` the coordinator reorders it against what follows and greenlights it; a step with no exit line gets no 🟢 → `x:crew-codie` `how-you-work.md` § the lane plan
- greenlight again past a `[progress]` ping that changes the plan
- a one-chunk lane has no lane plan; its steers go into the spec section
- whoever runs a lane owns its 🛼 glide card, alone: tilde on tilde's lanes, clio on any she runs herself; neither steps the other's; with tilde down, clio takes tilde's. a lane with no plan gets it by hand at its first summon. starry gets one too, its summoner's: clio's if she summoned it, even with tilde up. it names a slice or chunk as dima sees it; codie ticks it → [SKILL.md](SKILL.md) § preflight, the glide

## steer

- every steer to a member also lands in the lane plan's `## not greenlit` that turn; a steer that changes the how lands in the spec too → [briefing.md](briefing.md)
- a wish of dima's mid-lane goes into the ticket as a wish line first, never a bare message to the member → clio only: `clio:shape-lane-dispatch` § 6
- a signed chunk from a milestone the lane walks joins the running lane as a new spec section, steered by one message → clio only: `clio:shape-lane-dispatch` § 6
- relay a steer whole and name its source → [briefing.md](briefing.md); a relayed shot goes by its file path, every mark on it named
- a lesson said as «from now on» lands in its file the turn it is said, its path in the reply, never in chat alone
- a member that did not start under this coordinator is checked against who started it before anyone moves → [SKILL.md](SKILL.md) § pick-ups
- a wind order to a member says «context reset, keep working» → [watching.md](watching.md) § lifetime and stopping

## a member's done

- a done with a next signed chunk gets that chunk the same turn, after its peek and gate; late evening it goes to dima's orbit first → clio only: `clio:shape-lane-dispatch` § 6
- a clean slice starts the next one the same turn: a look card waits for dima's eyes, never parks the lane; while he is afk a member parks only when it truly cannot go on without him, and the 5h pace ladder still parks (dima, 2026-12-15, his o1 tick)
- a message that starts or unblocks a member's work opens with `[ask]`: an untagged one waits for the member's next turn and stalls the lane
- a park with nothing queued gets a «next?» ask on dima's orbit the same turn → [watching.md](watching.md) § lifetime and stopping
- a codie's last act at a chunk's end is its retro; the ask names the angles → [watching.md](watching.md)
- a member compacted between chunks re-inits by role before its next chunk → [SKILL.md](SKILL.md) § pick-ups

## park and resume

- the window door is `~/.claude/shelf/cc-usage-window.json`; pace = (now − (reset − 5h)) ÷ 5h, ahead = used − pace; read it with one `jq` → clio only: `memory/habit-ctx-load-balancing.md`
- read it at every summon, at every member's done and before every resume
- the number itself stays out of every message to dima
- the plan's load is the coordinator plus one side or quick lane; more burns the window too fast
- 🎑 all-in, on dima's word: the day's last 5h window burns whole, no pace stop, only the 95 % pause; every other window keeps the two lines below
- ahead of pace by +5: the coordinator's own extra work parks, one line to dima, no ask
- ahead of pace by +10: the lane parks at a pit stop, one line to dima, no chunk finishes first → clio only: `clio:shift` § the 5h ladder
- park a member by message, never `claude stop`; the park reason goes into the spec so the next signed chunk can run → [watching.md](watching.md)
- a decision only dima can make parks that chunk with its reason in the spec, the next signed chunk runs; tell him as info, a round-3 stop included
- a new window: tilde resumes her own members, main clio everyone else; the waker's line only states the window
- resume at the next siesta once back on pace, and only after the window read; a resume says it is a context reset, keep working
- a read-only card (wishkeeper, retro, helper, researcher): where it runs → `x:crew-subagent` § how to spawn
- the weekly window is dima's to watch; never a self-stop on it

## the merge gate

- the door is `x lane merge-auto <pr>`; it waits for ci and names why; `--apply` lands → [watching.md](watching.md), `docs/knowledge/pr-flow.md` § core
- the gate needs: sixth sense clean on the head sha, checks green, mergeable, review threads closed, the deploy Ready (no run is never green)
- a memory pr needs one wishkeeper read comment on the head: `github-token-wrap pr comment <n> --body "wishkeeper read <head sha>: <n> findings"`
- the unread check: `x lane merge-auto` refuses while the merging session, or the lane's coordinator, has an unread message from that lane's own members
- a held warning or ask counts; a quiet-comms logged turn-end note (a `[progress]` or `[done]` logged, never held) does not
- clear the check by reading: one turn of the unread session, then the same call passes
- the check fails closed: no ledger or no session id for the merger refuses with that reason, never a pass
- `operator-override prs` skips dima's approval only; the unread check, the risky-path look card, a self-edit's wait and the brake still stand → `docs/knowledge/pr-flow.md`
- risky paths are named in the look card; a self-edit waits for dima unless his override is on; the brake waits for his word each time → `docs/knowledge/pr-flow.md` § core
- a quick lane has no merge: its land is `x lane landed <ticket> --apply`, which runs the same unread check before its stamp
- a stack lands from its top pr: `x lane merge-auto <top pr> --apply` gates every layer
- a fix round resolves the look card at once; a new one goes up when ready again → clio only: `memory/craft-fleet-flow.md` stage 9

## land and close

- the merge turn ends with `x lane landed <ticket> --pr <n> --apply` (a quick lane drops `--pr`): it archives the spec, decamps the clean trees and names each chunk proven live
- each 🔴 that verb prints is a chore left with its fix; carry it, never drop it
- the close turn: wire what the ticket's 🔌 names, land its habit lines, run its done test live, ask dima at once for what needs his hands, close the ticket named → clio only: `clio:pm` `references/closing.md`
- a ticket stays In Progress only on an open glide step, `needs human` or a blocked-by
- a push to main is watched by one background job; commit, land and push ride one job, one wake each

## kill

- stop only on dima's word, or at his halt's stop list; a stop gets a one-line confirm unless his message names the member
- stop with `claude stop <jobId>`, never `kill <pid>`; `ls` of the registry is the whole verification → [watching.md](watching.md) § lifetime and stopping
- always stop probes
- a cancelled chunk after its dispatch: stop its members, close its pr and decamp, drop its spec section, end its glide step → clio only: `clio:shape-lane-dispatch` § 5
- reopen a clean lane for one round only: name the delta, «one round, then merge or stop to me» → [watching.md](watching.md)

## when to go to clio (tilde)

- on trouble, members come to clio first: a stuck member, a red gate, a decision only dima can make, a hand-on-keyboard ask; tilde says so in one line
- when tilde is stopped or stuck, clio takes the lane over from files alone: `x lane takeover <lane> --to clio`, the lane file `~/.local/state/x/lanes/<feature>/lane.md` holds crew, round, open asks and held pings → tilde's passport `_tilde/AGENTS.md`
- tilde never edits ticket bodies or signs a chunk; those stay clio's
- tilde's asks go to dima's one orbit board, clio gets one line per ask

## watch mode, then hand over

- tilde writes a «would park / summon / kill / merge X because…» line for every move into `~/.local/state/x/tilde/would.jsonl`; clio still acts
- clio acts at pauses in dima's grills only; a merge waits for one
- a kind of move hands over after at least 20 agreements and zero disagreements on a kill or a merge; `x fleet stats` counts them per kind
- a kind too rare to reach 20 in 14 days hands over on dima's word, after a count of the mode days
- until a kind is handed over, tilde's act on it is a log line, never the act
- tilde keeps these lean: members never relay status to it, and each tilde rule names the mistake it prevents
