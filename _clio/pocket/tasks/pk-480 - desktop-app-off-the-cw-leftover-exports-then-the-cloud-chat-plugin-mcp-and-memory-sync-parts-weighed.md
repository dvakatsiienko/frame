---
id: PK-480
title: >-
  desktop app off: the cw leftover exports, then the cloud chat plugin, mcp and
  memory-sync parts weighed
status: done
assignee: []
created_date: '2026-12-08T18:05:09Z'
updated_date: '2026-12-14T18:00:32Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 24000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
20:05 — his 20:04 drop, groomed:
PK-480:W1 (2026-12-08 20:04, dima): after firelink is proven, only a few remaining exports parked in projects/cw need care; we peek at them some day and solve them.
PK-480:W2 (2026-12-08 20:04, dima): when all is migrated, I'll move off the Claude desktop app for chatting nearly completely: kept only for quick one-offs and for cc threads in its Code tab, still useful sometimes through RC mode; I no longer summon native Code-tab threads there.
PK-480:W3 (2026-12-08 20:04, dima): a lot of maintenance burden falls off with it: the memory syncing flows and splits, maybe some memory lines; the cloud chat plugin and its mcp also come under question.
PK-480:W4 (2026-12-08 20:04, dima): lookout and firelink: I like them private but don't like a zoo of private repos. ❓ do you remember my «home folder» ask? that approach could solve the zoo by colocating stuff like firelink and lookout in a home folder (we could start from these two). how do you think?

20:27 — PK-480:W5 (2026-12-08 20:15, dima): the home folder is https://www.aihero.dev/the-home-repo-pattern in short; I drop more info when we get to build one (soon, I've wanted it for a while).

