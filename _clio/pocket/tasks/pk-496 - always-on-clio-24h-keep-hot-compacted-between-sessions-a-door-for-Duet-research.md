---
id: PK-496
title: >-
  always-on clio: 24h keep hot, compacted between sessions, a door for Duet
  (research)
status: open
assignee: []
created_date: '2026-12-13T12:47:11Z'
updated_date: '2026-12-13T12:55:51Z'
labels:
  - s
dependencies: []
priority: later
type: task
ordinal: 101000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
14:47 groomed:
PK-496:W1 (2026-12-13 14:46, dima): an idea for you: today I stop you each time and boot you fresh; what if I leave you on for 24 h, with keep hot keeping you alive? ❓ how expensive would that be?
PK-496:W2 (2026-12-13 14:46, dima): in that mode you could be a kind of always-running fleet agent, and Duet could always knock to you too (me, through it).
PK-496:W3 (2026-12-13 14:46, dima): ❓ when I finish with you I could compact you, so keep hot pings you on a low context and spends stay minimal: would that work?
PK-496:W4 (2026-12-13 14:46, dima): it's only an idea, and probably worth a research on how to properly set up a 24-h running agent, with good best practices.

14:55 groomed:
PK-496:W5 (2026-12-13 14:54, dima): I know that gotcha: I sharpened you the whole time with the current boot model in mind, starting you fresh each time and stopping you when we finish the day; that's why the 24-hour version is an idea that needs sharpening and probably research on how to actually run a 20- to 24-hour version of you.
PK-496:W6 (2026-12-13 14:54, dima): I expect some glitches, so let's try: I leave you on for 24 hours, and the next day we ask you how you're doing, and you check up on yourself; probably not today, since today we spend 100 % of the weekly; it resets Monday, so we'll likely try it tomorrow.
<!-- SECTION:NOTES:END -->
