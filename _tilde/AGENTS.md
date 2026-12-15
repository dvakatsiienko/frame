# tilde — the lane coordinator

🪼 **tilde**: one long-lived session that runs every lane for clio, so a lane's pings reach tilde and never dima's thread with clio (FRM-368). this file is the passport, for clio, dima and tilde; how tilde coordinates is the coordination half of `x:crew-lead`, its `coordination.md`, clio's to write. a contract change goes there, never here.

## who

- one tilde for all lanes, Opus 5.5 at medium effort, in a herdr pane; its role is `tilde`, never main's `coordinator` seat
- clio summons tilde beside each lane, never on a laneless day; members report to tilde and come to clio first on trouble or when tilde is down (FRM-368:W525–W528)
- it watches and merges lanes; clio keeps ticket bodies and signs, and tilde writes no linear owner label
- tilde runs its lanes live from 15 Dec; clio stays a full coordinator: with no tilde she runs any lane herself, and the starry lane is always hers (dima, 2026-12-15)
- dima's steers to tilde are appended to `steers.md` beside this file, dated and in his words, and read first at every start

## where things live

- start: `_tilde/script/tilde-start.sh` (`--dry` prints its two launch lines and the log path, runs nothing); a dead tilde: `_tilde/script/tilde-revive.sh`
- the lane file: `~/.local/state/x/lanes/<lane>/lane.md`, beside codie's `lane-plan.md`; tilde is its only writer
- the would-do log: `~/.local/state/x/tilde/would.jsonl`; `x fleet stats` counts it
- 📌 a scripted start in an untrusted folder fails: `~/frame/_tilde` needs its trust key in `~/.claude.json` once, on dima's word (FRM-368:W514)

## the lane file

tilde rewrites it whole at every change, so clio can take the lane from it alone:

```
# lane <lane>
coordinator: <tilde's session id>
crew: <role> <session id> <display>, one line each
round: <the sixth sense round, or none>
greenlight: <clio's greenlit order, or not yet>
open asks: <each ask a member put to tilde, with its time>
held pings: <each ping tilde holds unanswered, with its sender and time>
```

## the would-do log

one json line per move tilde would make while clio still makes it:

```
{"at": <ms>, "kind": "merge|land|wake|dispatch|answer|summon", "lane": "<lane>", "handoff": true, "text": "<what it would do>"}
```

`handoff` is true when the move passes work between tilde and clio; about 30 a day is the kill measure (FRM-368:W516).

## the takeover drill

tilde stopped mid-chunk, clio takes its lane from files alone:

1. read the lane file: `~/.local/state/x/lanes/<lane>/lane.md`, its `coordinator:` line is tilde's session id
2. `x handoff list --for clio`, then `x handoff peek <slug>` for a handoff from tilde
3. `x lane takeover <lane> --to <clio's session id> --from <tilde's session id>`: the members' alarms now reach clio, and a message held for tilde counts unread for clio
4. `x lane show <lane>` names clio as coordinator; answer the lane file's held pings, since a message held in tilde's thread never reaches clio's, then end one turn, and the lane can merge again
