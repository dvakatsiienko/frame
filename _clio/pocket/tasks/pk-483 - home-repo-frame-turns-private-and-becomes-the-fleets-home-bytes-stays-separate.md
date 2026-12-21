---
id: PK-483
title: >-
  home repo: frame turns private and becomes the fleet's home (bytes stays
  separate)
status: done
assignee: []
created_date: '2026-12-09T16:26:09Z'
updated_date: '2026-12-21T11:32:46Z'
field_updated_at:
  content: '2026-12-21T11:32:46.806Z'
  status: '2026-12-21T11:32:46.806Z'
labels:
  - m
dependencies: []
priority: next
type: task
ordinal: 23000
workflow_history:
  - at: '2026-12-21T11:32:46Z'
    from: open
    status: done
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
research first, then shape-idea. links: BYT-124 (frame into bytes), FRM-481 (fleet privacy). may join the next summon plan (PK-482), his 18:20
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
18:27 wish fold:
PK-483:W1 (2026-12-09 18:20, dima): let's peek into the bytes → frame migration; I have a few asks, all around moving and reorganizing things in our fleet.
PK-483:W2 (2026-12-09 18:20, dima): part 1: bytes ← frame, the migration continues.
PK-483:W3 (2026-12-09 18:20, dima): part 2: firelink and lookout colocated, I think in a «home» folder: together in one repo, beside all my other private stuff; can the home folder become private entirely?
PK-483:W4 (2026-12-09 18:20, dima): part 3: the actual «home» folder.
PK-483:W5 (2026-12-09 18:20, dima): speak and chords moved to bytes; ❓ which next frame slice is the best candidate to migrate to bytes now?
PK-483:W6 (2026-12-09 18:20, dima): fold in the home folder ticket, if you created any.
PK-483:W7 (2026-12-09 18:20, dima): Matt describes the home folder: https://youtu.be/hWe-j78vNpc and https://www.aihero.dev/the-home-repo-pattern
PK-483:W8 (2026-12-09 18:20, dima): start a research on the home folder pattern: ❓ is it actually good, does it truly work well, when was it born, is it well adopted (like Matt's skills, which we use a lot)?
PK-483:W9 (2026-12-09 18:20, dima): ❓ are there alternative fleet organization patterns worth trying, or does the home folder fit best with what we have and what I want?
PK-483:W10 (2026-12-09 18:20, dima): I like the home folder pattern, though I haven't seen any alternatives yet.
PK-483:W11 (2026-12-09 18:20, dima): I want to summon our lanes from a single place so they can go and code anywhere, killing today's problem of dedicated frame and bytes lanes: one lane able to solve anything anywhere in the system, one of the most important things to have. ❓ can we have it with the home folder?
PK-483:W12 (2026-12-09 18:20, dima): the home folder holds at least firelink and lookout; then most likely the fleet memory (the cc system), and most likely the cc and herdr mods too; I still want them git tracked.
PK-483:W13 (2026-12-09 18:20, dima): your folder (clio) and crow also travel to the home folder, I think.
PK-483:W14 (2026-12-09 18:20, dima): the home folder is a private repo.
PK-483:W15 (2026-12-09 18:20, dima): ❓ a potential problem: we already have frame/home; how do we solve it?
PK-483:W16 (2026-12-09 18:20, dima): at some point frame fully dissolves; let's continue the gradual migration there.
PK-483:W17 (2026-12-09 18:20, dima): I think the best start is to create the home folder and seed it with firelink and lookout, then move things there from frame; ❓ what goes next after the initial seeding?
PK-483:W18 (2026-12-09 18:20, dima): ❓ what else could go to the home folder out of frame?
PK-483:W19 (2026-12-09 18:20, dima): ❓ I asked for research: should we shape the idea and groom it?
PK-483:W20 (2026-12-09 18:20, dima): propose yourself what else would be good to research for a properly built home folder; it matters because it is the fleet's home, and moves are not cheap: a large amount of stuff gets rewired and repointed, so we should be sure about a good design before we build.
PK-483:W21 (2026-12-09 18:20, dima): based on what we groom and decide now, it most likely joins PK-482 (the next summon plan).
PK-483:W22 (2026-12-09 18:20, dima): open with the designer interviews tomorrow.

18:46 wish fold:
PK-483:W23 (2026-12-09 18:44, dima): ❓ we have the env flag and AGENTS.md support enabled, I guess?
PK-483:W24 (2026-12-09 18:44, dima): ❓ so we should adopt some tool then? ivar vs wsp, which is better? any other tools to adopt, like Google's «repo»?
PK-483:W25 (2026-12-09 18:44, dima): I actually like monorepos; we have bytes, and it is active. but I still need a private stash, at least for firelink and lookout, maybe more.
PK-483:W26 (2026-12-09 18:44, dima): ❓ where to keep the fleet? an open question; I lean towards private, I feel that way is better.
PK-483:W27 (2026-12-09 18:44, dima): the mods could go in bytes, but since they are part of the cc system, is the home folder the better place? and then why separate the herdr mods? so the home folder already receives lots of stuff, while bytes also has enough.
PK-483:W28 (2026-12-09 18:44, dima): the name is an important pick: it must be very pretty, easy to vibe-languagify, short.
PK-483:W29 (2026-12-09 18:44, dima): ❓ repos cloned inside home is an interesting idea too, but it creates lots of nesting; is nesting bytes inside the home repo overkill?
PK-483:W30 (2026-12-09 18:44, dima): ❓ I think the cli could go to bytes; why do you think the x cli is better in the home folder?
PK-483:W31 (2026-12-09 18:44, dima): no: with a home folder, all of frame moves into it; I don't need another «home type» repo once the home folder is born.
PK-483:W32 (2026-12-09 18:44, dima): probe what loads from added repos; go read ivar and wsp and tell which is better.
PK-483:W33 (2026-12-09 18:44, dima): idea: instead of creating a new home folder, turn frame into the home folder by making it private right away; move out to bytes what should go to bytes; firelink and lookout travel into frame; the frame name is already good for a home folder, I like it.
PK-483:W34 (2026-12-09 18:44, dima): what concerns me: with all these home repo ideas, your folder (clio) stays parked outside bytes; I initially wanted it inside bytes, so you get the turbo cli and can use it a lot in your scripts, flows and automations.
PK-483:W35 (2026-12-09 18:44, dima): turbo is a powerful task runner; as the coordinator and fleet runner you could get a lot out of it; none of the structures we discuss puts your folder in bytes, so your turbo access is restricted, right?
PK-483:W36 (2026-12-09 18:44, dima): ❓ would turbo access let you do more useful stuff, or is my assumption wrong and turbo gives few gains?

18:50 wish fold:
PK-483:W37 (2026-12-09 18:49, dima): ❓ is our setup suboptimal: do we hand-wire through a hook what we could get natively through the env flag? which is better? propose a fix.
PK-483:W38 (2026-12-09 18:49, dima): use the api credits; I'd like a ready tool instead of rebuilding something custom, we have enough in the x cli; the x cli stays a complementary tool.

18:55 wish fold:
PK-483:W39 (2026-12-09 18:52, dima): ❓ can frame become a private repo right now? private and public repos behave differently on GitHub, with restrictions on private ones; what do we lose by moving frame to private?
PK-483:W40 (2026-12-09 18:52, dima): ❓ curious, not critical: frame has many commits; when it goes private, what happens to my public GitHub commit history, does it shrink? how are commits in private repos shown?
PK-483:W41 (2026-12-09 18:52, dima): I accept that the public dotfiles readme stops being a portfolio piece (FRM-26, FRM-257).

19:04 wish fold:
PK-483:W42 (2026-12-09 19:02, dima): if my plan to get off the Claude desktop app fully goes green, the marketplace-on-a-private-repo problem dies.
PK-483:W43 (2026-12-09 19:02, dima): maybe revive the idea to turbo-ify frame: turn frame into a turbo workspace and test drive it for 2–4 weeks, while you proactively try to get the most gains from turbo access and steer and build up scripts to use the turbo cli.
PK-483:W44 (2026-12-09 19:02, dima): ❓ the hook vs the env flag: tell which is better and why.
PK-483:W45 (2026-12-09 19:02, dima): fold a note about the CI budget (frame's ~4,160 runs a month against the private plan's limit), it matters.
PK-483:W46 (2026-12-09 19:02, dima): ❓ does our x cli cover the gap of repo hooks not loading in a home-started lane? does it need tweaking?
PK-483:W47 (2026-12-09 19:02, dima): ❓ does meta cover the gaps you mentioned, like non-loading hooks, no format-on-save and commit gates?
PK-483:W48 (2026-12-09 19:02, dima): ❓ who created meta?
PK-483:W49 (2026-12-09 19:02, dima): send a researcher (api credits) to find out how to cover the CI gap: how do people usually solve it, what alternatives can you propose; run CI in a local VM instead, maybe even faster (colima, kiri, docker)?
PK-483:W50 (2026-12-09 19:02, dima): branch protection stopping on a private repo also matters, but is not critical, I think.
PK-483:W51 (2026-12-09 19:02, dima): enable the «show private contributions» setting, now.
PK-483:W52 (2026-12-09 19:02, dima): go grill then; and propose the order to solve this migration, as a grill part.

19:04 note (W45): frame ran ~4,160 CI runs in 30 days; a private repo on GitHub Free gets $12/month of Actions compute (~2,000 Linux min), blocked once spent with no card; CI must shrink or move before frame turns private; research in .scratch/home-repo/ci.md

19:12 wish fold:
PK-483:W53 (2026-12-09 19:10, dima): ❓ can we prioritize the turbo integration sooner? I think this is a piece we could start even right now.
PK-483:W54 (2026-12-09 19:10, dima): ❓ can we try out and adopt turbo sooner? if yes, when, and who codes: can you wire it, or do you want a codie?

19:21 wish fold:
PK-483:W55 (2026-12-09 19:19, dima): the solve order must be meaningful and efficient.
PK-483:W56 (2026-12-09 19:19, dima): prep the cv website design.
PK-483:W57 (2026-12-09 19:19, dima): tomorrow, better: first do both interviews, then summon (otherwise I'm too distracted); a designer draws the herdr design while the herdr codie stays parked to answer the designer's questions and verify that what it draws can actually be built in herdr's UI.
PK-483:W58 (2026-12-09 19:19, dima): then we settle the design: I review, we iterate, the design is ready, and the herdr codie implements it; I approve or steer.
PK-483:W59 (2026-12-09 19:19, dima): when herdr is fully done, the herdr codie finishes everything pending on herdr's side and moves to the next things, while we draw the cv website design.
PK-483:W60 (2026-12-09 19:19, dima): ❓ do we really need our CI? what does it do: builds and tests on GitHub Actions? is it very important, do we lose too much if we cancel it entirely?
PK-483:W61 (2026-12-09 19:19, dima): most of it can be solved locally, all builds can run locally; maybe we don't even need CI in a VM, why overcomplicate? I want only what truly helps; dead weight and needless upkeep go away.
PK-483:W62 (2026-12-09 19:19, dima): the cc code reviewer on CI is not critical to lose: a codie runs the same review locally, faster; maybe not needed even in bytes. I created it only to probe how the cc reviewer works on GitHub, for exploration; functionally it isn't needed at all.
PK-483:W63 (2026-12-09 19:19, dima): ❓ is the CI alternatives researcher still running? did it check alternative tools like Blacksmith, that could take over what GitHub Actions do?

19:26 wish fold:
PK-483:W64 (2026-12-09 19:24, dima): ❓ do the CI cuts apply to bytes too? what could we sacrifice that gives little value, could be done locally, or is just dead weight and upkeep?
PK-483:W65 (2026-12-09 19:24, dima): who does the CI cuts, and when? put it in the plan too, so the codie moves through one big plan that solves everything we discussed today.

19:30 wish fold:
PK-483:W66 (2026-12-09 19:28, dima): Codeberg is needed: it is my backup of the source code in case GitHub dies or another emergency happens; the Codeberg mirror stays alive for both bytes and frame.
PK-483:W67 (2026-12-09 19:28, dima): the way our fleet commits still bugs me: even after optimization, commits are slow, and I don't like that lots of checks run on each commit.
PK-483:W68 (2026-12-09 19:28, dima): ❓ after all this simplification, can we simplify the automatic commit hook checks too? are you sure we still need checks running on every commit?
PK-483:W69 (2026-12-09 19:28, dima): the fleet commits a lot, so committing is very frequent; overloaded commits add load on lanes exponentially, and every second of commit time matters, as seen when the $200 plan ran up to 16 lanes.
PK-483:W70 (2026-12-09 19:28, dima): at scale it was very visible: the fleet bottlenecked badly, including the CPU roasting; ❓ how can we simplify the commit process and make it faster?

19:33 wish fold:
PK-483:W71 (2026-12-09 19:31, dima): ❓ how will you remember properly why I have Codeberg wired, so you know exactly why and never mix it up later?
PK-483:W72 (2026-12-09 19:31, dima): I'm surprised how fast you agreed: earlier I raised this and you objected a lot, saying we still need the commit habit (lanes run in worktrees, etc.).
PK-483:W73 (2026-12-09 19:31, dima): I still want simpler commits: even with all your objections, commits are too fat; they should be lightning fast, or we get a bottleneck that scales exponentially.
PK-483:W74 (2026-12-09 19:31, dima): let's move toward simpler commits, but carefully: probe and measure everything so we don't mess it up; I want our builds meaningful, no redundant work.
PK-483:W75 (2026-12-09 19:31, dima): go (the halt with the wire).

11:58 kept: 2026-12-11 — its commit half rides FRM-741's timing today; the private-frame half waits for that verdict

kept: 2026-12-14 — his topic for the full boot after the Monday reset; the week's usage is spent tonight

15:59 order, dima 15:59: tilde, then the mods codie on turbo (FRM-740), then the herdr redesign; the home-folder (private frame) half resumes after the redesign, his call then

16:29 note (W45, W49): CI's turbo remote cache, planned inside FRM-740 (fleet, 🐉 the mac runs tests cheaper), is one door to the CI budget gap; link it when this item becomes a ticket at its grill

12:05 wish fold:
PK-483:W76 (2026-12-17 12:00, dima): then i think local CI running is a probe: let's first see if it works and if it will roast my cpu. if it does, we need another solution.
PK-483:W77 (2026-12-17 12:00, dima): my idea is to connect blacksmith so we could have 2k + 3k ci minutes total, and use blacksmith first, then gh free actions.
PK-483:W78 (2026-12-17 12:00, dima): ❓ when none are left, not decided how to solve; maybe search for another solid ci runner with a generous free tier?
16:32 wish fold:
PK-483:W79 (2026-12-17 16:21, dima) until Duet's trial credit ends (8 Jan 2027), Duet runs the fleet's research: it starts the exa and parallel lanes on the mac through `research:lanes` over x-mcp-duet-mac-door, runs the researcher lane as its own opus helper on the credit, and folds the results into frame as clio would (research-log entry, topics, look-again-when, ticket links), then messages clio; clio refreshes her side (the research skill, her memory) so fitting research routes to Duet, and tells Duet where the files land and how they link to tickets.
PK-483:W80 (2026-12-17 16:21, dima) first request, formulated properly for Duet: the home folder plan. making frame private cuts free GitHub Actions to 2,000 min a month; dima's idea is Blacksmith as a backup runner, its free tier about 3,000 min a month for about 5,000 total, to verify; also find solid alternatives with generous free tiers, cover every other question the home folder story needs to succeed, and propose what else to research along the way; everything researched at once, in a few branches if needed; the finished brief(s) sent to Duet.
16:53 research landed (Duet, 218f3308): → research says `docs/research-log/2026-12-17-home-repo.md` (branches 1–3: cut ci triggers first ~15,560 → ~3,950 min; Blacksmith is org-only; private Free loses the gate, auto-merge, rulesets and renovate's env secret; codeberg mirror, bytes' renovate preset and the marketplace url break on the flip; grill-1 Q2 reopens, filter-repo vs subtree) and `docs/research-log/2026-12-17-claude-code.md` (branches 4–6: keep the AGENTS.md hook, meta stays the pick, turbo already live, read 31 Dec)
17:11 wish fold:
PK-483:W81 (2026-12-17 17:11, dima): I would actually like to keep Codeberg, because it's my backup place in case GitHub dies, so I have copies of my source code there.
PK-483:W82 (2026-12-17 17:11, dima): ❓ no matter how we decide further, are there any gains from the Mac VM runner trick? will it make stuff simpler, faster, or just exchange one effort for another?
17:14 wish fold:
PK-483:W83 (2026-12-17 17:12, dima, on asking Codeberg for more private storage): let's try
PK-483:W84 (2026-12-17 17:12, dima, on the Mac VM runner): let's probe, measure first
PK-483:W85 (2026-12-17 17:12, dima, on cutting the triggers first): let's try
the trigger cut and the Mac VM probe → FRM-760 (born 17:14)
17:24 wish fold:
PK-483:W86 (2026-12-17 17:23, dima): the research results are surprising, not pleasant news: things get more complicated, and we need to rethink how to turn frame into a home folder with private mode support. I don't know how right now, have no ideas yet, and have no time or desire to grill on it now.
PK-483:W87 (2026-12-17 17:23, dima): ❓ tell your impression of the updates: how could we move on from this state, given the research results?
PK-483:W88 (2026-12-17 17:23, dima): my initial take: split frame more aggressively and move parts of it into bytes instead; for example the cli could move to bytes fully, and everything else possible, like scripts maybe; leave in frame only the essentials that should not move to bytes. think from that state.
PK-483:W89 (2026-12-17 17:23, dima): I'm not a fan of the organization idea just to get Blacksmith's free tier: too much effort for too little gain.
17:30 wish fold:
PK-483:W90 (2026-12-17 17:28, dima): the cli can likely travel to bytes easily; the mods probably need some tricks, not so straightforward. either way, save these ideas for future thinking.
PK-483:W91 (2026-12-17 17:28, dima): even if we decide to move, first probe whether the cc mods and the herdr mods can be moved into bytes at all; a good move either way, since I'd like everything coding in bytes and frame kept only for the meta threads, like clio, tilde and crow.
PK-483:W92 (2026-12-17 17:28, dima): coders will be easier to share across folders, since they will mostly be born in bytes.
17:34 wish fold (turbo → FRM-760 proposed 5; the mods probe → FRM-761, due 24 Dec):
PK-483:W93 (2026-12-17 17:32, dima): a fresh history for frame is questionable: I want to keep my commit history and still have a backup option; to solve later.
PK-483:W94 (2026-12-17 17:32, dima): maybe there are alternatives to Codeberg: I thought it a reliable one, but it has this private restriction, and it often fails with 500s, so look for better ones out there.
PK-483:W95 (2026-12-17 17:32, dima): the turbo optimizations proposed elsewhere fold into the lane scope; it is a home folder story or milestone, right? ❓

PK-483:W96 (2026-12-19 13:37, dima): Yes, fold the repo launcher (mwt) into the home folder plan instead of running a separate trial; nothing gets built now.

kept: 2026-12-21 — the home folder comes after the cli, by his 19 Dec order; moved to next

13:32 ticket: FRM-769

close: moved whole to FRM-769 on dima's o2 tick (21 Dec 13:29), every line PK-483:W1–W96 is FRM-769:W1–W96; the raw notes stay here
<!-- SECTION:NOTES:END -->
