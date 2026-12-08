---
id: PK-479
title: 'firelink migration: the stuff project into one local cc thread'
status: done
assignee: []
created_date: '2026-12-08T17:34:39Z'
updated_date: '2026-12-08T18:33:36Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 13000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
19:35 — his 19:33 drop, groomed:
PK-479:W1 (2026-12-08 19:33, dima): let's do the firelink migration; the export data is in its latest shape now. ❓ propose how to have the same or a similar model to the one I had in the Claude desktop app, but in firelink.
PK-479:W2 (2026-12-08 19:33, dima): my game discussions live in the desktop app project «stuff»; all its habits and flows are described in the export, so I don't restate them.
PK-479:W3 (2026-12-08 19:33, dima): today I ask the coordinator to summon a game thread (e.g. Against the Storm), chat with it and ask questions; its whole job is looking answers up on the internet, telling me verified data, and folding it into a local mini knowledge base, so the freshest data is cached locally and new sessions don't re-research covered questions. the main idea is a local mini db of game knowledge.
PK-479:W4 (2026-12-08 19:33, dima): when I'm done I say «fold everything and resolve yourself»: the thread folds all unfolded data into every place of the mini db, then resolves itself (a desktop app feature).
PK-479:W5 (2026-12-08 19:33, dima): there are two thread types today: a game thread (I play, cc sits beside me and answers) and a game researcher thread (research, questions about games, prep before a new game, picking the next game).
PK-479:W6 (2026-12-08 19:33, dima): in firelink I want it similar but simpler: no coordinator at all, a single thread mode; I summon cc on any surface (herdr, a plain terminal, the desktop app) and it just works there.
PK-479:W7 (2026-12-08 19:33, dima): 💡 idea: at day end, instead of stopping lanes, I yank a codie off its day lane into firelink: by day we code, by evening that codie switches to firelink mode, parked, waiting for me to play and ask it anything.
PK-479:W8 (2026-12-08 19:33, dima): the desktop app's cloud threads are truly cloud, so they reach my fs through Desktop Commander: a redundant layer that wastes tokens and is slow; doing everything locally is faster and cheaper.
PK-479:W9 (2026-12-08 19:33, dima): the most important part is the mini game knowledge base: it is the key reason this system exists, and it stays a default habit of every firelink thread.
PK-479:W10 (2026-12-08 19:33, dima): every other habit stays too, like archiving a game when I finish it and folding my review and score.
PK-479:W11 (2026-12-08 19:33, dima): the firelink structure must be solid and very good: the cloud project had a good structure for its own cloud file system, but firelink in frame differs, so rebuild it as a very good, scalable structure where every mode works flawlessly.
PK-479:W12 (2026-12-08 19:33, dima): the game I'm live playing must be easy for cc to read and edit while I advance; the game archive must be there and well organized too; a game is essentially an evolving folder.
PK-479:W13 (2026-12-08 19:33, dima): even a research question (e.g. about GTA 6) seeds that game's folder with the results right after the first research, so the next related question already finds something (it already works in the desktop app).
PK-479:W14 (2026-12-08 19:33, dima): the default is local-mini-game-knowledge-base first.
PK-479:W15 (2026-12-08 19:33, dima): why it exists: verified data about a game is often hard to get; not every game is covered deeply, some have good wikis and some don't, a wiki isn't always true, and sources (wikis included) often drift apart; the only reliable source is a local one holding the most-verified data possible.
PK-479:W16 (2026-12-08 19:33, dima): when sources conflict and the conflict can be verified, keep a decided truth locally; otherwise mark it unverified (needs verification), even locally.
PK-479:W17 (2026-12-08 19:33, dima): the model has me in it: even when the internet can't verify something, I tell cc what I see in the game, and the mini db is built from my notes too, so cc grows its knowledge and fills gaps.
PK-479:W18 (2026-12-08 19:33, dima): additionally cc can dig into the game itself to find answers, as the cloud thread does with my Against the Storm playthrough (it is very open to peek into, and it built me useful helper scripts like the ats-recipes import and export).
PK-479:W19 (2026-12-08 19:33, dima): another activity there: tweaking and tuning Highball, steamac and any other gaming virtual machine.
PK-479:W20 (2026-12-08 19:33, dima): optionally, game mod coding where a game supports it.
PK-479:W21 (2026-12-08 19:33, dima): game research is included.
PK-479:W22 (2026-12-08 19:33, dima): so the game vs game researcher split is redundant: a single cc terminal thread does everything.
PK-479:W23 (2026-12-08 19:33, dima): ❓ look into the export yourself and analyze it: I feel it is still useful, but are many parts redundant? there is a lot of duplicated info because the desktop app does not share the fleet memory, so with firelink running in a cc terminal is some of that data redundant too?
PK-479:W24 (2026-12-08 19:33, dima): very important: Claude Docs, I want them. another key split is cc vs me: cc has its internal data (everything folded into the mini db), and I have my own version, optimized and easy to read, today in the desktop app's docs feature.
PK-479:W25 (2026-12-08 19:33, dima): why Claude Docs: they look pretty; they are easy for me to read and edit; cc can do the same there, plus comments, which are very useful; they have tabs, also very useful, so one doc holds a whole game, even a complex one, splitting across tabs when there is too much.
PK-479:W26 (2026-12-08 19:33, dima): this part survives too: my default view is my doc, and cc maintains it so it always holds the freshest data, optimized for my reading.
PK-479:W27 (2026-12-08 19:33, dima): for the doc's editing, data and text shape, peek into the game docs there now and use that format; it matters: I refined how my docs are shaped (emoji, tone, etc.).
PK-479:W28 (2026-12-08 19:33, dima): ❓ did I miss anything? look into the exported data: are all the instructions of what I want in firelink clear? clarify if not.
PK-479:W29 (2026-12-08 19:33, dima): ❓ can we migrate fully today, so I reuse the herdr codie as the firelink cc after we halt?
PK-479:W30 (2026-12-08 19:33, dima): ❓ who solves it, you or the codie once it finishes its stuff? what is the codie doing now, and what's left for it to fully solve everything solvable so far (cc mods, herdr mods and the cli)?
PK-479:W31 (2026-12-08 19:33, dima): use the free api credits.

19:41 — the 120 screenshots read on the credit (~$3.6): Against the Storm ~49, No Man's Sky ~35, Beyond Two Souls 2, Claude-app shots ~26, unknown ~8; 83 «maybe» hold data. their per-shot reads: ~/frame/.scratch/firelink-migration/shots/shots-a?.md. the build checks each maybe against the game files, folds what is missing, then the pictures go to trash on dima's word (his 19:39: «i do not have any plans to store data as screenshots»).

20:33 — close: ticket: FRM-738 owns it (W1–W31 in its wish block)

close: moved to FRM-738's wish block: PK-479:W1, W2, W3, W4, W5, W6, W7, W8, W9, W10, W11, W12, W13, W14, W15, W16, W17, W18, W19, W20, W21, W22, W23, W24, W25, W26, W27, W28, W29, W30, W31,
<!-- SECTION:NOTES:END -->
