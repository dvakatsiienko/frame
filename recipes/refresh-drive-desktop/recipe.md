---
kind: refresh
owner: [fleet, coordinator]
artifacts:
  - x:drive-desktop
script: none
groomed: 2026-12-13 (dima)
---

# refresh-drive-desktop

keeps the fleet's way into native mac apps sharp: how `agent-desktop` is driven, its traps, and which desktop door fits which job. born 2026-12-13 from FRM-667.

## the want

dima, 2026-12-13 15:47:

> send researchers for the full research about agent-desktop, and run the recipe to see the drive-desktop skill through it. also find out whether the drivers we use are still the good ones or the best ones, and which better ones are out there: are there worthy alternatives?

his standing calls:
- the skill names stay driver-free, so the driver under them can change (2026-12-13 15:41)
- the gains land in `x:drive-desktop` only

## the run

- suggest a run when: `agent-desktop` ships a minor release, a desktop drive fails for a reason outside the app, or 30 days since the last run

1. **shape**: `clio:shape-recipe` step 0, the grill. done: his word on the round. (open)
2. **research** — the brief from `bun run recipe:brief refresh-drive-desktop`; `bun run research:lanes <brief> <out>` + the `researcher` agent on the same brief, the local-file vectors to the researcher alone. done: every lane returned or marked failed. (script)
3. **distill** — into the artifact below. done: read and touched, or named «unchanged». (open)
4. **log** — the line in `log.md`. done: the line is there. (template)

## vectors

papers: no — it picks a desktop driver

### research
- worthy alternatives to `agent-desktop` for an agent driving mac apps: cli-first accessibility drivers, computer use, Peekaboo-style tools, mcp servers, and what each costs and blocks
- the delta: `agent-desktop` releases and its own shipped skills since the last run
- which door fits which job: reading a window, typing into a field, a game or a vm window, an app with a thin accessibility tree
- speed, tokens and focus per action, so «better» carries a number, and which actions move dima's screen

### analysis
- what broke for us: flawlog lines and the FRM-667 trial lines naming a desktop door
- the skill's traps against the current release: each still true, or cut

## artifacts

- `x:drive-desktop` — the skill; the distill edits only the lines a finding proves wrong or adds a trap proven on the mac

## findings

- the checklist each print carries: one alternative worth a try, or «none found» · the door map re-checked · `agent-desktop` alive and current · one trap added or cut, or «none»
