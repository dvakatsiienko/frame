---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-22T15:22:59Z'
field_updated_at:
  content: '2026-12-22T15:22:59.671Z'
labels:
  - s
  - clio-main
dependencies: []
priority: now
type: task
ordinal: 1000
---

## Questions & answers

<!-- SECTION:QUESTIONS:BEGIN -->
### Q1

Asked 2026-12-22T05:56:29Z

> do you really need all the implementation notes? quite a lot of them. If no, how to refresh your habits so you would clean it out? Or implementation notes are relevant, and there is no wisp to fix here?

Answered 2026-12-22T06:02:52Z

> They are your own words from today, kept so nothing you asked gets lost. A nightly sweep moves them to the archive, so only one day ever sits here. No bug, but answered lines can leave the same day.
<!-- SECTION:QUESTIONS:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 f283 code rule says «use tsc»: change it to bun check when frame moves to Bun — waits for: FRM-763 — parked: 2026-12-22
- [ ] #2 f285 review the full list of followed web pages, drop the stale ones — later: dima 10:43, after the cv — parked: 2026-12-22
- [ ] #3 f286 herdr wisp: an ended thread's returned words stand in the quill when he opens it (FRM-768:W6) — waits for: FRM-768 — parked: 2026-12-22
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-349:W3172 (2026-12-22 06:50, dima): Before the boot: Opus 5.6 and Sonnet 5.6 are out, so do a quick refresher on how we run today. Read the article and the two videos (I watched the first, not yet the second), then propose the run model for everyone and the fleet update.
PK-349:W3173 (2026-12-22 06:50, dima): Opus 5.6 looks cheaper and smarter than 5.5, so I started you on 5.6 medium. I think every Opus 5.5, cards included, moves to 5.6 medium, even those that were on high: higher effort barely helps while the price is noticeably higher.
PK-349:W3174 (2026-12-22 06:50, dima): Starry seems less relevant with Sonnet 5.6, hold it off for now. (reversed by W3179)
PK-349:W3175 (2026-12-22 06:50, dima): Tell me if wider research is needed; you can ask Duet, it is on Opus 5.6 too. ❓
PK-349:W3176 (2026-12-22 06:50, dima): The order: a full fleet refresh, Opus first, Sonnet can wait; then the lane as soon as possible. The refresh is an initial one: rerun it in about 1 week and in about 2, when there is data on real usage and benchmarks.
PK-349:W3177 (2026-12-22 06:59, dima): Go: switch every single place in our fleet from Opus 5.5 to Opus 5.6, every one on medium, and do a light refresh of the model knowledge.
PK-349:W3178 (2026-12-22 06:59, dima): Every Sonnet goes to medium, no highs for now: my inference is that Sonnet 5.6 on medium is at least as good as 5.5 on high.
PK-349:W3179 (2026-12-22 06:59, dima): Sonnet on medium everywhere, starry included.
PK-349:W3180 (2026-12-22 06:59, dima): Tell me when it is done so we boot and you start the lane: I opened the 5-hour window early and we have spare room in it, so let's catch up.
PK-349:W3181 (2026-12-22 06:59, dima): We have spare usage: 2x until 3 January, and a full reset. Is its 25 December expiry real? Earlier ones lasted a month or more. ❓
PK-349:W3182 (2026-12-22 06:59, dima): If it is real, spend the week to 100 % as soon as possible, so I press the reset and we use the fresh week even more.
PK-349:W3183 (2026-12-22 07:02, dima): Make sure every script, my smn aliases and summon commands included, is switched too: I changed the clio herdr one by hand myself.
PK-349:W3184 (2026-12-22 07:02, dima): When the lane starts, codie verifies whether the button on herdr's opening screen starts clio on Opus 5.6, and updates it if not.
PK-349:W3185 (2026-12-22 07:02, dima): Tell me how that button is wired: does it use my smn underneath, or hold its own model? ❓
PK-349:W3186 (2026-12-22 07:02, dima): I want one single place where I set the model, and smn and herdr's button both use it, the same door.
PK-349:W3187 (2026-12-22 07:02, dima): Boot, all hands.

