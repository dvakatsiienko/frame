---
id: PK-486
title: 'Claude Duet: install, capabilities, the $500 credit until 8 Jan (inbox Q2)'
status: done
assignee: []
created_date: '2026-12-13T11:38:46Z'
updated_date: '2026-12-14T12:25:50Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 15000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-486:W1 (2026-12-13 inbox, dima): ❓ the best way to install Claude Duet (https://claude.com/product/claude-duet): brew, which I prefer, or the dmg?
PK-486:W2 (2026-12-13 inbox, dima): let's explore it a little: ❓ how could it integrate with our cc system, or get us off parts of it?
PK-486:W3 (2026-12-13 inbox, dima): I used the Claude desktop app with chats, Cowork and projects for a while and moved off: not very useful, and a separate memory branch to maintain; I left its projects completely and almost never open the app now.
PK-486:W4 (2026-12-13 inbox, dima): ❓ so what could Duet assist me with?
PK-486:W5 (2026-12-13 inbox, dima): I have $500 of free usage until 8 Jan 2027: ❓ propose how to make use of it.
PK-486:W6 (2026-12-13 inbox, dima): do a quick web search on its capabilities first, so we know its knobs fully.
PK-486:W7 (2026-12-13 inbox, dima): ❓ which doors do you have from cc into Duet, and does Duet have a door into clio?

raw drop (13 Dec inbox, dima): 2. what's best way to install https://claude.com/product/claude-duet properly? brew (i prefer) or just download dmg? and actualy, let's explore it a little. how could it be integrated or get us of our cc system? i previously used c desktop app with chats, cowork and projects for a while but moved off - not very useful and adds lots of chors to maintain separate memory branch there. so i moved off c desktop app projects completetely for now and almost never use c desktop app. so that duet - how it could assist me with? i have 500$ free usage until 8th of Jan 2027, propose how to get use if it. do a quick websearch to learn its capabilities so we know the knobs fully. and i want to know what doors you have fromm cc into duet. and if duet have a door into clio.

the raw drops again, stamped with the iso day the groom check reads:

raw drop (2026-12-13 inbox, dima): 2. what's best way to install https://claude.com/product/claude-duet properly? brew (i prefer) or just download dmg? and actualy, let's explore it a little. how could it be integrated or get us of our cc system? i previously used c desktop app with chats, cowork and projects for a while but moved off - not very useful and adds lots of chors to maintain separate memory branch there. so i moved off c desktop app projects completetely for now and almost never use c desktop app. so that duet - how it could assist me with? i have 500$ free usage until 8th of Jan 2027, propose how to get use if it. do a quick websearch to learn its capabilities so we know the knobs fully. and i want to know what doors you have fromm cc into duet. and if duet have a door into clio.

14:08 o3 and his notes on my 13:53 reply, groomed:
PK-486:W8 (2026-12-13 14:06, dima, o3 steer): yes: Duet is already installed on my iPhone and iPad; guide me through the install on the Mac.
PK-486:W9 (2026-12-13 14:06, dima, o3 steer): let's set it up with all doors, so Duet is fully aware of how I run the fleet, and maybe it proposes itself how it could be useful for me.
PK-486:W10 (2026-12-13 14:06, dima): I opened Duet on my phone yesterday and it already has its own memories, which is not good news: I just killed a redundant memory surface in the Claude desktop app, and now Duet appears with its own memory branch, not connected to the cc memories; that's why I asked about it, I want to fix this somehow.
PK-486:W11 (2026-12-13 14:06, dima): ❓ could Duet inherit the cc memory? from what I saw, Duet connected to my Mac (yesterday, at least, from the phone); if it can access my Mac's filesystem, it could just read the cc memories by hand, maybe?
PK-486:W12 (2026-12-13 14:06, dima): ❓ can Duet summon clio-herdr or cc-herdr, for example, in Remote Control mode? that would be great.

14:47 groomed:
PK-486:W13 (2026-12-13 14:46, dima): ❓ what is Claude Duet's default effort when Opus 5.5 is selected?
PK-486:W14 (2026-12-13 14:46, dima): Duet is enabled; I paused its «generate memories from chats», so it doesn't pollute.
PK-486:W15 (2026-12-13 14:46, dima): let's probe the bridge: guide me through the setup.
PK-486:W16 (2026-12-13 14:46, dima): here is how Duet looks (two screenshots): it has its Duet thread and all the Remote Control sessions, which looks nearly the same as the Claude desktop app? 🤔 so Duet looks like a possible successor of the desktop app, my inference.

