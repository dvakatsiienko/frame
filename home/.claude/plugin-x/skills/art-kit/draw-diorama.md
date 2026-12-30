# draw-diorama — layered paper, the art set

the art set for frame, his profile and bytes, drawn as paper dioramas in atelier. a diorama for anything else takes the technique from here and its own idea and palette. the idea and the brief come first, from [SKILL.md](SKILL.md); the paper recipe (layers, cut edges, two shadows, grain) is [draw-svg.md](draw-svg.md)'s. how good dioramas are drawn elsewhere is a vector of `refresh-art-kit`.

## the want

dima's words, 2026-09-25:

- «trace what you are doing is to then think about how to automate what we are doing
  eventually, but not yet, because we are still figuring out a recipe.»
- «i want an approximate, or even a higher, level of detail … so the design decision is
  consistent» across the profile, frame and bytes

## where it lives

- `~/projects/bytes/apps/atelier/art/` — the bible (`story.md`, `dino.md`), `palette.ts`, the generators (`paper.ts`, `flora.ts`, `props.ts`, `crew.ts`), a module per scene
- `~/projects/bytes/apps/atelier/AGENTS.md` — the studio: add a piece, shoot, compare, ship
- the first studio page, day and night, v1 beside v2: https://claude.ai/artifact/4YAEdDqeH5SrSCUWnkB13h

## the set's own taste, his steers

- quiet: few flowers, ferns and foliage instead; no cheer, Oles stern, no smiley on Dym; the dino is the polished v1 rex, never the happy one
- the profile's hero is the settled homestead; a fire circle belongs beside the cabin, never on the path
- light is day and dark is night on every piece; by night the lights glow warm, by day the colours stay exact
- a tool panel is designed: lil-gui «have ugly selector»

## how to draw one

1. the bible first: `story.md`, then `dino.md`, then `palette.ts` as tokens for day and night
2. look at what exists as one contact sheet and judge it by eye
3. a character is judged alone at 2× before it goes into a scene
4. render, read the shot beside the reference at the same size, write the ranked gaps, make one bounded change, render again: about 5 s a look, two to four a piece, day and night side by side. rounds stay private, dima sees takes
5. one scene is finished to the bar before the set spreads; «mvp» never appears in an art brief
6. light it on the stage: the scene split into depth sheets, a sun casting soft shadows between them, paper fibre, fire and window lights, bloom at night. tone mapping, eight bakes compared: exact wins by day, agx washes the day grey, neutral is richer by night, aces is the moodiest night
7. the next lit scene is drawn twice, on the stage and in [Blender](draw-blender.md), and he compares them (28 Dec: «try out blender + atelier next time we draw some scene there»)
8. svg or raster is decided per piece by weight: the homestead by day is 199 KB as svg, 115 KB as a 2× webp

## motion

- fireflies, embers, birds, drifting clouds, a slow camera; whole-number frequencies over t ∈ [0, 1), so the loop has no seam
- it ships as an animated webp (36 frames, 406 KB); apng was 28 MB and dropped
- motion is opt-in on the live stage: a nonstop render loop keeps the graphics card busy

## traps

- a circle of warmth painted in the svg reads as a solid dome in 3d: drop it there, a point light does the job
- a group and its child both given the same z doubles the depth, and the birds sat behind the sky: extras are built at z 0, only their group is placed
- sky and far mountains receive no shadows in the raster, or the edge pines paint the sky
- three.js `PointsMaterial.size` is `size × (canvas height / 2) / distance`: at 20 units away 0.16 draws about 2 px, so size a point in world units for the bake height, then check the preview
- the dev server hot-reloads while a loop exports: leave its files alone until the export lands; a frame-to-frame diff with no spike proves it
- scene modules shared with the browser stay free of node apis: the font loads as a json import (`with { type: 'json' }`), never `readFileSync`
- `agent-browser wait <selector>` waits for a *visible* element, so an empty `#done` div runs the whole timeout: a page signals through its title, read with `wait --fn`

## runs

- 2026-09-25 · stage 0.03: panel, tone mapping, scene picker, bakes, day/night/drift loops
