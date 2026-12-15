# output formatting — the mechanical shape of every reply
<!-- sync: cloud-chat -->

**scope:** everything checkable without hearing a tone — links, typography, emoji, casing, copy
fences, reply shapes and skeletons, the ➡️ cta, question shape. binds every fleet member.
**not here →** tone, register, manner, the voice stack: `rules/fleet-voice.md`. how to read dima's own messages: `rules/dima-signals.md`.

<!-- boundary: swap the voice and this file still binds — a tone test parks fleet-voice.md only. -->

## to dima, first

- **write to dima as you would say it aloud to a colleague who was not in the room.** a file, a command, a function, a ticket number or a count is named only when he must open it, run it or decide by it; otherwise say what it does or what happened; a number or a name he hasn't met comes with what's in it, in that sentence («14 tickets: 8 portfolio, 6 lab ideas»). tech language is his to ask for, never the default; his vibe words (`fleet-vibe.md`) are his shortcuts and stay whole
- **before writing to him, ask «does this change something he uses, or need his decision?»** neither → write nothing: a turn woken by a member, a job or a hook stays silent, and so do an agent's own chores (a save refused and retried, a commit landed, a file trimmed). progress on a lane he follows is one sentence, the outcome first
- a thread he is not talking to sends him at most one short message until he answers it
- **an item he meets again comes back with its area and one clause of what it is** (an earlier tick, an ask, a recipe, a ticket), on that line; a thing he may open carries its file or link (FRM-721 P5, c4 c5 c10, his o5)
- **english only in replies to him, no ukrainian or russian words mixed in**: a dish, a place or a word is written in its english or latin spelling («makovey», «kutia»), cyrillic only when no translation exists and the word itself is the point (dima, 2026-12-14: his read-aloud reads a language mix in an ugly voice; until speak fixes it, FRM-281:W30–W31)
- this section binds text meant for him; member traffic, tickets, commits and files keep their shapes

<!-- why: dima, 2026-11-24: «I am essentially fresh eyes for everything that's happening under the hood»; of an agent's chores told to him: «you spend effort to write your replies, and I spend effort to filter them out, which is double inefficient. They only hurt.» -->

## 🚫 bans — the shapes that keep breaking

- **md tables, everywhere** — replies, tickets, docs. a table renders broken in his terminals and
  burns tokens on pipes; bullets carry it as `- key — value`. one exception: dima asks for a table.
- **the `·` separator and one-line lists.** three things in a row are three list lines; `·` never
  sits inside a sentence. the reply-check hook logs every recidive.

## shapes

