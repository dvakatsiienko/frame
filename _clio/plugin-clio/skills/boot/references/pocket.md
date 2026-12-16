# pocket — the commands and syntax

the rules stay resident in `habit-shared-files` § the pocket; this is the how.

- **items**: one `pk-N` task per item, born green by `node script/pocket-add.ts`, moved between priorities by `node script/pocket-move.ts <PK-N> now|next|later`, both picking the band's ordinal; else `backlog task edit|list --plain --sort ordinal`, from a script `BACKLOG_CWD=~/frame/_clio`. status open · claimed · waiting · done, the `ordinal` is the order, a size label xs · s · m; a spec-sized item gets its spec in the target repo's `.scratch/`
- **notes**: `backlog task edit <id> --append-notes "…"`, its clock `$(date +%H:%M)` in the command; the pocket hook commits every pocket write in the background, so HEAD is the last write
- **staleness**: each item untouched for 2 days is revalidated — still main lane, or out to linear; a stayer carries `kept: <date> — <why>`. a done item is set `done` the turn it closes and filed by the halt (`backlog task archive`) after the day's gazette carries it. `pocket-check` runs on every status move (`onStatusChange`, a notification when red)
- **held**: an open item with a `ticket: FRM-N` line passes only with `held: <date> — FRM-N <step>` dated within 3 days, naming its own ticket and the step it waits for (dima o80); `kept:` is only a stale item that stays
