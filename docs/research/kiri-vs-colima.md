---
dies-when: the kiri vs colima A/B has run and its verdict is written, or kiri is dropped
---
Ticket: none

# Kiri vs colima for rare use on an Apple-silicon Mac: desk read before the A/B

Read 2026-12-02. Sources: the GitHub API (read-only `gh api`), the repos at tag `v0.3.0` (kiri) and `main@49dfe87` (colima), the kiri Homebrew tap, and formulae.brew.sh. This follows our 15 Nov read ([docs/research/kiri.md](../../../docs/research/kiri.md), kiri at `ae3467e`). I also read a few things on this Mac without changing anything: macOS 27.2.1 on an M4 Pro; colima 0.10.3 installed and stopped (vz, virtiofs, 2 CPU / 2 GiB, `mountInotify: true`); docker 29.10.1, compose 5.8.0 and buildx 0.39.1 from brew; no kiri; `~/.docker/config.json` has no `currentContext`; `/var/run/docker.sock` is absent; Rosetta is installed; lima's `vm-go-test` is running.

Note on tooling: this session had no web search or fetch tool. Everything below comes from the GitHub API, `curl` against runkiri.com and formulae.brew.sh, and repo files. The kiri docs site (docs.runkiri.com) was not re-read.

## Verdict
**Run the A/B first, and expect to keep colima.** Both blockers from 15 Nov shipped. Neither touches this workload, though: Postgres and Redis on localhost, with the app on the host. Kiri's remaining advantage for rare use is that it sleeps and wakes by itself. Colima's competing cost is its cold `colima start`, and neither project publishes that time. Measuring it on this Mac decides the question.

## 1. What changed in kiri, 15 Nov → 0.3.0

