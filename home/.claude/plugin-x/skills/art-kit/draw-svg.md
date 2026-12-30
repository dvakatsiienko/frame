# draw-svg — a picture made of code

seeded shapes in svg, flat or lit like paper. the idea and the brief come first, from [SKILL.md](SKILL.md).

## the look comes from a recipe, not a library

Foxglove Hollow uses no library at all (`~/frame/docs/research/art-studio-tooling.md`):

- one seeded generator drives every choice, so a new seed recuts the whole scene
- `trace()`: split every edge about every 7 px and nudge each point sideways, the hand-cut edge. a perfect circle or rectangle reads as clip-art
- 7 to 9 layers or more, pale at the back and dark at the front; for paper, each with two shadows: a 1 px light rim on top and a soft shade below, scaled by depth
- a noise tile over every sheet as grain, a vignette, one glow
- a library of shape functions (`pine`, `fern`, `mushroom` …) on the same seed
- one material carries the picture: the trout harbour is wood inlay, and its grain draws the sky, the water and the rings

## how much of it

- a full window holds thousands of shapes: the trout harbour has about 99,000 points, the fox page 42,000, the bare first itrout logo had 145
- a tiny spot holds a few big shapes, one strong subject and a word that reads at real size. his words on six rich drafts for a 330 × 48 logo: «that's too much», too dark, too noisy, too realistic for a flat app
- both themes are drawn, day and night, unless he asks for one

## icons and favicons

- draw on a grid of size/16 units and check the pixel view at 16 px before any polish: half-pixel pills, a shadow smearing a gap and an off-grid sun cost the atelier favicon most of its rounds (#117)

## traps

- a filter rect over the whole canvas paints a faint box around a transparent sign: clip the grain to the shape
