---
dies-when: a video tool is picked for the Speak landing
---

# bloodshot beside blender: park it

Ticket: none

every link was read on 28 Dec 2026, unless another date stands beside it. «?» marks what is not verified. "my view" marks a judgement, not a fact.

**the short of it:** park Bloodshot. keep Blender for covers. make the Speak promo with HyperFrames, and use Blender for one hero shot if it needs one.

## 1. what it is

Bloodshot is a free tool where a film is written as code, and it renders the picture and the sound together ([readme](https://github.com/anomalyco/bloodshot#readme)). it covers 3d, flat motion graphics, editing and sound, and it ships a skill so an AI agent can do the writing ([skill](https://github.com/anomalyco/bloodshot/blob/dev/skills/bloodshot/SKILL.md)).

## 2. better for videos: bloodshot or blender

for a short promo with text, shapes and sound, Bloodshot is the better fit. for a film that lives on 3d, stay with Blender.

why Bloodshot wins on short promos:

- text, timeline, sound and export sit in one place, and picture and sound share one clock ([readme](https://github.com/anomalyco/bloodshot#readme))
- a check looks at every frame for jumps, overflow, contrast and loudness before a render ([0.1.0 changelog, 25 Dec 2026](https://github.com/anomalyco/bloodshot/blob/dev/changelog/0.1.0.md)). this helps an agent, which can't watch a video
- one outside test: Codex made an 11.4 second film timed to a voiceover in about 15 minutes, with no fixes. the writer calls his two films "a smoke test". he ran it on Linux, not a Mac ([Sulat, 26 Dec 2026](https://news.sulat.com/2026/12/26/bloodshot))
- a Claude agent made a clean 31 second logo film for a real company ([mujez-film](https://github.com/ahmedsabryfr/mujez-film))

why Blender still holds 3d:

- it renders from the command line with no window ([manual](https://docs.blender.org/manual/en/latest/advanced/command_line/render.html))
- Cycles uses the Apple silicon GPU, with ray tracing and denoising on it ([manual](https://docs.blender.org/manual/en/latest/render/cycles/gpu_rendering.html))
- EEVEE is the fast engine, and it can do final renders too ([manual](https://docs.blender.org/manual/en/latest/render/eevee/index.html))
- even Bloodshot's makers mixed tools: a teaser of 22 Dec 2026 was made with "Opencode + image gen + baku + blender + bloodshot" ([gsimone on X, 22 Dec 2026](https://x.com/Gsimone/status/2135322282876662228))

### the speed claim

- the corrected numbers for one Suzanne (the Blender monkey head): Blender 1,491 ms, Bloodshot 319 ms. that is 4.7 times faster. the correction came with the brief, I did not open the post «?». it fits the video, which says 690 first, then 1,491 and "4.7 times" ([video, 27 Dec 2026](https://youtu.be/zUuILtMaCNQ), local transcript.txt, line 9)
- the video says the makers' own small print shrinks this once Blender's startup time is taken out: 3.9 times on Suzanne, and only 1.5 times on the Cornell box (same video, line 13)
- **equal quality is not proven.** the makers show side by side crops, but people in the replies asked for the same shot at the same quality (same video, lines 9 and 11)
- a code search of the repo for "suzanne" found nothing, so I found no scene or settings to repeat the test
- it ran on an M5 Ultra, on the makers' own scenes (same video, line 13). the gain on an M4 Pro is unknown «?»
- for covers the speed hardly matters: the last Blender covers took 10 to 45 s each (`/Users/dima/projects/studio/designs/cv/takes/covers/README.md`)

## 3. drawings as beautiful as blender

**no, not as a tool to count on today.** the engine can get there. one film proves it. the everyday results do not.

I looked at real frames from five Bloodshot films:

- **the canal crash** ([still 2](https://github.com/jackdnl/mokum-trailer/blob/HEAD/still-2.jpg), [splash](https://github.com/jackdnl/mokum-trailer/blob/HEAD/extra/still-6-plons.jpg)): the best by far. a red Volvo flies over an Amsterdam canal, with good light, water and brick. at full size it still looks close to a photo. the splash is weaker, it reads as noisy specks. this one stands beside good Blender work
  - but it is a big production: 28.8 GB of files for the wide film, and "hours of work" to render ([readme](https://github.com/jackdnl/mokum-trailer), [guide](https://github.com/jackdnl/mokum-trailer/blob/HEAD/archive/README.md)). many of its parts were prepared with Python scripts, outside Bloodshot. where the car and city models came from is not clear to me «?»
- **the official cup** ([preview](https://github.com/rbalage/bloodbank/blob/HEAD/previews/film-celadon.jpg)): soft, clean light, but plain. it looks like a first Blender lesson
- **orbital decay** ([preview](https://github.com/rbalage/bloodbank/blob/HEAD/previews/film-orbital-decay.jpg)): decent fire, but the earth is blurry and the parts are simple. it looks like an older game
- **mujez** ([contact sheet](https://github.com/ahmedsabryfr/mujez-film/blob/HEAD/film/contact-sheet.jpg)): flat, bold and tidy. good motion design, but not the look he liked in Blender
- **copper relay and the bloodbank showcase** ([folder](https://github.com/rbalage/bloodbank/tree/HEAD/previews)): one is thin lines and dots, the other is loud red neon with text too small to read

beside them I looked at three of his own Blender renders:

- the vinyl record and the keycap (`/Users/dima/projects/studio/designs/cv/takes/blender/record.png` and `key.png`), and the metal globe (`/Users/dima/projects/studio/designs/cv/takes/covers/trophy-sys/blend-voyage-r3.png`)
- the record and the globe have finer detail and richer metal than any Bloodshot frame here except the canal. an agent script made them on this Mac
- this is not a fair race: different scenes, different makers, my eye only. nobody I found drew the same cover in both «?»

## 4. risks

- **age:** the repo is 3 days old, made on 25 Dec 2026. it has about 5,300 stars, 58 open issues and pull requests together, and commits landing all day ([repo](https://github.com/anomalyco/bloodshot))
- **licence:** MIT, free, also for paid work ([licence](https://github.com/anomalyco/bloodshot/blob/dev/LICENSE)). no risk here
- **breaking changes:** certain. the readme says it "will change a lot, with no backward compatibility before 1.0" ([readme](https://github.com/anomalyco/bloodshot#readme)). a film made now may not build later
- **bugs that hurt a render:** `--resume` can mix frames from different settings without a word ([#467](https://github.com/anomalyco/bloodshot/issues/467), open, 28 Dec 2026). `--audio-copy` can drop most frames and still report success ([#469](https://github.com/anomalyco/bloodshot/issues/469), open, 28 Dec 2026)
- **Mac support:** good. Apple silicon is a main target, and building films needs macOS 15 or newer ([setup](https://github.com/anomalyco/bloodshot/blob/dev/docs/setup.md)). I found no report for macOS 27.3.1 or an M4 Pro «?»
- **what it needs:**
  - the small app only is a 7 MB download ([0.1.1, 25 Dec 2026](https://github.com/anomalyco/bloodshot/releases/tag/v0.1.1)). it views films, it does not build new ones
  - to make films you need the whole repo, Apple's command line tools, and a pinned copy of Blood ([setup](https://github.com/anomalyco/bloodshot/blob/dev/docs/setup.md)). that copy is a 130 MB download ([Blood 0.0.23, 25 Dec 2026](https://github.com/anomalyco/blood/releases/tag/v0.0.23))
- **Blood itself:** not heavy, but young. its site says "early pre-alpha" and warns that its cryptography is unaudited ([blood-lang.org](https://blood-lang.org)). Bloodshot keeps its own copy inside the project folder, so the site's installer is not needed ([setup](https://github.com/anomalyco/bloodshot/blob/dev/docs/setup.md))
- **few outside opinions:** Hacker News had one comment by name, written before the launch ([22 Dec 2026](https://news.ycombinator.com/item?id=51013950)). on reddit a studio says it installed both tools and made a small robot, with no numbers in the part I could read ([KadoStratify](https://www.reddit.com/r/KadoStratify/comments/1yvl8lt/we_tested_blood_and_bloodshot_could_codefirst_3d))

### one risk on blender's side

- the official Blender MCP server runs AI-written code "without any guards", and Blender advises a virtual machine or a computer with no private data ([Blender Lab](https://www.blender.org/lab/mcp-server/))
- the well-known community one is [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender), with 42,000 stars. it is not from Blender
- neither is needed: his covers already come from plain Python scripts run by an agent. those scripts run AI-written code on his Mac too

## 5. verdict

**park.** nothing to install now.

- why not now: it is 3 days old, it promises to break, and Blender already gives the covers he likes
- why not skip: the canal film shows the engine is strong, it is free, and it is built for agents
- **the one trigger:** a promo is really needed that must mix 3d, moving text and sound in one film, and HyperFrames plus a Blender clip can't do it well

## 6. the speak landing promo

**pick HyperFrames today.** this is my view. I read its docs, I did not test it or judge its videos «?».

- the promo is mostly the app's window, words lighting up as they are read, and a voice. that is web-style motion, not 3d (my view)
- you write HTML and CSS, which is his daily work. it has skills for Claude Code, and it lists product demos and launch videos from a screen recording as a use ([readme](https://github.com/heygen-com/hyperframes#readme))
- it is free with no conditions on company size, Apache 2.0 ([licence](https://github.com/heygen-com/hyperframes/blob/HEAD/LICENSE))
- it needs Node 22.19 or newer and FFmpeg ([readme](https://github.com/heygen-com/hyperframes#readme)). both are on this Mac already (checked 28 Dec 2026: node 26.15.1, ffmpeg from Homebrew)
- it is young too: the repo dates from March 2026, and the version is 0.10.80 ([repo](https://github.com/heygen-com/hyperframes))
- if one beautiful 3d moment is wanted, render it in Blender and drop the clip in. Blender 5.3.1 is installed

the others, in brief:

- **Remotion:** the safe second choice. React, started in 2020, and free for one person, paid work included. companies over 3 people pay ([licence](https://github.com/remotion-dev/remotion/blob/HEAD/LICENSE.md)). take it if he would rather write React than HTML
- **Motion Canvas:** MIT and free, but slow now: the newest release on GitHub is an alpha from February 2025 ([releases](https://github.com/motion-canvas/motion-canvas/releases))

## not verified

- the benchmark post and its correction on X. one try at the author's page gave nothing useful
- whether Blender and Bloodshot had equal quality settings in that benchmark
- Bloodshot on this Mac: nothing was installed, built or run
- the same picture drawn in both tools

<!-- end -->
