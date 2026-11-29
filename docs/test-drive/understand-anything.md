---
status: adopted
until: 2026-12-13
kill-read: 2026-12-06
dies-when: the verdict line below is written
---

# understand-anything — a Claude Code plugin that reads a codebase into a graph you explore in a dashboard

Ticket: [FRM-614](https://linear.app/x-com/issue/FRM-614)

**test card:** we believe it gives dima a picture of a part of our system he can zoom into, without him reading code · we test it by his ask «help me understand how cc mods work in general, and what our cc mods system looks like at a high level», then zoom-ins on the parts he picks · we measure the first run's tokens and minutes, each zoom-in's, and whether he can say what each mod does after it (yes / partly / no), against today's door (an excalidraw board drawn by clio) · we're right if he answers yes after one run, and a zoom-in costs under a tenth of the first run
**kill rule:** the first run costs over 10 % of a weekly window, or he cannot read the mods' shape from the dashboard after it; read on 6 Dec

## stress list
- `/understand` on a scoped copy of `plugin-x/mods` (27k lines, tests and vendored types cut, context docs added) — his mods big-picture ask — tokens, minutes, nodes and layers made
- `/understand-dashboard` — he explores it himself — does it open, does he find the four mods and their parts
- the dashboard's tour and chat — «what does the board mod do, why is it so big» — answer right or wrong, read against the code
- `/understand` again after a change — the incremental update — tokens against the first run
- knowledge mode on our context docs (FRM-611, the guard lockout story, the cpu overload file) — «why did mods grow messy» — does the graph carry the history, or only code

## rounds
- 2026-11-29 · `/understand` on the scoped mods copy (134 files, 27k code lines + 3 context docs), headless Opus 5.5 medium · 15 min 14 s, $13.73 api-equivalent, the weekly window 94 → 95 % · 970 nodes, 3,212 edges, 8 layers, 35 named groups, a 14-step tour; it paused once at its exclusion question (66 s, $0.47) until told to run as is · his read 15:59: a great idea, but clunky, few settings, a little flaky; automatic layout is chaotic and cramped, groups hide by default, the fonts are fixed, Deep Dive did nothing on a click
- 2026-11-29 · its 8 layers and their call counts redrawn by diagram-design (headless Opus 5.5, his sans profile), for an A/B against its Overview · one html file, the skill's checks clean · his read 16:30–16:35: «much, much better looks than UA… but it is static, which is the main drawback»; «DD is much better represented, much clearer, not even close… I did not even pick up on how the 2 screens relate to each other despite it being the same thing»; on its motion: «the appearing tiles are redundant, but animated arrows showing the data flow direction are pretty»

- 2026-11-29 · `/understand-explain` on the Stash Core layer, headless Opus 5.5 · ~2 min · named the knot (a foundation at the bottom and a lifecycle coordinator at the top in one layer, deps both ways) and four seams, file by file; read against the code: not checked · his read 16:30: «fold into the messhunt ticket as initial ideas, to be verified and confirmed by me before implementation» (FRM-703:W5)
- 2026-11-29 · `/understand-knowledge` on a copy of clio's memory (24 files), headless Opus 5.5 · $1.94 api-equivalent · 82 nodes, 114 links, 6 sections; his read: «UA shows the memory map, good, but the look is a little spaghetti», redrawn by diagram-design as a nested map he read cleanly · 📌 the headless run kept restarting its viewer for 28 min after the graph was done; a run is told to skip the dashboard

## verdict

- adopted 2026-11-29 on dima's word (17:00: «why wait for the test drive end?»): one mods run (15 min, ~1 % of the week) and one memory run gave him a picture he could explore, and its Learn tour and levels are the strengths vellum keeps; its auto-layout breaks past a tile count, so pictures he reads go through diagram-design, and vellum takes over the drawing. it stays project-scoped (the copies in `~/scratch`), a `.ua/` graph moves beside its code when a lane uses it (FRM-703 for the mods)
