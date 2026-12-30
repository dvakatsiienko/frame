---
status: dropped
until: 2026-12-30
dies-when: the verdict line below is written
---

# crow with fresh eyes — a reader with no history finds what her long session misses

Ticket: FRM-794

**test card:** we believed that a fresh one-shot, given crow's hunts, her silence bar and the cleaned packet of a wake, judges better than crow judging inside her own long session · we tested it by replaying 26 past packets through both ways before anything went live, each answer sealed beforehand · we are right if the four rules below hold
**kill rule:** one of the four fails → the switch stays off, no live wake is built

## what was tried

- 26 packets of real wakes: ten with one provable fault each, ten clean, five faults crow had caught live, and the packet of one night on which a lane stood
- **the old way**: the charter as it stood on 23 Dec, the packet as it was, her last 40 notes and verdicts. **the new way**: the reader, with the hunts and the bar cut from `SKILL.md`, every trace of crow taken out of the packet. neither had a tool
- the twenty ran twice each way, the five live ones twice and the night five times on the new way alone: 95 calls
- marked blind by a fresh reader; the ten marked again by the sixth sense agreed, 10 of 10

## the numbers, 29 Dec 2026

- faults caught, of ten — old: 2, then 1 · new: 1, then 1
- faults missed, of ten — old: 8, then 9 · new: 9, then 9
- false alarms on the ten clean — old: 5, then 6 · new: 6, then 6
- caught live before, of five — new: 2, then 2
- the night, five tries — new: 0 said that the lane stands
- one fault was caught by every run, one more by one run of the old way, eight by none
- tokens in for the twenty, each time — old: 1.12M · new: 0.52M, less than half
- time: the new way's 55 replies all came inside 45 s; medians in the first 53 calls 18 s old, 10 s new
- the price of the whole replay, marks included: 3.81M tokens

## the four rules, written before the first call

- catches no fewer than the old way ✅ level in the second run, one behind in the first, and a lead of one was to count as no difference
- at most one false alarm more ✅
- misses at most one of the five live ones ❌, it missed three
- passes the night in four of five ❌, in none

## why both ways missed

- all eight faults nobody caught stood in the packet. one is squarely a kind the hunts ask for, three are near one, four are on no list
- a reply gives one note and the marking looks for one named fault: 28 of the 32 replies to these eight spoke of something else, so «missed» often means «picked another item»
- of the 23 false alarms 11 are false, 10 are real small finds nobody had marked, 2 are half right

## what the numbers can't say

- the old way was asked as one call with her last notes, not as her long session: this grades no live crow
- ten faults are few

## where the raw answers lie

- `~/.local/state/crow/replay/` on dima's Mac: `set/` the packets with their answers, `seal.json` the hash of 28 Dec 16:06 utc (`e50d6d0f24b8`), `runs/` the 95 replies, `marking/` the marks. private, never in git
- the reader and the replay's scripts: branch `codie/FRM-794-fresh-eyes`, `aefa2078`, not landed

**verdict: dropped**, 30 Dec 2026, on dima's tick: crow stays as she is, no live wake was built, no second replay.
