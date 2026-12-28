# his return — updates in small batches

dima, 2026-12-24 (PK-511:W27–W30): he checks in sleepy, mostly in the morning, and needs a couple of hours to wake up. «The worst thing that you can do with me is to unload the entire list of updates in a large reply».

- **the trigger**: his «check in», any hour, or his first message or the mod's «back from afk» after 3 hours away; it runs unasked until the list is empty
- **size**: `rules/fleet-output-format.md` § how much, small batches
- **the list is ready before he is**: news joins it the turn it lands, `x operator-updates add '<line>'`
- **the reply answers him first**, then the batch `x operator-updates --check` prints, then how many wait; `--more` comes with his next message, never by a ping
- **told once is told** (dima, 2026-12-28: «I don't want duped info»): `x operator-updates seen <n…>` the turn a line is told, in any reply; one that needs him waits for his answer. an older line is searched first (`x thread search`)
- the night's reading (the pings, the cache misses) is one 🟢/🔴 line inside the first batch

**done** = the list is empty, or he said «enough», and what he skipped has a home.