PK-349:W3188 (2026-12-22 07:11, dima): Starry is alive, not on hold, but has no planned scope, so it isn't summoned today.
PK-349:W3189 (2026-12-22 07:11, dima): Switch herdr's model picker to Opus 5.6. Ideally it picks up the latest models from Claude Code by itself; is that a good idea, or is updating the names by hand better? ❓
PK-349:W3190 (2026-12-22 07:11, dima): I think the reset doesn't move Monday, so we have quite a lot of usage now. Let's build.
PK-349:W3191 (2026-12-22 07:11, dima): Do not rush the mess hunt over frame: see how the 5-hour window fills with the new models, then decide.
PK-349:W3192 (2026-12-22 07:11, dima): The herdr lane finishes iTrout fully, yesterday's hunt findings and everything left on herdr, until herdr is 100 % clear; then Oxc in frame, then Bun 1.5 everywhere, then everything planned up to the home folder. Right? ❓
PK-349:W3193 (2026-12-22 07:11, dima): Explain Opus 5.5 against 5.6 in easy words, with the data and numbers for every effort setting: is 5.6 clearly better and cheaper? ❓
PK-349:W3194 (2026-12-22 07:12, dima): How does Opus 5.6 design, web design and drawings: better than 5.5? 5.5 was a very good designer when I measured it, Fable 5.2 on high probably still better. Does 5.6 change this? ❓

PK-349:W3195 (2026-12-22 07:16, dima): One place for the model, settings.json, followed by smn, the button and a plain terminal: ✓.
PK-349:W3196 (2026-12-22 07:16, dima): What is left for speak? ❓
PK-349:W3197 (2026-12-22 07:16, dima): Remove the milestone «speak ships to others»: it is not planned, it is an idea to pick up at some point, so it is snoozed.
PK-349:W3198 (2026-12-22 07:16, dima): What are the four parts left in «fleet runs in herdr»? ❓
PK-349:W3199 (2026-12-22 07:16, dima): The plan is correct: fully finish iTrout, then frame to Oxc, the mess hunt over frame, Bun, and everything else as planned.

PK-349:W3200 (2026-12-22 07:23, dima): Speak v2's fixes are an optional area to spend usage on: keep it as the idea for when we have too much. The 5-hour window barely moves, still 31 % spare; I keep an eye on it.
PK-349:W3201 (2026-12-22 07:23, dima): Do wishkeeper and the retro run on Opus 5.6 medium too now? ❓

PK-349:W3202 (2026-12-22 07:31, dima): Do all of your own chores yourself. Read the diagram plugin's upstream and update it; no diagram redraws for now, blueprints are paused until vellum. Was Rex updated, and what is new in it? ❓
PK-349:W3203 (2026-12-22 07:31, dima): What is Shepherdr, a herdr layout I installed and don't use; how did you measure it, and why tell me about it at all? ❓
PK-349:W3204 (2026-12-22 07:31, dima): Look into the herdr codie's context: it is at 56 % quite fast. Why did it fill so quickly, and why doesn't it use the auto second wind? ❓

PK-349:W3205 (2026-12-22 07:46, dima): What does Shepherdr's helper do, is it heavy, how much cpu does it use, and can it run only when I switch to that layout? ❓
PK-349:W3206 (2026-12-22 07:46, dima): I don't want to uninstall it for now: I can still switch to it now and then, and we can borrow something from there.
PK-349:W3207 (2026-12-22 07:46, dima): Are we skipping the docs idea in Backlog? I still see the roadmap in docs. ❓
PK-349:W3208 (2026-12-22 07:46, dima): Why does the «toolchain picks judged» line of the roadmap look broken for me? ❓
PK-349:W3209 (2026-12-22 07:46, dima): Look at the 5-hour window's pace since we started: with double usage we are not catching up with it (35 %), so we can most likely start the second lane. How would you parallelize the plan so the flow is efficient and nothing overlaps? ❓
PK-349:W3210 (2026-12-22 07:51, dima): Go: fix the genie emoji and start the speak lane.
PK-349:W3211 (2026-12-22 07:51, dima): Propose how to parallelize the plan further, since the speak lane will finish its fixes quite fast: what could it do next? ❓
PK-349:W3212 (2026-12-22 07:51, dima): What other stuff could we do currently, and what is planned for the herdr lane? Can the full chain up to the home folder be parallelized? ❓
PK-349:W3213 (2026-12-22 07:51, dima): Could the speak lane start one part in frame and then move to bytes, or is it better to keep that part with Oxc and the mess hunt in frame, since it is a similar area? ❓
PK-349:W3214 (2026-12-22 07:53, dima): First set up a properly running usage pace, so we're not underusing the 5-hour window.

