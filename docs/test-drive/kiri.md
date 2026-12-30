---
status: live
until: 2027-01-18
kill-read: '2026-12-12 — read 14 Dec: no failure logged against colima and no real-use round since day 0, so the rule did not fire; kept to its until; next read 2027-01-11'
dies-when: the verdict line below is written
---

# kiri — a sleeping docker engine for the mac, in colima's place

Ticket: none

**test card:** we believe kiri gives docker in under a second from sleep and holds almost no memory at idle, where colima needs 9–13 s to start and ~1 GB left up · we test it by every real docker use for two weeks through the `kiri` context (docker's default since 2 Dec): compose stacks, image builds, a test container · we measure seconds from asleep to first container, idle memory after 5 min, failures or hangs, against colima's day-0 numbers · we're right if it runs every real use with no failure that needs colima, and stays under 1 s wake and under 100 MB idle

**kill rule:** two failures in real use that colima would not have had (a build, a mount, a network or socket error), counted in the rounds; read 2026-12-12

## stress list

- wake from sleep — the first `docker run` of the day — seconds to first container
- compose — a Postgres + Redis stack to healthy — seconds, vs colima's 1.81 s
- image build — any app's `docker build` — seconds, errors
- bind mounts — a repo dir mounted into a container — file sync works, speed
- `.kiri.local` names — a container reached by its name — resolves or not
- idle — the engine and the app window after 5 min — MB

## rounds

- 2026-12-02 · day 0, the A/B against colima (`docs/research/kiri-vs-colima.md`) · asleep to first container 0.62 s vs colima stopped to first container 9.06 s; compose Postgres + Redis healthy 1.62 s vs 1.81 s (colima's 11–13 s start in front); idle after 5 min: daemon 20.7 MB asleep (+138 MB with its window open) vs colima ~992 MB; disk ~1.1 GB vs 4.4 GB (not like for like) · better on every number
- 2026-12-19 · one hand round, extended to 16 Jan on dima's o8 · the engine was off (the mac rebooted 17 Dec) and `docker` gave no answer until `kiri engine start`, 0.89 s; then alpine 0.04 s, image build 10.6 s, a bind mount written both ways 0.03 s, a scratch postgres ready in 4.0 s, 45 MB held after · colima is down too and needs its own start, 9–13 s on day 0 · no failure, but the start by hand is a gap
- 2026-12-19 · the go suite of x, `-count=1 -parallel 7`, 4 cpus and 6 GB each, three runs a side taking turns, all green · kiri 64.2 s wall and 124 s cpu, `vm-go-test` 53.3 s and 190 s: kiri 20 % slower, a third less cpu · at rest: kiri asleep within a minute, 32 MB; the vm 3.9 GB all day · a run that wakes it 67.4 s, 3 s over a warm one · while running kiri held 5.7–5.9 GB, once 12.2 GB after the first run · the kit: `docs/test-drive/kiri/`
- 2026-12-22 · upstream: 0.3.3 changed its memory handling, #310 and #288 are closed, the two blockers of our notes; the next round repeats the 12.2 GB peak test on it, before the trial ends 17 Jan
- the kit since 2026-12-23: `measure.sh [pairs] [memory cap]` runs HEAD of local main on both sides and prints wall, cpu, peak and after-run memory for each, then what both hold a minute after; it refuses with unsaved edits in `x/go`
- 2026-12-30 · FRM-572's round on 0.3.4: the go suite of x, `-count=1`, five pairs taking turns at night, load 3 to 8 · wall: `vm-go-test` 85–89 s, kiri 98–124 s, 20 % slower again · cpu: 226–245 s against 154–198 s, about a quarter less, a little of it from the tests that failed early · peak: 2.9–3.4 GB against 4.6–5.3 GB, the 12.2 GB never came back; the fifth pair capped at 4 GB still peaked at 5.3 GB, the cap binds the container and not the engine · a minute after: the vm 3.3–3.4 GB, kiri 95 MB, asleep · failures: the same four tests on kiri each time, since its image `frame-go-test` lacks bun and oxc-polish; none of them kiri's own · kiri was off before and is off again
- next: no switch yet (dima, 2026-12-19: «let's make a weighted decision based on the evidence»): cpu weighs first, memory second, and kiri wins both at rest, the vm wins the wait and the peak; the image needs bun and oxc-polish before a switch; still to try is financial's scratch postgres (its `financial-run` skill)

- read at the verdict, 18 Jan, for whichever machine is picked, left by FRM-740: a test failing inside it refuses the commit and names the test · a macOS-only test stays on the mac · two seats committing at once each test their own sha, and a machine stopped mid-suite runs again on the mac

## notes

- docker's default context is `kiri` (`docker context use kiri`); colima is stopped and kept
- uninstall, if dropped: `kiri setup --uninstall` (removes `/etc/resolver/kiri.local`), then `brew uninstall --zap --cask libracoder/kiri/kiri`; lima is marked installed-on-request, so removing colima later keeps `limactl` (the go-test vm)

## verdict
