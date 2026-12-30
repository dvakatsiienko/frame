---
fed-by: recipe refresh-crew-classifier
when:
  - { kind: skill, value: typesafe:typesafe-ai }
  - { kind: command, value: bun run jev: }
  - { kind: import, value: ./lib/jev.ts }
---

# jev — the fleet's classifier, and how it stays sharp

## core

`jev` (typesafe.ai) answers typed questions about a `state`: no tools, no memory, no generation.
we pull, it judges, we write back. no flow is vetting now: the inbox and flawlog lanes retired 2026-10-19 (dima: inbox prep needs intelligence, helga does it; the flawlog lanes missed 23 of 32).

- the skill router was deleted on 21 Dec 2026 (dima: no time for jev, it won't revive soon); its numbers live in FRM-681 and FRM-305

**the rules that came out of the first day**
- the criteria ARE the prompt. jev knows no fleet word we do not define; `null` criteria gave
  73 % ticket, defined ones 89 % flowlog (now `pocket`) on the same line. a skill's description is its routability.
- every rubric lives in `script/lib/jev-questions.ts`, model pinned to `jev-1.13.0`. sharpening
  is a commit with a diff, never an inline edit in a caller.
- low confidence is the feature: a three-way split (hkeys, conf 25) is the item to hand dima, not
  to decide. the 0.30–0.70 band on `needsVerdict` is what goes to dima as an ask.
- prove a wording with `RUNS=3`: ±3 points across repeats is the measured wobble; a threshold
  tuned on one run is a guess.

keys and the call path: `x-fleet` service account → vault `dev` → `script/op-run.sh`, no touch id.

💸 **jev runs on the free tier only** (dima, 2026-10-05: «i use jev only via the free tier»). the router v2 replays spent $4.43 / 106M input tokens / ~19.5k requests in one day (read off codie's raws; the console showed less, its stats lag) and took the balance to −$0.25 (402 on every call). the free allowance is a **$5 monthly credit** (billing page: granted Sep 18, expires Oct 18 — so the cycle likely turns on the 18th, an inference until the next grant shows); refilled 2026-10-19 (the health probe answered). a replay or bulk run states its cost (requests, tokens, $) before it starts and fits the month's free allowance; a codie brief that may run jev says so. graceful today: jev compaction falls back to the built-in summary.

## the rest — read when changing a jev flow

**the docs' shape for a jev flow** (read 2026-09-28, docs.typesafe.ai + the day's research):
- one condition per noul, combined in code
- a jev criterion wants capability + boundaries (what it is NOT for)
- the docs suggest 50–100 labelled prompts before trusting a threshold

**the vet — a flow earns trust** (dima's model, 2026-09-20)
- every flow sits in `script/jev/vet.json`: `vetting` until 14 clean days, then `green`; a miss
  restarts the window from that day, and a green flow that misses drops back. verdicts are
  `bun run jev:vet ok|miss <flow> [lane=<x>] [spot] <note>` (a lane tag credits that lane's precision; `spot` stamps a weekly spot-check on a green flow, the boot says when one is due), logged per flow in `script/jev/<flow>.log`; the boot
  digest prints every streak.
- **dima's policy (2026-09-20): a vetting flow is observed, never trusted — every answer gets my
  read. a green flow is trusted: acted on without a second read, and I stop observing it; the
  fixture suite (`pnpm jev:test`) and a weekly spot-check are what keep it honest.** (the suite
  runs as `bun jev:test` now.) a miss is never just recorded — the criterion is reworded in the same halt. 🚨 **a miss is sharpened in the halt that finds it, never deferred** (dima, 2026-09-24): a halt report that says «reword tomorrow» is the miss repeated.

**the sharpening loop, run at every halt:** any change → `RUNS=3` on the live input, then commit with the numbers in the body.

**verify — what a jev change's sixth sense runs (the 10-05 retros)**
- unit test + `x verify red` + one live `judge()` for every ⚠ line; an exit line names the hook timeout the flow must fit
- a multi-stage flow ships its per-stage reason (`stage` field) in the first build
- jev down or out of credit: verify from saved raws — copy the raws, put a stub `claude` first on PATH, unset the jev key
- «0 requests» is proven by a fetch-stub preload (`NODE_OPTIONS=--import`, every request logged to a file), across scripts and vitest workers
- a model baseline through `claude -p` runs lean: `--settings '{"disableAllHooks":true,"alwaysThinkingEnabled":false,"claudeMdExcludes":["**/*"]}'` (~17k tokens and 8 s → clean context and 2 s)
- a replay on mostly synthetic fixtures prints its real-only slice first