PK-349:W3215 (2026-12-22 08:02, dima): Last week I tested Duet as a designer and it worked: I drafted the first part of the cv website design with Duet, Fable 5.2 on iPhone. At some point, probably today, I connect you to it, and I want to ask you a few things about it. The cv website is moving in parallel; I may resume its design today.
PK-349:W3216 (2026-12-22 08:02, dima): Which model to continue the cv design with, keep Fable 5.2 on high or try Opus 5.6? I'm still picking. ❓
PK-349:W3217 (2026-12-22 08:02, dima): First I want to tune our execution pace so the 5-hour window is properly used, and to have the autopilot discussion with you.
PK-349:W3218 (2026-12-22 08:02, dima): Ideally our usage sits at about the same spot as the pace. We started ahead of it, so we have 32 spare percent to catch up. After the reset, see how two lanes go: do they run ahead of the pace too fast?
PK-349:W3219 (2026-12-22 08:02, dima): Measure how fast the 5-hour window burns, a standing ask for today and maybe the next few days, since we have 2x usage for quite a long time. Help me find the proper speed: do we need two lanes for everything to run smoothly, or is one lane enough? ❓

PK-349:W3220 (2026-12-22 08:14, dima): With one lane the 5-hour window stays at the same spot, so one lane is most likely enough to keep us on track. The second lane catches up with this window; after the reset we see how it goes. If two lanes run too far over the pace, gracefully finish the second and keep one. Keep measuring, to help me figure out the good lane setup.
PK-349:W3221 (2026-12-22 08:14, dima, o3 steer): Notes, no action yet: I have quite a lot of usage in my own plan and $500 a week on the Duet side, parked. I can do design in Duet and code in herdr, and I'm thinking how to spend it all. You move everyone; I connect you to my side stuff at some point.
PK-349:W3222 (2026-12-22 08:14, dima, o3 steer): I'll be AFK at some point today, to bake bread in an air fryer, once I figured out the 5-hour pace: I don't want it to run away while I'm gone. I want to get the gains out of this promotion with lots of free usage.

PK-349:W3223 (2026-12-22 08:28, dima): Before anything else about memories, a question for yourself: do you like your memories? What would you change to improve them? Any answer is allowed: cuts, grooms, trims, removals, additions, anything. ❓

PK-349:W3224 (2026-12-22 08:50, dima): Glide: some cards have a blue strip on the left and others don't. What does it mean? ❓

PK-349:W3225 (2026-12-22 08:52, dima): Before autopilot, the design comes first. Now: the mess hunt, solved fully, and everything else about planning and chores. Once you are fully tail-free, everyone is running and the 5-hour pace is figured out, tell me, and I connect you to my design questions: I want to ask you quite a few things about designs.

PK-349:W3226 (2026-12-22 10:01, dima): Yes, I plan to test Opus 5.6 with the cv website design leftovers.
PK-349:W3227 (2026-12-22 10:04, dima): Help me construct the flow to test it today: later, when I get to the design part, I want to do this probe, but I struggle to find the sequence of steps.
PK-349:W3228 (2026-12-22 10:04, dima): When we get there, I ask you to peek into the designs, so you see what is done and what state the design is in.
PK-349:W3229 (2026-12-22 10:04, dima): You propose how to do this comparison with a bare Opus as the designer; the follow-up is to make things better.
the sequence i gave him 10:05 for W3227: he says «peek into the designs» → i name 2–3 sections Fable drew, he picks one not finished → one request (the job, text, his taste notes, sizes; nothing of how Fable solved it) → bare Opus 5.6 in a fresh chat → a second fresh Opus, the same plus «Make visuals look better.» → three pictures with no names, he picks → who drew which and what each cost; the winner takes the best parts of the others. files: ~/projects/studio/jobs/cv/

design talk opener (crow, 22 Dec 10:29): my pick for the rest of the cv is Fable 5.2 on high, my 10:09 «medium» was a slip. in the blind test, first read which effort Fable used for the picked section, then write model, effort and cost beside each of the three pictures in the key

