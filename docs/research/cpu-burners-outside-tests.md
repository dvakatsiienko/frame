---
dies-when: its fixes are applied and measured, and the facts that held are folded into docs/knowledge/cpu-overload.md
---

Ticket: FRM-525

# CPU burners on the dev Mac: research (2026-11-30)

Scope: the five questions in the brief. Sources were read on 2026-11-30. Commands below are proposals; none was run. Anything marked **inference** is my reasoning, not a quote from a source.

## 1. Biome LSP daemon (`biome __run_server`, 83 % of a core)

### What is known
- **This repo's config already shows the likely cause.** `biome.jsonc:12` has `"!.claude/worktrees"`, a single `!` (file read 2026-11-30). The extended preset turns on `vcs.useIgnoreFile` (`node_modules/biome-config-polished/config.jsonc:17-21`) and `"domains": { "project": "recommended" }` (`config.jsonc:142-143`).
- **A single `!` does not stop indexing.** The docs say `!` stops linting and formatting, `!!` keeps a path out of "any project-related operation", and "A file that is considered for project-related operations is **indexed**" ([configure-biome guide](https://biomejs.dev/guides/configure-biome/), read 2026-11-30).
- **The changelog says the same.** Force-ignore means "the scanner will not index files matching the glob, even in project mode … even if they are files that receive special treatment by Biome, such as nested `biome.json` files". `!!` arrived in **2.3.0**, which also deprecated `files.experimentalScannerIgnores` ([CHANGELOG 2.3.0, PR #7359](https://github.com/biomejs/biome/pull/7359), merged 2025-08-31).
- **Project rules turn off scanner targeting.** "If project rules are enabled, these optimisations don't apply" ([architecture › scanner](https://biomejs.dev/internals/architecture/), read 2026-11-30).
- **What that means here.** There are 15 worktrees, and each has its own `biome.jsonc` (`ls .claude/worktrees/*/biome.jsonc` → 15, 2026-11-30). So the daemon finds 15 nested roots and indexes them, while the agents keep rewriting files in them. **Inference.**
- **A residual bug remains even with `!!`, still open.** [#13416](https://github.com/biomejs/biome/issues/13416) (opened 2026-11-25, reproduced on 2.6.9 on 2026-11-27): a change to a config file inside a force-ignored folder, for example `ignored/worktree/biome.json`, makes the language server reload and rescan the whole project. The reporter hit it "as the number of isolated git worktrees inside a force-ignored (`!!`) directory grew". The fix, [PR #13417](https://github.com/biomejs/biome/pull/13417), was not merged as of 2026-11-30.
- **A related open bug.** [#10605](https://github.com/biomejs/biome/issues/10605) (open): every `workspace/didChangeConfiguration` causes a full rescan. One user measured 300–590 % CPU on an M1 ([#8240 comment](https://github.com/biomejs/biome/issues/8240), 2026-06-10).
- **A fixed bug.** The never-ending initial scan at about 350 % CPU ([#11520](https://github.com/biomejs/biome/issues/11520)) was fixed in **2.5.12** (CHANGELOG, PR #11533). Version 2.6.8 already includes that fix.
- **`node_modules` and `files.includes`.** `node_modules` can't be controlled through `includes`, and a single `!` is not enough to keep it out of indexing. A maintainer pointed to the scanner docs and the other option ([#7388](https://github.com/biomejs/biome/issues/7388), 2025-09-03). A maintainer also suggested `!!**/dist`-style force-ignores to cut traversal ([#8240](https://github.com/biomejs/biome/issues/8240), 2025-12-02).
- **Watcher options.** `--watcher-kind=recommended|polling|none` and `--watcher-polling-interval` (default 2000) have existed since **2.4.0** ([PR #8071](https://github.com/biomejs/biome/pull/8071), CHANGELOG 2.4.0). The env vars are `BIOME_WATCHER_KIND` and `BIOME_WATCHER_POLLING_INTERVAL` ([CLI reference](https://biomejs.dev/reference/cli/)).
  - With `none`, "changes to files aren't recorded anymore by Biome", which can affect rules that rely on updated types or paths (CHANGELOG 2.4.0).
  - The VS Code / Cursor extension exposes this as `biome.lsp.watcher.kind` and `biome.lsp.watcher.pollingInterval`, Biome 2.4.0+ ([biome-vscode package.json](https://github.com/biomejs/biome-vscode/blob/main/package.json), read 2026-11-30).
  - Your Cursor user settings set neither (`~/Library/Application Support/Cursor/User/settings.json`, read 2026-11-30). That matches the `--watcher-kind=recommended` in the process line.
- **What "recommended" means on macOS.** Biome uses the `notify` crate 8.2.2 ([Cargo.toml](https://github.com/biomejs/biome/blob/main/Cargo.toml)). Its macOS backend is "FSEvents (default) or kqueue" ([notify README](https://github.com/notify-rs/notify)). So `recommended` means FSEvents, and the daemon is one of fseventsd's clients.

### The root fix
1. **`biome.jsonc`: change `"!.claude/worktrees"` to `"!!.claude/worktrees"`.** This keeps the 15 nested roots out of the scanner. Available since 2.3.0, so 2.6.8 qualifies.
   - Keep the folder form without `/**`. [#11308](https://github.com/biomejs/biome/issues/11308) reported that `!!folder` did not prune the scanner on 2.5.6 while `!!folder/**` did, but it was closed without a repro, so this is «?». If CPU stays high, try `!!.claude/worktrees/**`.
2. **To blunt #13416 until PR #13417 ships, stop Cursor from watching the worktrees.** In `.vscode/settings.json`, add `"files.watcherExclude": { "**/.claude/worktrees/**": true }`.
   - VS Code's default excludes only `.git/objects`, `.git/subtree-cache` and `.hg/store`. The setting's own description says: "When you experience the file watcher process consuming a lot of CPU, make sure to exclude large folders" ([files.contribution.ts @ b58f330fbc](https://github.com/microsoft/vscode/blob/b58f330fbc/src/vs/workbench/contrib/files/browser/files.contribution.ts#L316-L331), 2026-11-25).
   - Whether this also filters the `didChangeWatchedFiles` notifications that Biome registers through LSP: **inference**, not verified.
3. **Last resort:** `"biome.lsp.watcher.kind": "none"` in Cursor settings. It removes the daemon's own FSEvents stream. The tradeoff is stale project-rule data after edits from outside the editor (CHANGELOG 2.4.0).
4. **Upgrade once #13417 is released.** Watch the [PR](https://github.com/biomejs/biome/pull/13417).

### How to verify on this machine (one command)
`ps -o pid,%cpu,cputime,etime,args -p "$(pgrep -f __run_server | head -1)"`

Run it before the change and about 10 minutes after; `%cpu` should fall from about 80 to near 0 when idle.

## 2. Spotlight (`mds_stores` 28 %, `mds` 10 %)

### What is known
- **System Settings › Spotlight › Search Privacy.** Documented by Apple for the macOS 27 guide ([Mac User Guide, mchl1bb43b84](https://support.apple.com/guide/mac-help/prevent-spotlight-searches-in-files-mchl1bb43b84/mac), read 2026-11-30; [Apple support 127550](https://support.apple.com/en-ca/127550), published 2026-08-25).
  - The only documented way to add an entry is a GUI click (Add button or drag).
  - No primary source was found for adding an entry from a shell. `mdutil -P <volume>` only *dumps* `VolumeConfiguration.plist` (`man mdutil`, macOS 27.2.1).
- **`mdutil -i off <volume>`.** Documented, but it works per **volume**, not per folder (`man mdutil`). It can be done from a shell:
  1. Move the repos to their own APFS volume (`diskutil apfs addVolume …`).
  2. Run `sudo mdutil -i off /Volumes/<that volume>`.
  - The volume approach is an **inference** built on the man page; not tested.
- **`.noindex` suffix on a folder name.** Works according to Howard Oakley ([Eclectic Light, 2026-01-06](https://eclecticlight.co/2026/01/06/exclude-or-include-items-in-backup-search-icloud-drive-and-quicklook-preview/); [2024-11-29, Sequoia](https://eclecticlight.co/2024/11/29/using-and-troubleshooting-spotlight-in-sequoia-summary/)).
  - **No Apple documentation found**, so this is reliable folklore. It can be applied from a shell by renaming.
- **Leading-dot (hidden) folder.** Excluded according to the same Eclectic Light articles. No Apple documentation found.
  - `.claude/` starts with a dot, so `.claude/worktrees` should already be skipped, and so should pnpm's `node_modules/.pnpm`. **Inference.**
  - If so, the mds load likely comes from non-dot paths: the main checkouts' top-level trees, build outputs and caches. **Inference.**
- **`.metadata_never_index`.** Reported as "no longer works in recent macOS" ([Eclectic Light 2024-11-29](https://eclecticlight.co/2024/11/29/using-and-troubleshooting-spotlight-in-sequoia-summary/)). An Apple Community user also reported it failing ([thread 256218179](https://discussions.apple.com/thread/256218179), 2025-12). Folklore; don't rely on it.
- **Search Privacy may not hold on macOS 26.** [Apple dev forum 845516](https://developer.apple.com/forums/thread/845516) (2026-09, no Apple reply) reports that Search Privacy did not stop results on macOS 26. It concerns search *results*, not indexing load. For macOS 27, «?».
- **Whether exclusion also stops `mds` from receiving change events for the excluded tree:** no primary source found.

### The root fix
Add `~/frame` and `~/bytes` (whole repos) to Search Privacy. This is one GUI click each; no documented shell route.

The shell-only alternative: a dedicated APFS volume for the repos with `mdutil -i off`. It is documented, but it means moving the repos.

### How to verify on this machine (one command)
`sudo fs_usage -w -t 20 -f filesys mds_stores mds | rg -o '/Users/dima/[^ ]+' | cut -d/ -f4-6 | sort | uniq -c | sort -rn | head -20`

This shows which trees Spotlight touches. `fs_usage` is a standard macOS tool, its man page was not read: «?».

## 3. `fseventsd` (22 %)

### What is known
- **How it works.** Per Apple, the mechanism is kernel code feeding raw events to user space, plus "a daemon which filters this stream and sends out notifications, and a persistent database which stores a record of all changes". Notifications are per directory, and multiple events are coalesced ([FSEvents Programming Guide, Technology Overview](https://developer.apple.com/library/archive/documentation/Darwin/Conceptual/FSEvents_ProgGuide/TechnologyOverview/TechnologyOverview.html), updated 2012-12-13).
- **Inference:** fseventsd's work grows with the number of changed directories and with the number of subscribed streams it must filter for.
- **Subscribers seen on this machine, each with a source:**
  - Biome daemon: FSEvents via notify (§1).
  - Cursor: "macOS: using `fsevents` services" ([VS Code wiki, File Watcher Issues](https://github.com/microsoft/vscode/wiki/File-Watcher-Issues), edited 2024-11-01).
  - Apple's backup (Time Machine): "the file system events API provides the foundation for Apple's backup technology" (FSEvents guide).
  - Spotlight reads the same kernel device (FSEvents guide).
  - Herdr watches worktree folders. Its `core/worktree.js:6-8` passes `core.fsmonitor=false` so its own reads don't trigger its folder watch (`~/.config/herdr-app/core/worktree.js`, read 2026-11-30).
- **Churn source.** About 10 agents write files in roughly 30 worktrees with their own `node_modules`, and run pnpm installs, test runs and `git` index writes. **Inference.**
- **Not found:** no primary source on fseventsd CPU tuning, and no current Apple documentation for the per-volume `.fseventsd/no_log` switch (not checked further).

### The root fix
Fewer subscribers on the hot trees:
1. Biome `!!` (§1).
2. Cursor `files.watcherExclude` for `**/.claude/worktrees/**` and `**/node_modules/**` (§1).
3. Spotlight exclusion (§2).

The writes themselves remain, but fewer clients have to be fed for each event. **Inference.**

### How to verify on this machine (one command)
`ps -o %cpu,cputime -p "$(pgrep -x fseventsd)"`

Run it before and after the fixes above, sampled at the same time of day.

## 4. `syspolicyd` (5–35 %) and `XProtectService` (8 %)

### What is known
- **When XProtect scans.** Apple: "XProtect checks for known malicious content whenever: An app is first launched; An app has been changed (in the file system); XProtect signatures are updated" ([Apple Platform Security, sec469d47bd8](https://support.apple.com/guide/security/sec469d47bd8/web), published 2024-12-19).
  - Every freshly linked `go test` binary, `cc` output or rewritten executable counts as "first launched / changed". **Inference.**
  - This is independent of quarantine: [rust-lang/cargo#17467](https://github.com/rust-lang/cargo/issues/17467) (2026-09-13) measured about 130 ms extra on the first run after a no-op rebuild rewrote the binary. It was confirmed on macOS 27.0.1 in a comment (2026-10-19).
- **Developer Tools list.** The setting "allows apps to run software locally that doesn't meet system security policy" ([Eclectic Light, 2026-08-11](https://eclecticlight.co/2026/08/11/how-can-you-run-code-that-hasnt-been-notarised/), tested on Tahoe 26.6.1).
  - A user measured a first-run penalty disappearing after adding the terminal app and restarting it ([MacRumors, 2023-04-28](https://forums.macrumors.com/threads/psa-bypass-gatekeeper-for-faster-builds-development-cycles.2388039)).
  - **No Apple document was found that defines which processes the exemption covers.**
- **The exemption goes by the "responsible process", and Claude Code's Bash tool breaks the chain.** [anthropics/claude-code#104173](https://github.com/anthropics/claude-code/issues/104173) (open, 2026-10-22; user report measured on macOS 27.0.1 with a third-party terminal app):
  - The host app held the grant. Its plain shells were exempt (1 scan for 40 fresh binaries).
  - The same commands through Claude Code's Bash tool were all scanned (40 of 40). syspolicyd logged `responsible pid = <claude>`.
  - Median scan was 117 ms; large Rust test binaries hit p90 6.1 s. syspolicyd ran at 53–138 % CPU.
  - `claude` cannot be added to the list, because the picker only accepts `.app` bundles.
  - **Answer to the question:** the exemption does apply to child processes of a terminal app other than Terminal.app, as long as the app stays the responsible process. It is **lost** for processes spawned by `claude`. Single user report, not confirmed by Anthropic or Apple.
- **`spctl developer-mode enable-terminal`.** Not in `man spctl` on macOS 27.2.1 (read 2026-11-30). **No Apple documentation found**; community sources disagree on whether it even makes the pane appear (search 2026-11-30). Folklore.
- **Ad-hoc signing does not avoid the scan.** The binaries in #104173 were "ad hoc linker-signed" and were still scanned.
- **`spctl --global-disable` does not stop syspolicyd's work** (MacRumors post above). On Tahoe 26.6 it "doesn't disable Gatekeeper or on-demand XProtect" ([Eclectic Light 2026-08-06](https://eclecticlight.co/2026/08/06/can-you-disable-gatekeeper-and-xprotect/), from search snippet; page not opened: «?»).

### The root fix
1. **Add Herdr and Cursor to Privacy & Security › Developer Tools, then restart them.** This is a GUI click; no documented shell route. It covers hooks and tests started from a Herdr shell or by lefthook from a shell commit.
2. **For the about 10 Claude Code sessions, no user-side fix exists yet** (#104173, open).
   - Partial: avoid rewriting executables that haven't changed, which is what cargo#17467 proposes.
   - For Go, rely on `go test`'s result cache so cached packages don't relink and re-run. Whether a cached `go test` skips exec: no primary source checked, «?».
   - Track #104173.

### How to verify on this machine (one command)
`/usr/bin/log show --last 5m --info --debug --predicate 'process == "syspolicyd"' | grep -c 'not exempt'`

This is the counting method from #104173. Run it during a test burst, before and after granting Herdr.

## 5. `WindowServer` (59 %)

### What is known
- **Electron on macOS 26 (fixed).** Electron apps overrode the private `cornerMask` API, which caused WindowServer GPU load on macOS 26 ([electron#48311](https://github.com/electron/electron/issues/48311), closed 2025-09-26).
  - Fixed in [PR #48376](https://github.com/electron/electron/pull/48376) and backports to 36-x-y through 39-x-y, merged 2025-09-27.
  - Cursor here ships Electron **43.8.9** (`Electron Framework.framework/Resources/Info.plist`, read 2026-11-30), so it already has the fix. **Inference** from version order.
  - Steam Helper is Chromium/CEF, not Electron; whether it is affected: «?».
- **Herdr is not Electron.** Its mods import `gpui-kit` (`biome.jsonc:70-72` comment, `~/.config/herdr-app/gpui-kit.d.ts`), so it renders through Zed's GPUI on Metal. **Inference.**
  - GPUI's macOS frame pacing just changed: [zed#67486](https://github.com/zed-industries/zed/issues/67486) (closed 2026-11-27) replaced `CAMetalDisplayLink` with `CADisplayLink`.
  - Zed users report WindowServer at 35–50 % on macOS 26 ([zed#39194](https://github.com/zed-industries/zed/issues/39194), closed stale 2026-08-14, no cause found). Scrolling raises WindowServer about 10 % ([zed#39594](https://github.com/zed-industries/zed/issues/39594), closed stale).
- **Transparency.** Herdr layouts can set a see-through window and `window_blur` (`~/.config/herdr-app/update-notes-cache.md:66`). `layouts/win98.json:99` has `"terminal_opacity": 0.0`. Which layout is active: not checked, «?».
  - Apple documents Accessibility › Display › Reduce transparency as replacing transparent backgrounds with solid ones ([Mac User Guide, unac089](https://support.apple.com/guide/mac-help/change-display-settings-for-accessibility-unac089/mac), macOS 27).
  - That this lowers WindowServer compositing cost is an **inference**; no Apple statement found.
- **Not found:** no primary source on WindowServer cost per redrawing terminal pane.

### The root fix
No primary source gives one. Candidate steps, all **inference**:
1. Turn on Reduce transparency.
2. Use a Herdr layout with opaque terminals and no `window_blur`.
3. Update Herdr once it picks up GPUI's CADisplayLink change (zed#67486).
4. Minimise windows that aren't being watched, so their panes stop compositing. The Electron thread reports minimising removes lag (electron#48311 body).

### How to verify on this machine (one command)
`top -l 3 -s 5 -stats pid,command,cpu -o cpu | rg -i 'WindowServer|herdr'`

Run it with Reduce transparency off, then on.

## Ranked: five cheapest fixes

1. **`!.claude/worktrees` → `!!.claude/worktrees` in `biome.jsonc`.** One character.
   - Expected gain: most of biome's 83 % of a core, about 0.8 core (**inference** from the docs in §1).
   - Residual rescans on worktree config changes remain until biome PR #13417 ships.
2. **Cursor `.vscode/settings.json`: `files.watcherExclude` for `**/.claude/worktrees/**` and `**/node_modules/**`.**
   - Expected gain: part of fseventsd's 22 % and of biome rescans triggered by #13416 (**inference**, size «?»).
3. **Search Privacy: add `~/frame` and `~/bytes`** (two GUI clicks).
   - Expected gain: up to the 38 % of mds_stores + mds, if those trees are what mds is indexing. Check with the §2 `fs_usage` line first.
4. **Developer Tools: add Herdr and Cursor** (GUI click, then restart the apps).
   - Expected gain: syspolicyd 5–35 % plus XProtectService 8 %, but only for processes started from those apps' shells.
   - Agent Bash-tool children stay scanned (claude-code#104173), so the real gain is likely small. «?»
5. **Reduce transparency, and an opaque Herdr layout without blur.**
   - Expected gain on WindowServer's 59 %: unknown, no primary measurement found. «?»

Not researched (outside the five questions): Steam Helper at 37 %, kernel_task at 30 %.

<!-- end -->
