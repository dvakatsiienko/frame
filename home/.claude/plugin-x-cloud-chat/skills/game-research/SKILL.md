---
name: game-research
description: load BEFORE researching a game or games for info — «research», «what's the state of», «is there a patch», «60fps», «remaster», «which platform», «mods», «what should i play next», a trophy-guide site to vet. a game he just picked goes to game-seed, a finished one to game-finish.
---

# game-research — dig, verify, file it read-aloud

this skill is the order and his research rules; his taste stays in project memory (the leaves named below). the look and read-aloud shape of anything he reads: [../game-seed/references/dima-doc.md](../game-seed/references/dima-doc.md); trophy sources: `firelink` § 2.

## 1. before any search

- mac link first: the `mcp__remote-devices__plugin_desktop-commander_desktop-commander__start_process` tool; missing → `connect_device` and end the turn (`game-play-boot` § 1)
- `grep -ril "<game>" /mnt/project-files/games/` and the memory index; a fresh file answers, with its date
- owned, played, earned → `firelink` tracker only

## 2. depth

- one fact → `WebSearch` standard, one confirming page through the mac fetch
- anything bigger (a state, a «why», a «what is it», a comparison, several games) → load `x-cloud-chat:research` and run all its lanes: exa + parallel detached on the mac under `~/.local/share/research-lanes/games/<date>-<slug>/`, plus an opus subagent as the source lane on the primary pages; the brief carries his context (taste leaves, setup), the synthesis is mine
  - a game he might play: the lanes' and the subagent's brief asks by name for trophies the game gives no way to track (§ 3 🕵️)
  - the subagent reads through the mac fetch only: its prompt names the desktop commander tool, and `~/.local/share/web-bot-blocked-fetch/<game>/` exists before it starts (a missing folder fails every fetch)
- bot-blocked page (psnprofiles, wikis) → `pnpm -C ~/frame --silent web-bot-blocked:fetch "<url>" --out <file>` on the mac (`firelink` § 2)

## 3. judging what comes back

- label each claim official, insider or rumour; an «official» article with no studio post behind it is a rumour
- console mods and jailbreaks prove the hardware can; they are never his path
- trophies → `firelink` § 2 (psnprofiles first)
- 🏠 [dima 4 Oct 2026] every game named, not only in a «which platform» question: say which platform it was built for first and whether the other versions are ports, sourced or labelled an inference; one line, «🏠 native: ps4 → pc port», recorded in the game's `index.md`
  - his examples: `cities: skylines` and `rimworld` were built for pc, then ported to consoles, and play much better on pc; `dark souls` was built for consoles
  - his caveat: not absolute; some games built for one platform play equally well everywhere. a strong signal, not a verdict
  - worked example: `no man's sky` was built for ps4 first (ps4 9 Aug 2016, pc 12 Aug 2016, sony as promotion and publishing partner); the pc ui is console-style ([wikipedia](https://en.wikipedia.org/wiki/No_Man%27s_Sky))
- 🕵️ a game he might play: scan the whole trophy or achievement list for one the game gives no way to track (visit all, talk to all, collect all with no counter); signals are a guide saying «note down» or «keep track», and a rarity far below the story trophies. his rule and cloudpunk's Nivalis Tourist: `game-seed` § surprise trophies
<!--
why (native): a game built for one platform usually plays best there; often the deciding factor in his platform choice.
-->
- a «why hasn't X happened» answer ranks the reasons and marks each fact or inference
- a number he will repeat (sales, date, version) gets one confirming page, else 🔎

## 4. what-next variant

- both libraries through `firelink` first, then memory `games-taste-queue`: standing games, the genre-and-setting switch, the complex-game slot
- his list: obsidian `games/play next.md`, add or reorder only

## 4b. a psn purchase answer

his buying order (stated in the old project; the platform checklist itself lives in the project instructions), shape any «should i buy X» answer around it:
1. pick the remastered / updated version
2. look for bundles, dlc, season pass
3. prefer deluxe / gold editions
4. wishlist it
5. wait for a sale, then buy

## 5. output

- a file: `/mnt/project-files/games/_research/<topic>-<yyyy-mm-dd>.md`, or the game's folder for one game (an `index.md` at least)
  - read-aloud shape ([dima-doc.md § read-aloud](../game-seed/references/dima-doc.md)): verdict first, plain sentences, `## sources` at the end, a closing `<!-- claude notes -->` for what's unverified and what was left out
- each game touched: its `index.md` gets today's state and ▶ next
- a verdict or wish of his → the memory leaf that owns it, dated, his words
- the reply: verdict, three to five reasons, the file attached
- a game he might play: the file and the reply carry a «🕵️ track from day one» line, each untrackable trophy named with what to log, or «none found» said plainly; `game-seed` turns it into a checklist tab
- he picks the game, asks for his doc or says he starts it → load `x-cloud-chat:game-seed` next, in this thread; a research doc is never a seed done
