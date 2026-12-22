---
id: PK-494
title: 'smn: one door to summon clio or cc, terminal or herdr (inbox W4)'
status: done
assignee: []
created_date: '2026-12-13T11:39:07Z'
updated_date: '2026-12-21T11:58:44Z'
field_updated_at:
  content: '2026-12-21T11:58:44.098Z'
  status: '2026-12-21T11:58:44.098Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 22000
workflow_history:
  - at: '2026-12-21T11:58:44Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-494:W1 (2026-12-13 inbox, dima): smn: my command to summon cc threads; I want a cli entry that summons threads easily (I keep forgetting how to summon cc from a terminal).
PK-494:W2 (2026-12-13 inbox, dima): I have the aliases clio, clio-herdr, cc and cc-herdr; I never compose flags, that is why they are scripted; but they are scattered, so I want one unified door: an smn (summon) alias or shell script, or a simple x cli verb.
PK-494:W3 (2026-12-13 inbox, dima): it summons any fleet member: clio in a terminal, clio in herdr, cc in a terminal, cc in herdr; wings are not needed now, we probably drop wings once we have tilde.
PK-494:W4 (2026-12-13 inbox, dima): clio is just two ways to summon, terminal or herdr; cc the same, with an option to pick the summon location; for cc, a way to set its name is nice to have («💻 cc» by default).
PK-494:W5 (2026-12-13 inbox, dima): the api should be very simple and summon in the fewest presses, ideally faster than typing cc-herdr or clio-herdr.
PK-494:W6 (2026-12-13 inbox, dima): ideally the cli looks nice, with nice output: that is why I think of the x cli (my initial reason for picking the charmbracelet stack for x: it looks nice).

raw drop (13 Dec inbox, dima): 4. smn - my command to summon cc's. so i think i want my cli entry to summon threads in an easy way (i keep forgetting how to summon cc from terminal). so i have aliases - clio, clio-herdr, cc, cc-herdr. i never compose flags, that's why these are scripted. but they are scattered so i'd like to have a unified door. idea is smn (summon) alias or script in shell. or x cli verb (simple one). what i want:

raw drop (13 Dec inbox, dima): 1. a way to summon any fleet member like clio terminal, (wing currently not needed becase we probably get rid of wings when we have tilde), clio herdr, cc terminal, cc herdr.

raw drop (13 Dec inbox, dima): 2. i think clio is just two ways of summon - terminal|herdr. and cc is the same but with option to pick summon location.

raw drop (13 Dec inbox, dima): 1. for cc, also nice to have a way to set its name (💻 cc is default)

raw drop (13 Dec inbox, dima): 3. api should be very simple, and alllow summon in least amount of clicks ideally sooner that typing cc-herdr, clio-herdr

raw drop (13 Dec inbox, dima): 4. ideally cli should look nice - have nice output, that's why i think about x cli (my inital idea why i picked charmbracelet stack for x clio - it looks nice)

the raw drops again, stamped with the iso day the groom check reads:

raw drop (2026-12-13 inbox, dima): 4. smn - my command to summon cc's. so i think i want my cli entry to summon threads in an easy way (i keep forgetting how to summon cc from terminal). so i have aliases - clio, clio-herdr, cc, cc-herdr. i never compose flags, that's why these are scripted. but they are scattered so i'd like to have a unified door. idea is smn (summon) alias or script in shell. or x cli verb (simple one). what i want:

raw drop (2026-12-13 inbox, dima): 1. a way to summon any fleet member like clio terminal, (wing currently not needed becase we probably get rid of wings when we have tilde), clio herdr, cc terminal, cc herdr.

raw drop (2026-12-13 inbox, dima): 2. i think clio is just two ways of summon - terminal|herdr. and cc is the same but with option to pick summon location.

raw drop (2026-12-13 inbox, dima): 1. for cc, also nice to have a way to set its name (💻 cc is default)

raw drop (2026-12-13 inbox, dima): 3. api should be very simple, and alllow summon in least amount of clicks ideally sooner that typing cc-herdr, clio-herdr

raw drop (2026-12-13 inbox, dima): 4. ideally cli should look nice - have nice output, that's why i think about x cli (my inital idea why i picked charmbracelet stack for x clio - it looks nice)

PK-494:W7 (2026-12-13 16:45, dima): the Desktop Commander start (dc-remote-up) is another candidate for my unified cli entry; a zsh alias for now.

17:21 the Desktop Commander relay is gone; its W7 candidate is now the duet-door alias (_clio/script/duet-door.sh)

12:42 dima 12:40: try a quick zsh smn first, then an x verb, an A/B to see if x is worth it; who, then where, never chosen by the terminal it runs from; a simple flow, no long wizard
12:42 built: zsh smn in aliases.zsh (df19d668): who (c clio, k cc) then where (t terminal, h herdr), one key each, `smn c h` skips both; probed: a wrong pair refuses, `smn k h` opened a herdr cc (t1k0, killed after). next: his try, then the x verb (cli codie) for the A/B

12:57 PK-494:W4 (2026-12-14 12:56, dima): the x version of smn goes via codie after all the cc mods work is solved, after turbo lands in frame, before the herdr redesign resumes. zsh smn shipped df19d668, f7641283, e1992ca7 (name step for a cc).

13:34 ↻ numbering: the 14 Dec 12:56 line above reads as PK-494:W8 (W4 is the 13 Dec inbox line). his 12:40–12:43 words, folded:
PK-494:W9 (2026-12-14 12:40, dima): smn shouldn't pick the surface from where I run it; it asks me: I pick clio, then it offers the surface, a terminal or herdr.
PK-494:W10 (2026-12-14 12:40, dima): a simple flow; I'm not sure about a wizard with a selector, it may be longer; let's try the simple way.
PK-494:W11 (2026-12-14 12:40, dima): the command should be pretty; if the x version isn't expensive or long to build, I like it; or a quick one-off first: I try it, then the x version, as an A/B test so I can see whether the x version is worth it.
PK-494:W12 (2026-12-14 12:42, dima): I set a cc's name myself too: for Firelink I'd like a matching Firelink name.
PK-494:W13 (2026-12-14 12:43, dima): I'd like to test all the versions before I decide which aliases to delete or keep.
done: W9 W10 W12 (df19d668, f7641283, e1992ca7); W11 W13 wait for the x version (W8).

16:58 close: PK-494:W1–W5 done: `smn` in aliases.zsh summons clio or cc (c, k), in a terminal or herdr (t, h), one key each, cc's name asked with «💻 cc» as default; 15 Dec it also opens a lean cc (l)

close: PK-494:W1–W5 done by smn (aliases.zsh)

16:59 reopened: the 16:58 close was wrong; W6, W8, W11, W13 wait for the x version of smn (after the mods work and turbo)

17:27 dima: the x smn after itrout, maybe after cc mods are fully solved, before the home folder

kept: 2026-12-17 — the x smn one door, after itrout and the cc mods by his 15 Dec order; his 12:05 start-button question joins it

PK-494:W14 (2026-12-17 12:05, dima): ❓ is it worth wiring herdr's «start clio» button to my smn, to avoid breeding doors for the same operation, so that a change to how you run lands in one place? or better to keep them separate here?

kept: 2026-12-19 — W14, herdr's start button through smn, waits for the cli chunk after the cc mods

kept: 2026-12-21 — waits for the cli chunk after the cc mods

close: PK-494:W1–W14 moved whole to FRM-771 on dima's o2 tick (21 Dec 13:56); ticket: FRM-771
<!-- SECTION:NOTES:END -->