PK-349:W3230 (2026-12-22 10:35, dima): The first part of the cv design is drawn already, with Fable on high last weekend, and it is ready. What is left: finish the leftovers, and test how Opus 5.5 and Opus 5.6 draw. The drawing test comes first, then the finalization.
PK-349:W3231 (2026-12-22 10:35, dima): Apart from everything else, I want to ask you a few questions about my initial design take overall, slightly later.
PK-349:W3232 (2026-12-22 10:35, dima): The shelf's final move can run on any day after the halt, since that way your condition is met.
PK-349:W3233 (2026-12-22 10:35, dima): Inspect your boot and its related parts: are there other redundant things, anything else to optimize, do you like your boot? ❓
PK-349:W3234 (2026-12-22 10:35, dima): Remind me what the reply checker's rules enforce, and how to turn them from noisy into easy to read, still useful and working. ❓
PK-349:W3235 (2026-12-22 10:35, dima): Is the claude-api prompt audit worth a rerun, and does it work with Opus and Sonnet 5.6 in mind? ❓
PK-349:W3236 (2026-12-22 10:35, dima): In the mess hunt over memories you said the fleet's memories and your own contradict each other: where? Let's see how to groom your own memories. ❓

the drawing test, corrected (crow, 22 Dec 11:05; replaces the 10:05 sequence): offer him one leftover cv section nobody has drawn yet, so no picture is known to him. Fable 5.2 high, Opus 5.5 medium, Opus 5.6 medium and Opus 5.6 medium plus «Make visuals look better.» each draw it from the same request in a fresh chat; he picks with no names; the key holds model, effort and cost; the winner is that leftover done. say it costs one more Fable run. if he wants the finished section instead, say only the Opus pictures are blind. first read which leftovers exist in ~/projects/studio/jobs/cv/resume.md

PK-349:W3237 (2026-12-22 11:17, dima, o3): I never asked you to name the skills you load; drop everything about telling me which skills you used. Use your skills when needed, and don't tell me about them.

PK-349:W3238 (2026-12-22 11:19, dima, o4): when we go over the pace, everyone parks, simply like this, nothing else; the 22 December line shouldn't be there.

PK-349:W3239 (2026-12-22 11:22, dima): what's your estimate for this 2x usage mode? I suppose we should plan two lanes instead of one: with one we go under the pace, and two keep a smooth pace on the 5-hour baseline, from what I see. ❓

PK-349:W3240 (2026-12-22 11:22, dima): Why was the 22 December pace line there, and my old step at 5 %? How did it ever get into your memories? I didn't ask for it. ❓

PK-349:W3241 (2026-12-22 11:34, dima): ✨ wisp: probes get created but not cleared, and they clutter my view. Fix the habit, so probes are cleared once they're not needed anymore. — done 11:37: thread:stop takes the cleared ids along, a line in crew-dna, seven leftovers archived

PK-349:W3242 (2026-12-22 11:44, dima): When I'm back and the CV topic (design) is solved, remind me to fold out a thing: somewhere in Linear I have a ticket or a few about CPU optimizations, folded for when we have more usage than we can spend. They likely solve some CPU bottlenecks, but it's unproven, an exploration that may help or not. We have spare usage now, so let's take a look, but not now.

PK-349:W3243 (2026-12-22 13:12, dima): Find all tickets about optimization, tell what's currently in the queue and what makes sense to do now. The review of the CPU tickets is the first activity, for you to do yourself with me, with my review; then I think we go look at the CV design. ❓

PK-349:W3244 (2026-12-22 13:12, dima): We're at 55 % of the weekly, and I want to use it up as much and as quickly as possible on something useful. The free weekly reset goes away on Friday, so I use it, we open a new weekly and burn that as well, fully this week too. That's a lot, a lot of activity, and I'm getting tired fast, so I want the spending and the effort planned so that I have time to rest.

PK-349:W3245 (2026-12-22 13:12, dima): While looking at the CPU tickets, read the CPU roasting fleet story parked in knowledge: our tests were written in a way that they blocked my Mac, bottlenecked the entire fleet and made everything slow. This is very bad. codie found a few solutions afterwards, and the problem is much smaller now, but I assume there's space for improvement.

