---
name: notes
description: Load BEFORE any read or edit of an obsidian vault note or a notion page — «inbox», «the obsidian vault», «obsidian», «notion», «all notes», «edit the note», «append to inbox», «rename the note», «update the notion page», a vault path, a notion url. Not for a 1password vault or item.
---

# notes — the channel per op, measured

one suite, six lanes, 2026-09-10 (`docs/test-drive/notes-stack/results-2026-09-10.md`). the
pick per op is the cheapest lane that does not break the vault; nothing here is a preference.

## obsidian

the vault's hazards first:
- the vault is **not under git** — no undo, no history; a bad overwrite is gone
- **his inbox is `_hq/inbox.md`**: dima drops wishes, bugs, questions and ideas there, mostly from the phone, and clio empties it at her boot, each drop into its own home. any thread may add a report there on his ask, under the section it fits (`## ✨ wisps`, `## 💭 notes`): its first words say who and when, `**🔥 firelink**, **28 Dec**: …`, the thread's own name, no «from» (dima, 2026-12-28)
- **writes only when dima asks**, except clio's inbox reset and pocket mirror (`habit-shared-files`); reads anytime
- 🚫 **icloud sync is whole-file, last-writer-wins, no conflict copy**: never edit before the synced
  version has arrived (sync lags minutes after obsidian opens; a relaunch often forces the pull), keep
  obsidian closed on the ipad during a session, and re-read right before every write
- a lost edit → `bun run --cwd ~/frame notes-obsidian-recover '<text>' --note <vault path>`: every desktop snapshot holding the text, and the lines today's file lacks. it reads the file-recovery store (IndexedDB, snappy `.ldb`, UTF-16), which `strings` and `rg` miss; the tablet keeps its own store, opened in its File recovery settings

- **read · append · property edit → raw files.** `cat`, `>>`, a frontmatter edit in place. 2–5 ms
  per note, payload only, nothing to time out. the vault lives at
  `~/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian Dima's Vault/`.
- **rename · move → the `obsidian` cli, only.** `obsidian vault="Obsidian Dima's Vault" rename
  path="<dir>/<note>.md" name="<new name>"` rewrites every wikilink through the running app
  (231/231 in 0.4 s); a plain `mv` breaks every one. needs the app open.
- **link graph → the cli**: `backlinks` · `unresolved` · `orphans` · `deadends` · `search
  query="…" format=json` (off obsidian's index, 24 ms, half the bytes of a grep).
- 🚨 **drive the cli with `timeout 15 … </dev/null`, and judge a rename by the file landing**
  (`until [ -f "<new path>" ]`), never by the process returning — it hung on a read and on a rename
  that had already finished. an open stdin in a script makes it eat the loop.
- **a note's icon is its `icon:` frontmatter** (iconize reads it) — live-safe, obsidian may stay open.
- 🚫 **a plugin's `data.json` is written only with obsidian closed** (`pgrep -x Obsidian` first) — the plugin holds it in memory and saves over an outside edit. folder icons live only there (iconize), so they wait for dima to quit the app.
- a vault folder's `AGENTS.md` loads through our hook (`memory-load-agents-md.py`) on the first read under that folder, in a cc session; cc itself never loads it. a folder's rules for agents live there (`cooking/`, `gear/`).
- a note edit stays compact: what he asked for, in the note's own shape, no reference lists he won't use.
- `property:set` reformats the whole frontmatter (inline lists → yaml lists). fine, diff-noisy.
- 🚫 the `Local REST API` plugin / any obsidian mcp: 5× the cli, no rename endpoint. not installed.

## notion — dima moved out of it (2026-12-13), the door stays until he drops it

- **a page → `ntn`**, always as `~/frame/script/op-run.sh ntn …` (token `op://dev/notion-api-golden/credential`; a bare `ntn` exits 4), every call `</dev/null`: `ntn api` waits forever on an open stdin. `ntn pages get <id>` returns markdown
- the integration reaches a page only under a root it was granted, never by link; `WebFetch` on a notion url returns the app shell
- 🚫 the notion connector (hosted mcp): 23 s and 5 calls for one paragraph, `ntn` 0.7 s
