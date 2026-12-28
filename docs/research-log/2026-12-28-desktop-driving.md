---
date: 2026-12-28
query: Best tools for an AI agent to drive a Mac desktop and to drive games (state of 28 December 2026)
wish: none
topics: desktop-driving, games, ai-agents
verdict: desktop, agent-desktop stays, Peekaboo lost our 14 Dec trial and earns only a narrow retest; games, the game's own door first, real keys in front second, a virtual pad third
look-again-when: Peekaboo is measured here, or Claude Code can pre-approve apps for computer use
follows: 2026-12-28-games.md
---

- his rule: full coverage and no permission stop first, speed second; a cli over an mcp
- lanes: exa, parallel, an opus source lane that read the repos; nothing was installed or run by them. the raw files: `~/.local/share/research-lanes/desktop-driving/2026-12-28-mac-and-games/`
- they split on the desktop pick: exa agent-desktop, parallel Cua Driver, the source lane [Peekaboo](https://github.com/openclaw/Peekaboo) 4.11.1 (MIT, in homebrew core, cli, background keys, `press --hold`, screenshots, no per-app prompt found in its code)
- 📌 the lanes did not know our own trial, 13–14 Dec, Peekaboo 4.9.12 (FRM-667, told by clio): 7 of 10 tasks against agent-desktop's 8, a read 452 ms against 157, 14 of 200 typed lines landed, false success and false errors. a retest of 4.11.1 covers those and a held key
- [Cua Driver](https://github.com/trycua/cua) is out for now: no key hold ([#9938](https://github.com/trycua/cua/issues/9938)), telemetry on by default
- no independent speed number exists for any mac driver
- measured here on 28 Dec, median ms, background, Calculator and TextEdit: OpenSkydive 113–301, Freefall 222–561, agent-desktop 294–887; all correct. OpenSkydive refuses terminals and password managers in code; Freefall's cli takes no screenshot
- Claude Code's computer use has no documented pre-approval of apps ([docs](https://code.claude.com/docs/en/computer-use), [#86649](https://github.com/anthropics/claude-code/issues/86649)), so it is out for unattended work
- why no tool moved GTA IV in the background: SDL3 passes a key down only to the window in focus (`SDL_cocoakeyboard.m:614`); the port builds on SDL3 (inference, not traced)
- game agents mostly skip the screen: Pokemon through an emulator, Factorio through its server, Minecraft through a bot api; NitroGen and Cradle stop the game while the model thinks
- a virtual gamepad on apple silicon: [OpenJoystickDriver](https://gitlab.com/xte/openjoystickdriver/OpenJoystickDriver) 0.9.3, signed, sticks, a cli; 6 stars, its old github links are dead, so its code is read before any install
- overnight numbers: macos 27 ships `metalperftrace`, which reads frame data after the fact as json; MarkBench has no mac path
- unattended: the mac stays logged in, awake and unlocked; screen recording may ask again about once a month
