---
name: handoff
argument-hint: "[focus on] | spawn [focus on] | <session-id|name> [focus on] | list | peek <slug> | delete"
description: Load on /handoff with any argument shape — focus, spawn, «session-id or name» push, list, peek «slug», delete.
---

# Handoff (sender)

**lane** — `cc`: `x handoff`, below.

Produce a CST per [CST-SPEC.md](../../CST-SPEC.md) — read it first; it defines sections,
calibration, and the store's semantics. This skill adds the Claude Code sender mechanics.
Counterpart: `handoff-ingest`.

## The store door — `x handoff`

`list`, `peek`, `write`, `delete`; `x handoff <verb> --help` prints the flags, the one place they
live. `write` takes the CST on stdin — heredoc it. x owns the filename, the permissions and the
timestamp; never build a path by hand. Each verb answers in one json envelope: the written path
is `data.path`, a refusal is `error` plus the `next` command.

`<audience>` = who the CST is FOR: nobody in particular → `any`; a specific agent → its thread's token:
`clio`, `codie`, `sixth-sense`, `designer`, `crow`, `tilde`, and `cc` only for a plain session with no thread.
a member handing off to its own successor names its own thread (codie's CST is `codie`). `--shared` when
several threads will pull it.

`--author` = who is WRITING it — this session's own token, always passed. `--lane` = the kind of
work this thread was, one of `pm`, `code`, `research`, `design`. Both default to `any`,
and a pending list that says `any lane · by any` is a writer that skipped them.

## Before writing any CST

- **Run the sibling check first.** `list --for <this session's
  audience>`. A pending handoff of THIS thread → fold its live content into the new CST and pass
  `--replaces <its slug>`, which deletes it as the new one lands. One thread leaves ONE file.
- **Build META's fleet roster** from `ListAgents` (fresh — refs rotate): only sessions worth
  reattaching to, naming what each holds.

- **Open your seat's limits file (a limit goes in the turn it is said) and the talk since the last handoff**: the two sections a write is
  refused without, and the marks on claims, are the spec's (§ Sections, § Compression contract).
  Mark each claim by what this transcript shows, never by how sure you are.

Mode by argument:

- first token looks like a session id (8-char/UUID/pid) or name → **Trigger D**; rest = FOCUS
- `spawn` → **Trigger C**; rest = FOCUS
- `list` → **F** · `peek <slug>` → **G**
- `delete` / `clear` / `prune` (canonical: `delete`) → **E**, never a FOCUS
- anything else, or empty → **Trigger B**; the argument is a FOCUS

**Trigger C or D** (`spawn`, a session id or a name) → before you compose the CST, read [references/push-and-spawn.md](references/push-and-spawn.md): both triggers and the delivery failure rule.

A FOCUS weights the CST per the spec's TARGET rule but still carries the whole thread. Dima
asking for *only* a part = a SCOPED handoff — restrict content, set META's `scope` per spec.

## When to offer one, unasked

- resuming a long thread re-reads its history uncached — up to ~20% of a 5h window
- suggest a handoff at **any size before going idle over an hour**: the cache expires

## Trigger B — `/handoff [focus]` (pre-emptive)

Sibling check, compose, then write:

```bash
x handoff write --audience <a> --slug <topic> --lane <l> --author <this session's token> --json <<'CST'
<the composed CST>
CST
```

`--slug` names the work handed off now, `<lane>-<ticket or chunk>`, never a copy of the previous handoff's stem: a stem that outlives its scope reads stale to dima.

Add `--replaces <slug>` when the sibling check found this thread's own pending file. Tell the
user in one line: file written; the `handoff-ingest` skill ingests it
and deletes on ingest (`-shared`: kept).
A refused write kept your text: add the lines it names in that file, then run its `next`.

**No pickup block, no accompanying prompt.** Dima picks CSTs up from the raycast handoffs
command, which pastes the ingest line itself (2026-09-25: «handoff must now be fully
self-contained»). So the CST carries everything the next thread needs — run id, first moves,
pending decisions — in META; a reply names the slug once and nothing else.

## Trigger E — `/handoff delete`

1. `list --for <this session's audience>` first (filename + age). Empty → "store already empty", done.
2. `delete <slug>` for each file that list showed — never `delete --all`, which also takes other agents' files and `-shared` ones.
3. One line: `deleted N handoff(s): <slugs>`.

No confirmation.

## Trigger F — `/handoff list`

Read-only: `list --for <this session's audience>`. Report x's rows as
they come, plus the ones it separates out as another agent's. An old row is no cue to delete.

## Trigger G — `/handoff peek <slug>`

Read-only: `peek <slug>`. It prints only the META block, and refuses on an ambiguous slug rather
than guessing — pass its candidate list to Dima and ask.

## Completion criterion

A producing trigger (B, C, D): CST exists per spec AND the store holds exactly ONE pending file
for this thread — verified by a second `list` — and the user got the one-line report. F, G: done
at the report; E: at the counted deletion line.
