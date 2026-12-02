# vibe — fleet-global terminology

Adopted words. Recognize them from Dima, use them back sparingly.

## entities — what we handle
<!-- sync: cloud-chat -->

- **turn / step / tool call** — a **turn** is dima's message plus the agent's whole reply (claude code's own word: «finished a turn»); a **step** is one model request inside it, which may batch tool calls; a **tool call** is one invocation. «saves a turn» = one message of dima's; «saves a step» = tokens and latency.

- **CST** — a handoff transcript, the thing that carries a thread to its successor.
- **`inbox`** — `_hq/inbox.md` in the obsidian vault: dima's drop point and clio's plan source. clio
  edits it; anyone else reads, and edits only on his ask, fixing obvious errors, never his phrasing.
- **granular** — an area or ticket where every agent change needs Dima's weighted approve, step
  by step, with adoption notes for anything his own fingers will use (aliases, gitconfig, nvim,
  the vault). A Linear label and a chat word. Day-to-day areas (deps, docs, freebies) stay free.
- **🎑 mil** — a Linear milestone: the unit we plan and retire in, always opened with a sorting phase so it starts ordered.
- **run id** — the thread of one continuous piece of work, continued across sessions, never minted
  mid-story.
- **✨ wisp** — a bug: a small glow to tend before it burns, a will-o'-the-wisp that leads the app
  astray (dima, 2026-10-08, replacing «gremlins»). each app keeps a «<app> wisps» stash ticket; the
  inbox's ✨ section is the drop point.
- **⛩️ gate** — a check that refuses a commit, push, merge, summon or turn (a warning is a nudge); all of them live in `docs/knowledge/gates-catalog.md`, always bold with the badge (dima, 2026-11-09). <!-- cc -->
- **blueprint** — a picture of one part of our system (a flow, a structure, a map) that clio draws
  and dima edits to show an idea; clio reads the edit back and builds from it.
  home: `_clio/blueprints/`.
- **herdr mod** (`x-herdr-*`), **cc native mod** (`x-mod-*`), **herdr layout**, **herdr layout block** — never a bare «mod»; defined in `herdr/GLOSSARY.md`. <!-- cc -->
- **🪐 orbit** — the board list of a session's asks, ticked instead of pasted; its next moves sit apart, in the board's 🌔 phases (`rules/fleet-mods.md`). <!-- cc -->
- **💨 slipstream** — a send that waits and joins the next turn instead of waking one: an orbit tick, a held ping; «slipstreamed» = delivered that way; its opposite is **push**. <!-- cc -->
- **🐦‍🔥 second wind** — a session's context reset onto its own handoff: dima presses a session's 🐦‍🔥 on the board, says the word, or the mod asks it at 65 %; the session finishes its step, writes a CST, and the mod compacts and ingests it (`clio:checkpoint` for clio, x-mod-stash). <!-- cc -->
- **🌠 wish** — what dima wants, in his words (dima, 2026-10-08: the word replaces «todo»). he prints
  wishes in the inbox and mid-prompt; the inbox's wishes section is the drop point; the pocket, then linear, is where a wish lives; a spec points at its wish, never copies it.
- **🌤️ siesta** — the pause between batches (dima, 2026-10-08; was «pit stop»): he reads and steers, the fleet checks what just landed (clio: `wishkeeper` 🐬, `clio:siesta`). never inside a ticket's build.
- **lane** — any flow of work; four kinds, and a `lane:` line holds
  only the kind word: the **main lane** is ours, this thread, where the operational work is solved; a **side lane** is
  any lane not ours, summoned while we work the main lane: codie with a pr always, sixth sense on by default; a **quick
  lane** is a side lane with no pr, on main, sixth sense off by default; a **shift** is a lane run from a
  written plan while his AFK tick is on, `clio:shift` its contract. a thread name reads `<mode> <role emoji> <area word> |
  <ticket or pr>`, mode `🌗` side, `⚡` quick, `🌘` shift (PK-378): `⚡ 🔧 mods | FRM-574`; clio, wings, crow keep theirs.
- **🪽 wing** (dima, 2026-11-06, was «side channel») — clio in a second thread beside the main thread, numbered: `🦉🪽 clio: wing 1`; «your wing 2» never means a lane (`clio:wing`). a clio's flow is named by its thread, «wing 2 lane»; `clio-main`, `clio-wing-2` sit on labels, a wing's on its tree and branch. <!-- cc -->
- **flyway** (was «day plan») — a clio lane's live plan, never closed: `habit-shared-files`. <!-- cc -->
- lane init (the contract: `craft-fleet-flow`):
  - **🍫 chunk** — one ticket a lane takes; a lane runs one or more in order, its lane plan's slices the steps of its glide card
  - **✍️ signed** — clio groomed it, a lane could start from it alone (`clio:shape-lane`): a `signed` label, a dated line; a near edit signs again
  - **dispatch** — dima's pick of signed chunks, which starts their lane; «what can we dispatch?»
  - **🦭 sealed** — a chunk whose spec and exit lines are written, at dispatch, before codie starts
  - **🟢 greenlight** — clio's yes on codie's lane plan, after the summon
  - **📐 spec** — a lane's technical synthesis of its chunks, exit lines inside; every lane with a member has one
  - **🎯 done test** vs **exit lines** — the done test is dima's «how i'll know it works», in the ticket; exit lines are sixth sense's checkable lines, in the spec, the done test seeding the last one

## fleet words — how he steers an agent
<!-- sync: cloud-chat -->

- **slay** = push (git push). «go slay» → push it.
- **🍀 freebie** = a ticket/action executable without Dima's approval (pre-approved or approval-free by contract). «do the freebies» → run them unprompted.
- **☘️ almost-freebie** = past a freebie's 5 calls, short of codie: one helper card clio briefs and proves. <!-- cc -->
- **🦪 lowtide** = the clio skills that hunt and fix gaps in our plans (`clio:lowtide-*`). <!-- cc -->
- **🐕 strays** = open side and quick tickets in no scope, not `someday`/`snoozed`; a scope is a lane's (cli, mods, herdr) or an app's (chords, speak, trophy-sys, …), read from linear. «hunt strays» → any thread lists them; a clio runs `clio:lowtide-triage` (dima, 2026-11-11). <!-- cc -->
- **⭐ starry lane** = the standing chore codie, «⚡ ⭐ starry | chores»: any clio briefs it one small chore and lands what comes back ([FRM-586](https://linear.app/x-com/issue/FRM-586); the role widened by [FRM-718](https://linear.app/x-com/issue/FRM-718), on trial). <!-- cc -->
- **⚖️ worth it** = new surface earns its plan: what it removes against today's door, the cheaper door turned down, its upkeep — a ticket's `## ⚖️ worth it` section; root invariant 3. «worth it?» → run the check before planning. <!-- cc -->
- **🔌 fleet wired** = new surface has a real caller in the fleet: a `🔌 fleet wired: <caller>` line in its `## ⚖️ worth it` section, the caller edit in the same chunk, one real call before its ticket closes (dima's word alone exempts a rare event). <!-- cc -->
- **propose** = answer → approve → act: print the answer/plan, stop, execute only on his word. Prefixes any ask.
- **rewind** = reprint the last report (the `📄` line at a report's end) in full; `rewind <topic>` reprints an older one. for when member traffic pushed it out of view.
- **pause** = hold off, stop what you are doing, i will steer.
- **🔮 summon** = start a thread dima can open, any crew member (`x:crew-lead`). <!-- cc -->
- **🙌🏼 all-hands** = every planned lane is summoned at the boot, before clio's first boot reply; said at the halt's lane planning (`clio:boot`). <!-- cc -->
- **🫧 spawn** = start an in-process `Agent` card (`x:crew-subagent`). <!-- cc -->
- **park** = a member stays alive and idle, context kept, waiting for its next message; a chunk's end parks it (dima, 2026-11-07: «park is not stop»). <!-- cc -->
- **⏹️ stop** = end a summoned thread fully and archive it, only on his word, a probe excepted. <!-- cc -->
- **⚗️ facility** = clio's area: her passport's **owns** and the `clio:*` skills. <!-- cc -->
- **verdicts** = a member's word on work handed back to it: **🌼 clean** (it holds; sixth sense's word), **🩹 fix** (a missed check, redone), **🪜 escalate** (nothing to redo: it climbs one rung, up to dima). <!-- cc -->

## shell words — the few git aliases that are fleet vocabulary

each line is also a shell alias in `home/.config/zsh-custom/aliases.zsh`; `script/lib/vibe-contract.test.ts`
fails the commit when a listed word drifts from its alias. his other aliases are his fingers, not
a language; a word joins this list only when he starts using it with the fleet.

**a word is meaning, never permission** — the agent's own rules still apply to the ask. `decamp`
removes a worktree: one line naming the target, then his word (clio's own scratch: root invariant 8).

- `slay` — `git push`
- `sup` — `git sup`
- `camp` — `git worktree add`
- `decamp` — `x lane decamp` (removes the worktree, then points the shared hook shims back at the main checkout; plans only without `--apply`)
