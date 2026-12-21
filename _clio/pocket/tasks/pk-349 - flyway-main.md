---
id: PK-349
title: 'flyway: main'
status: open
assignee: []
created_date: '2026-11-07T12:46:00Z'
updated_date: '2026-12-21T17:05:00Z'
field_updated_at:
  content: '2026-12-21T17:05:00.441Z'
labels:
  - s
  - clio-main
dependencies: []
priority: now
type: task
ordinal: 1000
---

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
PK-349:W3099 (2026-12-21 13:19, dima, o1 steer): I changed the pocket board's settings today. The date shape is what I want; the rest is for you to confirm.
PK-349:W3100 (2026-12-21 13:19, dima, o1 steer): I set you as the default assignee because I thought it was a good idea, but I suppose it isn't wired into your knowledge, habits or any other flow, and we use nothing similar anywhere. Do you need it, and do you actually think it's a good idea? ❓ On the other side, nothing holds you from having it.
PK-349:W3101 (2026-12-21 13:19, dima, o1 steer): Wings could be assignees too, but they will most likely be removed fully: they were a workaround to parallelize and unload you before tilde, and tilde took over the coordination. No wings are needed for now; if it stays like this for some more time, I'll ask you to remove them fully.
PK-349:W3102 (2026-12-21 13:19, dima, o1 steer): I don't remember setting the hidden empty columns or the quote style. What do they do, and are they useful? ❓
PK-349:W3103 (2026-12-21 13:19, dima): Where are you with your chores, pocket items and flyway, and what can you solve now? ❓
PK-349:W3104 (2026-12-21 13:19, dima): From what I recall, the Bun 1.5 research is done with all its tails closed, and your side of the linter work is done too; only codie's part is left. ❓
PK-349:W3105 (2026-12-21 13:19, dima): Is PK-506 in the pocket because it stays there until it's fixed? ❓
PK-349:W3106 (2026-12-21 13:19, dima): Drop f227 from your flyway: it is snoozed, and its ticket stays parked in Linear.
PK-349:W3107 (2026-12-21 13:19, dima): f260, the Mac overload hunt: can we do it now, or is there not enough load? I see a red CPU occasionally. ❓
PK-349:W3108 (2026-12-21 13:19, dima): What else could you propose to solve? I want you fully free with all your tails solved; once you are, I want to drop a few side chores on you today. ❓

