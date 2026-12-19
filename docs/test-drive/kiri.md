---
status: live
until: 2027-01-16
kill-read: 2026-12-12 — read 14 Dec: no failure logged against colima and no real-use round since day 0, so the rule did not fire; kept to its until; next read 2027-01-09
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
- next real jobs: the go suite in a container beside `vm-go-test`, which stays up and held 3.5 GB on 19 Dec; financial's scratch postgres (its `financial-run` skill)

## notes

- docker's default context is `kiri` (`docker context use kiri`); colima is stopped and kept
- uninstall, if dropped: `kiri setup --uninstall` (removes `/etc/resolver/kiri.local`), then `brew uninstall --zap --cask libracoder/kiri/kiri`; lima is marked installed-on-request, so removing colima later keeps `limactl` (the go-test vm)

## verdict
