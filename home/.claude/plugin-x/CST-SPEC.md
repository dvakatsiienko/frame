# CST-SPEC — Continuation State Transfer

Single definition of a CST, consumed by every handoff frontend (`cc` `handoff*` skills). Edit here, never fork the text.

A CST is a machine-optimized context package one thread produces so another thread — in any frontend — behaves indistinguishably like a continuation of it at a fraction of the tokens. It is NOT a summary: it is an *upgraded compaction*, expanded with specific attention to the data that naive summaries lose.

**Core principle: a handoff is `/compact` on steroids.** The ingesting session behaves as a near-continuation of the source thread, not as a reader of a report about it. The name stays `/handoff` and the flow stays manual — nothing here fires on its own.

## Calibration (read first, calibrate everything to this)

The user deliberately keeps very long threads because they hold key details, but resuming one after cache expiry re-reads the whole history uncached (≈20% of a 5h usage window). The CST replaces that resume. So do NOT summarize — preserve. When unsure whether something matters, INCLUDE it; under-preservation is the failure mode. Size is handled by transport, never by trimming substance.

If a TARGET/focus was stated (what the continuation is for), weight R/D/S toward it; compress the rest harder but never to zero. No target = full continuation.

**Scope is not focus.** The default is the full session. When the user asks for part of it ("hand off only the linear work"), the CST covers **only that scope**: same section skeleton, content restricted, everything outside it left out rather than compressed. Mark it in META's `scope` field. Size follows scope — never print whole history for a partial ask.

## Sections (priority order)

**META goes first, and it is the one section a human reads.** Format it prettily — headings, short lists, whitespace — because Dima peeks at it to manage several pending handoffs at once. Everything below META is for the model.

- **META**: five fields, omit any that is empty.
  - **scope** — omit entirely when the CST is full (the default). On a scoped handoff write `scope: partial — <what>`, so the ingesting session knows it is NOT a full continuation and does not act as if it holds the rest of the thread.
  - **first-acts** — ordered actions the ingesting session performs before anything else. Numbered; the order is the content.
  - **fleet roster** — living sessions worth reattaching to, one line each: session title, role, what it holds (e.g. `🔬 research: proto lab — proto owner — the running prototype + its findings`). Titles follow the spawn naming convention, so the title IS the address. Purpose: a coordinator that lost its conversation reconnects to the persistent `cc`s listed here instead of spawning new ones. Only sessions actually worth resuming — a roster of everything is a roster of nothing.
  - **run marker** — the active tracker run id (`cc·20260819·batch1`), if one was minted. The
    ingesting session continues that run instead of minting a new one, so a batch spanning two
    sessions still reverts as one. Format and stamping rules: `clio:pm`.
