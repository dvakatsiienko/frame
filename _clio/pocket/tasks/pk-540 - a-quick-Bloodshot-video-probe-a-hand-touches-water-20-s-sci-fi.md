---
id: PK-540
title: 'a quick Bloodshot video probe: a hand touches water, 20 s, sci-fi'
status: open
assignee: []
created_date: '2026-12-31T09:20:42Z'
updated_date: '2026-12-31T10:57:02Z'
field_updated_at:
  content: '2026-12-31T10:57:02.285Z'
labels:
  - s
dependencies: []
priority: now
type: task
ordinal: 9100
workflow_history:
  - at: '2026-12-31T09:20:42Z'
    status: open
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-540:W1 (2026-12-31 inbox, dima): a quick Bloodshot video probe: a short scene, a human hand slowly travels through some space and touches a water surface on the other side; the surface ripples and sends out waves. one touch, one round of waves. the clip is 20 s at most.

PK-540:W2 (2026-12-31 inbox, dima): the setting: propose it yourself. i like sci-fi.

PK-540:W3 (2026-12-31 inbox, dima): what i want: test drive whether this tool can stay as our performant video creation tool.

PK-540:W4 (2026-12-31 inbox, dima): what i want: high video quality, high iteration speed, low cost.

raw drop (2026-12-31 inbox, dima): Quick bloodshot video probe. make a short scene with human hand slowly traveling through some space and «touching» the water surface on the other side. that surface goes rippled, creating «waves». touch happens one time, one time of waves goes out. video clip 20s tops.

raw drop (2026-12-31 inbox, dima): setting - propose yourself. i like sci fi.

raw drop (2026-12-31 inbox, dima): what i want:

raw drop (2026-12-31 inbox, dima): - test drive if this tools can stay as performant video creation tool.

raw drop (2026-12-31 inbox, dima): - i want high video quality, high video creation iteration speed, low cost.

closes when: he has watched the clip and said keep or drop on Bloodshot

the measure: minutes and cost per take are logged, first frame and each redo, since he asked for high iteration speed and low cost

PK-540:W5 (2026-12-31 11:57, dima, o9 steer): the video goes after the previous part is solved, once the researches are settled? ❓

PK-540:W6 (2026-12-31 11:58, dima): research Bloodshot as well, so you already know how to use it properly, and look for alternatives: other tools that perform no worse than Bloodshot, or better.

proposed to him 31 Dec 12:2x (clio): The Sea Door. an old dark ship, a round dark metal frame holding an upright sheet of water, evening sea light behind it; a bare hand drifts in from the left past floating drops, its reflection comes to meet it, one fingertip touches once, one ring runs out and bends the light, at the rim small lamps wake one by one. 12 s, 24 fps, 1080p. same hand (MPFB) and scene in Blender and Bloodshot, one still each at the touch, his pick makes the clip. alextech test, 29 Dec, M2 Ultra, seconds a frame: metal logo 2.2 Bloodshot / 3.6 Blender, glass with liquid 16.1 / 5.5, water 11.3 / 5.8

PK-540:W7 (2026-12-31 12:19, dima): i don't like old dark ships, anything else for the place?

PK-540:W8 (2026-12-31 12:19, dima): take this hand as the hand reference. (his photo: ~/.local/share/art/water-touch/hand-reference.jpeg)

31 Dec 12:21 (clio): setup log. Bloodshot v0.1.1 + toolchain: 1 min in all, its example built in 24 s, one still 5.8 s; source in ~/.local/share/art/water-touch/bloodshot-src. MPFB installed in Blender 5.3.1; the hand stands posed there (hand_build.py, hand_pose.py, hand.blend, draft/sheet.png), a draft 2 s. left: tendons, knuckles, skin, nails after his photo, then his place (orbit o3), then a still in each tool

PK-540:W9 (2026-12-31 12:22, dima): i like both the white station and the lone gate.

PK-540:W10 (2026-12-31 12:22, dima): take my picture as a reference of the setting for the scene: not a copy, only the overall look; combine it with your ideas and shape a best of all I liked. (the picture: ~/.local/share/art/water-touch/setting-reference.jpg)

31 Dec 12:36 (clio): both stills of The Bright Gate, ~/.local/share/art/water-touch/both.png. Blender scene from nothing 12:24 to 12:30, 5 drafts of about 13 s; full HD 98 s on 4 cpu threads, 9.6 s on the graphics card (render alone, 128 samples). Bloodshot port 12:31 to 12:36, same shapes and sky exported from Blender, builds 7 s; full HD 6.6 s at 128 samples, 12.7 s at 256 (whole command); noise not matched. found: Bloodshot's camera_visible false also hides a thing seen through water; its film look greys the whites

PK-540:W11 (2026-12-31 12:45, dima): here are more hand photos. (~/.local/share/art/water-touch/hand-reference-2.jpeg)

PK-540:W12 (2026-12-31 12:45, dima): remove the moon, it's not needed; slightly more details in the background.

PK-540:W13 (2026-12-31 12:45, dima): make the water surface look more like water.

PK-540:W14 (2026-12-31 12:45, dima): make the hand more detailed, less glossy and fake.

PK-540:W15 (2026-12-31 12:45, dima): and ok, go make it live via Blender.

PK-540:W16 (2026-12-31 12:47, dima): after all of this, how do you think, do we need a skill for making videos? We have something for b-rolls, but I think that's different? ❓

PK-540:W17 (2026-12-31 12:47, dima): I have that app that hides the macOS live activities, remind me its name. I want its menu bar icon gone. (Disbar; it was closed, opened 12:49, the icon is gone)

PK-540:W18 (2026-12-31 12:55, dima, o4 steer): the art skill's description should tell that it also helps create videos, so you call it correctly when I ask for a video?

PK-540:W19 (2026-12-31 13:02, dima, on the rough clip): the scene is ok, the water is ok. The ripples are off, barely noticeable: the water itself should be calmer, so the ripples are more visible.

PK-540:W20 (2026-12-31 13:02, dima): the hand is the most off here. It is very bare and looks artificial.

PK-540:W21 (2026-12-31 13:02, dima): the hand's movement is the worst part, it is like a prosthesis. Can you make it more alive, like a real hand? ❓

PK-540:W22 (2026-12-31 13:05, dima): render the new video in the background, and let's go on with the planning.
<!-- SECTION:NOTES:END -->
