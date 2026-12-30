# load balancing — the 5h window paces the lanes

**belongs here:** the usage windows and how they pace the lanes. **not here →** the steps when over pace: `clio:shift` § the 5h ladder.

dima, 2026-10-08 (boot line): «for the 5h window — keep an eye on it and pace it so it doesn't overfill. keep it as a perm habit … attention and wellbeing first, output volume after.»
- **the $100 plan's load: me plus one side or quick lane** (dima, 2026-12-08: «i think then the good pace for 100$ is you + 1 side/quick lane. if we have more - we will burn too fast»), two while the 2x usage lasts (dima, 2026-12-22, PK-349:W3239); on pace is ~20 % an hour
- **the door**: `~/.claude/shelf/fleet/cc-usage-window.json` (x-mod-stash writes it on every `session.measure`; herdr has no fallback). pace = (now − (reset − 5h)) ÷ 5h; ahead = used − pace.
- **api credit, on or off, is the digest's «api credit:» line** (`script/credit-run.sh status | off <day> | on`, flipped the turn dima names it or a run says the limit is hit); on → every read-only job goes there first, wishkeeper, reviews and repo research too, the rules in `x:crew-subagent`; off → never offered (dima, 2026-12-19: «always know about API credits presence»)
- **read before every lane start or summon, at every member's done, and at every siesta** — one `jq`; the number itself is never printed to dima (dima, 2026-10-10: «remove the habit of printing this to me via replies, but keep checking my usage»).
- **ahead of pace → `clio:shift` § the 5h ladder runs**, in every mode until he says 🎑 all-in (dima, 2026-10-21: «the parallel lane and our main lane burn the 5-hour window faster than it recovers, so we go over the pace often. I keep an eye on it myself, but you should also keep an eye on it and handle it gracefully»; 2026-11-03: everyone parks at a pit stop, no chunk finishes first)
- **🎑 all-in**, his word that day (dima, 2026-12-21): the last window burns whole, no pace stop, the mod's park lines unheeded, he ends the day; earlier ones stay mindful («if we spend 100 % in 1 hour, then it will be 4 hours of inactivity, which is not good»)
- **a cold thread (an hour with no turn or ping) is never woken unasked** (dima, 2026-12-23: «You are not allowed to do cold wakes»): his pick first, a fresh start from its handoff or the wake; he is away → the fresh start
- the plan spreads over the window left at boot
- **«what could we spend spare quota on?»** (dima, 2026-10-20) → the spare-quota items under FRM-184's «from the pocket», the skill eval first
- **the weekly window is dima's to watch, no ping**; lanes stop by `dima-fleet-priority` § the week. spent whole only on his word: the lane's handoff at 97, fresh after each piece; from 99 only minutes-long ones, then the halt (PK-509:W84)
