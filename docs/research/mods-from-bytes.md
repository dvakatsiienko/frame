---
dies-when: the home folder's plan (FRM-769) has taken or refused the move of the mods into bytes
---

# can our mods live in bytes?

Ticket: FRM-761

- **a Claude Code mod: yes, tried.** a copy of the key-masking mod runs from bytes as it is: it loaded, masked a made-up key, reloaded on a save and passed its 58 tests, no line of its code changed.
- **a herdr mod: yes, tried.** a copy of the terminal header was landed from bytes by our own tool, passed herdr's check and drew itself in a probe window.
- **what the move costs: about four days, a guess.** tried is only that the two small copies needed no change. the guess is the big two and the tools around them: about 40 files of our cli, commit checks and tests name the folder.
- **my pick: the herdr mods first, the Claude Code mods second, each as its own lane.** the herdr ones are copied to their live place anyway, so a move changes one path; the others run straight from the folder.
- **to settle before: a push to the main branch of bytes redeploys the apps**, and mod changes land many times a day.

## what was tried, 28 and 29 Dec

each mod was a copy on a scratch branch of bytes, in a tree of its own; the live links and mods never moved, read before and after.

- **the Claude Code mod, `x-mod-redact`**
  - loads from bytes in a throwaway home: cc takes a list of folders, any path works
  - a made-up key printed by `echo`: the model saw the mask, the session's transcript holds the mask once and the key never
  - `claude plugin test` from that folder: 58 of 58; a save reloads it in 7 ms
  - what bytes said against it: one file's format, about six lint rules on the tests, `knip` finds `claude-code` unlisted and `register` unused, plain `tsc` wants one option. an exclude line each, or bytes' own config for the folder
- **the herdr mod, `x-herdr-terminal-header`**, with the four shared files it names
  - our lander reads another source folder by one env name, checks it with herdr and lands it: 6 files into a scratch home
  - drawn in a probe window on 29 Dec, the landed files bytes' own but for one import line, which the probe window swaps in every mod it opens: the shot is `~/.local/state/looks/FRM-761/1719-header-from-bytes.png`
  - its types are not checked in frame today, and are not here either

## what a move costs, in pieces

tried means the copy showed it; a guess is read from the code.

1. **the folders move and the live paths follow** — tried for one mod of each kind. the setting that lists the four cc mods, the lander's source folder. half a day
2. **the big two stay whole** — a guess. `x-mod-stash` (183 files, 66,000 lines) imports nothing from outside its folder; nine of its files name a path of frame (the emoji list, clio's folder, the model cards). `x-herdr-chat` (234 files, 49,000 lines) uses 52 shared files that move with it; two of its tests import from `x-mod-stash`, so the two families want the same repo
3. **what they store does not move** — a guess. the shelf, the plugin store and herdr's data live under the home folder, by paths that never name frame. the store is keyed by the mod's name and its way of loading, both unchanged
4. **the tools** — a guess, the biggest piece. nine `mods:*` commands, five commit checks, the turbo groups, the cpu limits, 20 files of the `x` cli and 16 of frame's script tests name the folder; `x mods edit` and the owed-tests check work inside frame's tree. two or three days
5. **the rules and skills** — a guess. pages that say `plugin-x/mods` or `herdr-app/mods`, the skills for coders and reviewers. half a day
6. **bytes' own side** — partly tried. excludes for lint, format and `knip`; a rule that a commit of mods alone deploys no app. half a day

what gets worse: a rule in the skills and the mod that enforces it are one commit today, and would be two, in two repos.
