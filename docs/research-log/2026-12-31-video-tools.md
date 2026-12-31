---
date: 2026-12-31
query: Bloodshot: how to use it well, and which tools make short videos as well or better
wish: PK-540
topics: video-tools, bloodshot, art
papers: no — picking and learning a video tool, not how something is built
verdict: Blender for the hand and the clip, Bloodshot as the challenger, on his yes
look-again-when: a Bloodshot release after v0.1.1, or his clip is made
follows: none
---

lanes: exa, parallel. raw: `~/.local/share/research-lanes/video-tools/2026-12-31-bloodshot/`. follows [bloodshot-vs-blender](../research/bloodshot-vs-blender.md)

- both lanes: build the hand, the touch and the one ring in 3D; no video model is trusted with «one touch, one ring»
- Bloodshot has a ripple field and real water material, but no bundled realistic hand and no example with a hand; a simple 1080p frame takes 1.2 to 1.7 s on an M4 Pro, so 20 s at 30 fps is about 12 to 17 minutes before the harder scene
- `--resume` and `--audio-copy` were fixed on 28 Dec; v0.1.1 is still the latest release
- one outside test: faster than Blender on a metal logo, slower on glass and liquid ([29 Dec](https://www.alextech.ai/en/blog/bloodshot-vs-blender-tested-logos-glass-water-fire/), not opened by us)
- a hand: a rigged CC0 pair on BlendSwap with no skin texture, or MPFB, Blender's free human maker
