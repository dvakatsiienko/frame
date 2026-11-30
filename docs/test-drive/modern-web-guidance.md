---
status: live
until: 2026-12-14
kill-read: 2026-12-07
fits: codie:ts
dies-when: the verdict line below is written
---

# modern-web-guidance — Chrome's on-demand frontend guides for coding agents, used by every frontend lane while on trial

Ticket: none

wish: PK-349:W2541–W2543 and PK-349:W2544 (dima, 2026-11-30 20:26: «any frontend work should use it during the trial … applied to vellum too at least, or to any other frontend I decide we do»; 20:15: «from what I saw it does what I want … worth a test drive? … measure for a week and then another week (2 measures) … let tomorrow's speak lane build frontend with this skill and do the initial testing»)

**test card:** we believe a codie that pulls one to three of its guides before a UI step ships fewer UI findings and uses platform features (popover, anchor positioning, focus handling, forms) it would have hand-rolled · we test it by every frontend lane that runs while it is live: the speak admin's slices (FRM-291) from 1 Dec, then vellum (FRM-614) when the speak lane switches to it, and any other frontend dima starts; each UI step looks up a guide first, beside `x:guide-ui-ux` as today · we measure, per slice: the sixth sense's UI findings (count, P0–P2), dima's look catches, guides retrieved and their tokens, minutes the lookups added, and every place a guide and `x:guide-ui-ux` disagreed · we're right if over the two weeks the UI findings a slice fall against FRM-290's rounds, at least one platform feature replaced hand-rolled code he can see, and the lookups cost under 5 % of a slice's tokens
**kill rule:** dropped early if two slices in a row show no guide changed what was built, or a guide's advice ships a regression dima catches · read 7 Dec (measure 1), the verdict 14 Dec (measure 2)

## how the lane uses it (no install, our skills untouched)

- every frontend lane, not speak alone: its `fits: codie:ts` line makes the summon gate ask every TypeScript codie's brief to name this trial or skip it with a why (a non-frontend one skips: «no UI in this chunk»); the gate knows no sixth-sense kind, so clio writes it into the sixth sense's `trials:` by hand; a frontend summon without it is a miss to log here

- a brief line, never the plugin: before a UI step run `DISABLE_TELEMETRY=1 npx -y modern-web-guidance@latest search "<2–5 plain words, no React or Tailwind>"`, then `retrieve "<id>"` for the one to three guides that fit; adapt the vanilla HTML/CSS/JS to React and our kit
- on a conflict `x:guide-ui-ux` wins, and the conflict is one line in the round (known at birth: their roving `tabindex` fallback against our «base-ui composite, never hand-rolled `tabIndex`»; their «no `px` for font-size» against our px thresholds; both claim to bind every UI task)
- its skill file is never loaded as «MANDATORY first»; no attribution line in a commit or a summary
- browser target: speak's admin runs in dima's own current browser, so a Baseline fallback a guide demands for a newer feature is named in the round, not built, unless he says otherwise

## what it is (source read 30 Nov, `.scratch/modern-web-guidance/source-lane.md`)

- one skill plus a Node cli that searches and returns guide markdown; 214 guides, about 2.1 MB, loaded one at a time (0.5k–13k tokens each); Node 22+, network for npx
- topics: accessibility, css, forms, html, js, performance, security, ui-atoms, ui-behaviors, ui-components, user-experience, visual-design, pwa, built-in ai
- a `legacy-scan` audit over existing code (local parsers, no model calls; covers about a fifth of the guides)
- repo: first commit 2025-12-12, 1,683 commits, Apache-2.0, 319 open issues; telemetry on by default (off with `DISABLE_TELEMETRY=1`)
- not read: the talk; the two web research lanes did not run that night

## stress list

- ui-components and ui-behaviors guides — the admin's first slice (FRM-291 slice A) — findings a slice, guides pulled, tokens
- forms guides — the admin's settings forms — autofill and validation findings
- accessibility guides — the same slices — the sixth sense's a11y findings against FRM-290's
- popover and anchor positioning — the first hover card or menu the admin needs — hand-rolled lines replaced
- `legacy-scan` — one run over `apps/speak` as it stands, before slice A — findings, false positives, minutes
- performance guides — the stats screen (FRM-292) — one Core Web Vitals read before and after
- vellum's first screen (FRM-614), once that lane starts — the same per-slice numbers, a second app

## at adoption, before any install (his 20:26 question)

- who leads: `x:guide-ui-ux` stays binding and names this as its library for platform features, or the two merge; both cannot claim every UI task
- the two rule clashes get one answer each: keyboard focus (our base-ui composite against their roving `tabindex` fallback) and font-size units (our px thresholds against their «no px»)
- the trigger: the plugin's «MANDATORY first» line against our skill routing; and whether an install can be scoped to a project

## rounds

## verdict
