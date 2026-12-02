---
dies-when: clio has told dima how resume works and what a reboot costs (FRM-730's after-merge step) — then delete
---

Ticket: FRM-730

# herdr thread resume — can a Claude Code thread come back by itself

probed 2 Dec 2026 on herdr-core 0.1.23 (source at tag `v0.1.23`, [d2148434](https://github.com/herdrdev/herdr-core/tree/d21484342a1431b018f41e753b328ad049983649)), Claude Code 2.1.334. every case ran on threads the probe started; the loss and core cases ran on a scratch core (its own `HC_SESSION` and state folder), never on dima's core. answer: **holds**.

## 1. where herdr restores, and when

- not only at core start. a kept terminal whose program is lost goes pending, and `recover_kept` starts it again both live (after a retry delay) and at the next core start: [kept.rs#L51-L101](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/kept.rs#L51-L101)
- a loss is one of: `holder_lost`, `stopped_by_restart`, `server_stop`, `host_shutdown`, or `signaled` (died by a signal with no exit code); `exited` and `killed` are final: [terminals.rs#L344-L370](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/terminals.rs#L344-L370)
- a `signaled` first process keeps its resume command only for SIGHUP and SIGTERM; any other signal clears it (`drop_root`, same lines)
- it resumes only when the program that announced is gone: an owner still alive is never started twice: [resume.rs#L195-L199](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume.rs#L195-L199)

## 2. the sequence

`ESC ] 7577 ; pid=<pid>:time=<unix seconds>:argv=<b64>,<b64>,…[:cwd=<b64 absolute dir>]:mac=<hex> BEL` (or `ESC \` in place of BEL), where `mac` is sha256 of `<body>:<OSC7577_TOKEN>` and the body is everything before `:mac=`. `clear=1` in place of `argv` clears it. the time must be within 60 s of the core's clock, `argv[0]` a bare command or an absolute path, at most 64 args: [protocol.rs#L108](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume/protocol.rs#L108), [#L193-L287](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume/protocol.rs#L193-L287). herdr's own reporter: [tests/resume.rs#L10-L22](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/tests/resume.rs#L10-L22).

- `pid` names the program to resume, not the writer: it must be alive, the same user, and the terminal's first process or a descendant of it ([resume.rs#L109-L132](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume.rs#L109-L132)). so a hook may announce for the Claude Code process above it
- each terminal gets its own `OSC7577_TOKEN` in its environment; a report with another token is dropped silently
- 📌 a zsh script that writes `pid=$p:time=` sends `pid=<p>ime=`: zsh reads `$p:t` as a modifier. the report then fails its check with no word anywhere. braces: `${p}`

## 3. the sender that works

a `SessionStart` hook. Claude Code's tool and hook shells have no tty (`ps` shows `??`), so the hook finds the Claude Code process among its ancestors, writes the report to that process's tty (`/dev/ttysNNN`), and names that process in `pid`. herdr reads it as the program's own output. proven on scratch thread 1 on his core and threads 3–5 on the scratch core: herdr's saved command read `claude --resume <the session id> …` each time.

- the start door alone cannot do it: a report sent before `exec claude --session-id <id>` stays true for the first id, but nothing re-sends after a `/clear`, so a door-only report resumes the cleared session
- the hook fires on every `SessionStart` source: `startup`, `resume`, `clear`, `compact`; each re-announces, so the saved command always names the live session

## 4. `/clear` and a second wind

- `/clear`: a new session id (ccd6e254 → 0416a360 on scratch thread 1); the hook fired with source `clear` and herdr's saved command moved to the new id. a thread door-started, cleared, then lost returns on the cleared (new) session
- a second wind is a compaction: `/compact` on scratch thread 5 kept its id (643363c8); the hook fired with source `compact` and re-announced the same id
- 📌 a slash command reaches a thread only through `hc keys` (typed); `hc send` wraps text as a message, and the thread reads `/clear` as words

## 5. the cases

each recorded with `hc get <t> --json` after, and herdr's saved command:

- **its own pid killed** (SIGHUP to the pid captured at spawn, his core, scratch thread 1): Claude Code catches the hang-up and exits with a code, so herdr records `reason: exited`, `state: finished`, no saved command: a stop, not a loss. a SIGKILL would be `signaled` and would clear the command (§ 1), returning a shell. so a killed Claude Code pid never resumes; the losses that do are below
- **holder lost** (the scratch core's holder killed, pid read from that core's `server status`, it held only the scratch thread): the thread came back in seconds as `claude --resume 4453dea7… --model haiku --settings …`, same session id, same folder, `state: live`; the hook re-announced with source `resume` and the new pid, `rearmed: true`; with no `-n` in the resume command, the revived pid's `~/.claude/sessions/6787.json` still read `"name":"frm730 probe 3"`, so a resume keeps the thread's name and the door leaves `-n` out (it would undo a later `/rename`)
- **core restart** (`hc server stop`, then `start`, on the scratch core): at the stop herdr kept `reason: server_stop`, `state: live` and the saved command; at the start it resumed `claude --resume 4453dea7…` again
- **clean `/exit`**: `reason: exited`, `exit_code: 0`, `state: finished`, no saved command
- **`hc kill`**: `reason: killed`, `state: finished`, no saved command

herdr tells a stop from a loss by itself: an ordinary exit and a kill are final, and an announcing program that exits drops its command after a 2 s grace ([resume.rs#L16](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume.rs#L16), [#L206-L216](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume.rs#L206-L216)). no door needs its own stop path. a program lost again within 10 s of a resume loses its command, so a crash loop ends in a shell ([#L169-L175](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume.rs#L169-L175)).

## 6. a second process on a revived id

herdr never starts one: it resumes only when the announcing process is gone (§ 1). what can start one: a hand `claude --resume <id>`, or `clio-revive.sh` on a thread herdr already revived, since its guard reads the role's record and a herdr-revived thread has none (the spec's after-merge line covers it).

## 7. a revived thread's first turn

scratch thread 3, revived by the holder loss, its first turn a minute later: 63,859 tokens read from cache, 16,319 written. the hooks that ran at the revive: `SessionStart` with source `resume` (the probe's announce, in its log); `UserPromptSubmit` added its context on the turn, as on any turn.

the prompt cache lives on Anthropic's side and expires by time (about an hour idle for our threads), not by a reboot: a quick reboot of threads used within that window should read warm, as scratch thread 3 did above. a downtime past the window writes each thread's whole context again. inference, not measured: the 9 Claude Code threads live on his core at 16:23 held about **2.8M tokens** of context together (largest: wing 1, 572k; clio, 342k), all written fresh on their first turns after a reboot past the cache window.

### a real reboot, measured 2 Dec 19:41–19:43

his Mac rebooted at about 19:41; two marked threads came back by themselves, no hand restart:

- main clio (`t1cs`, Opus 5.5, its resume announced by hand since its tab predates the mark): first turn 19:43:24, **261,555 tokens read from cache, 13,978 written**, about 95 % warm
- a haiku probe (`t1db`, door-marked by `env HERDR_RESUME_FLAGS`): first turn 19:43:33, **84,860 read, 512 written**, fully warm
- so a reboot inside the cache window costs only the new turn's tokens, as § 7 inferred
- the probe had no herdr name or tab before the reboot either: it was started by a bare `hc run --bg`, skipping the summon door's tab placement, so herdr's sidebar never listed it; the resume itself kept everything it had. its process runs under a login zsh (`argv: zsh -l`, `foreground: claude --resume …`)

## 8. the fleet's size

- his core at 16:23: 17 live terminals, all kept (`keep: true`); 9 run Claude Code, 6 a shell, 1 python. none announces a resume command today, so a loss returns all 9 as shells
- a worktree thread's folder: herdr resumes in the announced folder only if it still exists, else it starts a shell ([launch.rs#L25-L27](https://github.com/herdrdev/herdr-core/blob/d21484342a1431b018f41e753b328ad049983649/crates/herdr-core/src/resume/launch.rs#L25-L27)). `git worktree list` showed 8 trees, this lane's among them: a decamped tree's thread comes back as a shell
- a reboot: macOS shutdown is a loss (`host_shutdown`), and recovery runs when the core next starts; Herdr.app starts a stopped core. that a real reboot brings the threads back is an inference from the core-restart case, until a reboot on his word

## for slice B

- the door marks its thread by running `env HERDR_RESUME_FLAGS='<its flags>' claude …` inside `hc run --keep` (`hc run` has no env flag, and hands its child no caller env), and the hook announces only for a marked thread: a plain terminal announces nothing
- the resumed argv carries the door's own flags (`-n`, `--model`, `--effort`, `--remote-control`) plus `--resume <id>`, never the first task
- exit line 3's «its captured pid is killed» cannot revive (§ 5): the loss a test can cause is a holder loss on a scratch core

**holds**