**#310 (hot reload), shipped in 0.2.2 (2026-11-19).**
- Fixed by PR [#320](https://github.com/libracoder/kiri/pull/320), merged 2026-11-15. A guest-kernel patch adds `/proc/kiri-fsnotify`, and the Mac side feeds its file events into it ([#320 body](https://github.com/libracoder/kiri/pull/320)).
- The maintainer's closing comment on [#310](https://github.com/libracoder/kiri/issues/310) (2026-11-15) says create, change, rename and delete all raise inotify, and that Vite/chokidar and a storm of 20k changes were checked.
- The commit `260cf66b9` is in `v0.2.1...v0.2.2` ([compare](https://github.com/libracoder/kiri/compare/v0.2.1...v0.2.2)). The [0.2.2 release notes](https://github.com/libracoder/kiri/releases/tag/v0.2.2) (2026-11-19) say "Saves made on the Mac reach file watchers in containers".
- **Already reopened in part:** [#1073](https://github.com/libracoder/kiri/issues/1073) (open, 2026-11-30, 0.3.0 on macOS 27.2.1). An editor save that writes a temp file and renames it over the original (JetBrains "safe write", vim) raises no event, and the watch on that file then stays silent for good.

**#288 (no network during build), shipped in 0.3.0 (2026-11-30).**
- [#288](https://github.com/libracoder/kiri/issues/288) was closed 2026-11-24 as "Fixed in #859".
- PR [#859](https://github.com/libracoder/kiri/pull/859) does three things: it relays DNS from the default bridge's stub resolver, serves digest-pinned local base images, and supports host-network builds. It also covers #209 and #330.
- The commit `4e4a8abf4` is in `v0.2.1...v0.3.0` ([compare](https://github.com/libracoder/kiri/compare/v0.2.1...v0.3.0)).
- The short notes for [0.3.0](https://github.com/libracoder/kiri/releases/tag/v0.3.0) do not name it. They say "51 fixes", with the full list behind "Read more". That full list was not found in the GitHub release body or in the static [runkiri.com/releases](https://runkiri.com/releases/) page.
- Still listed as a known issue in [features.md](https://github.com/libracoder/kiri/blob/v0.3.0/docs/features.md#L276-L291): when the builder can't reach a registry, the error says "not found" instead of naming the network.

**Other gaps from 15 Nov, now closed:**
- Compose DNS aliases [#294](https://github.com/libracoder/kiri/issues/294) (2026-11-19)
- `host.docker.internal` to `::1`, [#258](https://github.com/libracoder/kiri/issues/258) (2026-11-24)
- 60+ layers, [#253](https://github.com/libracoder/kiri/issues/253) (2026-11-21)
- disk not shrinking, [#123](https://github.com/libracoder/kiri/issues/123) (2026-11-20; 0.3.0 adds `kiri storage reclaim`, per the [0.3.0 notes](https://github.com/libracoder/kiri/releases/tag/v0.3.0))
- `--platform` picking the wrong arch, [#57](https://github.com/libracoder/kiri/issues/57) (2026-11-23)
- `docker load`, [#85](https://github.com/libracoder/kiri/issues/85) (2026-11-17)
- VM crashes under load, [#50](https://github.com/libracoder/kiri/issues/50) (2026-11-15)

Compose 5.7+ attach was fixed in [0.2.2](https://github.com/libracoder/kiri/releases/tag/v0.2.2) ([#346](https://github.com/libracoder/kiri/issues/346)).

**New gaps opened since 15 Nov (macOS, all open):**
- [#948](https://github.com/libracoder/kiri/issues/948) (2026-11-25, 0.2.2, macOS 27.2.1): the engine API deadlocks. `docker run/exec/info` hang until the daemon is restarted. A second report (2026-11-28) hit it without a restart first.
- [#1082](https://github.com/libracoder/kiri/issues/1082) (2026-11-30, 0.3.0, macOS 26.7.3): `compose build` with about 17 or more services fails with "the connection is draining".
- [#1152](https://github.com/libracoder/kiri/issues/1152) (2026-12-02): a directory listing on a bind mount sometimes returns every entry twice.
- [#1105](https://github.com/libracoder/kiri/issues/1105) (2026-12-01): a `chown` on a bind mount is sometimes lost.
- [#365](https://github.com/libracoder/kiri/issues/365) (2026-11-16): folders outside `/Users`, `/Volumes` and `/private` can't be mounted. 0.2.2 narrowed the VM's shares to those three paths ([0.2.2 notes](https://github.com/libracoder/kiri/releases/tag/v0.2.2)).
- [#602](https://github.com/libracoder/kiri/issues/602) (2026-11-20, 0.2.2 on macOS 15.8.4): the engine does not start.
- Breaking change in 0.3.0: a Compose file that sets `com.docker.network.bridge.name` is now refused ([0.3.0 notes](https://github.com/libracoder/kiri/releases/tag/v0.3.0)).
- Open issues created since 15 Nov: 50 ([search](https://github.com/libracoder/kiri/issues?q=is%3Aissue+is%3Aopen+created%3A%3E%3D2026-11-15), 2026-12-02). Closed in the same window: 284.

**Maintainers and pace:**
- [Contributors](https://github.com/libracoder/kiri/graphs/contributors) (API, 2026-12-02): `libracoder` 386 commits, then 6, 5, 4. Still one person.
- Of the 332 commits in `v0.2.1...v0.3.0`, the API lists the first 250, and 232 of those are by `libracoder` ([compare](https://github.com/libracoder/kiri/compare/v0.2.1...v0.3.0)).
- [Releases](https://github.com/libracoder/kiri/releases): 0.2.1 on 11-15, 0.2.2 on 11-19, 0.3.0 on 11-30. That is 8 tagged releases since 2026-11-02.
- Stars went from 6,031 (15 Nov) to 15,345. `open_issues_count`, which counts issues and PRs together, is 82 (API, 2026-12-02).
- Homebrew: there is now a cask in the vendor's tap, `brew install --cask libracoder/kiri/kiri`, added in [0.2.2](https://github.com/libracoder/kiri/releases/tag/v0.2.2). It is not in homebrew/cask: [formulae.brew.sh/api/cask/kiri.json](https://formulae.brew.sh/api/cask/kiri.json) returns 404 (2026-12-02).

**Colima's pace, for contrast:**
- [Releases](https://github.com/abiosoft/colima/releases): 0.10.0 on 2026-02-10, 0.10.1 on 02-22, 0.10.2 on 06-03, 0.10.3 on 06-04 (a k3s hotfix). No release in the 6 months since.
- The last commit on main is 2026-10-02 ([commits](https://github.com/abiosoft/colima/commits/main)).
- [Contributors](https://github.com/abiosoft/colima/graphs/contributors): `abiosoft` 508 commits, then dependabot 71, then 7. Also one person.

## 2. Comparison for rare use

**Cold start**
- Kiri: VM cold boot to ready takes 112 ms and waking from sleep about 150 ms ([README L224-L227](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L224-L227), vendor figures). The VM powers off after 60 s with nothing running (`KIRI_IDLE_SECS`, [engine.rs L2907-L2945](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/daemon/engine.rs#L2907-L2945)). The next API call wakes it.
- Colima: a `colima start` time was not found in the colima README, FAQ or releases.
- The only colima figure is kiri's: 152 ms for a warm `docker run` with the VM already up ([kiri-bench README](https://github.com/libracoder/kiri-bench#macos--latest-2026-11-03), 2026-11-03). That measures something else.

**Idle cost**
- Kiri: the daemon uses about 15 MB and 0.0% CPU while the VM sleeps ([README L228-L230](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L228-L230)). The Virtualization.framework helper adds 69 MB while the VM is up ([bench/results.json L145-L146](https://github.com/libracoder/kiri/blob/v0.3.0/bench/results.json#L145-L146), dated 2026-10-24).
- **Any running container, a Postgres left up included, keeps the kiri VM awake** ([engine.rs L2940-L2945](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/daemon/engine.rs#L2940-L2945)).
- Kiri's daemon starts at login through a LaunchAgent ([setup.rs L5](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/setup.rs#L5)).
- Colima: the default VM is 2 CPU / 2 GiB ([README L177](https://github.com/abiosoft/colima/blob/49dfe87aecc164/README.md#L177)). It costs nothing after `colima stop`.
- No colima idle measurement or auto-sleep was found in the colima README or FAQ. Kiri's own comparison marks colima "VM sleeps when idle ❌" ([README L291](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L291), a vendor claim).

**Disk**
- Kiri: the arm64 DMG is 53 MiB and bundles the docker CLI, Compose and buildx ([v0.3.0 assets](https://github.com/libracoder/kiri/releases/tag/v0.3.0); [features.md L215-L219](https://github.com/libracoder/kiri/blob/v0.3.0/docs/features.md#L215-L219)).
- Kiri's data disk is a sparse file with a 64 GiB default ([disk.rs L9](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/guest/disk.rs#L9)). It "never shrinks" by itself ([features.md L164-L166](https://github.com/libracoder/kiri/blob/v0.3.0/docs/features.md#L164-L166)); `kiri storage reclaim` frees space ([0.3.0](https://github.com/libracoder/kiri/releases/tag/v0.3.0)).
- Colima: the binary is 14 MiB ([v0.10.3 assets](https://github.com/abiosoft/colima/releases/tag/v0.10.3)), plus lima. The default disk is 100 GiB sparse ([README L177](https://github.com/abiosoft/colima/blob/49dfe87aecc164/README.md#L177)). Unused space is released at each start ([FAQ L466-L482](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L466-L482)).
- On this Mac, `~/.colima` uses 3.5 GB (local `du`).

**docker CLI and Compose**
- Kiri ships its own `kiri` context and its own docker, Compose 5.8.0 and buildx ([README L65](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L65); [0.3.0](https://github.com/libracoder/kiri/releases/tag/v0.3.0)). It puts them at the end of PATH, so the brew docker keeps priority ([setup.rs L6-L11](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/setup.rs#L6-L11)).
- Kiri's Compose support covers `up` (with `--build` and `--wait`), `down`, `ps`, `logs` and `exec` ([features.md L144](https://github.com/libracoder/kiri/blob/v0.3.0/docs/features.md#L144)).
- Colima needs `brew install docker` ([README L82](https://github.com/abiosoft/colima/blob/49dfe87aecc164/README.md#L82)) and runs real dockerd (Docker 29.5.2 in [0.10.2](https://github.com/abiosoft/colima/releases/tag/v0.10.2); `colima update` refreshes it, per [FAQ L685-L689](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L685-L689)).

**Mounts and file watching**
- Kiri: virtiofs on `/Users`, `/Volumes` and `/private` ([0.2.2](https://github.com/libracoder/kiri/releases/tag/v0.2.2)). Inotify is on by default since 0.2.2, except for rename-saves ([#1073](https://github.com/libracoder/kiri/issues/1073)).
- Colima: virtiofs by default on vz ([start.go L165-L169](https://github.com/abiosoft/colima/blob/49dfe87aecc164/cmd/start.go#L165-L169); [vm.go L66-L72](https://github.com/abiosoft/colima/blob/49dfe87aecc164/environment/vm.go#L66-L72)). Inotify forwarding is "experimental" and off by default ([colima.yaml L209-L211](https://github.com/abiosoft/colima/blob/49dfe87aecc164/embedded/defaults/colima.yaml#L209-L211)); it is on in this Mac's config.
- Paths outside `/Users/$USER` need an extra `mounts` entry ([FAQ L670-L674](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L670-L674)). Paths with spaces are refused ([FAQ L676-L683](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L676-L683)).
- On bind-mount read speed, colima measured 5235 MB/s against kiri's 2497 ([kiri-bench](https://github.com/libracoder/kiri-bench#macos--latest-2026-11-03), 2026-11-03).

**Ports on localhost**
- Kiri: `-p` binds TCP and UDP on all interfaces; `-p 127.0.0.1:…` keeps a port local ([features.md L35-L37](https://github.com/libracoder/kiri/blob/v0.3.0/docs/features.md#L35-L37)). Published-port traffic is relayed in user space, which is "fine for a web app" ([README L248-L251](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L248-L251)).
- Colima: automatic port forwarding ([README L19](https://github.com/abiosoft/colima/blob/49dfe87aecc164/README.md#L19)). The default forwarder is ssh, TCP only ([colima.yaml L176-L182](https://github.com/abiosoft/colima/blob/49dfe87aecc164/embedded/defaults/colima.yaml#L176-L182)).

**Apple silicon and Rosetta**
- Kiri runs amd64 images through Rosetta ([README L102](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L102)) and needs macOS 14+ ([README L45](https://github.com/libracoder/kiri/blob/v0.3.0/README.md#L45); the cask has `depends_on macos: :sonoma`, [kiri.rb](https://github.com/libracoder/homebrew-kiri/blob/HEAD/Casks/kiri.rb)).
- Colima: Rosetta comes with `--vz-rosetta` and is off by default. Otherwise amd64 runs under qemu binfmt ([README L203](https://github.com/abiosoft/colima/blob/49dfe87aecc164/README.md#L203); [colima.yaml L184-L190](https://github.com/abiosoft/colima/blob/49dfe87aecc164/embedded/defaults/colima.yaml#L184-L190)). Colima needs macOS 13+ ([FAQ L101-L104](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L101-L104)).

**Install and remove**
- Kiri installs as a cask from the vendor tap.
  - On first open it runs `kiri setup`, which adds a `kiri` context, the LaunchAgent, a PATH line in your shell profiles and the `kiri-build` builder ([setup.rs L1-L26](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/setup.rs#L1-L26)). After one admin prompt, it can also add `/etc/resolver/kiri.local`, link `/var/run/docker.sock` to itself, and install a LaunchDaemon that redoes that link at boot.
  - **It makes `kiri` docker's current context when `currentContext` is empty and no Docker.app or OrbStack is present** ([setup.rs L972-L992](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/setup.rs#L972-L992)). Colima doesn't count as another engine there ([setup.rs L324-L331](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/setup.rs#L324-L331)). Both conditions hold on this Mac.
  - A plain `brew uninstall --cask` only stops the daemon. Context, socket link, resolver, PATH lines and `~/.kiri` are removed only by `--zap`, which runs `kiri setup --uninstall` and trashes `~/.kiri`, `~/Library/Application Support/Kiri` and the caches ([kiri.rb](https://github.com/libracoder/homebrew-kiri/blob/HEAD/Casks/kiri.rb)).
- Colima installs from the brew formula, which depends on lima only ([formulae.brew.sh](https://formulae.brew.sh/api/formula/colima.json), 0.10.3).
  - `colima start` creates and activates the `colima` context; `colima stop` removes it with `docker context rm --force`, which drops docker back to `default` ([docker.go L111-L136](https://github.com/abiosoft/colima/blob/49dfe87aecc164/environment/container/docker/docker.go#L111-L136); [context.go](https://github.com/abiosoft/colima/blob/49dfe87aecc164/environment/container/docker/context.go)).
  - To remove it: `colima delete --data` ([FAQ L691-L695](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L691-L695)), then `brew uninstall colima`. `~/.colima` and the cache stay behind ([FAQ L156-L166](https://github.com/abiosoft/colima/blob/49dfe87aecc164/docs/FAQ.md#L156-L166)).
  - **Trap on this Mac: lima is marked `installed_on_request: false`** (local `brew info`). Homebrew 7 autoremoves unused dependencies on `brew uninstall` unless `HOMEBREW_NO_AUTOREMOVE` is set (local `man brew`). So uninstalling colima would take `limactl` away from the Go-test VM.

## 3. Known breakages on current macOS (open, last 60 days, relevant to `compose up`)

Kiri:
- Nothing open that breaks a plain Postgres/Redis `compose up` on macOS was found.
- The closest is [#948](https://github.com/libracoder/kiri/issues/948) (2026-11-25): an engine deadlock that makes `docker run` hang until `launchctl kickstart -k gui/$UID/dev.kiri.daemon`.
- [#1082](https://github.com/libracoder/kiri/issues/1082) only hits `compose build` with 17 or more services.
- [#1069](https://github.com/libracoder/kiri/issues/1069) (compose build stalls on 0.3.0) is Linux-only as reported.
- These only matter if the app runs in a container with a bind mount: [#1073](https://github.com/libracoder/kiri/issues/1073), [#1152](https://github.com/libracoder/kiri/issues/1152), [#1105](https://github.com/libracoder/kiri/issues/1105).

Colima (14 issues created since 2026-10-03, [search](https://github.com/abiosoft/colima/issues?q=is%3Aissue+created%3A%3E%3D2026-10-03)):
- [#1660](https://github.com/abiosoft/colima/issues/1660) (2026-10-27; 0.10.3, macOS 27.0.1): after a brief clash on a host port, a published port stays unreachable until the container is recreated. The reproduction uses Postgres; a second user hit it 2026-11-21.
- [#1667](https://github.com/abiosoft/colima/issues/1667) (2026-11-09): dnsmasq is not updated when the VM's IP changes, so DNS fails inside the VM and image pulls could fail.
- [#1666](https://github.com/abiosoft/colima/issues/1666) (2026-11-05) and [#1647](https://github.com/abiosoft/colima/issues/1647) (2026-10-08) are `mountInotify` bugs: watches die, and a `chmod` gets reverted.
- [#1662](https://github.com/abiosoft/colima/issues/1662) (2026-10-29): `ADD` of a `.tar.xz` fails during builds.

## 4. Hands-on A/B (6 steps, about 20 min, both installed side by side)

Rule for the whole run: every docker command names its engine with `--context kiri` or `--context colima`. Run Postgres/Redis on one engine at a time so the two don't fight over host ports 5432 and 6379 (see #1660 above).

1. **Guard rails and install (3 min).**
   - `brew tab --installed-on-request lima` (protects lima from autoremove)
   - `cp ~/.docker/config.json /tmp/docker-config.before.json`
   - `ps -axo pid,etime,rss,pcpu,command | grep -E 'Virtualization.VirtualMachine|limactl' | grep -v grep > /tmp/vm-baseline.txt` (this is the Go VM's footprint, to subtract later)
   - `brew install --cask libracoder/kiri/kiri && open -a Kiri`
   - **Decline the admin prompt**, so `/var/run/docker.sock` and `/etc/resolver` stay untouched.
   - Check with `docker context ls` that `kiri` exists.
2. **Warm the images on both (3 min).**
   - `colima start && docker --context colima pull alpine postgres:17 redis:7 && colima stop`
   - `docker --context kiri pull alpine postgres:17 redis:7`
   - Wait 70 s, then `kiri engine status` should say the VM is asleep.
3. **Number 1, cold time to first container.**
   - `time docker --context kiri run --rm alpine true`
   - `time (colima start && docker --context colima run --rm alpine true)`
4. **Compose gate on each engine in turn (5 min).** Use the web app's real compose file, or a two-service postgres+redis file with ports 5432 and 6379.
   - `time docker --context kiri compose -p ab up -d --wait && nc -z 127.0.0.1 5432 && nc -z 127.0.0.1 6379; docker --context kiri compose -p ab down`
   - Then the same with `--context colima`.
   - Pass or fail. If the app itself ever runs in a container, also run the [#1073](https://github.com/libracoder/kiri/issues/1073) rename-save `inotifywait` reproduction on both.
5. **Number 2, idle host memory (5 min wait).** With nothing running on either engine and colima left up (the cost of forgetting `colima stop`), wait 5 min, then:
   - `ps -axo pid,etime,rss,pcpu,command | grep -E 'kiri|Virtualization.VirtualMachine|limactl' | grep -v grep`
   - Sum RSS per engine, excluding the PIDs in the baseline. Kiri should show only its daemon.
6. **Number 3, disk, then restore (3 min).**
   - `du -sh ~/.kiri "$HOME/Library/Application Support/Kiri" /Applications/Kiri.app ~/.colima`
   - `colima stop`
   - `diff /tmp/docker-config.before.json ~/.docker/config.json`; then `docker context use colima` or `docker context use default`, whichever engine is kept.
   - To drop kiri: `brew uninstall --zap --cask libracoder/kiri/kiri`, then check `ls -la /var/run/docker.sock; grep -n kiri ~/.zshrc ~/.zprofile`.
   - To drop colima: `colima delete --data && brew uninstall colima && rm -rf ~/.colima`.

The three numbers to record, for each engine: cold seconds to the first container (step 3), idle host RSS in MB after 5 min (step 5), and disk used in GB (step 6). The compose gate in step 4 is pass or fail.

## 5. Read

**Run the A/B first, leaning towards keeping colima.**

The one fact that decides it is colima's cold `colima start` time on this Mac. Neither project publishes it (not found in the colima README, FAQ or releases; kiri's colima figure is a warm run).

Kiri's 0.3.0 fixes don't touch a Postgres/Redis-on-localhost workload. Its auto-sleep stops paying off whenever a container is left running ([engine.rs](https://github.com/libracoder/kiri/blob/v0.3.0/crates/kiri/src/daemon/engine.rs#L2940-L2945)). Against that, it is a 4-week-old beta from one maintainer that takes over the default docker context on this Mac.

So if `colima start` comes in at a few seconds, that is a few seconds a few times a month, and switching buys nothing. If it is slow or flaky enough to annoy, kiri earns a second look. The counterweight is colima's slowdown: no release since 2026-06-04.

## Not checked
- docs.runkiri.com pages, and the full "Read more" list of 51 fixes in 0.3.0
- Kiri's default VM CPU and memory: not found in the README or features.md
- Independent measurements of either engine's cold start or idle cost: none found