14:55 groomed:
PK-486:W17 (2026-12-13 14:54, dima): ❓ so what is the best effort setting for Duet? is there any info in the research files? I think medium or low.
PK-486:W18 (2026-12-13 14:54, dima): once Duet can message you and you can message it, explain to it why I disabled its memories, and everything I want out of Duet.

15:01 groomed:
PK-486:W21 (2026-12-13 14:59, dima): ❓ should I send your «to Duet» part to Duet by hand?
PK-486:W22 (2026-12-13 14:59, dima): ❓ can you have a door to see Duet: desktop use, or something else? we also have an agents-desktop trial somewhere (not tested?); let's explore whether you can reach Duet through one of those doors and pick the best.
PK-486:W19 (2026-12-13 14:57, dima): the first attempt failed because a permission was required, and the prompt only offers «allow once»: not a good sign from the start; messaging is a daily essential, and I want a knob to always allow it.
PK-486:W20 (2026-12-13 14:57, dima): ❓ so can you reply to Duet?
15:01 found: a silent window capture (CGWindowList id + screencapture -x -o -l <id>) reads Duet's window with no click and no focus change; it showed Duet received clio's 14:55 reply and relayed two points of it

15:26 learned from Duet: its file tools never list hidden files, so ~/frame/home/.claude/** is invisible to it; its Desktop Commander runs on its cloud VM; what reaches it today: the claude.ai preferences mirror (memory-sync) plus its MEMORY.md (dima's rule + clio's four lines); a duet.md brief must live outside dot-folders, or not exist

15:33 groomed:
PK-486:W23 (2026-12-13 15:31, dima): let's try the visible symlink to rules now.
PK-486:W24 (2026-12-13 15:31, dima): to actually let Duet know, you need a tool like agent-browser or agent-desktop, right? otherwise I have to ping Duet by hand instead of you; maybe let's set up agent-desktop now: there should be a ticket in linear about it.

15:33 agent-desktop 1.4.1 installed by brew; Accessibility already worked from herdr; it typed a probe into Duet and pressed Send (the return key sent to the process did not submit; the Send button did); ~/frame/fleet-rules symlink made, untracked, for Duet's probe

15:37 groomed:
PK-486:W25 (2026-12-13 15:36, dima): unsnooze the agent-desktop trial, and add agent-desktop to the fleet tools and doors, so any cc knows about it, even the one I start in firelink, so it can use agent-desktop to tweak highball, the steamac vm and such.
PK-486:W26 (2026-12-13 15:36, dima): yes, this is exactly what I wanted: you pinged Duet through agent-desktop? if yes, great, so it works; ❓ how performant is agent-desktop?
PK-486:W27 (2026-12-13 15:36, dima): we have a dedicated skill for agent-browser, for its own quirks and workarounds; maybe create a similar one for agent-desktop; ❓ named similarly so they sit together, or one unified skill whose memory routes one way to the browser and the other to the desktop? if you agree, use the author-memory skill to create the new skill.
15:37 Duet's symlink probe: not found; its search does not follow links to other folders; ~/frame/fleet-rules trashed

15:50 groomed:
PK-486:W28 (2026-12-13 15:48, dima): send researchers for the full research about agent-desktop; refresh the drive-browser recipe and create a refresh-drive-desktop sibling; run both, refresh the browser skill with the latest best practices, and see the drive-desktop skill through the new recipe.
PK-486:W29 (2026-12-13 15:48, dima): along with that, find out whether the drivers we use are still the good ones or the best ones, and which better ones are out there: are there worthy alternatives?
PK-486:W30 (2026-12-13 15:48, dima, o1 steer): now, on the api credits; cost: go, this session is meant to spend the leftover weekly usage on chores like these, so let's move.

18:45 done: installed, duet-mac-door connector live, memory in ~/frame/_duet/AGENTS.md

18:45 reopened: 30 W-lines, not each checked; rides PK-498 for tomorrow

14:14 close: dima 14:13 «duet already running. i test drive myself» — every W-line moves to his own test drive of Duet; nothing left for clio.

close:  moved to dima's own Duet test drive (his 14:13)

close: W1, W2, W3, W4, W5, W6, W7, W8, W9, W10, W11, W12, W13, W14, W15, W16, W17, W18, W19, W20, W21, W22, W23, W24, W25, W26, W27, W28, W29, W30 moved to dima's own Duet test drive (his 14:13 «duet already running. i test drive myself»)
<!-- SECTION:NOTES:END -->