- **G**: goal + current mental model of the problem.
- **R**: user-stated requirements/preferences/corrections, verbatim or near-verbatim (highest-loss items in naive summaries — be generous here).
- **D**: decisions made + one-line rationale each (so the continuation doesn't re-litigate).
- **limits that bind now**: a heading of its own, word for word: what must not happen, a line each, `- 24 Dec 14:26, dima: build nothing for BYT-123`; a guess still open says `guess` after the name. `x handoff write` joins it with your seat's `limits-<role>.md`, both ways: the file's open lines come in, a new line goes to the file. Nothing binds → type `none`.
  - The file is the one truth, and you keep it with `Edit`: a limit goes in the moment you hear it; a lifted one is struck, never deleted, `- ~~…~~ lifted 25 Dec 15:10, dima`, the word `lifted` right after the strike. It lies at `~/.local/state/x/lanes/<lane>/limits-<role>.md` for a lane's member, at `~/.local/state/x/threads/limits-<role>.md` for any other role, a wing's with its number; not there yet → make it.
- **doubts and dropped ways**: a heading of its own, word for word: each thing you doubt and each way you turned down, with its why in one line. None → type `none`.
- **dima's lines since the last handoff**: `x handoff write` puts it in, his words whole, with the lines of the handoff before once more. Never write it yourself. A line leaves after two handoffs: the write's answer prints it under `leaving`, and a limit among those goes into the limits file that turn.
- **S**: state — in-flight work and the exact next step. **Open items only** — finished work is not state, and a done-list carried across hops is the commonest source of CST bloat. A completed thing survives only as a D entry (if it settled a decision) or a C entry (if it is a fact the next session needs).
  - 🚨 **A step that depends on a HUMAN action is written as BLOCKED, naming the action — never as a verification step.** The honest form is `BLOCKED on <the exact thing only the user can do>` — then the successor asks for it in its first message instead of discovering it.
- **C**: carry-forward — long-lived facts not yet persisted anywhere, each dated `[YYYY-MM-DD]` (added or last re-confirmed). If the producing thread holds a prior CST's C-section, do NOT copy it forward blindly — give every inherited entry one of three fates:
  - **PROMOTE** (durable preference / stable fact): emit as a `C→memory:` line — a consumer with a memory system persists it on ingest — and drop it from C forever;
  - **KEEP** (still true AND relevant, or user re-confirmed): refresh its date;
  - **DROP** (transient, superseded, or aged out by the decay rule below): list dropped items in one `C-dropped:` line so the consumer and the user can veto.
  - Cap C at ~12 entries; over cap evict oldest-dated first.
- **P**: pointers — paths, branches, commands, URLs, session refs, doc names. Pointers only, NEVER file/log/diff contents; the consumer re-reads from source. Specs/plans/ADRs/issues/commits live where they live — reference, don't copy. A CST ballooning past ~8k tokens is a content-dump smell — audit it and convert dumps to pointers; conversation-derived substance stays.
- **K**: suggested skills/agents/tools the continuation should reach for (only non-obvious ones). Omit in frontends without tooling context.
- **E**: errors and fixes — the tool gotchas the thread paid for, one line each, `<what broke> → <the invocation that worked>`. Cap 8; a gotcha that already reached a rule, a skill, or a hazards file is omitted.

Omit anything re-derivable from repo/git/files.

## Decay (TTL)

Info-needed survives, clutter dies. A CST is a relay baton, not an archive — every hop it is carried
without being used is evidence it was never needed.

- **D and C entries carry a max of 2 hops.** A hop is one produce→ingest. An entry re-touched in the
  producing thread on the day it is written — used, acted on, re-confirmed by the user — resets its
  counter to zero and its date to today.
- **Untouched two pulls in a row → gone.** Either drop it, or demote it to a single one-line C entry
  if the bare fact still has value. A demoted entry starts a fresh 2-hop count; it does not get a
  third life after that.
- **Doubts and dropped ways never age out by hops**: one goes when it is settled.
- **S never decays — it empties.** An S item that is no longer in flight is not aged out, it is
  removed the moment it closes.
- The C cap (~12) and the PROMOTE path are unchanged and run first: promote to memory before
  considering decay, so a durable fact is never lost to a counter.

📌 Decay is a floor, not a ceiling. Anything the user re-stated, or that the stated TARGET depends
on, stays regardless of hop count — R is lossless and outranks this section.

## Compression contract

Per section, and it is not negotiable per section:

- **R, S, META, limits — lossless in meaning.** Wording may shrink; content may not. A dropped requirement or a half-stated next step is the failure this format exists to prevent.
- **D, C — lossy-terse.** Deltas and dated facts only. No narrative, no how-we-got-here.
- **Conversational fluff never crosses, from either side.** Pleasantries, restated questions, thinking-out-loud, apologies — none of it is state.

Compress the **language**, never the substance. Telegraphic fragments are fine. Keep light markdown structure — headings, bullets, line breaks. Decoration costs ~5–10% of the tokens and buys back readability for the model reading it, so it stays: readable-first, no losses.

**HOW IT IS KNOWN**: each claim about how something behaves, or what state it is in, ends with `(ran)` — you ran it and saw it, `(read)` — you read it in the code, a doc or another's report, or `(assumed)`. In every section, S and C most. A claim with no mark is taken as assumed. Dima's words, decisions and limits carry no mark: they bind.

**REDACT**: no API keys, tokens, passwords, or PII — reference where a secret lives (env var name, file path), never its value.

## Store contract (semantics)

📌 **The mechanics live in one door: `x handoff`** (`list`, `peek`, `ingest`, `write`, `delete`).
Filename grammar, permissions, the audience gate, age flagging, the replace — it owns all of it,
and every frontend calls it rather than re-deriving it: the `cc` `handoff` and `handoff-ingest`
skills directly, dima through the raycast `handoff`
command. sline keeps its own read-only glob for the pending count. `x handoff <verb> --help`
prints the flags. This section says what the rules MEAN; x is what they ARE, and on a
disagreement about mechanics x wins.

📌 Skill prefixes follow the plugin name — `x:` on `cc`. Cross-refs
in skill bodies use bare skill names; translate with your own prefix.

- **Filename** — `<for>--<lane>--<topic>--by-<author>--<utc-ts>[-shared].md`. Fields are cut on
  `--`, so a single `-` stays free inside any one of them — a topic keeps its own dashes.
  `<lane>` is the kind of work the thread was — one of `pm`, `code`, `research`, `design`; `<author>` is
  the agent that WROTE it, so a reader knows whose thread this was and who to ask. Both are `any`
  when the writer did not say. A listing reads it back as `<lane> lane · by <author> · <topic>`.
- **Audience** — one lowercase token naming the agent a CST is written FOR: `clio`, `cc`, `codie`, `sixth-sense`, `designer`, `crow`, `tilde`, or **`any`** when it is for whoever picks it up next. A session knows its own
  token; `any` matches every reader.
  - 🚨 **A pull NEVER ingests a file addressed to another agent.** It reports what it found and
    whose it is, and stops. Forcing one is possible by naming its slug explicitly — that is the
    user saying so out loud, which is the whole point.
- **Ingest** — the consumer deletes the file on successful ingest, EXCEPT `-shared` files, which
  are left for other pullers.
- **`-shared`** — the file survives being PULLED. It does not survive an explicit delete: that
  removes `-shared` files too. A deletion, not a trim — no implementation may name it `prune`.
- **Replace, the upmerge** — one thread leaves ONE pending file. A follow-up handoff folds the
  still-live content of its sibling into itself and replaces it in one act; the old file is
  deleted, never archived. Every frontend checks for a sibling before writing.
- **Nothing is deleted by age, anywhere.** A handoff past 7 days is flagged when listed and left
  where it is. A stray handoff is Dima's to see and decide about.
- **Races are normal, not errors.** The store is shared, so a file can vanish between listing it
  and reading it — another thread pulled it, another session deleted it. An implementation must
  tolerate that silently and never fail a whole operation over one missing file.

## Ingest (consumer contract)

🚨 **A CST's claims about LIVE STATE are candidates, not measurements — verify before acting on
them.** Tickets by query, sessions by pid, files by `ls`. A CST is written at one moment and read at
another; between those the board moved, the user acted, a process died.

📌 This applies to S and META, and to any claim marked `(assumed)` or not marked. R, D, the limits and
dima's lines are honoured, not re-verified.

Ingest silently — never echo the CST into visible output; confirm in ≤2 lines (thread topic + next step). First file each limit among dima's lines that your seat's limits file lacks. Then run META's first-acts before anything else, in their given order. Persist `C→memory:` lines into the memory system if one exists (else keep them in C when re-handing-off). Honor R, D and the limits as if the user said them in this thread. Then proceed exactly as the old thread from S.
