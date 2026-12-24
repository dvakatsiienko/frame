---
id: PK-511
title: 'research: our fleet running 24/7, and when a thread needs a fresh start'
status: done
assignee: []
created_date: '2026-12-24T09:55:40Z'
updated_date: '2026-12-24T16:34:23Z'
field_updated_at:
  status: '2026-12-24T16:34:23.693Z'
  content: '2026-12-24T16:34:23.693Z'
labels:
  - m
dependencies: []
priority: later
type: task
ordinal: 101000
workflow_history:
  - at: '2026-12-24T09:55:42Z'
    status: open
  - at: '2026-12-24T16:33:36Z'
    from: open
    status: done
  - at: '2026-12-24T16:34:02Z'
    from: done
    status: open
  - at: '2026-12-24T16:34:23Z'
    from: open
    status: done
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
- PK-511:W6 (2026-12-24 11:52, dima): so far I like this mode because it offloads me quite a lot (heard: «overloads»), and I rest while the fleet runs. ❓ does it work properly for me now, do fleet members have any troubles, and how to solve them?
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

- PK-511:W9 (2026-12-24 12:11, dima): keep this item by hand and fill it up. You can propose research questions yourself on how to improve your 24/7 mode.
- PK-511:W10 (2026-12-24 12:11, dima): connect it to the autopilot mode, FRM-644: we'll evolve that too and it will bring questions to research, so one research sweep covers several surfaces at once; the topics are related.
- PK-511:W11 (2026-12-24 12:11, dima): the fleet has run in a fully new mode in recent days and did a lot through it, you for the second day already. We'll do a retro or a few, with queries sharpened against different parts: mostly the overall picture, what was happening across everyone while we tried to run 24/7, and a few sharpened ones. Help me figure out a good query.
- PK-511:W12 (2026-12-24 12:11, dima): point retro hunters at the coordination part, one of the most important. They analyze your own behaviour and activities: ❓ your own actions, the inefficiencies, the hiccups, the weak spots, other places to improve; ❓ what overloads you, what burns, which burden on your side is unnecessary, what holds you back from being more efficient? You still do all your habits, but let's see if the setup is in optimal shape overall.
- PK-511:W13 (2026-12-24 12:11, dima): the same for tilde: she is your right hand and no less important than you. She is also on a test drive, so measure her and figure out how to sharpen her.
- PK-511:W14 (2026-12-24 12:11, dima): for the lanes: ❓ how were they doing, what troubles did they have during all this time, how to fix it?
- PK-511:W15 (2026-12-24 12:11, dima): the retros go first. Then, from their findings, we widen the research: they will show new, unclear questions.
- PK-511:W16 (2026-12-24 12:11, dima): crow covers you: ❓ how is crow doing in the full 24/7 mode, does it help you enough, or should we tweak it to be more useful?
- PK-511:W17 (2026-12-24 12:11, dima): your siesta and wishkeeper too. Wishkeeper is your safety net, very useful even when I'm nearby; when I'm not, it is nearly the most important one, if not the only one. In my mind it is even more useful than crow. Cover it in both the research and the retro.
- PK-511:W18 (2026-12-24 12:11, dima, his «yes» on clio's pick): the goal is no drop in work quality, and I never think about restarts.

the retro query, draft 1 by clio, 24 Dec 12:20, waits for his go; the order is his W15: retros, then the research
window: from 22 Dec to now, the transcripts of every thread; nobody grades their own work
five readers, a file each, the same shape: what happened with its time, what it cost (his attention first, then rework, hours, usage), the cause, one fix, how often. a thing seen once is a note, three times a finding
1. clio (W12): what she did by hour, split in: work for him, coordination, chores, repair of her own slips. which chores nobody would miss; what woke her for nothing; claims she had to correct
2. tilde (W13): the same split; what she caught or unblocked, what waited on her, what she passed on that she could have settled; beside her trial's rule in docs/test-drive/tilde.md
3. the lanes (W14): both coders and both reviewers: from pick to live per piece, where it waited, rounds per review and what they were about, breaks on main, the Mac's load
4. the safety nets (W16, W17): crow, wishkeeper, siesta: finds that changed something, false alarms, what each missed and he or a red found later, the price per useful find; crow against wishkeeper on the same hours
5. the whole (W11): the two nights and days as one line of time: what stopped, who waited on whom, what the refreshes lost (A2), what a day that ends still assumes
then clio merges into one page: at most ten findings, each with a fix and who does it; crow reads the briefs before they go; he ticks
new questions go to the research list; FRM-644 (autopilot) and FRM-754 join the same sweep (W10)

- PK-511:W19 (2026-12-24 12:17, dima, on the retro query): good, fold your proposal.
- PK-511:W20 (2026-12-24 12:17, dima): also consult with everyone: tilde, all four lane members and crow. Ask each one's impression of the 24/7 mode so far, and what they would improve, change or fix to make the flow smoother, more efficient and less error-prone: fewer hiccups, fewer stumbles, less unnecessary parking, and nicer overall.
- PK-511:W21 (2026-12-24 12:17, dima): the overall quality and output don't get worse: at least the same, or better, from every angle.

12:25, clio: the question round is out to tilde, the four lane members and crow, due 14:00; the answers in ~/frame/.scratch/retro-247/voices/, clio's own voice written first. then the five readers, briefs in ../briefs/, crow reads them before they go

- PK-511:W22 (2026-12-24 12:11, dima): you help me with this, and crow too, and the CSTs, the handoffs, are a source as well.

a correction to PK-511:W6, 24 Dec 12:28: he said «I like this mode because it overloads me quite a lot and I'm resting»; read as «offloads»: the mode takes load off him

- PK-511:W23 (2026-12-24 12:28, dima, on the retros): after the last three items of the night updates, let's do the retro; I tell you when.

12:32, clio: the five briefs stand in ~/frame/.scratch/retro-247/briefs/, a critic read them and its points are in; every thread cut into a readable timeline in ../threads/, with 17 Dec beside it as an ordinary day to compare. the readers start on his word

24 Dec 12:50, clio: the retro is in, the page: ~/frame/.scratch/retro-247/page.md, the five reports beside it; his ticks are on orbit. new research questions stand in § 6 of each report, the first ones: a fair trial of a fresh builder a ticket (6 to 8 tickets, by turns, a checker who is not told); how long-running agents notice «nothing is happening»; does a checker in one long thread get milder; how much of a handoff can be links

- PK-511:W24 (2026-12-24 13:00, dima): based on the retro's findings, how would you sharpen the research query so the researchers bring useful data we could use to improve the fleet even more? Propose the tailoring.

the research query, draft 2 by clio, 24 Dec 13:15, sharpened by the retro (PK-511:W24); waits for his go
what changed: part A (our own fleet) is answered by the retro and goes. six questions stay, each born from a find of ours. a researcher reads page.md and the report of its question first
1. noticing nothing: how do long-running agent systems notice that nothing is happening, as opposed to something being wrong? (12 idle hours, both nets silent)
2. age: measured loss of quality against hours, tokens and number of summaries; at what size it starts; what a fair trial of «a fresh coder per ticket» needs. (our numbers show no sign, and cannot prove it)
3. «done» before the proof: which methods measurably cut false claims of success, and at what price? (11 in 41 hours, an old habit)
4. the repair loop: how often does a fix make the next fault, and after how many rounds is a redesign cheaper than another fix? (at least 11 of 27)
5. the critic: does a checker in one long thread get milder, is a fresh one better, who grades it, and what does each find cost? (crow 0.7M tokens a find, wishkeeper 0.07M)
6. the return: what does a person need to read after hours away, how much, in what order? (901 lines, about one in seven worth it). with autopilot, FRM-644: what may run with nobody there, and which events should wake whom
rules for each answer: its number, its source opened and linked, the model and harness it was measured on; an opinion with no measure is one line at the end. each finding ends with «what we would change, in which file, and how we would know in a week». other model families only where somebody measured them. at most five findings a question
who: three researchers, two questions each; neuroarxiv for 2, 3 and 4. then one page, crow reads the query BEFORE they start

the research query, draft 3 by clio, 24 Dec 13:30, after wishkeeper's read; it replaces draft 2; waits for his go
what changed: our own part is only partly answered: whether age hurts a thread, and what a refresh loses, stay unproven. his first question leads again, and each question names his lines
1. the fresh start (PK-511:W2, PK-511:W4, PK-511:W5, PK-511:W7): when and why to restart a thread fresh, how long others run without it, their dos and don'ts, per model family where known, and what to change in our memories and skills. with it: measured loss against hours, tokens and number of summaries, what a refresh itself loses, and what a fair trial of «a fresh coder per ticket» needs
2. noticing nothing: as in draft 2, question 1 (PK-511:W24)
3. «done» before the proof: as in draft 2, question 3 (PK-511:W24)
4. the repair loop: as in draft 2, question 4 (PK-511:W24)
5. the critic: as in draft 2, question 5 (PK-511:W24)
6. the return, with autopilot: as in draft 2, question 6 (PK-511:W24, FRM-644)
rules and who: as in draft 2, question 1 alone gets its own researcher

- PK-511:W25 (2026-12-24 13:27, dima, o38 steer): go ahead, summon a full-scale research lane. Once it's back, we parse the results and formulate the scope of fixes and corrections for all surfaces.
- PK-511:W26 (2026-12-24 13:27, dima, o38 steer): ❓ remind me: you already gathered feedback from all threads, right? I didn't see you tell what they replied.
- PK-511:W27 (2026-12-24 13:27, dima): yes, research what I should read when I come back and what may run without me, and also tell me yourself. Now, when I wake up and check in, I tell you the same few key things each time; today I told you things I already told you yesterday, and I'm starting to repeat myself. Fold it into a skill, a habit or something like this: I want some trigger or skill for «returning from autonomous mode».
- PK-511:W28 (2026-12-24 13:27, dima): what I want when I check in after a long time of autonomous work: you solve a very large amount of stuff, so there are a lot of updates. The worst thing you can do with me is to unload the entire list of updates in a large reply: I usually check in in the morning, sleepy, and I don't want any overloading while I'm waking up. I usually need at least a couple of hours to wake up.
- PK-511:W29 (2026-12-24 13:27, dima): the updates should come smoothly, in a lightweight way; roughly today's pace is okay. One update per turn is too low, you would update me for 2 hours. The right quantity is somewhere between 3 and 5 per turn, maybe. The most important go first, the least important last.
- PK-511:W30 (2026-12-24 13:27, dima): updates that need my actions or more of my attention (looking at cards, clicking around, checking websites) are limited to 2 items per batch. Everything smaller can go in 5 or even 7: notices, just to let me know, up to 7 items per batch.

- PK-511:W31 (2026-12-24 13:36, dima): while the research is going, tell me about all the other stuff too. ❓ did you update me with everything from the 24/7 run, am I synced? ❓ what about all your other chores and tails? Continue solving them: I want you fully tail-free, because I plan to go AFK for about 2 to 3 hours soon.
- PK-511:W32 (2026-12-24 13:36, dima): peek the lanes, and tell the scope for both lanes with roughly our estimate for each: ❓ how many hours can each lane be kept busy while doing something useful? I want to plan when to check in with you for more planning for all of them.
- PK-511:W33 (2026-12-24 13:36, dima): do this lane peek after the research findings are turned into actionable items, since the research will most likely steer the scope; then peek the lanes with estimates.

- PK-511:W34 (2026-12-24 13:40, dima, on «a fresh coder for each ticket»): I think this can be solved via subagents or forks. Any thread has all the necessary tooling for a kind of semi-fresh mode; a fully fresh thread is a bold move for each piece of stuff. ❓ Why couldn't it be solved via subagents or forks?

- PK-511:W35 (2026-12-24 13:43, dima, on «one queue for heavy test runs»): agree, overloading the CPU with everyone doing test stuff is too much, but I think it's your part to plan and coordinate the lanes in this case. It's your part to tell the lanes what to do, so the heavy jobs that roast the CPU are not overcrowded, with everyone doing them at once.

- PK-511:W36 (2026-12-24 13:46, dima, on the return habit): ❓ resident memory or a skill? I think it's better to have it in a skill, but which one: a separate autopilot-* one, or autopilot itself?

- PK-511:W37 (2026-12-24 13:54, dima, on «full beats old»): Opus 4.6 is an old model, and I think our second wind window is fine (heard: «our 5-second wind window»).
- PK-511:W38 (2026-12-24 13:50, dima): let's finish parsing the research. I want to plan out the fixes from its findings with you, and I'm actually interested in what the research brings: tell me the details, the interesting parts.
- PK-511:W39 (2026-12-24 13:49, dima, on the heavy tests): ❓ is this set into habits, or only for this thread? ❓ will you remember this when I boot everyone from scratch?
- PK-511:W40 (2026-12-24 13:48, dima, o1 steer): ❓ okay, did you fold all my wishes about this part, my return: the pace of you unfolding the updates on me? The idea is to not overload me.

- PK-511:W41 (2026-12-24 13:54, dima, on «a summary drops the don'ts»): ❓ how does the drop happen, in a simple description? ❓ by «summary» do you mean the compaction summary?

- PK-511:W42 (2026-12-24 13:57, dima, on «reading a claim proves little»): I think we have enough tools and habits to prove the claims: a verifier, agents, a browser, uxhunter and a lot more. It is an infinite area, we can sharpen it infinitely. I think we're fine, but I am open to any ideas on how to improve the verification process.
- PK-511:W43 (2026-12-24 13:57, dima, on his return): then we tailor this part ourselves. We already started, so let's move on.
- PK-511:W44 (2026-12-24 13:57, dima, on the heavy tests): an idea: drop a short link to the fleet story about CPU roasting there too, so everyone is much more aware of why this topic is important: not to roast the CPU, and to prevent the causes whenever possible.

- PK-511:W45 (2026-12-24 13:58, dima, on the compaction summary): okay, we somewhat fixed this part with the auto second wind: in addition to the auto summary we have a handoff too. ❓ does this solve it, or should the auto second wind's handoff be sharpened to cover this part?

- PK-511:W46 (2026-12-24 14:00, dima, on my thread compacted at 13:20 with no handoff): this is a wisp. ❓ Why did it happen? ❓ Can you measure how many times it happened in other cases? It kind of breaks the idea behind the auto second wind.

- PK-511:W47 (2026-12-24 14:02, dima, o4 steer): the fresh subagent as builder: a test drive.

- PK-511:W48 (2026-12-24 14:02, dima, o8 steer): the auto second wind starts at 45 %, and at 55 % it asks harder. ❓ Are you sure you read the numbers correctly?
- PK-511:W49 (2026-12-24 14:03, dima, o8): clarify your proposal first.
- PK-511:W50 (2026-12-24 14:03, dima, o5 steer): crow judges with fresh eyes: ❓ a test drive?

- PK-511:W51 (2026-12-24 14:14, dima, on the 45 % and 55 % warnings): it was my idea to make the first one a notice, a calm way to tell you that you have to second-wind. Your built-in compaction is immediate and can compact you in the middle of something important, as it did before you could write a handoff. That's why I designed the second wind in a graceful way: it first asks you in a suggestive way and warns you to prep properly, finish all the meaningful stuff, and then go to the second wind.
- PK-511:W52 (2026-12-24 14:14, dima): the window is large, and that is my intention. You shouldn't rush to the second wind right at 45 %, but you should definitely do it inside this window, up to 55 %.
- PK-511:W53 (2026-12-24 14:14, dima): going over 55 % is not good, and you even missed some handoffs.

- PK-511:W54 (2026-12-24 14:19, dima, on my going over 55 %): keep it like this. I remember most of those cases: each time you were meeting something big, like parsing research or solving a big pile of stuff, so it is justified. It is not a wisp.
- PK-511:W55 (2026-12-24 14:19, dima): it maybe needs a change later, a wider window: the auto second wind starts earlier, at 40 %, or stretches to 60 % instead of 55 %. For now keep it, and we change it if more issues are observed.
- PK-511:W56 (2026-12-24 14:19, dima): ❓ are you fully tail-free now, and did we plan and solve everything solvable? If yes, tell your state, and whether anything wants me in the nearest time: I go AFK for a couple of hours.

- 14:22 crow: the 70 % cut may work only from each thread's next start; running threads count on 60 % until one is seen past it (for dima's return batch)

PK-511:W57 (2026-12-24 18:29, dima): ❓ is PK-511 fully done? I spotted that you keep forgetting to close pocket items; fix your habit please.

close: PK-511:W1–W28 done (the retro, the voices and the research ran and were told, 24 Dec 12:11 to 14:03), PK-511:W29 moved to FRM-786, PK-511:W30 moved to FRM-786, PK-511:W31–W44 done (told or folded the same day), PK-511:W45 moved to FRM-793, PK-511:W46–W49 done, PK-511:W50 moved to FRM-794, PK-511:W51–W54 done (the window stays), PK-511:W55 done as an idea: read at the 31 Dec recount of forced cuts, flyway f290, PK-511:W56–W57 done (answered)
<!-- SECTION:NOTES:END -->
