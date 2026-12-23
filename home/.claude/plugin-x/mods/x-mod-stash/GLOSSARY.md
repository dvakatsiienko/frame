# x-mod-stash

dima's command center: one row above the prompt that every live cc session shares, and the fleet board.

## Language

**Stash**:
The shared row and the one store behind it; every feature below lives in it.
_Avoid_: deck, band, dock

**Ask**:
An open question a session put to dima through orbit's tool: its title (the topic), its body (what is asked and the fact that decides), its pick, its area, its ask origin and a hidden note, live until the session resolves it; a ticked one resolves «as ticked» or «changed: <what>».
_Avoid_: question, todo, pending

**Ask kind**:
What an ask wants of dima: a look ask is ready and needs only his check, a test ask has him probe something; one with no kind is a plain ask. Its text opens with the kind's word. A look or test ask is hidden while its poster fixes it and once a turn takes his 🔁.
_Avoid_: type, look card, test card

**Ask origin**:
Why an ask exists, and who started it when that is not the thread posting it: its fields `why` and `from`, drawn as one muted line under the pick.
_Avoid_: source, reason

**Area**:
What an ask is about, one word of `~/.claude/shelf/orbit-areas.txt` with the list's emoji, drawn before the ask's text.
_Avoid_: theme, tag, scope (a lane's)

**Closing word**:
The word a resolve gives an ask («landed», «dropped: superseded by o58»): the ask stays dim with it for one more turn, then leaves.
_Avoid_: reason, status

**Steer**:
The one line dima types on the board — on an ask or a glide step; it goes out with its tick (or ↩️) and its field clears once it has.
_Avoid_: note (that is a session's hidden note), comment, reply

**Orbit** 🪐:
One session's own list of asks to dima, in the board; he rings 🛎️ tick (order up: tick the pick), sends 🔁 replay (another round) or steers an ask, and the marked ones join his next prompt, or the running turn. Replaced the reply-parsed ask list.
_Avoid_: asks box, wfyb, inbox

**Phases** 🌔:
The session's next moves, at most 7 (🎛️ shows 5 to 7), kept live in the board by the session itself; each leads with a moon that fills by nearness, 🌕 now to 🌑 last.
_Avoid_: planned actions, next block, todo

**Lane**:
One piece of fleet work clio runs, its whole scope as 1–7 plain steps (any count from a linked lane plan), with its linked members (codie, sixth sense).
_Avoid_: project, run

**Glide** 🛼:
A lane's progress card on every board: its steps in order, done ones kept, the current marked, its members' asks beneath; kept in one shelf file, written by the lane's coordinator (🦉 clio, 🪼 tilde or a wing) through orbit op `glide`, drawn until a siesta ends it; a card past seven steps draws the current one with its neighbours and says «4–8 of 11».
_Avoid_: lane tracker, lane card

**Plan step**:
The lane step linked codie names with its plan (orbit `plan`, `step`), as its brief numbers them; clio's stash moves the lane's pointer forward to it.
_Avoid_: progress, mirror step

**Lane plan**:
The file of numbered `- [ ] NN · text` lines a glide card follows: a tick in it moves the card's pointer to the first unticked line, every ticked is the lane done, and the card refuses a hand step while it is linked.
_Avoid_: checklist

**Step**:
One of a lane's plain-word items; done steps stay listed ✅, the current one reads ➡️.
_Avoid_: item, task, phase

**Afk**:
Dima's away switch; while on, every session's prompt carries an away note.
_Avoid_: away mode, shift presence


**Board**:
The `/board` pane: every live session, its state as cc wrote it, what it waits on, and its facts.
_Avoid_: dock, roster, dashboard

**Board colour**:
The colour MVP on the board, flipped by the 🎛️ `🎨 board colour` switch, off by default; it tints only what a word already says.
_Avoid_: theme, palette mode

**Cooling**:
An idle session 30 minutes or more past its last turn, its prompt cache nearing the hour it lives; its board time reads amber from 30, red from 45.
_Avoid_: stale, warm, cold

**Cold**:
A thread between two turns whose prompt cache is gone: its last turn or keep-hot ping is an hour old or more, so the next message reads its whole context anew; ❄️ marks it.
_Avoid_: dead, asleep, parked

**Palette**:
The board's one colour table every card reads: ok, warn, hot, dim, accent, and the ctx meter's calm.
_Avoid_: theme, colours

**Meter**:
One of the two full-width bars under the row: `🔥 5h`, the window against its pace, and `🧠 ctx`, the context against its compaction point.
_Avoid_: gauge, tracker, progress bar

**Pace**:
The share of the 5h window already gone; a used % on pace spends the window evenly.
_Avoid_: budget, target, burn rate

**Debt**:
How far the 5h used % runs ahead of its pace; its opposite is spare.
_Avoid_: overage, overspend

**Compaction point**:
The context % at which cc compacts: the project's `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, else cc's default.
_Avoid_: threshold, limit, autocompact %

**Waker**:
a session's own stash telling it, through one line, when the 5h window changes its rung on the ladder, on while `waker:<session id>` sits in the store without `{ off: true }`, main clio's and tilde's threads on by default; no model between the lines.

**Quiet comms**:
clio's thread holding a member's message until her next turn or the idle flush instead of starting one, unless it pushes: it opens `[ask]`, `[done]` or `[escalate]`, opens a later line with `[ask]`, names dima or a decision of hers in words, or is the member's first answer to her within 30 min; the sender's own stash adds the rule to its SendMessage result; on by default, `/quiet off` (or 🎛️) its revert. each of the three tags has its own 🎛️ switch: a **push kind** switched off holds like an untagged line. a **lone shape**, the app's or engine's notice that a member's turn ended, logs one line and goes no further, afk or not or a shift runs.
_Avoid_: mute, silent mode, filter

_Avoid_: prompt rewriter, polish

**Held store**:
the one store a session keeps every message that waits for it in, whatever holds it (a compact, a wind, quiet comms): `held:<registry name>`, one entry per message id, so a message held for two reasons goes in once; each reason releases its own (FRM-583).
_Avoid_: steer-held list, quiet-held list, the two stores

**Message kind**:
what a slipstream message is, from the one list in `hooks/quiet.ts` (`MESSAGE_KINDS`): ask, done, escalate, answer and progress (the two riding tags, FRM-727), for-dima, decision, sw-done, untagged, the mod's own held and joined lines, a clio's own green commit or push job's end (`job`, cc's notice, FRM-729), and dima's own channels: an orbit tick, a grade (a hot one its own kind, `grade-hot`, which pushes, FRM-722), an annotation, a typed line, a slash command (FRM-712), a reaction (FRM-582); each row says who sends it, how it reads, what it is for, an example and where it lands (pushes, waits or logged), a dima channel also its label, its must-answer nudge and how herdr marks it joined, and the sender's line is rendered from them; every held message goes in named by its kind after its sender (FRM-583).
_Avoid_: tag (the quiet log's stored word), message type, category

**Riding line**:
a held line of a tagged kind that waits instead of pushing ([answer], [progress], a bare [done], the round counter's escalate on a round that named no count); it joins clio's next turn and never pushes; only a held line that needs her (a question, crow's, a member's stop, a relay of dima's words) starts her turn once past its 2 min while she is idle, the **late push**, logged `why: late`, whatever its tag; a switched-off kind's line never does (FRM-727), unless its lane is still.
_Avoid_: soft push, delayed push

**Still lane**:
a held line's sender and every member of the sender's running lanes not busy in cc's registry, its receiver idle: the held line, no ack, then pushes once past the quiet wait, an untagged one or an [answer] included (FRM-729:W22).
_Avoid_: dead lane, hung lane, all-parked

**Lane work**:
a line that moves a lane whatever its tag: a member's round verdict to its own coordinator, tilde asking main clio to summon, close or merge; it pushes at once, logged `why: lane` (FRM-729:W22).
_Avoid_: verdict tag, lane ping

**Ack**:
a short reply whose every word acknowledges («ok», «thanks», «noted», «understood», no question, 12 words or fewer); it wakes nobody, a clio's line to tilde included.
_Avoid_: ok line, bare reply

**Herdr join**:
a message dima writes in herdr's chatter for a thread, a row `{id, text, kind?}` in `~/.claude/shelf/herdr-joins/<sid>.jsonl`, a `typed`, `annotation`, `grade`, `slash` or `reaction` row in `MESSAGE_KINDS`, a kind no row names joining as «unknown kind» with an error logged: it joins through the one door, `slipstreamNotes` (FRM-712), and joins the thread's next turn or tool step, his words at a tool step as his own prompt (FRM-764), never starts one, reads `joined` in the thread's state file only once that turn completed, a sent one as it is delivered, and goes back to herdr (`herdr-joins/back/<sid>.jsonl`) when the thread ends first (FRM-584), a reaction row aside: it is dropped (FRM-582).
_Avoid_: queued message (herdr's word for a draft it types into the prompt), herdr ping

**Reaction** 🫟:
an emoji on a chat bubble, one of the pinned seven (🚄 👍 👎 ✅ 👀 🤔 🎉), its kind fixed by the mod: yes, replay or mood. dima's joins a thread's next turn as its own line, a yes only on the proposal it names and never a grant; an agent's own goes through `react` and `unreact` onto a message of his, one a message, its 👀 kept until it swaps it or takes it off (FRM-582, FRM-729:W6).
_Avoid_: like, emoji tick, vote

**Glued prompt**:
the desktop's one `sdk` prompt holding the app's reminders and a member's message together, which reaches clio past `session.receive`; each of its blocks is held or pushed alone, and any typed words keep it whole.
_Avoid_: merged prompt, combined notice

**Mobile mode**:
Dima away from the board, on the phone: while on, the per-prompt reminder asks for the asks fence instead of orbit; `/mobile-mode` turns it on, «back at the mac» or «mobile mode off» typed, `/mobile-mode off` or a 🛎️, 🔁 or ↩️ press in orbit turns it off.
_Avoid_: phone mode, away mode

**Asks fence**:
The block a reply ends with in mobile mode: the line «⏳ waiting on your word:» and a fence holding every open orbit ask as `<id>. <ask> ➡️ <pick>`.
_Avoid_: ⏳ block, wfyb

**Wait**:
What a session is blocked on, from the `🔭` line that ends its last reply; on the board it sits right of the row's name, absent when the reply has none.
_Avoid_: blocker, status, watch

**Fleet word**:
A word of the fleet's own vocabulary that prints bold, its badge glued on: **✨ wisp**, **🌤️ siesta**, **🌠 wish**, **🍀 freebie**, and the members' names (**🦉 clio**, **🔧 codie** …); the words and badges are `rules/fleet-vibe.md`'s, the members `rules/fleet-identity.md`'s.
_Avoid_: keyword, vibe word

**Second wind**:
A refresh asked of one session from a board's 🐦‍🔥 button: the session finishes its step, writes its handoff, names it through orbit's `op second-wind`, and the mod compacts onto that handoff and ingests it; its states are asked 🥚, writing ✍️, refreshing 🌀, cancelled, refused 🛑 (work started after «pending: none»), and stopped ⚠️ (the compact or its ingest was refused, the handoff still in the store).

**Second-wind store**:
`~/.claude/shelf/second-wind.json`, the one file that holds the five wind texts, each beside its default, and the applied second wind values; this mod alone writes it, any app reads it, and a text is edited through `pnpm mods:set second-wind-text` or herdr's settings.
_Avoid_: wind defaults file

**Second wind auto**:
A session's 🍃 switch on the band: on, the session hears that its wind is coming and later the mod asks for the wind; on for every thread, the coordinator's too; his own 💨 afk or a shift turn a coordinator's pressed-off one on while they last.
_Avoid_: refresh, graceful refresh, checkpoint request, molt

**Emoji store**:
`home/.claude/plugin-x/mods/emoji.json`, the one json of named emoji, a name a meaning (`keep-hot`, `usage-5h`, `pitcher-pitch`), that every drawn or sent emoji of it is asked from: `hooks/emoji.ts` reads it, `hooks/emoji-names.ts` answers by name, herdr's mods read it too; a name it lacks draws «?» and logs once to the debug log.
_Avoid_: emoji file, emoji config

**Turn log**:
The 📊 rows this mod writes, one per main-loop turn of every session, under `~/.claude/shelf/events/<UTC day>/`, each a closed list of words and numbers, never a prompt, a tool argument, a path or an ask title; `x fleet stats` folds them. A thread's open stamp (`events/open/<sid>.json`) with no row of its start is a lost turn.
_Avoid_: event log, events, telemetry

**Starter**:
Who started a turn, on its turn log row: typed (dima), member, task, schedule, summon, mod (with its reason: keep-hot, waker, tick, stranded, quiet, hang-heal, steer, wind, command) or unknown. A prompt queued under a running turn either joins it (counted on that row) or starts the next, a slipstream either way.
_Avoid_: origin, source, trigger

**Operator-override**: x's word, defined in `x/GLOSSARY.md`; the band's 🔓 shows it and its one press turns it off.

**Usage endpoint**:
The plan usage read cc's own `/usage` and `get_usage` answer from with this mac's cc login: each window's `utilization`, the whole number the desktop app's usage page draws, its precise figure rounded up; a response's weekly figure trails it by up to a point.
_Avoid_: popup source, usage api
