---
researched: 2026-11-19, opus and sonnet 2026-12-22 (light, day 1)
refresh-when: a new model ships, a benchmark lands, Dima's read changes — and the 5.6 re-runs on 2026-12-29 and 2027-01-05 (launch data thin)
ticket: DOT-130
---

# Models — the cards behind the picks

**Read when a model or effort pick is in question.** The contract is `crew-lead/models.md`; this file is
the evidence behind it, kept by `recipes/refresh-crew-coordinator/recipe.md`.

📌 **what a card holds, and nothing else**: price · effort · pick for · never · the ≤3 numbers that decide a
pick, each tagged and sourced. a benchmark list, a launch note, an anecdote or a webinar summary stays in the
recipe's `last/` and dies with the next run. the file stays under 8 KB (`script/lib/model-cards-cap.test.ts`).

Claim tags: **[dima]** his call, assert it · **[bench]** a third party measured it · **[vendor]** Anthropic says
so · **[community]** a practitioner pattern · **[measured]** we ran it · **[?]** no evidence.

📌 A session knows its model from startup and **cannot detect a mid-thread switch.**

## opus-5.6 — `claude-opus-5-6` · the default

- **price**: $4 in / $20 out, cache reads $0.20, writes $5 (5m) / $8 (1h), as 5.5 **[vendor]**.
- **effort**: `medium` everywhere **[dima, 12-22]**, the vendor's default. on coding low ≈ medium ≈ max, max at ~10× low's cost; on mixed tasks high buys a little **[bench]**. `low` for a small chunk: untried by us **[?]**.
- **pick for**: every codie, sixth sense, clio, crow, research synthesis, long-context runs, security review; a cryptography, biology or LLM-pretraining request may fall back to an older opus **[vendor]**.
- **never**: a frontend with no design direction, an unchecked inference stated as fact (5.5's traits, unmeasured on 5.6) **[?]**. reads more than a research task needs: ask for narrow reads **[vendor]**.
- **numbers**: FrontierCode 2.0 medium 56 % vs 5.5's 31 %, cheaper a rollout **[bench]**; AA v5.1 low 59 · medium 59 · high 61 · max 65 (5.5 medium 45) **[bench]**; a task $1.62 medium, $2.20 high **[bench]**.

## fable-5.2 — `claude-fable-5-2` · the escalation

- **the roster** (PK-349:W2641, 2026-12-02): every lane, clio and crow on Opus 5.6 medium, starry Sonnet 5.6 medium (12-22), the designer Fable 5.2 high or medium (high by default).
- 5.1 stays on the API to 2027-09-01; cc maps saved 5.1 picks to `fable` **[vendor]**.
- **price**: $8 / $40, cache reads $0.20 (0.025×), writes $10 (5m) / $16 (1h); fast mode $16/$80. 1M / 128K. 2× opus per token, 20 % under 5.1 on every line. **[vendor]**
- **effort**: `medium` is the cc default and our baseline (`high` on the API); `high` for long unattended runs, hard coding and deliverables; `xhigh` only after a measured gain; never `max` — below xhigh on FrontierCode at 3.2× the cost, below high on ARC-AGI-3 **[vendor]**. at medium on agentic work, add the vendor's «finish the whole task» line **[vendor]**. design: `high`, never `xhigh` **[dima, 11-19]**.
- **pick for**: what Dima reads where flavour matters, verdict-shaped deliverables, design spreads, long autonomous builds, the orchestrator over a crew. «opus picks pragmatically, fable = flavour» **[dima]**. never spawned without his word.
- **never**: coding in the fleet, bar a reset day — opus ships more per window **[dima]**; security work (safeguards block it); context-filling runs (out of context on 68 % of ProgramBench); a switch to opus mid-thread, which drops its thinking; hard style caps, read literally **[vendor]**.
- **numbers**: AA v5.1 medium 54 for $4.61 a task, high 58 for $11.00, 2.8× and 5× opus 5.6 **[bench]**; CursorBench 4.1 fable high 56.5 % for $10.51 vs opus xhigh 56.7 % for $6.54 **[bench]**; SWE-bench Pro 93.0 vs opus 89.9 **[vendor]**. a design spread $13.44 at medium vs opus $4.35, Dima judged fable's better (`docs/test-drive/design-run.md`) **[measured]**. ours, 16–18 Nov: a codie lane cost about the same on fable as on opus at 5.1 prices (2 sessions each), ~20 % less at 5.2's, thin **[measured]**.

## sonnet-5.6 — `claude-sonnet-5-6` · the mid tier

- **price**: $2 / $10, cache reads $0.10, writes $2.50 (5m) / $4 (1h), as 5.5; ~10 % more a task than 5.5 in Claude Code at the default **[vendor]**.
- **effort**: `medium` everywhere, starry too **[dima, 12-22: his inference, 5.6 medium ≥ 5.5 high]**. never above: sonnet high costs near opus low and scores lower **[bench]**; medium not enough → opus.
- **pick for**: `helper`, `fresh-eyes`, `scout`, starry **[dima]**, retrieval under an opus lead.
- **never**: the main codie or the sole sixth sense; design.
- **numbers**: FrontierCode 2.0 low 42 % · medium 47 % for $0.59 · xhigh 52 % **[bench]**; AA v5.1 medium 49 (5.5 medium 28) **[bench]**; Terminal-Bench 4.1 67.9 vs 5.5's 68.8, no gain **[vendor]**.

## haiku-5.5 — `claude-haiku-5-5` · the worker

- **price**: ≤100K prompts $0.10 / $0.50, cache reads $0.01, writes $0.125 (5m) / $0.20 (1h); over 100K **×5 on every line**, cache included, set per request. **[vendor]**
- **the cliff**: a Haiku session compacts at ~967K, so a long run pays ×5 **[community]**; `helper-lite` sets `autoCompactWindow: 100000`.
- **effort**: `medium` baseline; `xhigh` is the value pick for small coding-shaped worker edits (Cursor 45.2 % for $0.56) **[bench]**; `low` only for chat and short tool calls — on long prompts it skips searches and checks **[vendor]**.
- **pick for**: `helper-lite` — extraction, transcripts, screenshot transcription, a crew of workers under an opus lead **[community]**; a classifier through the api with a strict schema **[vendor]**.
- **never**: judgment or verifying (it took github's «clean» as «merge ready»), a wait or a loop against an outside api **[community]**; research synthesis (AA-Omniscience 40 % hallucination) **[bench]**; a whole agentic coding job (Terminal-Bench 39.2 vs sonnet 70.6) **[vendor]**.
- **numbers**: AA v5.0.1 low 18.6 · medium 24.6 · high 29.9 · xhigh 34.6 **[bench]**; images vs opus: transcription 93–95 % vs ~96 %, **a single value 45–47 % vs 68–70 %** (Roboflow) **[bench]**; ours: 38 of 39 numbers read **[measured]**.

## across the line

- **effort mid-session keeps the cache** on all four models on a subscription or api key, never on bedrock, vertex, a gateway or HIPAA; `/model` re-reads the history uncached **[verified 2026-10-12]**.
- **bounded vs unbounded**: more intelligence adds nothing to a bounded task, so a cheaper model fits **[vendor]**; haiku takes the legwork, the strong model writes **[community]**.
## Dima's live calls — task → model, his words kept (keep growing) [dima]

- fable 5.2 never codes in the fleet (2026-11-19): «Fable 5.2 is too expensive … I would rather be more economic and use Opus 5.5 for all the tasks to ship more»
- fable 5.2 feels ~2.5× opus: Monday's all-fable day spent the whole fable share (2026-11-19)
- the designer stays on fable 5.2: «opus 5.5 draws very good too. its a hard choice for me. lets go with fable 5.2» (2026-11-19)
- fable's line: all-round writing, PM and coordination — «opus picks pragmatically, fable = flavour; i want best picks»
- public-facing pretty output (gh profile opener): **fable** — «opus prints pretty, fable prettier; must be even prettier»
- overhaul-audits with taste (git, zsh configs): **fable**
- server and scripting builds with locked specs: **opus**; research rounds and debugging investigations: **opus**
- verdict-shaped deliverables: opus researches upfront, **fable verdicts** — split the ticket's phases across models
- haiku 5.5 over 4.5 everywhere (2026-10-08)
- with more usage (2026-11-19, thoughts, no action): fable 5.2 medium for clio and the wings; codies, verifiers and crow on opus, for a second model's opinion
- his idea, open: «fable as an adviser in shape-idea» (the vendor's architect split, fable with opus, is the same shape)
- opus 5.6's prose is **[?]** until Dima reads a week of it
