# draw-blender — real light, metal, glass and water

Blender 5.3 is on this mac and runs without a window (`blender -b`). dima, 28 Dec: «use full Blender power to draw something really great». the idea and the brief come first, from [SKILL.md](SKILL.md).

## start from the kit

- copy `scripts/blender/` (`stage.py`, `run.sh`) beside your job; a scene is one `<name>.py` that puts its own folder on `sys.path`, does `from stage import *`, calls `start()`, `camera()`, `light()` and ends on `shoot('<name>')`
- `./run.sh <name> half` draws a draft, `final` the picture. it runs on the processor, 4 threads and nice, so dima can work or play; add `metal` for the graphics card when he's away (a draft about 2 s, a final 5 to 45 s)
- camera, light and material numbers that worked: `~/projects/studio/designs/cv/takes/blender/notes.md`
- a cover: `~/projects/studio/designs/cv/takes/covers/README.md` first, what 35 takes taught us

## what makes one strong

- a real scene with depth and a chosen camera, drawn fresh: a copy of a flat svg stays flat
- few warm glowing lights against dark, cool matter, and much quiet dark around one subject
- materials that catch light: dark metal, lacquer, wet skin, glass; water with volume, seen through its cut side
- real geometry for fine relief (grooves, pins, ridges); a bump map looks painted
- crisp, fine texture you could touch, quiet over loud, colour as a flavour and never neon: what he likes in the covers. a cartoonish or candy-coloured scene is his no
- it's judged on the ground it will stand on from the first sketch: «we are drawing in disconnected mode» is how a cover and its record spoiled each other
- code can find the shape and Blender light it: a shader writes the height map, Blender builds the same land

## inside a flat app

itrout is flat and calm, so a photo-like picture pops out there: soft matte shapes, his palette, gentle light, real reflections. the one he picked is an evening light with a few trees and small clouds.

## the engine

- Cycles, 512 samples for a final and 64 for a draft, OpenImageDenoise, 16-bit png
- view `Khronos PBR Neutral`; emission about 1 keeps a red red, 1.5 and up turns it pink
- the first Metal render ever compiles for about 5 minutes, once
- one render at a time
- a 16-bit final gets dither on its way to 8-bit webp or avif, or dark ramps band

**done when** the picture also passes [SKILL.md](SKILL.md)'s own done line on the ground it will stand on, light and dark.