PK-349:W3109 (2026-12-21 13:29, dima, o2 steer): Move the cv work, the home folder plan and smn into Linear only if all of them are planned in the roadmap.
PK-349:W3110 (2026-12-21 13:29, dima, on the pocket board's quote style): Keep the single quotes then.
PK-349:W3111 (2026-12-21 13:32, dima): A side chore: clean up frame's shelf. I peeked in for the first time since its creation 2 or 3 months ago, and it is overgrown far beyond what I intended: stuff from many areas, a messy root with loose files like the threads json (what is it? ❓), the seen prs, the verified prs and other clutter.
PK-349:W3112 (2026-12-21 13:32, dima): What I remember agreeing on for the shelf: YouTube transcripts, your flawlog, the handoffs and other basic stuff. The fleet grew since, with the mods, the retros and more. The flawlog and the handoffs belong there.
PK-349:W3113 (2026-12-21 13:32, dima): I don't object to configs, meta and logs living in the shelf, but it needs a proper structure: at least less noise on the root level, and any other trick that keeps it tidy, so different areas don't get intertwined.
PK-349:W3114 (2026-12-21 13:32, dima): Go peek, tell me what is off there, propose how to make it pretty and well structured, what can be deleted right away, and what definitely shouldn't be in the shelf. ❓
PK-349:W3115 (2026-12-21 13:32, dima): Another side ask: why does the Turborepo LSP error out in Grok Build once I open frame in it? ❓

13:36 Turborepo LSP: the editor's extension vercel.turbo-vsc is 2.0.0 (April 2025); its server times out in any repo on this Mac (frame, bytes, an empty one); 2.11.17 answers in 0.5 s in frame and bytes

PK-349:W3116 (2026-12-21 13:56, dima): Is the editor's Turborepo extension not maintained anymore? Why isn't it getting updated? Take a look, and either uninstall it if it's dead or find the replacement if there is one. ❓
PK-349:W3117 (2026-12-21 13:56, dima): Describe what the slipstream messages fix did. My slipstreamed messages now show in the desktop and mobile apps, while herdr draws them its own way, right beside the initial message. I don't want anything duplicated: are the slipstreamed, pitched messages duplicated now, or not, since I asked for efficiency first? ❓
PK-349:W3118 (2026-12-21 13:56, dima): We are at about 70 %, ahead of the 5-hour window, so take a fleet-wide pit stop, about 50 minutes.
PK-349:W3119 (2026-12-21 13:58, dima): Do all the steps in this turn, then the park continues until the 5-hour window cools down.
PK-349:W3120 (2026-12-21 13:56, dima, o13 steer): The clio mode skill should have been deleted already: it was intended for the Claude desktop app, which I don't use anymore. Delete the skill and everything related to it, leave no stray file, and delete all pointers to it.

PK-349:W3121 (2026-12-21 14:02, dima): Crow reached 51 % of its context without taking the second wind, though the mod's notice came at about 45 %; it seems to hold its own threshold. Find why it diverged and what drifted, fix it, and make sure crow's threshold can't drift again. ❓

14:12 done: the charter and crow's steers held 55 and 65 %, six files held a copy of the numbers; all gone, script/lib/wind-threshold.test.ts refuses a new one (b202e87f)

PK-349:W3122 (2026-12-21 14:11, dima): Make the Turborepo extension update by itself. If that is not possible, delete it fully: it will get old again, and I do not use it much anyway.

PK-349:W3123 (2026-12-21 15:02, dima): Who cleans the shelf, you or codie, when we get to the home folder part? And does codie resume now? ❓

PK-349:W3124 (2026-12-21 15:07, dima, on moving the limit test to a later window): Not a good idea: push the 5-hour window instead, I think we make it.
PK-349:W3125 (2026-12-21 15:07, dima): The 16:00 reset ends the second 5-hour window we fill today, by my plan. I started the fleet early on purpose: running everything in one batch works better, so I planned codie's day and yours beforehand.
PK-349:W3126 (2026-12-21 15:07, dima): While codie with tilde runs the lane and you solve your part, the flow is efficient, and I plan my own time this way too.
PK-349:W3127 (2026-12-21 15:07, dima): I used to spread the weekly usage, about 15 % a day over the whole week. That took my time, thinking and effort every day, because running the fleet costs me too.
PK-349:W3128 (2026-12-21 15:07, dima): I changed my mind: I now batch and spend the week's usage in saturated sessions like today, then rest about 3 days in the remainder of the week. Today's second window brings us to about 28–30 % of the week; the third one opens at 16:00 and ends at 21:00.
PK-349:W3129 (2026-12-21 15:07, dima): For you and tilde after 16:00: burn the third window fully and don't stop at all for the 5-hour pace; I have no plans after it, the plan is to go full.
PK-349:W3130 (2026-12-21 15:07, dima): After 16:00 I'm mostly AFK, cooking. Before I go I'll ask you to check codie's flow for any part that needs my attention up front, and the same for yourself: everyone fully autonomous for the next hour, 2 or 3.
PK-349:W3131 (2026-12-21 15:07, dima): Today I plan to spend about 45 % of the week if we can; everything after 16:00 is planned by this.
PK-349:W3132 (2026-12-21 15:07, dima): Today's halt is dynamic, by how far codie gets and my own take; I'll tell you later. Its point is about 90 % of the window after 16:00, maybe earlier.
PK-349:W3133 (2026-12-21 15:07, dima): I don't run the fleet every day anymore, some days are rest days, which affects the test drives and the date-gated stuff; sometimes I ask you to advance everything dated by the days the fleet was inactive.
PK-349:W3134 (2026-12-21 15:07, dima): Yesterday had no activity: push all date-awaiting stuff, the test drives and the date-gated stuff, by +1 day.
PK-349:W3135 (2026-12-21 15:07, dima): I'll ask for this push often, so it should be automated somehow: how hard is it for you to update all your dates, where do you store them, and do you want a tool that pushes them all in one go by a number of days when I ask? ❓
PK-349:W3136 (2026-12-21 15:07, dima): Can you determine the days of inactivity even without me, so you could push the date-gated stuff yourself? I forget how many there were: yesterday, a mini boot with planning the day before, and Friday before that. ❓
PK-349:W3137 (2026-12-21 15:07, dima): The habit would be a proposal: you identify the inactive days and propose the push of the test drives and date-gated stuff. ❓
PK-349:W3138 (2026-12-21 15:10, dima): Do you want a second wind? Does the auto second wind notice reach you correctly at 45 %? ❓

15:14 W3134 done: 21 dates in 5 files, one spec and 11 tickets, by .scratch/dates-push/push.py; idle days read from the prompt log: 12, 18 and 20 Dec

PK-349:W3139 (2026-12-21 15:08, dima): Tilde could not refresh glide when I asked: why, is it a habit you updated today that reaches it at its next boot, so until then you manage glide? ❓
PK-349:W3140 (2026-12-21 15:08, dima): Even when tilde takes care of glide in the future, keep your own habit to manage glide; just make sure the two of you do not fight over it.

PK-349:W3141 (2026-12-21 15:08, dima): For example starry has a glide too: with tilde up you can still summon starry for some stuff to solve, so if you summon starry, you start a glide for it.

PK-349:W3142 (2026-12-21 15:09, dima, o1 steer): Name the date tool `bun date-gates:push <days>`: that way it is clearer to me what the script does.

PK-349:W3143 (2026-12-21 15:12, dima): Wire the habit, so you do not forget about the date push tool.

PK-349:W3144 (2026-12-21 15:20, dima): Is the 5h pace mod set up well now, aligned with the pace we follow and with what my cc and herdr mods show? ❓

PK-349:W3145 (2026-12-21 15:20, dima): At -10 % of the 5h window it should tell everyone about the cooldown, so everyone goes to a pit stop until the window is back at about the baseline.

PK-349:W3146 (2026-12-21 15:21, dima): We have two mess hunts, the first in iTrout, the second in the home folder. Today is only iTrout, as you propose; the home folder one waits, codie reaches it tomorrow at best, maybe the day after.

PK-349:W3147 (2026-12-21 15:25, dima): Replace the Biome logo in my GitHub profile's stack row with Oxc.

PK-349:W3148 (2026-12-21 15:25, dima): Is the stack icon list in sync with what I use? What did we start to use that is not in it, and did we drop anything in it? ❓

PK-349:W3149 (2026-12-21 15:25, dima): Put Bun ahead of Node.js, and keep Node.js. The two may sit too far down the list, or it is fine since they open the second line.

PK-349:W3150 (2026-12-21 15:25, dima): Vitest stays: moving to Bun does not mean it goes away fully, it is still the best testing tool.

PK-349:W3151 (2026-12-21 15:25, dima): Vitest's logo is slightly off the real one: refresh it with the real one, extracted or redrawn one to one.

PK-349:W3152 (2026-12-21 15:26, dima): I dropped the vitest logo into your folder; remove it there once it is on my GitHub page.

PK-349:W3153 (2026-12-21 15:26, dima): Switch the pace notice on for tilde too; that is enough, extending it to everyone would create confusion.

PK-349:W3154 (2026-12-21 15:27, dima): How should the mod tell about the 97 % stop? It was there because we had no waker and Claude Code had none built in; now both are in, and we even plan to delete ours. My take: get rid of it. If you agree, codie deletes it, only this part. ❓

PK-349:W3155 (2026-12-21 15:41, dima): Add Go and Zod to the stack row.

PK-349:W3156 (2026-12-21 15:41, dima): Drop nothing from the stack row: all of them are good tools, just not installed now, and we will use them at any good opportunity; pnpm is what we would use if not Bun.

PK-349:W3157 (2026-12-21 15:41, dima): Once you resume, proceed with everything left.

PK-349:W3158 (2026-12-21 15:41, dima): Take one more turn to truly get blocked, so we see how you, tilde and codie wake up; you are the most important one to be woken.

PK-349:W3159 (2026-12-21 16:09, dima): Claude Code's built-in waker only creates noise and wakes no one: skip it and disable it.

PK-349:W3160 (2026-12-21 16:10, dima): What raised the 5h window to 30 %? Was it the seven mess hunters? Trace it. ❓

PK-349:W3161 (2026-12-21 16:14, dima): If the built-in waker works and only wakes you a bit later, maybe we keep it on and do one more probe with a delayed check; then our other waker is off while we measure it. What do you think? ❓

PK-349:W3162 (2026-12-21 16:14, dima): It reached you at 16:06 but never tilde, codie and crow, right? It is confusing and I don't like it. ❓

PK-349:W3163 (2026-12-21 16:14, dima): Set up a proper probe of the built-in waker for tomorrow, not today; or we skip it entirely right now. What you are not sure of, read in its docs: how it should work.

PK-349:W3164 (2026-12-21 16:29, dima): Let's test AFK turning on by itself today. Once the mess hunt's result is settled for codie, ask me up front about anything that wants my attention, since I go AFK for 1 or 2 hours. I will tell you by message when I go and won't press AFK: it should turn on by itself. I'll peek, but keep an eye on it yourself and tell me afterwards whether it worked.

PK-349:W3165 (2026-12-21 16:35, dima): Ask me up front everything that needs my attention, so everyone is unblocked for at least 2 hours AFK. ❓ AFK should turn on and off gracefully, be maximally visible to everyone, always, and cheap to read: is it like this now, set efficiently? If not, what should be tweaked?

PK-349:W3166 (2026-12-21 17:07, dima): I go AFK now. The mess hunt put us far ahead of the 5h window, so today's stop is roughly 95 % of it: you need a short stretch left to stop everyone and halt. If you don't, I wait many hours and there is no room even for keep hot. If you reach 90 % or more while I'm still AFK, park, stop everyone and do the halt in wind-down mode. wire+ for today's halt.

PK-349:W3167 (2026-12-21 18:35, dima): Starting to park everyone at 88 % of the 5h window is too early. You can start at 92 %.

PK-349:W3168 (2026-12-21 18:36, dima): At the wind-down point, do everything yourself, so I check in only to approve the halt flush and your stop point.

PK-349:W3169 (2026-12-21 18:55, dima): But make it a graceful halt: codie is never interrupted in the middle of something meaningful. Plan ahead, about 2 % either way is fine.

PK-349:W3170 (2026-12-21 19:04, dima): Stop everyone. Refresh me on the lanes (peek lanes), because I'm confused: I saw the herdr codie move to the cc mods, while in my mind it should first finish iTrout fully, then continue with frame's part of Oxc, then move to bytes.

PK-349:W3171 (2026-12-21 19:04, dima): Beside the picture, tell me what is left on iTrout. I want herdr's codie to finish that job first, so nothing is left on the chat side or on herdr's side overall.
<!-- SECTION:NOTES:END -->
