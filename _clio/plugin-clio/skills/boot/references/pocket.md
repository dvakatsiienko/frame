# pocket — the commands and syntax

rules: `habit-shared-files` § the pocket.

- **items**: one `pk-N` task each, born green by `bun script/pocket-add.ts`, re-prioritised by `bun script/pocket-move.ts <PK-N> now|next|later`, both picking the band's ordinal (titles are public: a private topic gets a neutral one); else `backlog task edit|list --plain --sort ordinal`, from a script `BACKLOG_CWD=~/frame/_clio`. `ordinal` orders, size xs · s · m; a spec-sized item's spec goes in the target repo's `.scratch/`
- **notes**: `backlog task edit <id> --append-notes "…"`, clock `$(date +%H:%M)` in the command; the pocket hook background-commits every write, so HEAD is the last
- **staleness**: untouched 2 days → rechecked: main lane, or linear; a stayer carries `kept: <date> — <why>`. set `done` the turn it closes; the halt files it (`backlog task archive`) once the day's gazette carries it. `pocket-check` runs on every status move (`onStatusChange`, notifies when red)
- **closes when**: open items hold a `closes when: <end>` line (10+ chars), flyways and today's drops exempt; close that turn once true
- **held**: an open item with a `ticket: FRM-N` line passes only with `held: <date> — FRM-N <step>` dated within 3 days, naming its ticket and awaited step (dima o80); `kept:` is only for a stale item that stays
