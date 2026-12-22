---
status: live
until: 2027-01-12
kill-read: 2027-01-05
dies-when: the verdict line below is written
fits: codie sixth-sense
---

# tests, proof first — a change shows proof, a test is kept only when it earns its place

Ticket: PK-507 (dima's words: W3, W10, W19, W20, W21; his tick, 2026-12-22 14:48)

**test card:** we believe asking for proof in place of a test per spec line cuts the tests we keep, and lets no more bugs through · we test it by the next ten tickets that change code in frame or bytes · we measure, per ticket: tests added, changed and removed, test lines per code line, surplus findings by the sixth sense, and any bug found later that a test should have caught · we're right if the ten add at least 40 % fewer tests per code line than the ten before them, and no bug he notices comes from a missing test

**kill rule:** two bugs dima notices in one week that an ordinary test would have caught → the rule goes back for that kind of code.

## the setup

- the rule: `rules/code.md` § tests, `x:guide-code`, `x:crew-codie`, `x:crew-sixth-sense`, clio's exit-lines
- the story behind it: `docs/knowledge/fleet-stories/useless-tests-roast-dimas-mac/story.md`

## the log, one line a ticket, by clio at land

- date · ticket · tests + / ~ / − · test lines per code line · surplus findings · bugs later