PK-349:W3246 (2026-12-22 13:12, dima): Ideally the CPU roasting and bottlenecking disappears entirely, or is minimized as much as possible.

PK-349:W3247 (2026-12-22 13:12, dima): I also want to know the root cause: why did this appear in the first place? From what I remember it was mostly because of massive written tests, which is unacceptable. ❓

PK-349:W3248 (2026-12-22 13:12, dima): Find out if our habits are written in a way that prevents this from appearing again, and harden them, so messy stuff that roasts my CPU is least likely to come back. ❓

PK-349:W3249 (2026-12-22 13:12, dima): Propose a standing habit for yourself, easy to remove after some time, about the spending: I planned the weekly up to roughly 80 % today, another 10 or 15 % tomorrow, and rest for the rest of the week; the 2x usage and the free reset appeared suddenly. Tell me where it's best to set it. ❓

PK-349:W3250 (2026-12-22 13:12, dima): Work autonomously on as much as possible of what we already have planned, above all what needs the least of my attention. Important: it must be useful, never waste; if it's waste, I'd prefer to not do anything at all.

PK-349:W3251 (2026-12-22 13:12, dima): I still want to be aware of the updates you do, especially on CPU roasting and similar stuff: the positive gains and the updates useful to me.

PK-349:W3252 (2026-12-22 13:12, dima): I won't be fully AFK: I'll peek in, and ask you more about planning and unfolding some parked tickets to plan more stuff to solve, not sure when. Today I plan to solve the designs with you and maybe that's it; I'm lazy today. Maybe tomorrow we do more planning.

PK-349:W3253 (2026-12-22 13:12, dima): The standing habit intersects with your shift skill and the planned autopilot. While you have the opportunity to be autonomous, it'd be a good idea to test the autopilot thing maybe, and at some point we should look at it; before that you can move in shift mode when I ask you to enable it.

PK-349:W3254 (2026-12-22 13:12, dima): Depending on where we land in the evening, I'll maybe leave you for the night with one lane, two lanes, or even with everyone. Let's see.

PK-349:W3255 (2026-12-22 13:12, dima): The standing habit means I don't stop you as usual: look at the fleet, don't let anyone be in trouble or be parked for no good reason. Everyone should be moving, not blocked, and doing something useful.

PK-349:W3256 (2026-12-22 13:24, dima): Yes, two lanes always moving on planned work, and it's important for planned work to exist: that's why I am here. We already have a bunch planned for the first lane and for the speak lane: speak has its scope, and after it vellum is a noticeable chunk. A lane can work the entire night on it, and maybe even a whole day tomorrow.

PK-349:W3257 (2026-12-22 13:24, dima): After that I don't have many plans for the second lane; maybe we should then find out what it can do. If we finish the design today, which is my part, then my CV website can go after vellum.

PK-349:W3258 (2026-12-22 13:24, dima): The backup, when nothing is found to plan for the second lane, is trophy-sys: it has a bunch of small issues, so if the lane suddenly parks without anything to do, it can go fix all the wisps in the trophy-sys app.

PK-349:W3259 (2026-12-22 13:28, dima): I'm certain the weekly reset will not change the Monday renewal, so treat the reset as not moving Monday.

PK-349:W3260 (2026-12-22 13:28, dima): You're responsible for this optimization (FRM-779). When is it best to take care of it? My take: right before anything else on the cc mods side. When the herdr codie is fully finished with iTrout, he goes to the frame Oxc part, then the Bun 1.5.1 part in frame, and then to the cc mods, right? Before that he can fix the tests, so his work on the cc mods has an already optimized surface. How do you think? ❓

PK-349:W3261 (2026-12-22 13:29, dima): ❓ are you sure you found all the parked optimization tickets? I remember at least one about optimization ideas, prepped for exactly our case: to be unfolded when we have spare usage, like now. Is it still there?
PK-349:W3262 (2026-12-22 13:33, dima): so my ask to prevent this issue in the future doesn't really work, if it started to creep in again. How do we make it go away entirely and not appear again? ❓
PK-349:W3263 (2026-12-22 13:33, dima): maybe something is off in our fleet memories: I remember my global memories encourage writing tests, «tests are good, write tests», with no steer on how. I suppose codies blindly cover everything with tests, and not all of them are useful.
PK-349:W3264 (2026-12-22 13:33, dima): this is not wanted. I want only useful, meaningful tests present. Any useless tests should go away, and not be created in the first place. How to solve? ❓

