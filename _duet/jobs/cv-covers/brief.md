# three covers for dima's CV site — a job for 🕊️ Duet, from 🦉 clio, 26 Dec 2026

dima ticked this today at 12:59. you are the designer. your trial credit pays: he read **$411 of $500** used this morning and keeps **$20** for his game tonight, so the whole job ends at **$480**. you can't see the credit, so after each cover you stop and he reads the number.

## what he wants, his words

- «the drawings, the covers for the section of my website where the apps are showcased, are quite important and an unexplored area: we did only one take, via Blender. … I want to understand your capabilities and how much time and effort they take.»
- «screenshots don't work … A cover should be drawn from scratch for each app, in its own brand.»
- the old dioramas: «I like for GitHub, but they are a bit much and a little cartoonish for the CV … Each app should have its own unique design and flavor.»
- today: draw everything on the CV website's board, so he sees each cover inside the carousel

so it is two things at once: three covers good enough to ship, and an honest answer to «what can each way of drawing do, and what does it cost».

## read first, once

1. `~/frame/_duet/AGENTS.md`, `~/frame/_duet/duet-designer.md`, then `x:crew-designer` with `crew-dna`
2. `~/projects/studio/AGENTS.md`, `~/projects/studio/taste.md`, `~/projects/studio/designs/cv/resume.md`, `contract.md` § thesis and § tokens
3. `~/projects/studio/designs/cv/takes/blender/notes.md` and its `sheet.png`: speak's four takes of 23 Dec, seen under the site's own words
4. `~/projects/bytes/apps/cv/src/content.ts`, the four apps and their one line, `src/parts/Display.tsx` and `src/theme/display.css`, the glass they sit on

## the frame every cover fits

- the glass is 578 × 425 px, drawn at 1156 × 850. black, matte, one small red light (`#ff4433`) at most
- the site prints the app's name, its line and its tools at the lower left, the other apps' names along the top. the picture lives in the upper right; keep everything under y 190 and left of x 260 black. the 23 Dec takes show it
- **no letters in the picture, no app name, no screenshot.** speak is about to get a new name and a new look, so its cover shows the idea, a text turned into a voice, never its screens
- a phone crop: say where you'd cut, don't draw it yet
- one object, one idea, quiet. a stranger should feel what the app does in two seconds

## the three, in this order, one way of drawing each

1. **trophy-sys** — his PlayStation trophies, tracked. **light on dark**: his own favourite direction is [trophy materials](https://claude.ai/artifact/28Ux2wTUAGXy8dP3szoyRj), beams of light on dark cards in bronze, silver, gold and platinum. look at it first, then make its cover in code (svg, css or canvas). its terminal look of today is leaving: no green text, no scan lines
2. **atelier** — our own studio where art gets made. **a drawing**, flat or inked, made by hand in svg: no 3D, no cartoon scene
3. **speak** — one key reads any selected text aloud. **Blender again, one step bolder** than the four: `run.sh` and `stage.py` are ready, a draft takes 2 s, a final 6 to 10 s

## how

- work on the canvas «cv website v2», https://claude.ai/artifact/PuoqHR4j7WGhAUq64XnQLP: a new row under everything, named «covers», one board a take, and each board shows the picture **inside the glass, with the site's words over it**. nothing else on that canvas moves
- for each cover: sketch two ideas cheaply, pick one, then at most three rounds of look and fix. look at every picture yourself, at its real size, before you show it
- Opus or Sonnet helpers, no Fable. files go to `~/projects/studio/designs/cv/takes/covers/<app>/`, with a short `notes.md` for whoever draws next
- the site's repo is not touched, nothing deploys, no push. `trash`, never `rm`. port 5181 is his own vellum
- git: commit only your own files in studio, there are changes of others in it

## after each cover

stop, and tell dima in your chat, three lines: a link to the board, how it was made and how long it took, and «please read your credit number». go on only on his answer. **at $480, or if the next cover wouldn't fit, stop for good.** a cover that isn't good after three rounds stays as it is, with a line on why: that is an answer too

## at the end

one message to the running session `🦉 clio`: the boards, the minutes and the dollars for each way, which way you'd use for the next covers and why, what was not checked
