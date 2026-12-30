---
id: PK-534
title: 'spare weekly usage: useful procedures ready to unfold, from Theo''s video'
status: done
assignee: []
created_date: '2026-12-28T12:40:28Z'
updated_date: '2026-12-30T10:40:12Z'
field_updated_at:
  status: '2026-12-30T10:40:02.269Z'
  content: '2026-12-30T10:40:12.715Z'
labels:
  - s
dependencies: []
priority: next
type: task
ordinal: 31000
workflow_history:
  - at: '2026-12-28T12:40:30Z'
    status: open
  - at: '2026-12-30T10:40:02Z'
    from: open
    status: done
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-534:W1 (2026-12-28 14:39, dima): this drop is about a video by Theo, https://youtu.be/vndWIXZtD1A (/x:yt-transcript transit): tips and tricks on using a lot of weekly usage efficiently. Read it after your second wind, so you're on a fresh head.

PK-534:W2 (2026-12-28 14:39, dima): I currently have 2x usage, which is pretty large, and we use it our own efficient way. A lot of Theo's advice is about his T3 Code, which I don't use, but some of it is actually pretty useful: you could definitely borrow some parts and apply them to our fleet.

PK-534:W3 (2026-12-28 14:39, dima): go through the video and find all possible tips, tricks, prompts, ideas and flows we could borrow, in a smart and reusable way. Suggest me the prompts, the processes and the activities that would burn the spare usage in a smart way.

PK-534:W4 (2026-12-28 14:39, dima): what I don't want: spending the weekly unnecessarily, wasting it. What I want is smart usage: burn the weekly and have useful stuff done along with it, ideally optimizing the fleet.

PK-534:W5 (2026-12-28 14:39, dima): why: Anthropic occasionally activates a promo with 2x usage, or an unexpected weekly reset that gives 2x a week too. Now I have just the 2x, my reset is already used. I'm sometimes not prepared: not enough planned scope to burn it, and then I have to find something useful in rush mode. I don't like it.

PK-534:W6 (2026-12-28 14:39, dima): propose a few escape hatches: backup plans, really useful procedures that are parked, useful on their own too, and that we just unfold when such a promo gives a lot of free usage. I'd always have a backup plan with something useful.

PK-534:W7 (2026-12-28 14:39, dima): exit criteria: 1. easy to run and easy to find; 2. visible, an essential part of our fleet's flows: maybe a skill, maybe a recipe. I think a skill is better.

PK-534:W8 (2026-12-28 14:39, dima): also propose where to park it: in your own skills, in the general skills of the entire fleet, or in a recipe. ❓

PK-534:W9 (2026-12-28 14:39, dima): it must be useful, not wasteful, and ideally not very expensive: maximum gains at the cheapest cost. The goal is not to burn the weekly, it is to have useful stuff to do when I have a lot of it. Ideally these activities are useful even without 2x: we could just run optimizations in maintenance mode occasionally.

his five shots of the video, read 28 Dec (files: ~/Desktop/screenshots/CleanShot 2026-12-28 at 14.34.57, 14.35.17, 14.35.40, 14.35.47, 14.36.03 .jpg), Theo's «prompts to burn with»:
- make (thing) x% faster; make (thing) x% smaller
- audit my history and find places where we were bottlenecked by compute. how can we use less compute? how can I give you more compute to do more work?
- audit my history and find places where tool calls were slow. how much time is spent waiting on things? what can we speed up by 10x?
- go through all the agent configs on all my machines; make sure they all preserve history for at least 6 months
- a review loop, cut off in the shot: «… they should verify it is … the code is as good and simple as it possibly can be (cap at 5 loops)»
- «garbage prompts» by his own word: «go through everything and close as much as you reasonably can»; «port everything in this project to rust so I can see how it benefits. start by porting the unit tests …»
- go through my entire history of agents on this machine over the last 30 days: where things were inefficient or blocked for silly reasons, where agents took longer than expected; highlight the cases, we go through them step by step
- go through my entire history across the fleet, take the failure cases that pop up regularly and turn them into an eval: recreate the failure points with everything (skills, tools, system prompt, CLAUDE.md) in a simple test environment, confirm they still fail as in real use, then iterate on prompts, skills and tools to raise the score; use Claude Code directly, parallelize heavily

ours already, to weigh beside it: FRM-184 «from the pocket» holds the spare-quota items, the skill eval first (`habit-ctx-load-balancing`); recipes/, clio:system-checkup, x:review-messhunt, clio:lowtide-cuts. `claude plugin eval` runs only on his word

PK-534:W10 (2026-12-28 14:55, dima, o3 steer): are you sure this is one single new skill? ❓ I think it's not a good idea to have it as a unified merged skill: these look like dedicated procedures. Propose a better, more granular shape.

PK-534:W11 (2026-12-28 14:55, dima, o3 steer): closing old tickets can be wired into your default habits or skills, because it's essential that you do it each time, each day.

PK-534:W12 (2026-12-28 14:55, dima, o3 steer): finding where we lost time seems like a one-off operation we do occasionally, and the same for finding work a cheaper model can do. Turning repeated mistakes into tests, and making one thing faster, are dedicated procedures too. Hunting junk code goes into the mess hunt card.

PK-534:W13 (2026-12-28 14:55, dima, o3 steer): I still want everything collocated, so when I ask, I see the list of optimization options we have and pick the best one for our needs at that point in time.

PK-534:W14 (2026-12-28 14:55, dima): all these new additions must be shaped so they are not wasteful but useful. A big cost, like making one thing X% faster, can be justified, but the process must justify its high cost.

PK-534:W15 (2026-12-28 14:55, dima): closing old tickets: I usually ask you for this by hand. Go through your skills and habits, find all the places that already ask for it, and tell me where to best wire it. A separate skill is too much for it; something existing is better, you propose. ❓