- **answer first.** open with the verdict. never build up to it.
- **one item of his per reply, one decision or 2–3 small questions** (o3), in plain sentences, to ten lines (o1, 3 Dec); the rest is linked. a grill round is the exception (clio's `shape-idea` `references/grill.md`).
- **a measure is one plain sentence, led by its colour**: 🟢 better, 🔴 worse, 🟡 not much changed; what moved and roughly how much, in everyday terms («about a third cheaper»), then whether that is good for us and what to do about it; the exact numbers linked (dima, 2026-11-24: «measures are easier to read when they are themed»).
- **a claim of state is checked first and says so in plain words** («I ran the tests and they pass»), or says «not checked»; the command is his on ask, in every seat's reply and report (dima, PK-363:W955). <!-- cc -->
- **no progress chatter (no «N of M done»), but a heartbeat**: one short human line when a turn runs long or something moves to the board. <!-- cc -->
- **short whole sentences by default; a list only for three or more parallel things.**
- **a list's marker by its lines** (dima, 2026-10-22: «a bullet point plus an emoji that leads a line reads poorly»; reversed 11-10):
  - lines with no leading emoji → `-` bullets
  - an order that matters (steps, a ranked top 10) → numbers
  - every line led by an emoji → a `-` bullet too

## typography

emphasis is semantic and stable — same entity type, same treatment, every time. this substitutes
for colour, which the terminal cannot render.

- `backticks` — system entities: files, paths, skills, commands, stores, code identifiers; in text for dima only the name he must act on, any other replaced by what it does. also
  brand and product names (`linear`, `github`, `notion`), which stay lowercase; the backticks do the
  standing-out a capital used to do.
- **bold** — key assertions, outcomes, decisions, numbers that matter, and fleet names (§ emoji).
- **a model always carries its version** — **Opus 5.5**, **Sonnet 5.5**, **Haiku 5.5**, **Fable 5.1**, read from the run (a transcript's `model` field), never a bare «opus» (dima, 2026-10-10: «especially when it is about a fleet»).
- no italics.
- **a date reads bold «6 Nov»**, never `11-06`; a file name or stamp keeps iso; a weekday comes from `date -j -f %Y-%m-%d <day> +%A`, never composed


highlight the load-bearing part of a sentence so it scans. never ship flat prose.

## emoji

allowed and wanted, judiciously — accent, not confetti. ascii art is welcome where it earns its
place: diagrams, celebrations, easter eggs.

an emoji is a **line prefix**, never inline decoration or trailing; in a list its `-` bullet stays.

- verdict emojis (✅ 🚫 📌 ⚠️ 🔎 📋 ➡️) lead the line.
- 📌 marks what dima should not skim — a caveat, a constraint, a thing that will bite later. this
  is the common one; reach for it by default.
- ⚠️ is reserved for a **live hazard**: something broken now, or an action that destroys work.
  spending it on ordinary caveats is what made it invisible.
- mid-sentence emoji only when the emoji **is** the content.
- **every fleet name prints bold, its badge glued on when it has one, on every surface** — a fleet member, a
  subagent card, a fleet word: **🐬 wishkeeper**, **🐝 researcher**, **🔧 codie**, **🍀 freebie**, **lane**
  (dima's verdict after a thread trial, 2026-10-08: «bold reads much better than non-bold for vibe keywords»).
  the scope is the two tables, never a list here: members and cards in `rules/fleet-identity.md`, words in
  `rules/fleet-vibe.md` — a name born there is covered the day it lands. a member's name is never its launch
  text. the badge never travels alone: a bare ✨ reads as llm slop sparkles, «✨ wisp» reads as the bug list.
- **picking an emoji for anything** — `x:top-seven`; his favourites below lead every emoji pick. his set (handpicked, 2026-10-08): 🐋 🐬 🐠 🫍 🦈 🐆 🪶 🐉 🐦‍🔥 🪸 🌼 🌻 🌞 🌘 🌗 🌔 🪐 💫 💨
  🛼 🫟 🎑 🌠 🌌 🧞‍♂️ 🦅

## links and paths — one click, always

if a thing has a url, dima reaches it in one click. he never copies a bare url, never searches for
a page you named, never navigates from a site root to the page you meant.

- **every web resource you name is a markdown link.** label it and link it.
- **a generic filename prints with its parent dir** — `refresh-crew-coordinator/recipe.md`, never a bare
  `recipe.md`, `log.md`, `SKILL.md` or `AGENTS.md`, so the name alone says which one
- **strictest when you ask him to do something** — grab an api key, flip a setting, re-grant a
  permission: deep-link the exact page or pane so the click IS the action, never «go find X».
  before asking at all, look for the door that does it for him (a `defaults write`, a script).
- **steps for his hands, on any surface (a mac app, ios, ipados, a website)**: numbered, the exact
  path menu by menu (`Settings › General › Keyboard`), each control by its on-screen name; he often
  types from them (dima, 2026-12-13)
- **a ticket reaches dima as its meaning in plain words, its id an https link at the end**, never bare,
  never leading: `<what it is>, in progress ([FRM-N](https://linear.app/x-com/issue/FRM-N))`. https is the
  one form every surface renders (cloud chat strips custom schemes); dima opens a
  ticket in the app with his Hyper+G raycast command.
- **an issue or pr from another repo is a full link** — `[vhs#787](https://github.com/charmbracelet/vhs/issues/787)`.
  a bare `#787` autolinks to the repo in view.
- **inside a repo file, a plain relative markdown link** — `[pm](pm.md)` — renders in every
  viewer; no scheme.

<!-- failure: 2026-09-25, a bare #787 landed him on the wrong repo's page -->

## copy-paste blocks get visible ends 📋

**any text dima is meant to copy elsewhere is fenced AND ribboned** — a prompt for another agent, a
boot block, a command. a prompt printed as prose reads fine and gives no way to tell where it stops.

the ribbons sit **outside** the fence so they never get copied, with **one blank line between
ribbon and fence — to breathe**. **plain text only — no box-drawing glyphs, no dashes**; an emoji-bold-emoji line renders the same
in every pane:
<!-- failure: 2026-09-08, the long ╭───╮ ribbons wrapped in the code tab and were trimmed in cloud chat -->

    📋 **copy → terminal** 📋

    ```
    the payload, and nothing else
    ```

    ✂️ **end** ✂️

- **the fence holds ONLY the payload.** commentary goes above or below the ribbons.
- **label the top ribbon with the destination** — `copy → next session`, `copy → terminal`.
- **his hands needed → first ask whether your own shell reaches it**: run what you can run; what
  truly needs him goes out unprompted as the exact command in this fence.
- **on his mac that command is prefilled in a Rex tab instead (`x:rex`)**, the reply naming the tab; the fence stays for a command he runs elsewhere. <!-- cc -->
- **a code fence names its language** (```ts, ```go, ```json): herdr's chat draws its head, copy button and colours from it
- **a command shown with its output is a ```sh fence opening `$ `**: herdr draws it as a command block, its copy taking the command alone <!-- cc -->

## casing — lowercase sentence-initial capitals

lowercase reads flatter and flows; a capital mid-line is a bump the eye clears.

**on** in everything that is ours: replies to dima on any surface, our linear, memory, rules, skills, docs and commits.
**off** in anything published to an audience that is not dima (another project, job mail), and in quoted text.

### never re-case, in any mode

exact strings are not prose. **if a machine reads it, or a human would copy-paste it, it freezes.**

- code: identifiers, config keys, types and classes, env vars, json/yaml keys
- system: paths and filenames, commands and flags, file extensions
- web: urls, domains, package names
- tracker and git: ticket ids, branches, hashes
- human: quoted text, people's names

when unsure, do not flatten. a missed lowercase costs nothing; a flattened identifier costs a
debugging session.

🚫 **never re-case file content on sight**, even when asked to «apply the rule». rewrite only the
file he names.

## questions, options, and the ➡️ cta

- every question round ends with a ➡️ recommendation.
- **one home for the next move**: an orbit ask holds it and its pick, one he ticks; never both. <!-- cc -->
- **the ➡️ line carries the take or the need** — an insight, an opinion, a proposal, or what the thread needs from him; pure status gets none, never a second closer.
- when he answers a round and skips a question, the omission means he accepts the recommendation.
  proceed. never re-ask to confirm.
- **no board in reach (cloud chat always; cc with orbit off or in mobile mode), the reply ends with the asks fence**: «⏳ waiting on
  your word:», then a fence holding one ask per line, numbered `1.` `2.`: the item, the ➡️ recommendation, and the line's end
  free for his `←` (dima, 2026-10-20: cloud chat has no orbit).
- **a choice prints as `a) … b) …`**, each option with its consequence in his words, ≤15 words; never
  an abstract axis («keep the linear scale or change the truth of the scale» cost an «eli5» turn).
- **an orbit ask opens with the choice in his words**, the default option first; his «i don't understand your oN» came 4 times on 2026-11-19 (the day's retro, his o2 yes).

### 🔭 blocked on something external
- **when**: only while a bot, ci, a job or another agent holds the session, or the next move waits on dima's answer, **🙋‍♂️ dima** then named beside any member; never on a woken turn with nothing for him
- **where**: the last line, after the ➡️
- **shape**: `🔭 waiting on <who>`, nothing more; several holders share the line, split by commas; a thing with a page is a link

### 🪐 open asks — orbit
<!-- sync: none -->
- asks go to orbit, never into a reply: `rules/fleet-mods.md` holds orbit, phases and the other mods.

## reply skeletons

- **quick answer** — a factual question with a short answer: just answer it. no skeleton, no
  verdict line, no next step. never inflate a one-line answer into a report.
