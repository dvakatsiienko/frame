# inbox prep — dima's inbox, groomed for the boot

boot step 3's file: a groomed, sorted copy of dima's `inbox.md`, written by starry (a chore by `SendMessage`) or by clio's hand, so the parse reads a clean board instead of a raw drop. his file stays untouched; the prep is its sibling. the fold rules are starry's (`x:crew-codie` `references/starry.md`, the groom); this file holds only what an inbox adds.

- read: `<_hq>/inbox.md`, re-read right before the write (icloud syncs whole files, last writer wins)
- read: the pocket, `BACKLOG_CWD=~/frame/_clio backlog task list --plain`, to name homes
- write: `<_hq>/inbox-groomed.md`, whole-file; nothing else in the vault, no commit (the vault is not a repo)
- `<_hq>` = `~/Library/Mobile Documents/iCloud~md~obsidian/Documents/Obsidian Dima's Vault/_hq`
- done: `node ~/frame/_clio/script/check-inbox-prep.ts` exits 0 (every content line of his sits verbatim in the prep)

## an item

one item = one bold title of his and every line under it until the next bold title or section header; the text
under 🛹 general steering is one item too. the italic or `>` hint line under each section header is his template,
not content: leave it out. each item becomes one block:

- `### <id> · <subject>` — id = kind letter + number: `S` steering, `A` first action, `Q` question, `B` wisp (bug),
  `W` wish, `I` idea, `X` bigger or mixed, `N` note to himself
- the groomed text, as bullets
- `❓ asks:` then one sub-bullet per question of his, numbered across the whole file (`1.` … `23.`), so clio
  answers by number; an item with none skips the label
- `🏠 home:` — a pocket item or file the text points at, named by its id and title: «the reminder he means is
  PK-90»; only an item whose body says the same thing (`backlog task view <id> --plain`), never a title that
  only shares a word — no such item, no home line
- `🔗 relates:` — another item sharing its subject: `W1 — both about subagent spawning`
- `> [!quote]- original` — his lines, verbatim, each prefixed `> `, the bold title included; this is what the check reads

## the fold, what an inbox adds

- a question stays a question, in the asks and in the bullets: a suggestive one lands as an ask, never as a decided bullet
- an ask is a question he wants answered; a rhetorical lead-in to his own reasons is a bullet, never an ask
- a point he makes twice lands once: in one item, one bullet; across items, one bullet and a `🔗 relates:` line in the other
- the kind follows the content, his section is a hint: a wish that is mostly questions stays a wish, its questions go to `❓ asks:`; a move out of his section is named in the notes
- add nothing: no answers, no advice, no facts of the groomer's; a word that cannot be read stays as written, marked `(?)`

## the file

```markdown
---
icon: 📥
prepped: YYYY-MM-DD HH:MM
---

# 📥 inbox, groomed

## 🧭 at a glance
- 🛹 <the steering in one line, his voice>
- <count> items, <count> asks
- 🔗 <a thread across items>: <ids>

## 🛹 steering
## ❓ questions
## 🌠 wishes
…one section per kind that has items, in the order of the ids above

## 📝 groom notes
- <a move out of his section and why, a word that could not be read, a judgment call>
```