PK-534:W16 (2026-12-28 14:55, dima): finding where we lost time is very useful. But we have lots of skills everywhere and I don't like the chaos: how to have it well organized? ❓ I want all our checkup and analysis skills collocated: when I want us to optimize the fleet, there is one unified toolkit, you open it and propose a list of what we could do.

PK-534:W17 (2026-12-28 14:55, dima): what we have at least: the crew comms and operator comms recipes, refresh blueprint, nurture memory, system checkup and its refresh recipe. It is scattered around; how to fix the scattering along with this? ❓ I don't want to add another tool that makes it worse.

PK-534:W18 (2026-12-28 14:55, dima): nurture memory is the same category but very fat: a few full-scale runs took a week or so each, heavy and long, still very useful. We need to do some, we ran it long ago.

PK-534:W19 (2026-12-28 14:55, dima): finding work a cheaper model can do is interesting too, it is related to starry.

PK-534:W20 (2026-12-28 14:55, dima): turning repeated mistakes into tests is very interesting. It is likely connected to the cli and the mods: repeatedly broken habits can be fixed with memories and skills, cli verbs, or cc mods. How do you think? ❓

PK-534:W21 (2026-12-28 14:55, dima): the junk code hunt is not a new skill but a steer in the mess hunt's instructions? ❓ Sounds good to me.

PK-534:W22 (2026-12-28 14:55, dima): I approve all of the six, they are interesting and useful. Propose a shape with a unified naming schema, like I have in skills and recipes, so they are grouped together and easy to find.

PK-534:W23 (2026-12-28 14:55, dima): making one thing X% faster or smaller: I don't have this one yet; propose how to have it properly.

PK-534:W24 (2026-12-28 14:55, dima): Rust is out for now, we already have enough knobs.

PK-534:W25 (2026-12-28 14:55, dima): why keep threads 365 days, would they take ~100 GB, why is it useful? ❓

PK-534:W26 (2026-12-28 14:55, dima): two more drops are coming: one about Bloodshot, one about Handy, a free open source Wispr app. After them, your chores and plans go on.

PK-534:W27 (2026-12-28 15:01, dima): I agree with folding it all into system checkup, but is the recipe shape right? ❓ I was thinking of the skill shape. I'm not fully ok with the recipes idea overall: I invented them, but they kind of strayed, and we have too many recipes that could be skills instead. How do you think?

PK-534:W28 (2026-12-28 15:01, dima): the naming schema by first word looks good.

PK-534:W29 (2026-12-28 15:01, dima): a name for the X% faster one: optimize-make-faster? optimize-speed? ❓

PK-534:W30 (2026-12-28 15:01, dima): go, and when everything is set up, propose two optimization activities we could do right now, ideally ones whose results give useful scope to keep the lanes busy; turn the results into a useful plan for the lanes.

PK-534:W31 (2026-12-28 15:13, dima): pages inside system checkup are a better shape, make it like this. Also add logs and run results for history: after each procedure run, log the time, what you did and the results, only the essential info for efficient retros and to see what was done before. Not heavy.

PK-534:W32 (2026-12-28 15:17, dima): a «how to refresh me» page inside each skill: how will you remember it is there? ❓ The good part of recipes is that they are a full list of what can be refreshed, and it is visible from outside. I am not objecting, I just do not know how to fix recipes on my own. I do not want moves just for the sake of moves: I want a good solution that truly makes things better and removes my concerns.

PK-534:W33 (2026-12-28 15:20, dima): drop a note in the flyway or a pocket item, so we review how to solve the recipes structure at some free spare moment; not critical, planning first.

recipes, counted 28 Dec: 11 ran once, 6 twice, 5 three times or more (coordinator 10, cc mods 8, crew comms 5, adviser 3, monorepo 3); a page inside each skill was dropped as an idea, since the folder is the one list seen from outside

PK-534:W34 (2026-12-28 15:22, dima, o8 steer): the junk hunt goes over the CV site and Speak; atelier, I am not sure this app is useful yet. Lost time: go.

PK-534:W35 (2026-12-28 15:31, dima): I think background commits should be a general habit for everyone. How do you think? ❓ A weighted proposal please. Then go, what is next?

PK-534:W36 (2026-12-28 15:35, dima): in your thread everything blocking that can be backgrounded hurts especially, because I look into your window 98 % of the time. Fix please.

PK-534:W37 (2026-12-28 15:35, dima): the background commit habit, with its two limits: yes.