20:38 — firelink dedupe: asked of the «🎮 firelink» thread 8 Dec 20:38 on the free credit (dima: «if deduped successfully, leave a note in your pocket so you won't dedupe again»); its [done] lands after this clio stopped: at the boot, read it in that thread; done → this line says «firelink deduped 8 Dec, never again», and the 15 Dec reminder drops its dedupe part

20:56 — firelink deduped 8 Dec, never again: f637b86 (14 history files, ~140 duplicate lines, cloud-era lines, 45 «?» + 3 «⚠️» → 🔎; md 1,086 KB → 1,003 KB, 138 → 124 files; $7.89 credit). left on purpose: history/README + 2 _done records, sources/ and doc/ frozen, two conflicts marked (nms creative trophies 🔎, rl2 pillow ⚖️)

11:58 kept: 2026-12-11 — the cloud chat plugin and memory-sync parts still to weigh; out to linear at today's halt sort if untouched

PK-480:W6 (2026-12-13 inbox, dima): the projects/cw exports: I ran 3–4 firelink runs and it is much better.
PK-480:W7 (2026-12-13 inbox, dima): the Claude desktop app project «stuff» dies as soon as you confirm I can fully delete it from the desktop app. ❓
PK-480:W8 (2026-12-13 inbox, dima): then let's process all the remaining exports, in this order: engineering → gear → cooking; I want them all deduped for info, and moved or folded into my system somewhere; I'm not sure about good places, I want a good format and home for my data.
PK-480:W9 (2026-12-13 inbox, dima): engineering: a desktop app project meant to mirror frame and bytes, for coding from the app, which I never did; born as a cc predecessor (?); ❓ it can just dissolve into the cc system, or be deleted as most likely obsolete.
PK-480:W10 (2026-12-13 inbox, dima): ❓ gear: dissolves into the vault's gear?
PK-480:W11 (2026-12-13 inbox, dima): ❓ cooking: dissolves into the vault's cooking? though little of it is worth dissolving, I suppose; ❓ so how to properly have agentic memory in the vault's cooking? as I recall, last time you tried, AGENTS.md files did not really work in obsidian; do they now?
PK-480:W12 (2026-12-13 inbox, dima): ❓ could Claude Duet make use of the Claude desktop app, or is it fully separate?
PK-480:W13 (2026-12-13 inbox, dima): then, when all data is migrated, let's pass through my system and you propose what we could simplify, unload or delete; my takes: all the Claude desktop projects; most of the desktop app memories (I paste you screenshots, or do an export, and you suggest deletes).
PK-480:W14 (2026-12-13 inbox, dima): the desktop app memory syncing: not sure yet; I could still sometimes open a desktop thread to ask a quick question or run a search; maybe some memories stay there through my cheap sync script, which copies selected cc memories into one memory in my Claude profile; I hold this one a little longer to see if I really need it.
PK-480:W15 (2026-12-13 inbox, dima): the cloud chat plugin, its mcp and its own skills: same as memory, not sure yet; the desktop app uses Desktop Commander, so it is still a door into my mac from a mobile device; it could die if I get a similar experience in herdr.
PK-480:W16 (2026-12-13 inbox, dima): today the toughest part for me is having no easy door to start a cc herdr thread from my phone: I have the herdr iOS app and a remote-desktop app, but both are clunky: first a new herdr tab, then cmd+n, then type cc-herdr, only then it starts.
PK-480:W17 (2026-12-13 inbox, dima): ❓ propose other parts.

raw drop (13 Dec inbox, dima): 3. projects/sw exports - i run 3-4 successful firelink runs - it is much better. c desktop app project «stuff» dies whenever you can cofirm that i can fully delete it from desktop app.

raw drop (13 Dec inbox, dima): 1. then - let's process all reamaining exports. peek into engineering → gear → cooking. i want them all:

raw drop (13 Dec inbox, dima): 1. deduped for info

raw drop (13 Dec inbox, dima): 2. moved/folded into my system somewhere, but not sure about good places (i want good format and home for my data). i think engineering is to for to parse becase if was a c desktop app proj that was intended to mirror frame/bytes - i though i will do some coding from c desktop app - i did not. so it can just dissolve into cc system or just deleted because most likely it is obsolete - it was burn was a cc superceeder initially.

raw drop (13 Dec inbox, dima): 3. gear - dissolves into obs gear?

raw drop (13 Dec inbox, dima): 4. cooking - dissolves into obs/cooking? although with a twist that most of stuff that could dissolve is not much i suppose. so how to properly have agentic memory in obs/cooking? from what i reacall, last time you tried, agents.md files do not really work in obs? or now works?

raw drop (13 Dec inbox, dima): 2. could cc duet get use of c desktop app? or it is fully separate?

raw drop (13 Dec inbox, dima): 3. then — when all data is migrated, i'd like us to pass through my system and you propose what we could simplify/unload delete. my takes:

raw drop (13 Dec inbox, dima): 1. all c desktop projects.

raw drop (13 Dec inbox, dima): 2. most of c desktop app memories (i paste you SS i think, or just do export and you suggest deletes)

raw drop (13 Dec inbox, dima): 3. about c desktop app memory syncing - not yet sure.  the thing is that I probably could still sometimes open a thread in the C desktop app to, for example, ask some question or ask to do some search about a quick question or something like this. Maybe some memories could stay in the Claude desktop app with a cheap memory syncing script that I have, which copies selected CC memories into my Claude profile account, into one memory. Not sure yet. I think I would hold with this one just a little more to see if I really need it or not.

raw drop (13 Dec inbox, dima): 4. cloud chat plugin/mcp/its specific skills. same as memory. not yet sure. c desktop app uses DC (desktop commander) — so still could be a door into my mac from mobile device. i think it could die, if i could similar expirience built in herdr? currently for me the toughest part is having to easy way/door to start cc hedr thread from mobile device - i have herdr ios app installed and sill app (door into desktop from mobile). but both still clunky - i should first open new herdr tab, press cmd+n, type cc-herdr only then start.

raw drop (13 Dec inbox, dima): 5. propose other parts.

the raw drops again, stamped with the iso day the groom check reads:

raw drop (2026-12-13 inbox, dima): 3. projects/sw exports - i run 3-4 successful firelink runs - it is much better. c desktop app project «stuff» dies whenever you can cofirm that i can fully delete it from desktop app.

raw drop (2026-12-13 inbox, dima): 1. then - let's process all reamaining exports. peek into engineering → gear → cooking. i want them all:

raw drop (2026-12-13 inbox, dima): 1. deduped for info

raw drop (2026-12-13 inbox, dima): 2. moved/folded into my system somewhere, but not sure about good places (i want good format and home for my data). i think engineering is to for to parse becase if was a c desktop app proj that was intended to mirror frame/bytes - i though i will do some coding from c desktop app - i did not. so it can just dissolve into cc system or just deleted because most likely it is obsolete - it was burn was a cc superceeder initially.

raw drop (2026-12-13 inbox, dima): 3. gear - dissolves into obs gear?

raw drop (2026-12-13 inbox, dima): 4. cooking - dissolves into obs/cooking? although with a twist that most of stuff that could dissolve is not much i suppose. so how to properly have agentic memory in obs/cooking? from what i reacall, last time you tried, agents.md files do not really work in obs? or now works?

raw drop (2026-12-13 inbox, dima): 2. could cc duet get use of c desktop app? or it is fully separate?

raw drop (2026-12-13 inbox, dima): 3. then — when all data is migrated, i'd like us to pass through my system and you propose what we could simplify/unload delete. my takes:

raw drop (2026-12-13 inbox, dima): 1. all c desktop projects.

raw drop (2026-12-13 inbox, dima): 2. most of c desktop app memories (i paste you SS i think, or just do export and you suggest deletes)

raw drop (2026-12-13 inbox, dima): 3. about c desktop app memory syncing - not yet sure.  the thing is that I probably could still sometimes open a thread in the C desktop app to, for example, ask some question or ask to do some search about a quick question or something like this. Maybe some memories could stay in the Claude desktop app with a cheap memory syncing script that I have, which copies selected CC memories into my Claude profile account, into one memory. Not sure yet. I think I would hold with this one just a little more to see if I really need it or not.

raw drop (2026-12-13 inbox, dima): 4. cloud chat plugin/mcp/its specific skills. same as memory. not yet sure. c desktop app uses DC (desktop commander) — so still could be a door into my mac from mobile device. i think it could die, if i could similar expirience built in herdr? currently for me the toughest part is having to easy way/door to start cc hedr thread from mobile device - i have herdr ios app installed and sill app (door into desktop from mobile). but both still clunky - i should first open new herdr tab, press cmd+n, type cc-herdr only then start.

raw drop (2026-12-13 inbox, dima): 5. propose other parts.

13:44 wishkeeper's boot read: ↻ PK-480:W9 corrected (replaces its line above): engineering: I think it is too far to parse (?): a desktop app project meant to mirror frame and bytes, for coding from the app, which I never did; it was born as a cc superseder (?); ❓ it can just dissolve into the cc system, or be deleted as most likely obsolete.

15:33 groomed:
PK-480:W18 (2026-12-13 15:31, dima): the preferences mirror is the exact same workaround and maintenance burden I built for the Claude desktop app and planned to get rid of, and Duet repeats it; let's keep it parked for now.

15:50 groomed:
PK-480:W19 (2026-12-13 15:48, dima): ❓ what do we solve after this, the cw exports? if yes, while the research runs, peek into engineering and see what could be dissolved out of there.

PK-480:W20 (2026-12-14 11:17, dima): let's solve pk-480: i archived all projects in the desktop app. my ask is to consider what to clean that is specific to the desktop app, like a cloud plugin, an MCP server or desktop-app-only skills
PK-480:W21 (2026-12-14 11:17, dima): approach it gradually: hunt every feature specific to the desktop app, evaluate what is actually worth deleting, and consult Duet on it
PK-480:W22 (2026-12-14 11:29, dima): i will move the cleanup to Duet, since it sees everything: i figure out with Duet what i don't need here, and ping you only when i want to discuss something; meanwhile you solve something else
PK-480:W23 (2026-12-14 11:29, dima): keep in mind this cleanup is still in progress; i may ask you about it occasionally
PK-480:W24 (2026-12-14 11:29, dima): i deleted all projects from the desktop app; game threads now run in the Firelink folder
12:12 status 14 Dec: Duet's map in (plugin unused, memory sync read every session); o5 deletes (mcp-x-cloud-chat, cloud-chat-plugin-sync.ts, both surface-claude-desktop leaves) deferred, his «decide later»; o7 memory trim his with Duet; the five old game skills trashed on his 12:00 word (8c4f72c4), x:firelink groomed (b4d510f1); the rest waits for dima and Duet

14:27 moved here from PK-497 (dima 14:27 «move it to that ticket. i'll clean up with duet»): PK-497:W2 (2026-12-13 16:39, dima): the manual copy-paste script into the claude.ai instructions can also go, at some point; maybe not today, I have lots more chores.

18:47 — landed d72288f2 + da53c00c: x-cloud-chat plugin, mcp server, clio-mode snapshot and mirror script retired; claude.ai instructions repasted without the coding sections. left: the desktop app's own plugin uninstall (his hand), the cw exports (engineering → gear → cooking) and the desktop projects (W7–W13)

18:56 — close: all done. cw exports gone (projects/cw no longer exists), desktop projects deleted (dima 18:56), plugin uninstalled in the app (dima 18:53), repo side d72288f2 + da53c00c. the two surface-claude-desktop leaves stay: the desktop Code tab is still his occasional door (W2)

close: done W1–W3, W6, W8–W11 (exports gone, firelink took the games), W7 W13 W24 (desktop projects deleted), W12 (Duet is separate, answered 13 Dec), W14 W15 W20–W23 (plugin, mcp and sync retired; the copy script kept, repasted), W16 W17 (herdr phone door: rides FRM-655 herdr wishes), W19 (answered), PK-497:W2 (the copy script stays, his call later); W4 W5 home folder moved to PK-483 private frame; W18 answered

18:57 — ↻ close correction: W16 is not on FRM-655; its want (a phone door into a cc thread) is met by Duet, his iphone app that messages any Remote Control session; W17 answered by today's cleanup list

19:55 — ↻ reopened: the close said the cw exports were done, unverified: projects/cw is gone and nothing shows the engineering, gear and cooking exports were folded in (W8–W11); asked dima where they went

20:00 — close, corrected: projects/cw was trashed by clio's 13–14 Dec session (58bb0ba0, «trash ~/projects/cw») after the gear and cooking parts were dissolved into the vault (gear/AGENTS.md, cooking notes) and engineering into lookout; recoverable from the macOS Trash; dima's memory matches (19:59)
<!-- SECTION:NOTES:END -->
