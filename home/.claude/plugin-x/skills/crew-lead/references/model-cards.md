---
researched: 2026-12-29, all four models, 8 days after 5.6
refresh-when: a new model ships, a benchmark lands, Dima's read changes — and the 5.6 re-run on 2027-01-04, 14 days in, at normal limits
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

- **price**: $4 in / $20 out, cache reads $0.20, writes $5 (5m) / $8 (1h) **[vendor]**.
- **effort**: `medium` everywhere **[dima, 12-22]**, the vendor's default. low ties medium on four boards, 5–11 % cheaper, ~10 % faster; high adds ≤2.4 points for ~a third more, max 6–9× medium **[bench]**. `low` fits a small bounded chunk or a review (recall moves 1.3 points, low to xhigh), never long exploration: worst and dearest on ARC-AGI-3 **[bench]**.
- **pick for**: every codie, sixth sense, clio, crow, research synthesis, long-context runs, security review; a cryptography, biology or LLM-pretraining request may fall back to an older opus **[vendor]**.
- **watch**: it narrows or declines safe work without saying so, more in multi-agent work; the cure is removing the rules it wrote for itself **[vendor]**. over-reads: ask for narrow reads **[vendor]**. codebase questions: no gain on 5.5 (57 vs 60) **[bench]**.
- **numbers**: FrontierCode 2.0 medium 56 % vs 5.5's 31 % **[bench]**; AA v5.1 low 59 for $1.44 · medium 59 for $1.62 · high 61 for $2.20 · max 65 for $11.54 **[bench]**.

## fable-5.2 — `claude-fable-5-2` · the escalation

- **the roster** (PK-349:W2641, 2026-12-02): every lane, clio and crow on Opus 5.6 medium, starry Sonnet 5.6 medium (12-22), the designer Fable 5.2 high or medium (high by default).
- **price**: $8 / $40, cache reads $0.20 (0.025×), writes $10 (5m) / $16 (1h). 2× opus per token. **[vendor]**
- **effort**: `medium` is the cc default and our baseline (`high` on the API); `high` for long unattended runs, hard coding and deliverables; `xhigh` only after a measured gain; never `max` — below xhigh on FrontierCode at 3.2× the cost, below high on ARC-AGI-3 **[vendor]**. at medium on agentic work, add the vendor's «finish the whole task» line **[vendor]**. design: `high`, never `xhigh` **[dima, 11-19]**.
- **pick for**: what Dima reads where flavour matters, verdict-shaped deliverables, design spreads, long autonomous builds, the orchestrator over a crew. «opus picks pragmatically, fable = flavour» **[dima]**. never spawned without his word.
- **never**: coding in the fleet, bar a reset day — opus ships more per window **[dima]**; security work (safeguards block it); context-filling runs; a switch to opus mid-thread, which drops its thinking; hard style caps, read literally **[vendor]**.
- **numbers**: AA v5.1 medium 54 for $4.57 a task, high 58 for $11.00, 2.8× and 5× opus 5.6, which scores higher **[bench]**; frontend votes, Arena WebDev 28 Dec: opus 5.6 high 1861 vs fable xhigh 1816 **[bench]**; it still leads on codebase questions (64 vs 57) and, barely, creative writing **[bench]**. a design spread $13.44 at medium vs opus $4.35, Dima judged fable's better (`docs/test-drive/design-run.md`) **[measured]**.

## sonnet-5.6 — `claude-sonnet-5-6` · the mid tier

- **price**: $2 / $10, cache reads $0.10, writes $2.50 (5m) / $4 (1h), as 5.5 **[vendor]**.
- **effort**: `medium` everywhere, starry too **[dima, 12-22: his inference, 5.6 medium ≥ 5.5 high]**. never above: high scores 4–7 under opus low **[bench]**; on a plan sonnet drains 0.65–0.74× of opus a token, not 0.5× (one account, 26 Dec), so high saves little **[community]**; medium not enough → opus.
- **pick for**: `helper`, `uxhunter`, `scout`, starry **[dima]**, retrieval under an opus lead.
- **never**: the main codie or the sole sixth sense; design.
- **numbers**: FrontierCode 2.0 low 42 % · medium 47 % for $0.59 · xhigh 52 % **[bench]**; AA v5.1 medium 49 (5.5 medium 28) **[bench]**; review recall 70–72 % vs opus 73–76 % (CodeRabbit) **[bench]**.

## haiku-5.5 — `claude-haiku-5-5` · the worker

- **price**: ≤100K prompts $0.10 / $0.50, cache reads $0.01, writes $0.125 (5m) / $0.20 (1h); over 100K **×5 on every line**, cache included, set per request. **[vendor]**
- **the cliff**: a Haiku session compacts near 400K, so a long run pays ×5 **[vendor]**; `helper-lite` sets `autoCompactWindow: 100000`.
- **effort**: `medium` baseline; `xhigh` is the value pick for small coding-shaped worker edits (Cursor 45.2 % for $0.56) **[bench]**; `low` only for chat and short tool calls — on long prompts it skips searches and checks **[vendor]**.
- **pick for**: `helper-lite` — extraction, transcripts, screenshot transcription, a crew of workers under an opus lead **[community]**; a classifier through the api with a strict schema **[vendor]**.
- **never**: judgment or verifying (it took github's «clean» as «merge ready»), a wait or a loop against an outside api **[community]**; research synthesis (AA-Omniscience 40 % hallucination) **[bench]**; a whole agentic coding job (Terminal-Bench 39.2 vs sonnet 70.6) **[vendor]**.
- **numbers**: AA v5.1 low 17 · medium 22 · high 26 for $0.84 · xhigh 31, where sonnet low has 46 for $0.56 **[bench]**; images vs opus: transcription 93–95 % vs ~96 %, **a single value 45–47 % vs 68–70 %** (Roboflow) **[bench]**; ours: 38 of 39 numbers read **[measured]**.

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