PK-534:W38 (2026-12-28 15:43, dima, on the CV site's stylesheet): what are dead weight styles, the tailwind boilerplate? will it hurt if we delete it? ❓

PK-534:W39 (2026-12-28 15:43, dima, on the PDF going out of date): I'll refresh it soon.

PK-534:W40 (2026-12-28 15:44, dima, on the three Drive videos): I never said Corva was under NDA, so yes, I am allowed to show them.

PK-534:W41 (2026-12-28 15:45, dima): on the CV, Corva: example 1, example 2, example 3 → video 1, video 2, video 3.

PK-534:W42 (2026-12-28 15:52, dima): maybe the five lost-time fixes can be prioritized, without dropping current work, since they improve what lanes do. ❓

PK-534:W43 (2026-12-28 15:52, dima): what is next, your other chores and tails? Have we solved the full inbox so far? ❓

PK-534:W44 (2026-12-28 15:53, dima): Handy (https://github.com/cjpais/handy): install it for me and set it up. From what I saw, it is if not the best free alternative to Wispr. My Wispr subscription runs out tomorrow, so I look for a backup; I test drive it. Bloodshot comes after.

PK-534:W45 (2026-12-28 16:07, dima): Handy: I enabled the pasting permission, and it looks OK except the audio. I wear AirPods with a YouTube video playing music in the browser: on ⌥Space the background audio pauses while I speak and resumes when I stop, and it sounds really ugly. Wispr doesn't do this. How to fix it? ❓ Is Parakeet Ultra OK? ❓

PK-534:W46 (2026-12-28 16:07, dima): superwhisper is also paid, and I want a free backup. Or did something change, is it still paid? ❓

PK-534:W47 (2026-12-28 16:07, dima): Bloodshot (https://youtu.be/zUuILtMaCNQ) is worth a look, only after Handy is fully solved. Blood is a hyped new agentic programming language, I am not interested in it yet. Compare Bloodshot with Blender: which is better for videos? ❓ Can it make drawings as beautiful as Blender does? ❓ With Duet I liked the Blender drawings much more than the ones drawn by code. It is nice to have, parked for when I need it: a promo video for the Speak landing, for example, or something for our other sites; maybe not my CV, I want it minimalistic.

PK-534:W48 (2026-12-28 16:07, dima): Speak not today: it's fat, I'm tired, it's evening already. I plan to go AFK in about 1 hour. Solve everything pending, so you have no tails and no chores and you're clean. Then unfold the lanes plan: today they solved quite a bunch. I want to know where they are, how many lane hours they have planned, and whether they stay busy at least until tomorrow evening. ❓

PK-534:W49 (2026-12-28 16:11, dima, on Handy's microphone): it kind of solves it, but not fully: Wispr works cleaner. I think Wispr listens through my AirPods, and that is better: I can start a dictation into your thread, go to the kitchen, do something and dictate meanwhile. The laptop's microphone is farther from me, so it's less clear, and it won't work from the kitchen. Can you make it work in the best mode possible, while the sound stays clean? ❓

PK-534:W50 (2026-12-28 16:13, dima, on the CV PDFs that still name the client): the old ones? Yes, go refresh all the places yourself.

PK-534:W51 (2026-12-28 16:18, dima): I walked from the keyboard to the kitchen and back, counting: Wispr got 1 to 20 whole (🤔 Wispr is a CIA spy!), Handy got one to six, nineteen, twenty.

PK-534:W52 (2026-12-28 16:30, dima): what other two optimization analyses could you propose, useful ones that would maybe bring the lanes a scope of fixes? ❓

PK-534:W53 (2026-12-28 16:57, dima): after the last system checkups you already ran four analyses. They brought enough fixes, but not many lasting ideas, so they don't keep the lanes busy for long, right? ❓ If so, what are the other two you could propose: useful ones, that maybe improve something and give the lanes hours of work? ❓

PK-534:W54 (2026-12-28 16:58, dima, his ticks on the two): Speak's newcomer test: ok, this can help to plan how to make Speak's next version right, the settings part. And the count of what had no use in 30 days: skills, commands, mod parts, jobs.

note: the count's first half: ~/frame/.scratch/unused-2026-12-28.md, half two runs since 18:18; Speak's test: its list goes to ~/frame/.scratch/speak-planning/wishes.md before the Speak talk

note: the count is whole, 18:25: ~/frame/.scratch/unused-2026-12-28.md; three asks on his orbit (neuroarxiv, show-me, two dead scripts); mod parts have no counter

PK-534:W55 (2026-12-28 18:39, dima): neuroarxiv is not used, and that is not good. I thought it was in use all the time during research. Each research should be weighed: does neuroarxiv's scope apply?
PK-534:W56 (2026-12-28 18:39, dima): always use it for the intricate topics: your coordination, agents in many lanes or 24/7, skills and the like, and any other topic its papers can help with.
PK-534:W57 (2026-12-28 18:39, dima): skip it for casual research: cooking, games, or finding the best app, like an alternative to Wispr, where it likely has little.
PK-534:W58 (2026-12-28 18:39, dima): I do not allow disabling it, and I do not allow omitting it. It is a wisp that it was missed: why, which habit drifted, and how is it done properly each time it applies? ❓ My take is the research skill, or a miss of the researcher card.
PK-534:W59 (2026-12-28 18:39, dima): I don't mind the lanes when I play. My game takes the whole GPU, so there are some lags, not critical. Let the lanes move.

PK-534:W60 (2026-12-28 19:16, dima): we have this through the auto second wind: is that what you mean? ❓ Can it be improved? ❓ I designed it in a non-enforced way on purpose.

PK-534:W61 (2026-12-28 19:16, dima): we usually do not clash coders, we do the opposite.

PK-534:W62 (2026-12-28 19:16, dima): I tick the night plan closer to the night, when I check in; I play now.

28 Dec 18:47: W55 to W58 done and told: every research brief says papers yes or no, the runner refuses without it (81a65331). W60: the handoff details trial, a week, started

PK-534:W63 (2026-12-29 00:18, dima): when a lane fully finishes everything planned and nothing is left, stop it instead of leaving it parked, both lanes, frame and vellum. When both lanes and FL have finished everything, stop everyone, tilde too, and stay parked yourself alone.

PK-534:W64 (2026-12-29 00:21, dima): today you ran four optimization analyses from the system checkup. Did you look at them? ❓ Tomorrow I may ask you for two more: pick the ones we didn't run.

note: the two proposed 29 Dec 00:2x: fleet weak spots, then model picks

closes when: he says yes or no to the recipes review (W27, W32), and the two analyses of W64 are run

PK-534:W65 (2026-12-29 00:21, dima): keep the herdr lane alive, don't stop it: I may have steers in the morning for the frosty cards and the trout looks. Make it compact and park it in keep hot mode. The bytes lane can be stopped; if I have steers there, plan them for the next bytes lane, which will be busy with trophies.

PK-534:W66 (2026-12-29 00:06, dima): why do these need me, vellum's next fixes and «board» becoming «deck»? ❓ Let's solve them right now.
PK-534:W67 (2026-12-29 00:06, dima): about 5 to 7 hours are planned overall, right? ❓ Maybe stop one lane, replan everything, and one lane finishes the stuff everywhere? ❓ It may not work well: a thread born in bytes keeps the bytes AGENTS.md, one born in frame keeps frame's, and it isn't needed in the other area, right? ❓ If I'm right about how summoning works, keep 2 lanes; if you find a more optimal way with everything in 1 lane, tell me. Propose how to solve it better.
PK-534:W68 (2026-12-29 00:06, dima): the frame lane seems to have enough until tomorrow; you'll probably still park before I wake up, and that's fine. Why can't the lanes just continue right now? ❓
PK-534:W69 (2026-12-29 00:06, dima): I finished Against the Storm today and don't play it anymore; from now on I play GTA IV. FL prepped some optimizations with the native build, so I try it out for slightly less than an hour, then I go to sleep.

29 Dec 01:20: W66 to W68 answered at 00:07 to 00:15: both lanes kept and running, vellum's fixes and the deck name go on

PK-534:W70 (2026-12-29 00:14, dima): I don't read FPS right now. I test the knobs, the mods and the settings the native build has; it has built-in mods, for example the yellow side lights on the car that go on when you steer left or right. FPS is for the FL thread to optimize when I go to rest, so you can proceed.
PK-534:W71 (2026-12-29 00:17, dima): is this habit fixable, or was it just a silly miss? ❓ It isn't a good miss: you missed quite a bunch of hours of lane time. How many hours does this fixes list have inside of it? ❓ And how many hours of the bytes lane is it with those unfolded fixes combined? ❓
PK-534:W72 (2026-12-29 00:17, dima): for tonight, tell me how much time the vellum lane has in total with this list of fixes, and when you will stop the lanes. ❓

29 Dec 01:24: W71 answered at 00:18, the check fixed (close-net, 466c058b); W72 told, its hours corrected on his news list

PK-534:W73 (2026-12-29 00:29, dima): the FL thread said it needs only a few hours to finish, so you can stop it once it's fully done. The important bit is the info: I want its report, so once it's done it reports and you relay it to me.
PK-534:W74 (2026-12-29 01:31, dima): my AFK has the kind of behavior where it locks macOS, and FL needs it unlocked, so set it up in a way that FL has everything active and not blocked. I turn off my Alienware display because it makes too much light in my room. Will it be fine with the display manually turned off? ❓
29 Dec 01:36: W74 answered: caffeinate -d -i holds the Mac awake, fine with the Alienware off; what locks it at his AFK was not found

PK-534:W75 (2026-12-29 13:11, dima): all the check names are slightly off: most don't look like verbs, and some are very unclear. Log my feedback on each, then do one renaming sweep across all of them, so each name clearly says what the check does. Ideally the names are consistent and fit well next to each other. I like how you group them.
PK-534:W76 (2026-12-29 13:11, dima): a check can run by section, not only one by one by cherry-picking: «is anything broken now» holds four checks, so the whole section runs at once, each section having a few branches. What do you think, can you shape the system checkup like this? ❓
PK-534:W77 (2026-12-29 13:11, dima): we already have a bunch of checks, some of the not very useful ones can go away with time, and new ones can arrive, so we need a good structure here.
PK-534:W78 (2026-12-29 13:11, dima): hook-health: cc-hook-healthcheck or healthcheck-cc-hook. I am not a fan of plurals, a singular name is clearer and it is still obvious what it does.
PK-534:W79 (2026-12-29 13:11, dima): boot-digest: healthcheck-clio-boot, or healthcheck-clio-boot-digest? ❓
PK-534:W80 (2026-12-29 13:11, dima): pocket: healthcheck-clio-pocket? ❓
PK-534:W81 (2026-12-29 13:11, dima): go-vulns: is it about the Go language overall, for any Go program we write, or only for our x cli? How do we name it properly? ❓
PK-534:W82 (2026-12-29 13:11, dima): evergreen: the name stays.
PK-534:W83 (2026-12-29 13:11, dima): test-drives: not sure it is useful at all; do we have any issues with missed test drives? I think the habit works on your side. ❓
PK-534:W84 (2026-12-29 13:11, dima): skill-shape: groom-skill-shape? ❓
PK-534:W85 (2026-12-29 13:11, dima): memory-lint: groom-memory, or lint-skill, lint-memory, lint-naming-family-first? Ideas please. ❓
PK-534:W86 (2026-12-29 13:11, dima): speed: I am not a fan of one-word names like this: they work only in a specific scope, and it is not clear to fresh eyes, like mine, what they do. How do we make the name slightly longer, but not too much, and clear? ❓
PK-534:W87 (2026-12-29 13:11, dima): junk code: hunt-dead-weight-code? unused features: hunt-unused-feature? ❓
PK-534:W88 (2026-12-29 13:11, dima): operator comms and nurture memory come from recipes, so I think they can stay as they are.
PK-534:W89 (2026-12-29 13:11, dima): the full list should not carry the exact same prefix, that would be boring; common prefixes for related stuff, like healthcheck for one group, then a hunt-* group of activities that hunt for junk code, unused features or similar. Read my proposals and questions on all the lines and propose a good solid shape for the system checkup, like an activity list, easy to read, manage and understand.
PK-534:W90 (2026-12-29 13:11, dima): run the section «is anything broken now» at a free minute.
PK-534:W91 (2026-12-29 13:11, dima): yes, let's fix the names now (pocket, evergreen and boot-digest said the least to a newcomer).
PK-534:W92 (2026-12-29 13:11, dima): we started a bunch of stuff in parallel, so let's go gradually: the next step is o7, then tell me everything gradually.

PK-534:W93 (2026-12-29 13:20, dima): lint and groom: should nurture-memory know about lint-memory and groom-skill, or is that redundant? You can run this group now, I think. ❓
PK-534:W94 (2026-12-29 13:20, dima): hunt-lost-time: hunt-thread-lost-time? Lost time can be on any surface. ❓

PK-534:W95 (2026-12-29 13:22, dima): the hunt group is the most useful group of activities we can run right now, everywhere, to improve the stuff and create a scope that keeps the lanes busy with fixes.

PK-534:W96 (2026-12-29 13:26, dima): what we have but don't use, the search in old threads: maybe it is not properly wired, and the fleet does not know it well enough? ❓

PK-534:W97 (2026-12-29 13:28, dima): the missing CLI pieces are good ideas, let's try to have them. Are you sure they are not dead weight? ❓ Besides these, what are the others, is this the full list or would anything else be useful? ❓
PK-534:W98 (2026-12-29 13:28, dima): let's see what scope we can create for a frame codie, but I want only really useful stuff: I want busy hours for the lanes, but no lanes creating useless dead weight. I have quite a lot of usage now and struggle to find what is actually useful to do. Look for everything useful you can see on every surface, help me find the missing pieces in our fleet and everything that works incorrectly, is off or not optimal, and let's fix everything.

PK-534:W99 (2026-12-29 13:30, dima, o3 steer): the test queue view: let's try to build it and measure whether it is useful; if not, delete it. If the hunts object, discard it.

PK-534:W100 (2026-12-29 13:52, dima): another useful hunt: a deletion hunt, like the junk hunt, over the entire frame. Frame has a long story: it began as my hand-made dotfiles repo, then your folder was parked in it, and it grew into the agent system we have now, so it is not about dotfiles any more.
PK-534:W101 (2026-12-29 13:52, dima): you build a lot and leave a lot of mess behind you: frame has stuff everywhere, scripts, skills and everything, and quite a bunch of junk with it, I suppose; I found a lot of it in the shelf.
PK-534:W102 (2026-12-29 13:52, dima): how do we properly analyze frame for junk and delete everything unnecessary: dead weight, stale artifacts, stale data? ❓
PK-534:W103 (2026-12-29 13:52, dima): the important bit: don't delete everything. Keep data that is useful for retros and data analysis; delete only the obvious dead weight that no analysis will need.
PK-534:W104 (2026-12-29 13:52, dima): did we already run the mess hunt over frame, a check of its overall structure? ❓ I want frame in a very good shape, because it is your home folder. Since we did the mess hunt, maybe a wisp hunt is useful too, to find actual bugs across frame. ❓

PK-534:W105 (2026-12-29 14:18, dima): that answers why the two conflict, and it is a justified conflict: our x cli is wired into our own private repos, while the github-contrib skill is more about contributing to outside repos. We still use github-contrib in our own flows as well, so it is tricky to explain.

PK-534:W106 (2026-12-29 14:18, dima): so explain the conflict in the skill: github-contrib is aimed at external repos, and we can code in both. It must not be confusing: fix it, so codies can code anything, anywhere, with no confusion.

PK-534:W107 (2026-12-29 14:20, dima): this one is tricky, because it is true that your ideas are sometimes harmful. The biggest example is the guard lockout: you proposed it, we spent three weeks building it, then deleted it; a fleet story explains it. It is a real issue: in an agentic flow a lot happens, you do a lot quickly, I can't always review everything at once, and I can miss stuff.

PK-534:W108 (2026-12-29 14:20, dima): along with that, I often ask you for ideas and proposals on how to solve stuff, because I'm interested in ideas. If you fully cut your part here, it will be trickier to find ideas. So propose how to keep a balanced approach. ❓

PK-534:W109 (2026-12-29 14:23, dima): we should not fully discard the «keep all» option, because sometimes we grill, and sometimes there is a place for really a lot of ideas. So: you go one idea per tick, and when there is space for more, which would overcrowd my orbit one by one, you propose several in advance, e.g. batching.

PK-534:W110 (2026-12-29 14:27, dima): when I'm AFK overnight, I simply can't answer any orbit asks, so there is no need to ask me during the night.

PK-534:W111 (2026-12-29 14:27, dima): but then how do we solve the history? If no one posts anything like orbit asks or look cards, they are kinda lost, and I won't see what was done. Or will you just tell me everything at once when I check in in the morning? ❓

PK-534:W112 (2026-12-29 12:31, dima, o1 steer): I press the big button in Windscribe and it works, with no extra knobs enabled. Go to Windscribe and pick me a few best countries in different places across the world, for when I visit blocked resources, so I have a wide range of connection points. Maybe 5, the fastest ones: Europe, like Germany or a similar country; maybe the UK; the USA; maybe Australia; maybe something like New Zealand or Iceland.

PK-534:W113 (2026-12-29 15:03, dima, o1 steer): PhotoCraft and VectorCraft: keep.

PK-534:W114 (2026-12-29 15:24, dima, o1 steer): you can do the counting yourself, but it is better to do a model refresh; I think we have the recipe for it. It is worth it because Opus 5.6 was released recently, and we need the data. Tell me when the release was. ❓ Do the refresh at least one week after a release, because before that there isn't enough evidence.

PK-534:W115 (2026-12-29 15:19, dima, o9 steer): dima-intervenes: keep this skill, it is useful; it is rarely used because it is meant only for when we have incidents. See if you can find some duplication, because I may have similar skills that do similar stuff and forgot about them. If no dupes are found, keep it.

PK-534:W116 (2026-12-29 14:49, dima): Duet's log can go if Duet can search its own history without it. If not, better keep it: I have some habits with it.

PK-534:W117 (2026-12-29 14:49, dima): what was that early draft of mine? ❓ I think I don't need it, but I'd like to clarify.

PK-534:W118 (2026-12-29 14:49, dima): what is Duet's log for, and why is it useful? ❓

PK-534:W119 (2026-12-29 14:49, dima): I only want Duet to be able to search its own history, because I do chores with Duet, cooking and stuff, so I want it to have its history. But I don't want any sensitive data in the logs.

PK-534:W120 (2026-12-29 14:49, dima): I don't fully understand frame's git weight, but it doesn't look good to me. I don't like fat git repositories, and I want our repo to be lean: no monsters or dinosaurs, we are not building VS Code with millions of lines of code. One gigabyte is a lot.

PK-534:W121 (2026-12-29 14:49, dima): so the slim mode for frame would be 70 megabytes, right? ❓ What takes so much space then? ❓

PK-534:W122 (2026-12-29 14:49, dima): I had this trouble a few months ago, and you fixed it by kinda hijacking the git history. That operation is tricky, and I don't really like to mess with git history, because it's fragile.

PK-534:W123 (2026-12-29 14:49, dima): how to fix it right now, and how to prevent all my repos, bytes included, from growing fat unnecessarily? ❓

PK-534:W124 (2026-12-29 14:49, dima): I assume it is because we put some fat files into the git history, and some file types are not friendly for git: committing a video of 600 megabytes makes git fat unnecessarily, right? ❓

PK-534:W125 (2026-12-29 14:49, dima): along with that, I suppose I have a lot of large stuff of different kinds, in frame at least, and most of it should actually be tracked. How to solve it gracefully? ❓

PK-534:W126 (2026-12-29 14:49, dima): my Wispr Pro plan finished and I have no free usage left. I've switched to Handy and I'm test driving it; it works well so far. Update your resident memories for everyone: currently I use Handy, but keep a Wispr line as well, saying that Wispr is parked until I change it myself.

PK-534:W127 (2026-12-29 14:57, dima): the check of every repo at your boot: is it an automated check? ❓ I think it's mechanical stuff.

PK-534:W128 (2026-12-29 14:57, dima): the five old drafts: delete all.

PK-534:W129 (2026-12-29 15:02, dima): I finished Against the Storm yesterday and now play GTA 4, so delete every single tail of Against the Storm: all test folders, scratches and backup save files, everything around it, the leftovers, the artifacts.

PK-534:W130 (2026-12-29 15:02, dima): my main save file is in the Steam cloud, and my CLI is in Firelink: do not delete it. Against the Storm has its own verb there, and it's probably archived; it's an fl thread to-do.

PK-534:W131 (2026-12-29 15:03, dima): let's close the Browserbase account. Tell me how, guide me through closing it.

PK-534:W132 (2026-12-29 15:07, dima): I'm lazy to write the closing email, so I just stop using Browserbase and let my account exist silently. Clean out everything else.

PK-534:W133 (2026-12-29 16:02, dima, o7 steer): let's do it, uxhunter on Opus 5.6 beside Sonnet. Where to test? ❓ We recently stress-tested vellum, so I think not there. My takes: trophy-sys after its redesign and Speak after its redesign. Maybe the CV? ❓ But the CV website is bare, there are barely a few buttons there.

PK-534:W134 (2026-12-29 15:19, dima): the ticket pin in the status line is very old and should definitely be cleaned up, with everything similar to it: it doesn't work, it was clunky from the start and now it's dead weight.
PK-534:W135 (2026-12-29 15:19, dima): I built the status line long ago, when I first used CC in a terminal, then Cursor, then the Claude Desktop app, now the Herdr desktop app. Some parts of it are pretty and can be kept, I just have no time to peek inside and clean it out.
PK-534:W136 (2026-12-29 15:19, dima): remove everything that slows CC down, keep only the meters and other visual parts that are not heavy.
PK-534:W137 (2026-12-29 11:45, dima, o3 steer): I don't understand what tour we skipped: we made the tour a few days ago. Why is this ask present? ❓ Did you forget a stash with planned fixes and unfold it now? ❓ If yes, let's do those fixes, let a lane do them.
PK-534:W138 (2026-12-29 11:45, dima, o3 steer): are you really sure you unfolded everything we planned into the plan, and missed no other stash of plans? ❓
PK-534:W139 (2026-12-29 15:57, dima, o3 steer): code reviews should be done by Opus. I'm leaning towards Opus 5.6 medium, but I'm curious how differently Opus 5.6 low performs. ❓
PK-534:W140 (2026-12-29 16:17, dima, o3 steer): is waiting for my browser still necessary? ❓ We recently connected a new tool that gives you easier access to my desktop; can you still not do browser activity fully in the background? ❓
PK-534:W141 (2026-12-29 16:20, dima): is the Herdr desktop app alive? ❓ Peek at GitHub: its last update was on 8 December, three weeks ago, it has only about 700 to 800 commits, and I wire my system into it a lot. Will it survive? ❓
PK-534:W142 (2026-12-29 16:20, dima): relay a wider research to Duet, where I have spare usage: how Herdr desktop and Herdr overall are doing, and the chances that the desktop app gets archived.
PK-534:W143 (2026-12-29 16:20, dima): the research also looks for alternatives, apps or frameworks that allow a similar mode of harness: a very customizable UI like Herdr, but more reliable, more mature and maybe better overall.
PK-534:W144 (2026-12-29 16:20, dima): I'm glad with Herdr, I only don't like that its base is somewhat clunky: the elements, the scrolling, the overall feel is not very native. Why is it like this? ❓ If I fixed Herdr, I would make the UI elements behave more fluently.
PK-534:W145 (2026-12-29 16:23, dima): ask the researchers to find out why Herdr's pace slowed down.
PK-534:W146 (2026-12-29 15:26, dima): do the model refresh with full research lanes.
PK-534:W147 (2026-12-29 15:26, dima): if I hadn't asked for full research (the researcher card plus Exa and Parallel), would you have run all the lanes? ❓ And the /research skill: do you use it on your own, without me asking, or do you miss it? ❓
PK-534:W148 (2026-12-29 15:33, dima): go, and when it's done tell me the interesting stuff.
PK-534:W149 (2026-12-29 15:33, dima): do another research of the same kind in one more week: the first goes seven days after the release, the second 14 days after, as a refresher, since new evidence appears in that time.
PK-534:W150 (2026-12-29 15:35, dima): chords app correction: hyper+z is Duet, hyper+x is the Claude desktop app; fix the chords app's mappings.
PK-534:W151 (2026-12-29 16:35, dima): what is faster now, type checking with TypeScript or with bun? ❓ From what I recall we switched to bun before 7.1.
PK-534:W152 (2026-12-29 16:35, dima): how does Claude reach Things, MCP or a CLI, or something else? ❓ I don't like MCPs, I prefer a lightweight door like a CLI.
PK-534:W153 (2026-12-29 16:35, dima): I use Things heavily for shopping, not much for anything else; you could help me groom it and make it prettier.
PK-534:W154 (2026-12-29 16:35, dima): can Handy turn «slash» into «/» and «question mark» into «?»? ❓ It is actually decent, but it messes with such basic stuff.
PK-534:W155 (2026-12-29 16:35, dima): you had a habit of correcting my dictations; can you tweak it so you help me fill Handy's corrections too? ❓
PK-534:W156 (2026-12-29 16:39, dima): we are slightly too far ahead of the 5-hour pace, it resets in 1 hour 43 minutes. Park the vellum lane right now, on keep hot, until the window cools down or fully refreshes.
PK-534:W157 (2026-12-29 16:39, dima): once we're done with all this stuff, plan an AFK activity for the frame lane, so it has space for its AFK tests.
PK-534:W158 (2026-12-29 16:40, dima): yes, suggest Handy fixes through orbit.
PK-534:W159 (2026-12-29 16:40, dima, o5 steer): no need to tidy my Things list for now, I'll ask for it later.
PK-534:W160 (2026-12-29 16:43, dima): yes to the screen checks while I cook; if I'm AFK longer, test out everything that needs my AFK.
PK-534:W161 (2026-12-29 16:43, dima): does vellum need my AFK too, or only the frame lane? ❓

PK-534:W162 (2026-12-29 15:43, dima): no A/B needed: I decided myself to change Fable 5.2 to Opus 5.6 for designers, in Duet at least. I tested it and it draws really well, nearly the same as Fable as a designer, maybe even better, and much less expensive.
PK-534:W163 (2026-12-29 15:43, dima): switch the designer in Claude Code to Opus 5.6 high; in Duet I switch the model myself.
PK-534:W164 (2026-12-29 15:43, dima): the designer skill, and your habit and knowledge, should then be refreshed.
PK-534:W165 (2026-12-29 15:43, dima): Opus 5.6 medium everywhere.
PK-534:W166 (2026-12-29 15:45, dima): unfold a little how Sonnet 5.6 lands overall. ❓ From what I saw it became more capable than Sonnet 5.5, but less balanced: it does a little more for a much bigger price in tokens per task.
PK-534:W167 (2026-12-29 15:45, dima): the starry lane used Sonnet 5.5; since the balance changed, maybe we better switch starry to Opus 5.6 medium instead of Sonnet on high? ❓
PK-534:W168 (2026-12-29 14:20, dima, o5 steer): if I delete a blueprint, why can't I create a new one with the same name? ❓ Is it because deleted ones sit recoverable in the archive? ❓
PK-534:W169 (2026-12-29 14:20, dima, o5 steer): there should be a way to see that archive and rename blueprints inside it: a name clash must be solvable when we want that name.
PK-534:W170 (2026-12-29 14:20, dima, o5 steer): I don't know yet if archived items should stay recoverable after some point. It won't hurt, it just may be another place for deleted stuff to clutter.
PK-534:W171 (2026-12-29 14:50, dima, o5 steer): tell me if anything is needed from me. It is the second time our git gets fat: how do we fix it so it never comes back in any repo we work in, a habit fix? ❓
PK-534:W172 (2026-12-29 15:57, dima, o5 steer): someone should still check starry even on Opus 5.6, because it's alone and has no verifier. Who verifies its work then? ❓

PK-534:W173 (2026-12-29 16:53, dima): I see lots of S and one XS in the frame lane: can some be merged to reduce review rounds? ❓ Only if it's optimal and better like this.
PK-534:W174 (2026-12-29 16:53, dima): I want to burn the weekly usage to about 90 % and stop there. Then I rest and do my own chores, without running the fleet.
PK-534:W175 (2026-12-29 16:53, dima): some day after that I boot you, and with the remaining 10 % we plan next week. I still have the 2x usage next week, so we should prepare plans that keep both lanes busy.
PK-534:W176 (2026-12-29 16:53, dima): about 30 hours of two lanes in parallel, plus FL, burned about 60 % of the week. So next week's plan should cover roughly 50 to 60 lane hours for each lane, with a spare backup plan.
PK-534:W177 (2026-12-29 16:53, dima): I want to unfold trophy-sys and Speak. I'm still thinking about who goes first, since each app has its own quirks, and I want the designer to do it, maybe with you parked beside.
PK-534:W178 (2026-12-29 16:53, dima): tomorrow I expect the overnight news at my check-in; when I boot you next time, we plan next week.
PK-534:W179 (2026-12-29 16:53, dima): I check in with you before I sleep today, so we plan when to stop everyone and how. How matters: every lane finishes a meaningful part and parks there gracefully, never in the middle of something meaningful.
PK-534:W180 (2026-12-29 16:46, dima): peek the lanes: tell how the lanes' plan is doing and count the lane hours, how long they can be busy. Is it enough for tomorrow morning? ❓ If Duet's report arrives sooner, one thing at a time.

PK-534:W181 (2026-12-29 15:57, dima): your ask about an A/B of Opus 5.6 reviewers on different effort levels disappeared: did you start it, and why did it disappear? ❓ I'm still considering it.
PK-534:W182 (2026-12-29 15:57, dima): maybe uxhunter should be Opus 5.6? ❓ The UX part requires judgement, and Opus would do better there.
PK-534:W183 (2026-12-29 15:57, dima): is the hourly audit related to the siesta and wishkeeper? ❓ If yes, it should not be touched: this part is fragile, we had lots of issues tweaking it into a well balanced mode.
PK-534:W184 (2026-12-29 15:57, dima): I don't understand «my hook's nag to name you as the wait → out», and explain a little about the queue of builds and test runs.

PK-534:W185 (2026-12-29 17:02, dima): I mixed it up, I thought I have one more week of 2x. That simplifies it: we don't need to plan a lot up front. We finish this week as planned, and then go on as planned, in a less stressful mode. When the 2x goes away we just run one lane instead of two.
PK-534:W186 (2026-12-29 17:02, dima): I don't really like T3 Code; I may try it later, definitely not now. Its idea is different from how I run my fleet, so it's out of scope for now.
PK-534:W187 (2026-12-29 17:02, dima): tell me what chores are pending on your side, and solve them now if you can: I want you as chore and tail free as possible when I get to you tomorrow.
PK-534:W188 (2026-12-29 17:04, dima): yes to the lighter bars with the same animation, and tell me the performance gains when I return.
PK-534:W189 (2026-12-29 17:04, dima): skip publishing the evergreen page, I already saw the report.
PK-534:W190 (2026-12-29 17:04, dima): yes, fix the designer's skill for Opus 5.6.
PK-534:W191 (2026-12-29 16:55, dima): tell me the research results about Herdr and let's confer on them. Tell me when you'll be fully free of chores and tails, and whether any question needs me, so I go AFK and you start what requires it. Don't forget to wake vellum when we catch up with the 5-hour pace.
PK-534:W192 (2026-12-29 16:05, dima): 🐞 orbit: with many asks it scrolls and the «orbit» header scrolls away. Make the header sticky, so only the list itself scrolls. Is it the same in antenna? ❓ Its header should be sticky too.
PK-534:W193 (2026-12-29 16:09, dima): I go AFK in roughly 50 minutes: 20 to 40 minutes of cooking, then YouTube at the keyboard, then GTA IV. Plan the part that needs my AFK into the cooking.
PK-534:W194 (2026-12-29 16:09, dima): I planned an app tour with you today, but started the chores and these checks instead, which I think were useful. Let's finish everything we started, all the system checkup parts.
PK-534:W195 (2026-12-29 16:09, dima): I want your chores and tails fully solved, and ask me now about anything that needs me, so the lanes work without me until at least midnight.
PK-534:W196 (2026-12-29 16:10, dima): go finish what is pending, and tell me what's next in your plan and what's unfinished. Did we solve all the system checkup parts we started? ❓
PK-534:W197 (2026-12-29 16:14, dima): let's run evergreen now, after your chores are solved and before I go AFK. After evergreen I ask for a few more things, then AFK.
PK-534:W198 (2026-12-29 17:06, dima): I don't see Apple Intelligence in the settings. Can you solve it yourself through agent-desktop? ❓ I assume it's stuck, or not turned on.
PK-534:W199 (2026-12-29 17:07, dima): I go cook and turn AFK on now, so start everything that needs it, and if possible solve all of it until I return, in maybe 40 minutes. I write you from my phone before I touch the keyboard.
PK-534:W200 (2026-12-29 18:52, dima): I pressed ⌘B thinking it toggles orbit, and it's antenna. Do I have a hotkey that toggles orbit? ❓
PK-534:W201 (2026-12-29 18:52, dima): 🐞 I pressed ⌘D, and now phases shows everyone, clio and tilde and the rest, and has no steer box. What changed, is it a wisp? ❓
  → its home: FRM-819
PK-534:W202 (2026-12-29 18:52, dima): I started the fl thread to play GTA IV, it's mine.
PK-534:W203 (2026-12-29 18:52, dima): is any other AFK-related stuff left, or is all of it solved? ❓

close: PK-534:W18, W27, W32, W33 moved to FRM-184 (W4, W1, W2, W3); W133, W175 moved to PK-509 (W210, W211); every other line done, answered or homed, read one by one on 30 Dec

close: PK-534:W1–W17 done, PK-534:W18 moved to FRM-184, PK-534:W19–W26 done, PK-534:W27 moved to FRM-184, PK-534:W28–W31 done, PK-534:W32–W33 moved to FRM-184, PK-534:W34–W41 done, PK-534:W42 moved to FRM-804, PK-534:W43–W95 done, PK-534:W96–W97 moved to FRM-812, PK-534:W98 done, PK-534:W99 moved to FRM-812, PK-534:W100–W132 done, PK-534:W133 moved to PK-509, PK-534:W134–W174 done, PK-534:W175 moved to PK-509, PK-534:W176–W187 done, PK-534:W188 moved to FRM-818, PK-534:W189–W200 done, PK-534:W201 moved to FRM-819, PK-534:W202–W203 done
<!-- SECTION:NOTES:END -->
