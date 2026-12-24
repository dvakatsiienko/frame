---
id: PK-511
title: 'research: our fleet running 24/7, and when a thread needs a fresh start'
status: open
assignee: []
created_date: '2026-12-24T09:55:40Z'
updated_date: '2026-12-24T09:56:09Z'
field_updated_at:
  content: '2026-12-24T09:56:09.155Z'
labels:
  - m
dependencies: []
priority: later
type: task
ordinal: 101000
workflow_history:
  - at: '2026-12-24T09:55:42Z'
    status: open
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
his wish of 24 Dec, a list of questions to shape together; no research before his word. the older half of the wish: FRM-754
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
- PK-511:W1 (2026-12-24 11:52, dima): a topic for research, from verified sources and research data, maybe neuroarxiv: which tests and measures on 24/7 agents were already done?
- PK-511:W2 (2026-12-24 11:52, dima): ❓ what are the best practices for a reset from fresh? ❓ how long can an agent usually run without a full refresh? ❓ what are the gotchas, the dos and don'ts of keeping agents 24/7?
- PK-511:W3 (2026-12-24 11:52, dima): it's a tricky thing: do not research now. Create a pocket item that holds a list of questions to research; this is the first topic, help me shape it.
- PK-511:W4 (2026-12-24 11:52, dima): the first tricky part is the model: a 24/7 agent is different on each one. I run the fleet on the Claude family via Claude Code; OpenAI's models, Astra and the rest, Gemini, DeepSeek and Grok behave differently. The harness, the memories and the skills matter too: everything matters for a 24/7 agent.
- PK-511:W5 (2026-12-24 11:52, dima): tailor the research to our setup and how I steer my fleet. ❓ how compatible is my fleet with 24/7 mode? If not really, what to tweak, and how to steer its memories, skills and setup to make it more compatible?
- PK-511:W6 (2026-12-24 11:52, dima): so far I like this mode: I was overloaded quite a lot, and I rest while the fleet runs. ❓ does it work properly for me now, do fleet members have any troubles, and how to solve them?
- PK-511:W7 (2026-12-24 11:52, dima): the first question stays the full restart of a thread: ❓ when is it better to do it, when does an agent want a refresh, why, and what removes the need?
- PK-511:W8 (2026-12-24 11:52, dima): ideally an agent runs as long as possible without a full refresh: a fully autonomous agent is the best thing here.

questions, draft 1 by clio, 24 Dec, for dima to shape; nothing runs before his word
A. our own fleet first, from our transcripts, no web
A1. (W6) does a thread get worse the longer it lives? per thread, by hour and by refresh: checks that failed, finds of the reviewer per chunk, fixes of its own fix, lines it had to correct
A2. (W7) what is lost at a refresh? a question about the hour before, asked right after, scored against the transcript
A3. (W7) a refreshed thread against a fresh one on the same kind of job: finds, hours, usage. the vellum and CLI coders ran 22 hours and about 30 refreshes, a natural pair to start with
A4. (W5) what fills a thread: memory and rules, tool output, talk? which of it is the same after every refresh
A5. (W6) what went wrong in the two nights: a stopped lane, an overloaded Mac, a wrong claim, a wait nobody watched
B. the outside, each claim with its source opened
B1. (W1) papers on long runs: quality against length, against the number of summaries, lost details, drift from the goal
B2. (W2) what the makers advise: Anthropic on long-running agents and context, the others' own guides
B3. (W2) people who really run one for days: how long, what broke, what they reset and when
B4. (W2) the signs an agent shows before it goes bad, which a script could count
C. models and harness
C1. (W4) what is known per family: Claude, OpenAI, Gemini, Grok, DeepSeek; only what someone measured, the rest named «unknown»
C2. (W4) what belongs to the model and what to the harness: the same model in two of them
D. what we'd change
D1. (W7, W8) one rule for a fresh start: by hours, by refreshes, by a job's end, or by a sign from B4
D2. (W5) which memory, skill or handoff step assumes a day that ends: the boot, the halt, the first-acts
D3. (W8) what would let a thread go a week, and is it worth its price in usage
open for dima: ❓ is «as long as possible» the goal by itself, or «no worse work, and you never think about restarts»? my pick: the second
older half: FRM-754, always-on clio (W4 and W5 there ask the same research); when this runs, the two become one
<!-- SECTION:NOTES:END -->