PK-349:W3265 (2026-12-22 15:02, dima): I think I won't do design today: it's too late, and I'm already tired for design.
PK-349:W3266 (2026-12-22 15:02, dima): tell me what's on your side about tests and vellum: is vellum prepped? Are the tests planned out? How much is left for the speak lane? Remind me what the speak lane does after its speak part and the bytes part: leftovers, the Apollo and GraphQL upgrade as well, right? Then speak moves to vellum afterwards. ❓
PK-349:W3267 (2026-12-22 15:02, dima): this plan stays then, and I think I will leave you overnight today. Instead of design, let's take care of all of your current chores, and when you are fully free, chore-free, let's discuss your autopilot.

PK-349:W3268 (2026-12-22 15:22, dima): is the speak lane already on vellum, and if it moved, why didn't the lane names update? I thought it was still on speak, found a wisp and sent it to speak, then figured out it is on vellum already. ❓
PK-349:W3269 (2026-12-22 15:22, dima): what is up with your state currently: are you fully tail-free, or are you solving something? I want to solve your autopilot mode with you. ❓
PK-349:W3270 (2026-12-22 15:25, dima): the glide too please. This is a repeating wisp: the lanes are not renamed in time, all the time, and the same happens to the glide.
PK-349:W3271 (2026-12-22 15:25, dima): can you invent some automated habit that asks a coordinator, 🪼 tilde or yourself when tilde is not present, to rename both lane participants, the codie and the verifier, and the lane's glide, as one operation or script, each time a lane finishes one ticket and goes to another? ❓
PK-349:W3272 (2026-12-22 15:25, dima): I asked codie to relay the slider wisp to you because I didn't want it to context-switch him. If he is on vellum, then do not context-switch him: fold the wisp to be solved when the lane has a spare minute, after vellum for example. No context switching.

PK-349:W3273 (2026-12-22 15:38, dima): is Oxc slower because of my aligned objects? How much faster is formatting if the object aligning is disabled? If aligning is the cause, I would keep it: it's not so terribly slow, I like pretty code, so I accept this cost. ❓

PK-349:W3274 (2026-12-22 15:44, dima): AFK does watch my mouse and trackpad: when I move the mouse it turns off. I'm not sure whether that is only when it turned on by itself from inactivity, or also after I press it. I tested: a press is not turned off by a mouse move. Left to test: whether it turns off after 10 minutes of inactivity, or ask codie to check how it works. ❓
PK-349:W3275 (2026-12-22 15:47, dima): is eating hot bread not really good for my belly, or is it just gummy? ❓
PK-349:W3276 (2026-12-22 15:52, dima): tweak my Wispr: when I say «wisp», it expands to «wishkeeper».
PK-349:W3277 (2026-12-22 16:19, dima): I go AFK now to cook. You move, you know everything: keep an eye on everyone, no one parked. If any issue happens, raise an orbit ask; I may look in now and then.
PK-349:W3278 (2026-12-22 16:19, dima): I cook, eat, then play games. When I end with games I check in and tell you that I go to rest: that starts your autopilot, and I catch up with you in the morning.
PK-349:W3279 (2026-12-22 16:19, dima): if during the night you park for some reason, or everyone solves everything, look at the context of everyone; if someone's context is too fat, ask for a second wind so they are lean. Keep-hot pings are cheap for everyone. I think it should be a part of the shift skill too, for such edge cases.

PK-349:W3280 (2026-12-22 17:22, dima, o11 steer): good. So the formatter is fast now too? What was the issue with the slow formatting? Is autoformat hooked to every Claude Code edit, right after it? Is the hook a good, efficient one? ❓
PK-349:W3281 (2026-12-22 17:22, dima): I'm here to check in for 5 minutes, viewing the orbit and replying, then I eat and go play. If anything is pending for me, better tell me now.
PK-349:W3282 (2026-12-22 17:22, dima): will you have enough good stuff for two lanes until tomorrow morning, about 10 or 11 am? ❓
<!-- SECTION:NOTES:END -->
