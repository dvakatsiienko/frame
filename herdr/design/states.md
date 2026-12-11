# herdr — every state, and how it is told today

for the designer: what each part of his window can be in, and the colour, mark or word that says so. it lists, it proposes nothing. what herdr can draw instead is in [capabilities.md](capabilities.md). **start with the last two sections**: the states that look alike, and the colours that mean several things.

the shots are his light layout over made-up threads and asks, in Inter but for the annotations, shot earlier in Barlow. a shot shows the states a part rests in; one under the pointer, pressed, dragged or gone in a moment has words only. read on 10 Dec 2026, herdr-app 0.1.21.

colours are named as they look in his light theme, itrout-light, with the theme's name for them in brackets. three facts about that theme run through the whole file. accent is ink (#1b2024, the contract's «accent = ink», since 11 Dec); orange is blocked's alone (#d65f00). background, surface, raised and popover are all white. hover and selected are black at 6 % and 8 %, so on screen they are almost the same faint grey wash.

## tab bar

### banner
shot: [tab-cards](states/tab-cards.png)
- **at rest** — always: the itrout banner at the bar's start, its left end rounded, the window buttons over it; day art in light, night art in dark
- **click** — opens the picker over every space and tab, our copy of herdr's «Go to…»

### tab card
shot: [tab-cards](states/tab-cards.png)
the bar's default since 11 Dec (FRM-591); the older pills below sit behind settings › general › tabs
- **shown tab** — its tab is the space's active one: white card (raised), 1 px ink edge (foreground), name near-black, × shown, 260 to 360 px wide, never shrunk
- **other tab** — any other tab: white card, 1 px light grey edge (border), name dark grey (muted), × hidden, at most 260 px, shrinks first
- **hover on another tab** — pointer on it: a faint grey wash (hover), the × appears
- **state strip** — at the card's left edge, 20 px tall: 4 px in the thread's state colour (working sky blue and breathing, blocked orange, done leaf green), a 2 px grey line (idle) while it idles or holds no thread; the same strip as antenna's rows
- **status hidden** — the tab status setting is off: no strip
- **bar** — the glass (chrome) behind the cards, rounded 12, a faint line trout at its right end
- **name too long** — little room: cut with «…», the whole name in the hover hint

### tab pill (behind settings › general › tabs)
shot: [tab-bar](states/tab-bar.png)
- **shown tab** — faint grey wash (selected), 1 px mid-grey edge (input), name near-black, × shown
- **other tab** — no ground, an edge in the bar's glass (chrome) so it can't be seen, name dark grey (muted), × hidden
- **hover on another tab** — pointer on it: a fainter grey wash (hover), the × appears
- **hover on the shown tab** — pointer on it: nothing changes (looks the same as shown tab)
- **tray** — a glass (chrome) ground behind the pills, rounded 16; each pill at most 260 px

### a tab while dragged (cards and pills alike)
no shot: every state here lasts only while the pointer moves
- **pressed** — mouse down, moved less than 4 px: a large shadow. ground, edge and pointer stay as they are under the pointer
- **place a drag left** — moved past 4 px: the tab fades to 0.3 and slides to the target's place in 120 ms
- **dragged copy** — under the pointer: white, light grey edge (border), radius 13, a shadow, the tab's mark and name, no ×, grabbing hand
- **neighbour of a drag** — between the old place and the new one: slides one place in 120 ms
- **dropped or cancelled** — on release, esc, or leaving the bar: the copy springs into its new place or back home in 180 ms
- **holds a named thread** — the tab has one: the thread's name alone
- **holds no thread** — a shell or a program: the tab's name, then its folder in grey
- **keyboard focus** — never happens: tabs take no tab key and have no focus look

### tab pill's tile and status dot (pills only)
shot: [tab-bar](states/tab-bar.png)
- **known program** — a program with its own tile colour: a square in that colour, 1 px light grey edge, radius 7, 15 px icon
- **unknown program** — no colour or no icon: a white square, empty or with a tinted glyph
- **working** — the agent works: an 11 px dot at the top right in sky blue (working) with a 2 px pale grey rim. it does not move
- **needs him** — the agent is blocked on him: the same dot in orange (blocked)
- **done** — it finished while he looked away: the same dot in leaf green (done)
- **idle agent** — an agent with nothing to do: no dot (looks the same as plain shell)
- **plain shell** — no agent in the tab: no dot (looks the same as idle agent)
- **another pane blocked** — a split tab where an unfocused pane needs him: not told. the dot shows the focused pane only
- **status hidden** — the tab status setting is off: no tile and no dot, so the bar shows no status at all

### a tab's ×
shot: [tab-bar](states/tab-bar.png)
- **shown** — on the shown tab, or with the pointer on a tab: 12 px, grey (dim)
- **hidden** — on other tabs: opacity 0, but its 20 px of room stay taken
- **hover** — pointer on it: faint grey wash (hover), near-black
- **checking** — after a press, until the question comes or the tab closes: no look, and a second press is dropped without a word (looks the same as shown)

### focused thread with tabs hidden
no shot: it shows only with the tabs hidden, a setting he keeps the other way
- **named and waiting** — its wait line is known: the name in medium near-black, then the wait in grey
- **named, not waiting** — no wait line: the name alone
- **none or unnamed** — a shell is focused: nothing

### close-tab question
shot: [close-question](states/close-question.png)
- **keep at rest** — always: label and 2 px edge in dark green (ansi2), white ground, semibold
- **close at rest** — always: label and 2 px edge in orange (blocked). the code calls this colour red
- **focused** — keep at the start, tab moves it: a second 2 px ink ring (accent) outside the edge, on keep and on close alike, so the focused button reads apart from close's orange edge
- **hover** — pointer on it: opacity 0.88
- **what would end** — one agent, several agents, or a program: only the words differ

## sidebar: antenna

📌 read on 10 Dec, before slice C (FRM-591): since 11 Dec the plain look, compact rows, the ring, bars, pill and line meters and the model in words are gone; a whole row ends in a context bar, mini rows are one line. the plain, compact and meter states below wait for this section's reshoot

### the sidebar
shots: [antenna](states/antenna.png), [antenna-rail](states/antenna-rail.png)
- **shown** — the default: the thread list on the left
- **hidden** — after ⌘B: gone, the work area takes the room, and no mark or button is left behind
- **rail** — narrower than 160 px: compact rows, each a dot and a number
- **empty, wide** — no threads: one small grey line
- **empty, rail** — no threads: blank space above «»»
- **loading** — the app's first moments: empty, or rows drawn as idle under the terminal's title (looks the same as empty, or as idle)

### row bar (signage look)
shot: [antenna](states/antenna.png)
- **working** — the thread's state file says working: sky blue (working), breathing from opacity 0.35 to 1 over 2 s
- **waiting** — the state file says waiting: leaf green (done), still
- **blocked** — herdr reports a permission prompt, which wins over the state file: orange (blocked), still, and no «Needs you» pill in this look
- **idle** — the state file says idle: grey (idle), still
- **unknown** — no facts read for the thread: grey and still (looks the same as idle). only the missing time tells them apart

### row dot (plain look)
shot: [antenna-plain](states/antenna-plain.png)
- **working** — as above: a filled 7 px sky-blue dot, breathing from 0.3 to 1 over 2 s
- **waiting** — as above: a filled leaf-green dot, still
- **blocked** — as above: no dot. instead a «Needs you» pill, semibold, orange text on orange at 15 %
- **idle** — as above: a hollow ring with a 1.5 px grey edge
- **unknown** — as above: the same hollow ring (looks the same as idle)

### rail dot
shot: [antenna-rail](states/antenna-rail.png)
- **working, waiting, idle** — as above: the plain look's dots, whatever the row look setting says
- **blocked** — as above: a filled, still orange dot with no words. only its colour tells it from waiting's green

### row name
shots: [antenna](states/antenna.png), [antenna-plain](states/antenna-plain.png)
- **quiet** — idle and not the open thread: dark grey (muted)
- **normal** — any other state, or the open thread: near-black
- **signage or plain look** — the row look setting: semibold in signage, medium in plain

### row ground
shots: [antenna](states/antenna.png), [antenna-compact-pill](states/antenna-compact-pill.png)
- **at rest** — none of the states below: no ground, an edge that can't be seen
- **open thread** — its pane is the focused one: faint grey wash (selected)
- **hover** — pointer on it: a fainter grey wash (hover) and a hand pointer. this also covers the open row, so with the pointer on it the open row drops to the hover wash
- **holds the keyboard** — reached by tab: 1 px ink edge (accent)
- **pressed** — mouse down, moved less than 4 px: a large shadow. the fill is the hover wash, the hand pointer stays, and no edge is added
- **drag source** — while dragged and settling: fades to 0.3 over 120 ms and stands in the target slot
- **neighbour of a drag** — between source and target: slides one slot in 120 ms
- **dragged copy** — while dragging or settling: white ground, 1 px light grey edge (border), medium shadow, corners 8, grabbing hand, springs up and down
- **drop refused** — sync on with another space, or the same tab: on release the copy springs into the target slot as after a good drop, then the row is back in its old place. there is no look of its own (looks the same as a good drop)
- **pinned** — he pinned it: no mark on the row, only its place in the top group
- **corners** — the row look setting: 4 px in signage, 8 px in plain
- **height** — the row height and wait line settings: 34 or 46 px, or 60 or 72 px with the second line

### rail row
shot: [antenna-rail](states/antenna-rail.png)
- **at rest** — always: no ground, the number in dark grey
- **hover** — pointer on it: the hover wash
- **open thread** — its pane is focused: the selected wash (looks almost the same as hover)

### second line
shot: [antenna](states/antenna.png)
- **waiting, with a text** — state waiting and a wait text read: 🔭 and the text in grey, a fleet name in it semibold
- **blocked** — permission prompt and no wait text: «✋ needs your answer» in grey, the same weight and colour as any other line
- **blocked, with a wait text** — prompt while the state file still says waiting: the 🔭 text wins and nothing says it needs him (looks the same as waiting, with a text)
- **working** — working: «⚙️ working» in grey
- **no words** — idle, unknown, or waiting with no text: empty on the left. all three look the same here, and only the bar or dot and the time tell them apart

### idle time
shots: [antenna](states/antenna.png), [antenna-plain](states/antenna-plain.png), [antenna-compact-pill](states/antenna-compact-pill.png)
- **signage, on the second line** — waiting or idle: capitals «IDLE 25M», semibold, in the state's colour
- **plain, on the second line** — waiting or idle: «idle 25m» in grey, normal weight
- **wait line off** — waiting or idle: «idle 25m» in grey on the name's line, in both looks
- **none** — working, blocked, unknown, or the idle time setting off: nothing

### 🔥 keep hot
shot: [antenna](states/antenna.png)
- **off** — keep hot is off: white ground (surface), light grey edge
- **on** — keep hot is on: near-black ground and edge (solid)
- **hover** — pointer on it: opacity 0.85 and a hand
- **pressed, not confirmed** — up to 21 s after his click: already drawn as the new state (looks the same as the confirmed state)
- **no session known** — the thread's facts were not read: an empty 20 px space

### context meter
shots: [antenna](states/antenna.png), [antenna-plain](states/antenna-plain.png), [antenna-compact-pill](states/antenna-compact-pill.png), [antenna-line-meter](states/antenna-line-meter.png)
- **calm** — below the second wind's heads-up line (45 % today): dark green (ansi2)
- **warm** — from the heads-up line to the second wind's own line (55 % today): ochre (ansi3). the code calls it yellow
- **hot** — at or past the second wind's line: red (ansi1)
- **at 0 %** — the context reads zero: only the track, with «0%»
- **never read** — no context fact: an empty column of the same width
- **ring look** — the context meter setting: a 16 px ring filling clockwise over a near-black track at 15 %, the percent beside it in grey
- **bars look** — the setting: five slim segments, one lit for each fifth begun, the rest light grey; percent in grey
- **pill look** — the setting: the percent, semibold, in the level's colour on that colour at 14 %
- **line look** — the setting: a 28 × 3 px line over a near-black track at 15 %; percent in grey

### model
shots: [antenna](states/antenna.png), [antenna-plain](states/antenna-plain.png)
- **effort low to max (signage)** — the session's effort: 1 to 5 rising steps lit, all in one colour: dark green (ansi2) for low, leaf green (done) for medium, ochre (ansi3) for high, orange (blocked) for xhigh, red (ansi1) for max. unlit steps light grey
- **no effort, or an unknown level (signage)** — effort missing or not one of the five: the model's name alone, no steps. the two look the same except in the hover hint
- **with or without effort (plain)** — effort known or not: «opus 5.5 · medium» or «opus 5.5», grey
- **never read** — no model fact: nothing, and no room kept, unlike the meter and 🔥

### count pill
shots: [antenna](states/antenna.png), [antenna-plain](states/antenna-plain.png)
- **signage** — the row look setting: near-black fill, pale grey text (chrome), semibold, corners 3
- **plain** — the row look setting: no fill, light grey edge, dark grey text, corners 9
- **nobody working** — «0/10»: drawn like any other count (looks the same as threads working)
- **no threads** — empty list: not drawn

### space header and pinned head
shot: [antenna-plain](states/antenna-plain.png)
- **space header** — always: grey, label size, medium weight. the space in use is not marked
- **pinned head shown** — a thread is pinned, wide sidebar: pin icon and «Pinned» in grey
- **pinned head absent** — nothing pinned, or the rail: nothing

### plain buttons
shot: [antenna](states/antenna.png)
- **cog at rest / hover** — pointer: grey, then near-black on the hover wash
- **cog with its popup open** — after a click: no look of its own (looks the same as cog at rest)
- **«»» on the rail at rest / hover** — pointer: grey, then near-black

## sidebar: glide

### glide block
shot: [glide](states/glide.png)
- **no lanes** — nothing to draw: a 1 px seam (looks the same as loading and unreadable)
- **loading** — before the first read: the same 1 px seam
- **unreadable at the start** — the first read failed: the same 1 px seam
- **later read failed** — after a good read: the last cards stay with no mark
- **wide** — 160 px or more: a head and the cards
- **rail** — under 160 px: «🛼 N», centred, near-black, 13 px

### lane card
shot: [glide](states/glide.png)
- **at rest** — always: no fill, 1 px light grey edge, corners 8
- **hover** — pointer on it: the hover wash
- **folded** — the default: the current step only, with no arrow or mark
- **open** — after a click: every step, still with no arrow or mark
- **pressed** — mouse down, moved less than 4 px: a large shadow and a grabbing hand. the fill stays the hover wash and the edge stays light grey
- **dragged** — moved past 4 px: the card fades to 0.3 in its target slot. the copy under the pointer is white with a light grey edge, medium shadow and grabbing hand
- **making room** — another card dragged past it: slides one slot in 120 ms
- **dropped or cancelled** — release, esc, or leaving the list: the copy springs into its slot or back home in 180 ms
- **all steps done** — not ended yet: a full bar, and no step line once its pointer is past the last step. no word or mark says it is finished
- **no steps** — the lane has none: «0/0» and an empty bar
- **lane health** — working, waiting, blocked or failed: not read and not drawn. the bar is always sky blue

### lane step
shot: [glide](states/glide.png)
- **done** — ticked done: ✓ in sky blue (working), the text dark grey
- **current** — the lane is on it: ▸ in dark grey, the text near-black and semibold
- **current and done** — both at once: ✓ in sky blue, the text near-black and semibold
- **to come** — the rest: «·» and text, both dark grey

### ticket pill
shot: [glide](states/glide.png)
- **at rest** — has a ticket like ABC-123: dark grey 12 px, light grey edge, corners 4
- **hover** — pointer on it: near-black, underlined
- **none** — no ticket, or one not in that form: not drawn

### progress bar
shot: [glide](states/glide.png)
- **share done** — always: 4 px, light grey track, sky-blue fill (working)

## thread header

### header status
shot: [thread-header](states/thread-header.png)
- **blocked** — the thread waits on him: «Needs you», orange (blocked), semibold, on orange at 15 %
- **done** — it finished and he has not looked: a 7 px leaf-green dot (done), with no word and no hint
- **working** — a turn runs: nothing (looks the same as idle and unknown)
- **idle** — nothing runs: nothing
- **unknown** — no status read: nothing

### panel buttons
shot: [thread-header](states/thread-header.png)
- **off** — at rest: grey icon, no fill
- **on** — its panel is shown, or find is open: near-black on the selected wash
- **hover on an off button** — pointer on it: near-black on the hover wash
- **hover on an on button** — pointer on it: no change (looks the same as on)

### pane buttons
no shot: they show only under the pointer
- **hidden** — the header row is not hovered: split, zoom and close are not drawn
- **shown** — the row is hovered: drawn
- **zoomed / not zoomed** — the pane fills its tab or not: the icon and its hint swap between «Unzoom» and «Zoom», with no fill

### chat / terminal switch
shot: [thread-header](states/thread-header.png)
- **current view** — always one of the two: near-black, medium, on the selected wash
- **other view** — the other one: grey, medium
- **hover on the other view** — pointer on it: near-black

## chat: messages

### empty view
shot: [chat-empty](states/chat-empty.png)
- **no claude, opening, reading, empty** — nothing to draw: one centred dark grey line (muted), no motion. the four differ by their words alone
- **error, no rows** — the read failed: the same centred line (looks the same as empty)

### error strip
no shot: a failed read makes it
- **error over rows** — a later read failed: 12 px dark grey on a white strip (raised) across the top, which in his theme is the page's own white. no red

### message list
shot: [chat-messages](states/chat-messages.png)
- **landing** — a kept place is brought back: the whole list held at opacity 0 for 120 ms or more
- **loading older messages** — he scrolled near the top: no spinner and no word
- **older page failed** — its read failed: silent, and the next scroll asks again (looks the same as loading older messages)
- **following / paused / reading above** — where he is in the list: told only by whether the ↓ pill is there

### ↓ pill
no shot: it shows only while he reads above
- **shown** — not at the very end: «↓» dark grey on white, radius 10, no edge, no hover look, no hand pointer
- **new messages below** — a message landed while he reads above: no count and no dot (looks the same as shown)

### start of thread
shot: [chat-start](states/chat-start.png)
- **all history loaded** — the first line is read: «Start of thread», small, dark grey, centred

### his message bubble
shot: [chat-messages](states/chat-messages.png)
- **taken** — a turn took it: pale ink tint (accent at 20 %), 1 px solid ink edge at 30 %, radius 12
- **waiting** — queued in claude code: white fill, 1 px dashed orange edge at 60 %, the bubble at opacity 0.75
- **waiting, picture only** — a picture sent mid-turn with no words: an empty dashed bubble above the squares
- **a note sent as a message** — by its record: a 12 px dark grey line «on "…"» inside, above the words

### sent and read mark
shot: [chat-messages](states/chat-messages.png)
- **sent** — waiting, or taken with no record yet: «✓» in dark grey before the time
- **read** — a turn took it: «✓✓» tucked together, in ink (accent)
- **no stamp** — the line has no time: no mark and no time

### take back ↩️
shot: [chat-messages](states/chat-messages.png)
- **at rest** — on a waiting message: an 18 px ↩️ in the emoji's own colours, with no hint
- **hover** — pointer on it: a light grey disc behind it (border)
- **working** — the pull can take a few seconds: the bubble is already gone, with no busy look
- **did not work** — the thread is busy with another pick, or the pull failed: the bubble stays hidden though the message is still queued, and a busy thread says nothing

### picture squares
no shot: the made-up thread holds no picture
- **ready** — its thumb is made: the picture, cropped, radius 8, 1 px light grey edge
- **being made** — before its thumb: a grey 🖼️ on white (looks the same as gone and unreadable)
- **gone** — the file left: the same 🖼️
- **unreadable** — it can't be read: the same 🖼️
- **hover** — pointer on it: only a hand pointer

### file chips
no shot: the made-up thread holds no file
- **file he sent** — always: «📎 name», 12 px dark grey, light grey edge, a hand pointer though a click opens nothing of its own
- **file in a reply, there** — on disk: «📂 name», 12 px dark grey, light grey edge, no hover look
- **file in a reply, gone** — known only at the click: the same chip (looks the same as file in a reply, there)
- **path in a reply** — on disk, or not, checked as the reply lands: herdr's own link look, or plain words

### reply bubble
shots: [chat-start](states/chat-start.png), [chat-messages](states/chat-messages.png)
- **his light theme** — fill and page are both white: a white bubble with a light grey edge (border)
- **a theme where the fill differs** — e.g. the dark one: filled (raised), its edge the same colour as the fill
- **being written** — a turn runs: no look (looks the same as done). only the status bar tells
- **done** — the turn ended: as above
- **folded** — long, from an earlier turn, the fold switch on: «▾ Show more · N more lines», 12 px ink (accent), no hover look
- **opened** — he opened it: the fold line is gone, and nothing folds it back
- **code block** — always: white fill (background), 1 px light grey edge, radius 8

### tool calls
shots: [chat-start](states/chat-start.png), [chat-messages](states/chat-messages.png)
- **run closed / open** — a click: «▸» or «▾» before «🛠️ …», 12 px grey
- **call closed / open** — a click: «▸» or «▾», indented 18
- **open call's card** — open: white, 1 px light grey edge, radius 6, indented 36
- **running, done, failed** — its result: nothing drawn for any of them. the three look the same

### message between threads
shot: [chat-messages](states/chat-messages.png)
- **incoming** — from another thread: on the left, with a 3 px blue left bar (ansi4 at 70 %), a faint blue fill (8 %), and the thread's name in blue
- **outgoing** — sent by this thread: on the right, the same in violet (ansi5)
- **folded** — the default: one line
- **hover while folded** — pointer on it: the fill deepens to 14 %
- **open** — a click: a head with name, time and «▴» in grey, then the whole text, and no hover look
- **sending** — outgoing, no result yet: «· sending» in grey
- **arrived** — the result says so: no word at all
- **not delivered** — the result says no: «· not delivered» in orange (blocked), and the frame keeps its violet

### «you should know» note
shot: [chat-messages](states/chat-messages.png)
- **folded** — the default: a 3 px sky-blue left bar (working at 70 %) and a faint sky-blue fill (8 %), then 💡, the tag in sky blue, and the line in dark grey cut to one line
- **hover** — pointer on it: the fill deepens to 14 %
- **open** — a click: as wide as a bubble, «▴» in grey on the head, the words below

### react icon
shot: [chat-messages](states/chat-messages.png)
- **at rest** — on a reply, or on his message with no files: a 12 px dark grey icon, with no hint
- **hover** — pointer on it: a light grey disc behind it
- **can't react** — his message with pictures or files: an empty 16 px gap. on a waiting message there is nothing at all

### reactions shown
shot: [chat-messages](states/chat-messages.png)
- **agent's reaction** — it lands on his message: the bare emoji, no fill; on a message with files, in the line under them
- **his reaction** — he picked one: the emoji on a pale ink chip (accent at 20 %), radius 4
- **can be taken off** — not yet read by a turn: the same chip (looks the same as read by a turn)
- **read by a turn** — the thread read it, so taking it off does nothing: the same chip

### seven reactions popup
shot: [seven-reactions](states/seven-reactions.png)
- **not his** — in the popup: a 21 px emoji, nothing behind it
- **his** — already picked: the selected wash behind it
- **hover** — pointer on one: the hover wash (looks almost the same as his)

### chat right-click menu
no shot: a right press opens it
- **live entry** — his message or a reply: near-black
- **hover** — pointer on it: the hover wash
- **dead entry** — anywhere else: grey, no hand
- **after a copy** — a click: the menu closes and nothing says it copied
- **relay or side note with words selected** — right-click: the same greyed «Copy message» as with nothing selected

### find bar
no shot: a key opens it
- **open** — ⌘F: a white full pill (popover), a 1 px orange edge at 40 %, a large shadow. focused and unfocused look the same
- **no query** — nothing typed: no count
- **matches** — some hits: «2 / 5» in dark grey
- **no match** — none: «No match», in the same dark grey
- **only part of the history searched** — older pages not loaded: the same count (looks the same as all of it). only the hint tells
- **step buttons with no match** — nothing to step to: still drawn live (looks the same as with matches)

### find matches
no shot: a search makes it
- **row with a match** — find open: a faint ink row tint (accent at 12 %). the file, note and call rows under a matching message get it too
- **the match he is on** — after a step: a deeper orange row (22 %) and a 2 px orange edge
- **matched words** — find open: orange at 30 % behind them
- **the words he is on** — after a step: orange at 70 % behind them

### picture viewer
no shot: a press on a picture opens it
- **reading** — the pictures are copied first: nothing until it opens
- **open** — a click on a picture: a near-opaque white veil over the chat (95 %), and a white pill with a light grey edge
- **earlier copy** — its file is gone: «earlier copy», 12 px dark grey, in the pill
- **← → at the first or last picture** — at either end: drawn live, and a press does nothing (looks the same as between)
- **− + at 25 % or 400 %** — at either end: drawn live (looks the same as between)
- **⧉ copied / failed** — a click or ⌘C: no look for either

### plain buttons
no shot: the pointer makes it, so a still shot has nothing to show
- **find and viewer buttons, hover** — pointer on one: a light grey disc (border). the viewer's zoom level has no hover look

## chat: notes on a reply

### painted words
shot: [chat-notes](states/chat-notes.png)
- **draft** — only he has it: red at 25 % behind the words (ansi1), and the words turn link-coloured
- **waiting to join** — in the join file: blue at 25 % (ansi4)
- **taken** — the thread has it: green at 25 % (ansi2) (looks the same as joined, sending and sent)
- **joined** — the thread has it: the same green
- **sending** — on its way: the same green
- **sent** — it went: the same green
- **beyond a fold** — the reply is folded before them: not painted until it is opened
- **words no longer there** — the text changed, or the words appear twice: not painted, and a draft then gets a note row

### note row
shot: [chat-notes](states/chat-notes.png)
- **joined** — the thread has it: 📝 (or a grade, 👍🏼 or 👎🏼), his words in dark grey, «· joined» in green (ansi2)
- **sending** — on its way: the same, with «· sending» in the same green
- **sent** — it went: the same, with «· sent» in the same green
- **draft** — only when its words are not painted: «· draft» in red (ansi1)
- **waiting** — only when its words are not painted: «· waiting» in blue (ansi4)
- **hover** — pointer on it: the hover wash
- **side** — on his message or on a reply: right or left

### note box
shot: [chat-notes](states/chat-notes.png)
- **focused in its text** — it has the keyboard: ink edge (accent)
- **focused on a part** — tab moved on: the box edge light grey, the part's own edge orange
- **coming / going** — opened or shut: fades from opacity 0 to 1 with a 6 px slide, 120 ms, ease-out. while going, nothing on it can be pressed

### note's send buttons
shot: [chat-notes](states/chat-notes.png)
- **empty draft** — no words and no thumb: 🛎️ and «send now» at 60 % opacity, placeholder shown
- **draft** — words or a thumb: 🛎️ near-black filled (solid), semibold, and «send now» outlined
- **came back** — not taken, held, or not sent: as a draft, plus the reason in 12 px dark grey between the two button groups, cut to one line
- **waiting** — enter marked it: 🍕 on the first button, no word, and the level row hides
- **waiting, last words not taken** — its row would not update: «Not in its row yet»
- **sending** — herdr has not answered: 🛎️ and «send now» at 60 % (looks the same as empty draft), and typing is undone
- **joined, or being taken by a turn** — the thread has it: 😋 on the first button, both at 60 %, no word, plain text where the box was
- **sent** — it went by itself: 😋 on «send now», the first button stays 🛎️, both at 60 %

### grade
shot: [chat-notes](states/chat-notes.png)
- **thumb lit** — his grade: near-black fill (solid)
- **thumb not lit** — the other: outlined
- **whole message on** — ticked: a 14 px near-black box (solid) with ✓
- **whole message off** — not ticked: a white box with a light grey edge
- **whole message focused** — tab on it: orange edge
- **whole message locked** — can't change: its label turns grey and the box stays as it was
- **level lit** — under a lit 👎🏼: near-black fill
- **other level** — the rest: outlined
- **level focused** — tab on it: the lit level's edge turns orange

### plain buttons
no shot: the pointer makes it, so a still shot has nothing to show
- **hover** — any button of the box, not locked: filled ones drop to 85 % opacity, outlined ones get the hover wash

## chat: quill and send

### quill
shot: [chat-dock](states/chat-dock.png)
- **at rest** — no keyboard: 1 px light grey edge on white, corners 12
- **focused** — it has the keyboard: ink edge (accent)
- **empty** — no words: an empty box with no placeholder
- **claude is asking** — the thread is blocked: no change (looks the same as at rest). only the card above tells

### waiting pictures and files
no shot: a dropped or pasted file makes it
- **preview being made** — just added: an empty white square with a light grey edge and ×
- **preview ready** — made: the picture
- **preview failed** — macos could not scale it: the same empty square, for good (looks the same as preview being made)
- **file** — any other kind: «📎 name», dark grey, light grey edge
- **hover** — pointer on one: only the pointer (on pictures) and the hint change

### slash menu
no shot: typing «/» opens it
- **picked row** — set by ↑ ↓, the first at the start: a white fill (raised) on the quill's white, so it can't be seen in his theme (looks the same as other rows)
- **hover** — pointer on a row: light grey fill (border). the pick does not move, so in other themes two rows can be lit
- **no match** — nothing fits: the menu disappears, with no word

### send button
shot: [chat-dock](states/chat-dock.png)
- **at rest** — nothing marked: 🛎️ on a 28 px white disc (raised). on the white quill only the emoji shows
- **nothing to send** — empty quill, no files: the same pointer and hint, and a press does nothing (looks the same as at rest)
- **hover** — pointer on it: a light grey disc (border)
- **marked, waiting** — words wait for a turn: 🍕 and a new hint. the words in the quill look like any draft
- **taken** — a turn took the words: 😋 for 3 s, then 🛎️
- **held** — past the delay, until full: an ink disc (accent) grows from the centre behind the emoji
- **on its way** — herdr has not answered (30 s or more when held): the quill is already empty (looks the same as at rest)

### send line
no shot: a send makes it
- **shown** — a send, join, ↩️ or picture has something to say: a 12 px dark grey line above the band. good news («Sent: joins are off…», «Back in its note») and failure («Not sent: …») look the same
- **none** — nothing to say: absent

### pick line
no shot: a pick that did not go makes it
- **shown** — a pick did not go: a 12 px ink line (accent) above the band
- **none** — nothing to say: absent

### plain buttons
shot: [chat-dock](states/chat-dock.png)
- **+ at rest** — always: dark grey, no fill
- **+ hover** — pointer on it: near-black on a white round fill (raised), which can't be seen on the white quill

## chat: pickers and panels

### model and effort button
shots: [chat-dock](states/chat-dock.png), [chat-ask-card](states/chat-ask-card.png)
- **at rest** — closed, everything known: 12 px dark grey, chevron grey
- **unknown** — nothing read yet: «Model · Effort» in the same dark grey (looks the same as at rest, apart from the words)
- **hover** — pointer on it: near-black on the hover wash
- **open** — popup shown: the hover wash
- **on its way** — a model or effort pick is landing: the whole label ink (accent), the picked part ending in «…»
- **applied** — the first reply ran at the picked effort: near-black fill (solid) with white text for 2 s. a model pick never flashes
- **claude is asking** — blocked: no change (looks the same as at rest). only a press tells, through the pick line

### model row
no shot: a press opens it
- **current** — it runs at it: near-black with ✓
- **other** — not current: dark grey
- **hover** — pointer on it: near-black on the hover wash
- **on its way** — picked, not landed: orange with ✓
- **locked** — claude asks while the popup is open: grey, no hand

### effort level
no shot: a press opens it
- **chosen** — the current level, or where ← → stand: lifted out of the faint grey track as white (popover), near-black, weight 500, small shadow
- **current, choice moved off it** — after ← →: dark grey like any other level (looks the same as other). the level it runs at is no longer shown
- **other** — not chosen: dark grey
- **hover** — pointer on it: near-black
- **on its way** — picked, landing: orange text
- **applied** — the first reply ran at it: near-black fill, white text
- **locked** — claude asks while it is open: no hand, colours unchanged (looks the same as other, which reads as live)

### permissions row
no shot: a press opens it
- **known** — the mode was read: «Permissions» near-black, the mode in 12 px dark grey, «›» grey
- **reading** — just opened: «…» (looks the same as unreadable)
- **unreadable** — no mode line: «…»
- **open** — unfolded: the hover wash, and «›» does not turn (looks the same as hover)
- **hover** — pointer on it: the hover wash
- **on its way** — a mode was picked: the new mode in orange
- **locked** — claude asks while it is open: «Permissions» turns grey

### permission mode
no shot: a press opens it
- **current** — in the unfolded list: near-black with ✓
- **other** — not current: dark grey
- **hover** — pointer on it: near-black on the hover wash
- **pressed while the thread is held** — a send or pick is typing: nothing happens and nothing is said

### model switch card
no shot: a model pick opens it
- **shown** — a model pick in a thread with messages: a white card with a light grey edge. «Switch to X» is near-black filled (solid), and «Keep» is white on the white card so it reads as bare text. neither has a hover look

### «claude is asking» card
shot: [chat-ask-card](states/chat-ask-card.png)
- **read** — its ask is in: a white card, 1 px orange edge (blocked), an 8 px orange dot, a semibold title («claude asks to edit a file»), claude's line in dark grey, the command or fields in a code box, a warning in near-black, a tool's own words in dark grey, three lines that scroll
- **taller than its terminal** — claude code scrolled its top away: the plain title «claude is asking» and «35 more lines above these: the terminal has them»
- **not read yet** — the first second: the title and «reading its question…»
- **answers unreadable** — a question, a plan, anything but a permission: its text in the code box, «its answers could not be read here. answer it in the terminal.», no answer button, «open terminal» the strong one
- **unreadable** — herdr could not read the screen: «its question could not be read here. answer it in the terminal.», «open terminal» the strong one; an ask already shown stays
- **answer 1 at rest** — always the strong one: near-black fill (solid), white semibold text, its number at 60 %
- **answer 1 hover** — pointer on it: opacity 0.85
- **other answers at rest** — always: white with a light grey edge (border)
- **other answers hover** — pointer on one: the hover wash
- **pressed** — sent, until claude takes it: the pressed one stays, the others at 40 %, no hand. 15 s after the key went, the same ask still there, they can be pressed again
- **the ask changed** — he pressed as another ask came: the new ask, and «the ask changed, so nothing was sent» for 6 s. a screen that could not be read or a key that did not go says so in the same place, the ask kept
- **«open terminal» at rest and hover** — always: underlined dark grey words at the right; near-black on the hover wash

## chat: meters and buttons

### ⛽ five-hour meter
shot: [chat-dock](states/chat-dock.png)
- **within the pace** — use is under the share of the window gone: lit cells in dark green (ansi2). its number near-black, the other two grey
- **over the pace** — use is past it: lit cells in orange (blocked)

### 🧠 and 🫙 meters
shots: [chat-dock](states/chat-dock.png), [chat-ask-card](states/chat-ask-card.png)
- **under his warning** — below his own lines, 45 % for context and 80 % for the week today: lit cells in ink (accent)
- **at or over his warning** — at or past the line: lit cells in orange (blocked), the same orange in his theme (looks the same as under his warning). the settings call this «turns amber»
- **stale** — the deck has not read the thread for 2 min 15 s: lit cells grey, with the hint «The deck has not read this thread for over 2 minutes». a warning is lost meanwhile

### any meter
shot: [chat-dock](states/chat-dock.png)
- **not read** — no number: no lit cell, «—»
- **at 0** — zero: no lit cell, «0%»
- **unlit cells** — always: light grey cells on a white rail

### status mark
shot: [chat-status](states/chat-status.png)
- **working** — a turn runs: a 7 px dark grey dot, its opacity looping from 0.3 to 1 over 2 s
- **idle** — no turn runs: a 10 px grey ring (looks the same as waiting on something and blocked)
- **waiting on something** — no turn, a wait is set: the same ring
- **blocked** — a permission is asked: the same ring

### status line
shot: [chat-status](states/chat-status.png)
- **working** — a turn runs: near-black
- **not working** — otherwise: dark grey, with names bold in a wait
- **blocked** — a permission is asked: «Waiting on you» in dark grey with no colour of its own. the card above carries the orange
- **stuck after stop** — still working 3 s after stop: the long sentence in near-black, cut to one line. the dot and the clock stay, and stop goes away
- **clock** — working, with his last prompt loaded: grey time on the right. absent otherwise

### stop
shot: [chat-status](states/chat-status.png)
- **at rest** — working: a white fill on the bar, so it reads as a bare word
- **hover** — pointer on it: light grey fill (border)
- **pressed** — the 3 s after a press: no look
- **gone** — idle, or stuck: absent

### band buttons
shot: [chat-status](states/chat-status.png)
- **off** — the default: 26 px, white, 1 px light grey edge
- **on** — its state is on: 1 px ink edge (accent), selected wash fill
- **hover when off** — pointer on it: dark grey edge
- **hover when on** — pointer on it: no change (looks the same as on)
- **dead** — 🐦‍🔥 🍃 🔥 ⏰ 💨 whose state has not been read: opacity 0.4, a not-allowed pointer. the hint is still the plain name, so nothing says why
- **pressed, not answered** — up to 20 s: already drawn as the new state (looks the same as on, or as off)

### 🔓 override
shot: [chat-status](states/chat-status.png)
- **on** — the override is on: edge and fill both orange (blocked)
- **off** — as any button: white with a light grey edge

### 🐦‍🔥 second wind
shot: [chat-status](states/chat-status.png)
- **near** — context past the heads-up line, 🍃 on, no wind running: a 2 px sky-blue edge (working) and a shadow, hint «second wind: near, it runs soon»
- **asked** — a wind is on its way: 🥚, lit as on, hint «second wind: asked»
- **writing** — it writes its handoff: ✍️, lit as on, hint «second wind: writing its handoff»
- **compacting** — the wind runs: 🌀, drawn as off, hint «second wind: compacting»
- **cancelled** — it ended so: ↩️, drawn as off, hint «second wind: cancelled». this is the same ↩️ that means «take back» on a waiting message
- **refused** — it ended so: 🛑, drawn as off, hint «second wind: refused»

### 🍃, 🚦, 🎛️
shot: [chat-status](states/chat-status.png)
- **🍃 pressed** — until it is read back, up to 10 s a call: no look, it changes only then
- **🚦 on / off** — the deck is shown or hidden: lit as on, or as off
- **🎛️** — its window open or not: never lit (looks the same either way)

## orbit

### deck
shot: [orbit-presses](states/orbit-presses.png)
- **shown** — the default: orbit and phases in their own block
- **hidden** — ⌘E, or the chat's 🚦: gone

### orbit list
shots: [orbit-presses](states/orbit-presses.png), [orbit-empty](states/orbit-empty.png)
- **has asks** — any ask is open: cards under thread names on the pale grey ground (chrome)
- **empty** — no ask: the hammock picture, 180 tall, corners 10, no words
- **loading** — before the first read ends: the same picture (looks the same as empty)
- **first read failed** — threads unreadable from the start: the same picture (looks the same as empty)
- **stale** — a later read failed and the old asks are kept: no look
- **stalled** — a read hung 30 s after an earlier good one: «no read since HH:MM, reading again», dark grey, 12
- **stalled before any good read** — the same, with no earlier read: no look (looks the same as empty)
- **error** — 🔥 not written, or a box not made: «⚠️ …» in orange (blocked), 13, above the head

### thread group
shot: [orbit-kinds](states/orbit-kinds.png)
- **at rest** — always: a name over its cards
- **under the pointer** — it becomes ⌘⇧K's target: nothing drawn (looks the same as at rest)
- **target because its thread is open** — no group hovered: nothing drawn

### tick all
shot: [orbit-presses](states/orbit-presses.png)
- **shown** — at least one open plain ask: 24 tall, white (surface), light grey edge, «🛎️ tick all» near-black, «⌘⇧K» dark grey
- **hover** — pointer on it: the hover wash
- **nothing to tick** — every plain ask pressed: not drawn

### ask card kind
shot: [orbit-kinds](states/orbit-kinds.png)
- **plain** — any other ask: a white card, corners 8, 1 px light grey edge
- **look** — the text opens with «look:»: a 4 px violet strip down the left (ansi5) or his colour, the title opening with 👀 or his emoji
- **test** — the text opens with «test:»: the same strip in teal (ansi6) or his colour, with 🧪 or his emoji
- **hazard** — the text opens with ⚠: sorted first in its thread, otherwise drawn as a plain card (looks the same as plain)

### ask card press
shot: [orbit-presses](states/orbit-presses.png)
- **open** — not pressed: light grey edge, 🛎️ filled near-black (solid) and semibold, 🔁 outlined (white with a light grey edge)
- **ticked** — he ticked and no turn took it yet: dark green edge (ansi2 at 70 %), the tick button becomes 🍕, still near-black, 🔁 stays
- **replayed** — he asked for another round: blue edge (ansi4 at 70 %), the replay button becomes 🍕, still white, 🛎️ stays near-black
- **being saved, saved, seen by the read** — the steps after a press: 🍕 and the edge in all three. they look the same
- **taken, after a tick** — the thread took it: green edge, 😋 on tick, both buttons in their own colours, the box at 0.6, hint «joined: the session took it»
- **taken, after a replay** — the thread took it: blue edge, 😋 on replay, the rest the same
- **failed** — the save was refused: buttons as before the press, plus «⚠️ not sent: …» in orange, 13, until his next press
- **given up** — 2 min with no sign of the press: buttons as before the press, plus «No answer in 2 min: press again» in dark grey for 30 s. after that it looks the same as open
- **file dragged over it** — he holds a file above the card: no look
- **look or test card pressed** — ticked or replayed: the press's edge colour shows on top, right and bottom only, and the left strip keeps the kind's colour

### title
shot: [orbit-kinds](states/orbit-kinds.png)
- **fits** — short enough: bold, near-black, 15, selectable, no hint
- **cut** — longer than its room: «…» at the end, the full title in the hover hint, not selectable

### id pill and area tag
shot: [orbit-kinds](states/orbit-kinds.png)
- **id at rest** — always on a titled ask: white fill, light grey edge, dark grey, 12, corners 4
- **id hover** — pointer on it: near-black text, ink edge (accent)
- **id copied** — 1.5 s after a click: «✓», at the same width
- **changed ask** — its text or pick changed since his last press: «🆕 » before the id, no colour
- **area tag** — the ask has an area: drawn like the id pill, though a click does nothing (looks the same as id at rest)
- **no area** — none: absent

### pick
shot: [orbit-kinds](states/orbit-kinds.png)
- **plain** — a pick line: dark grey, 13, with ➡️
- **with a command** — a quoted command with a space: the same, then the command in mono below
- **on an untitled ask** — the old form: dark grey, 13, no ➡️

### copy and link
shot: [orbit-kinds](states/orbit-kinds.png)
- **copy at rest** — always: light grey edge, «📋 copy» dark grey, 12
- **copy hover** — pointer on it: orange edge
- **copied** — 1.5 s after a click or ⌘⇧C: «✓ copied» in place of «📋 copy»
- **web link at rest** — has a link: «🔗» and the host in orange, 13
- **web link hover** — pointer on it: underlined

### files on a card
no shot: the made-up asks hold no file herdr can find
- **picture, reading** — not checked yet: an empty 104 px white square with a light grey edge, no words, no hint
- **picture, found** — preview made: the picture, corners 8, light grey edge
- **picture, hover** — pointer on it: orange edge
- **picture, unreadable** — no preview could be made: drawn as a plain «📄 name» button
- **file or folder** — found: «📄» or «📁», near-black, 13, light grey edge, white
- **file, hover** — pointer on it: orange edge
- **file, reading** — not checked yet: «reading <name>…» in grey, no click
- **file, missing** — not on disk: «not found: <name>» in the same grey, no click. only the words differ from reading

### files he added
no shot: a dropped file makes it
- **making its thumb** — just added: an empty white 56 px square
- **ready** — made: the picture
- **ticked, not taken** — he ticked: no change and the × is still there (looks the same as before the tick)
- **delivered** — the thread took the press: the row at 0.6, no ×
- **hover** — pointer on it: no look, only a hand on the picture and the ×

### steer box
shot: [orbit-presses](states/orbit-presses.png)
- **empty** — no words: placeholder «steer, or drop a file…»
- **at rest** — not focused: 28 tall, white, 1 px light grey edge, 13
- **focused** — it has the keyboard: orange edge
- **hover** — pointer on it: no look. a hint appears only when the ask has code
- **ticked, not taken** — he ticked: it still takes typing (looks the same as at rest)
- **delivered** — the thread took it: 0.6, his words in dark grey, cut, not editable. an empty one is a blank box
- **note under the box** — a refused file or an empty paste: dark grey, 13, for 3 s

### plain buttons
no shot: the pointer makes it, so a still shot has nothing to show
- **tick button hover** — not taken: drops to 0.85
- **replay button hover** — not taken: the hover wash

## phases

### phases block
shot: [phases](states/phases.png)
- **no plan** — the focused thread has none, or none has: a 1 px seam
- **loading** — before the first good read: the same 1 px seam (looks the same as no plan)
- **first read failed** — from the start: the same 1 px seam (looks the same as no plan)
- **later read failed** — the last plan is kept: no look
- **one plan** — the focused thread's, or the only plan there is: a head with the tick button and box, no name
- **several plans** — no known thread focused: names in semibold near-black, 13, with no button and no box
- **error** — a press failed or the box was not made: «⚠️ …» in orange (blocked), 13, above the head

### step
shot: [phases](states/phases.png)
- **first** — the nearest: 🌕, its first word dark green (ansi2) and semibold, the text near-black
- **second** — next: 🌔, the first word and the text near-black
- **third and later** — the rest: 🌓, 🌒, then 🌑, the first word and the text dark grey
- **siesta** — the line opens with «siesta:»: 🌤️ in place of the moon, colours still set by its place
- **cut** — longer than the line: «…» and a hover hint
- **whole** — fits: neither

### tick button
shot: [phases](states/phases.png)
- **open** — plan not ticked: 🛎️, filled near-black (solid), semibold
- **ticked** — pressed, not read yet: 🍕, still filled. only the emoji changes. there is no green edge as in orbit
- **being saved** — the write runs: looks the same as ticked (or as open, on a take-back), and further presses are ignored
- **read by the thread** — its turn took it: 🛎️ and an empty box, with no 😋 (looks the same as open)
- **hover** — pointer on it: opacity 0.85

### steer box
shot: [phases](states/phases.png)
- **empty** — no words: placeholder «steer…»
- **at rest** — not focused: light grey edge
- **focused** — it has the keyboard: orange edge

## terminal and tray

### terminal pane
no shot: his own terminals stand there; the shots hold nothing of his
- **focused / not focused** — a click or ⌥⌘ arrows: no difference at all. there is no edge and no veil
- **boundary at rest, hover, dragged** — the pointer on a divider: the layout sets no divider colour, so no line of its own

### tray
no shot: his own terminals stand there; the shots hold nothing of his
- **hidden** — at first, or after ⌃J, its × or the shell's exit: gone
- **shown** — ⌃J: there
- **starting** — the first time in a space: «Starting the terminal…» in grey, with no ground of its own
- **failed to start** — the start gave nothing: the same words, or the last terminal stays (looks the same as starting). another try comes a minute later

### tray head
no shot: his own terminals stand there; the shots hold nothing of his
- **starting** — a terminal is starting: «Starting…» in grey on the right
- **ready** — a terminal shows: the space's name in grey
- **start failed** — the start returned no terminal: «Starting…» stays until something else redraws the head (looks the same as starting)
- **terminal focused or not** — the keyboard: no difference
- **local** — always chosen today: the selected wash, near-black, medium. it takes no click
- **other segment** — only with a dev container: grey
- **other segment hover** — pointer on it: near-black

### plain buttons
no shot: his own terminals stand there; the shots hold nothing of his
- **× at rest / hover** — pointer: grey, then near-black on the hover wash

## bottom band

### band ground
shot: [bottom-band](states/bottom-band.png)
- **always** — always: pale grey ground (chrome) with a 1 px light grey line on top. the two blocks both draw it, so they read as one

### pr link
no shot: it shows only on a branch with a pr
- **open** — state open: «PR #N» in dark grey
- **draft** — a draft pr: the same (looks the same as open). only the hover says «(draft)»
- **merged** — merged: violet (ansi5)
- **closed** — closed: grey
- **hover** — pointer on it: near-black
- **none, loading, failed, no repo, other machine** — no pr shown: empty, all five the same

### ⛽ pace and ⏳
shot: [bottom-band](states/bottom-band.png)
- **room or even** — use is not past the pace: «+N%» in dark green (ansi2), 🔋 in the hover
- **over** — use is past the pace: «-N%» in orange (blocked), 🪫 in the hover. the code calls this colour red
- **⏳** — always with the pace: near-black
- **gone** — no usage yet, or the window reset and no turn came since: the pill and its rule are not drawn, so the usage popup can't be opened
- **hover or popup open** — pointer on it, or after a click: a hand and a hint, but no change of ground

### count pills
shot: [bottom-band](states/bottom-band.png)
- **normal** — answered: the hover wash, height 20, radius 10, numbers near-black, «•» dark grey
- **a number missing** — the answer lacks it: that number is left out, never shown as 0. a pill with no numbers is gone
- **loading** — the first run: empty (looks the same as never answered)
- **never answered** — it fails from the start: empty
- **old** — later runs fail: the last numbers stay with no mark that they are old
- **parked time under a minute** — under 60 s: «<1m»

## settings and popovers

### settings window pages
shot: [settings-general](states/settings-general.png)
- **open page** — the page shown: selected wash fill, near-black, semibold, no hover look
- **other page** — the rest: dark grey
- **hover on another page** — pointer on it: the hover wash, the text stays dark grey

### setting row
shots: [settings-general](states/settings-general.png), [settings-dock](states/settings-dock.png)
- **normal** — always: the name near-black and medium, its line in 12 px dark grey
- **refused** — a change was not saved: the line becomes the reason in orange (blocked), opening with 🛑 («🛑 not saved: …»)

### switch
shots: [settings-chat](states/settings-chat.png), [settings-mods](states/settings-mods.png)
- **on** — the setting is on: ink track (accent) with a white knob (accent_foreground) at the right
- **off** — the setting is off: a selected-wash track with a dark grey knob at the left. there is no hover look and no motion

### choice
shot: [settings-general](states/settings-general.png)
- **picked** — the setting's value: the selected wash on the hover-wash track, near-black, medium
- **other** — another value: dark grey on the track
- **hover** — pointer on another value: near-black, no fill

### stepper
shot: [settings-dock](states/settings-dock.png)
- **live − +** — a step is possible: dark grey on the hover-wash track, the value near-black and medium between them
- **hover** — pointer on a live one: near-black on the selected wash
- **at its end** — the step would leave the range: grey, no hand

### word and emoji boxes
shot: [settings-chat](states/settings-chat.png)
- **at rest, focused, unsaved, saved** — any: a mid-grey edge (input) on white. all four look the same

### note box
shot: [settings-mods](states/settings-mods.png)
- **reading** — until the window has read its file: «reading the note…» in dark grey
- **the default** — the box holds the default text: «the default» in dark grey beside the buttons
- **his own text** — saved and changed from the default: «your text», the same
- **not saved** — edited: «not saved yet», the same
- **lost a needed word** — «second-wind» or «handoff» gone: orange edge (blocked) and an orange line «this note no longer says «…»: a thread may not compact»
- **save, live** — something to save: near-black fill (solid), white text
- **save, hover** — pointer on it: opacity 0.88
- **save, nothing to save** — already saved: opacity 0.5
- **reset to default, live** — the text is not the default: mid-grey edge on white
- **reset to default, hover** — pointer on it: the hover wash
- **reset to default, already default** — nothing to reset: opacity 0.5

### keys page
shot: [settings-keys](states/settings-keys.png)
- **key cap at rest** — always: light grey edge on white, near-black
- **key cap hover** — pointer on it: opacity 0.8
- **recording** — after a press on the cap: orange edge on white, «press keys…»
- **our key refused** — herdr's own action holds it: an orange line «refused: herdr's «…» holds this key», and the cap looks like a working one
- **our key missing** — not in keys.json and its key is free: its default key shown as if bound (looks the same as a bound key)
- **saved** — a new chord taken: the chat reloads and the window comes back on the keys page with the new cap. the «a → b» line is lost in the reload
- **refused or failed** — the chord is taken or the write broke: a 12 px dark grey line at the top of the page, off screen when he has scrolled down to a lower key

### plain buttons
shot: [settings-general](states/settings-general.png)
- **close ✕ at rest / hover** — pointer: dark grey, then near-black on the hover wash

### chat look popup
shot: [chat-look](states/chat-look.png)
- **pill picked** — the current one: near-black on the selected wash
- **pill other** — not picked: grey
- **pill hover** — pointer on it: near-black
- **a− and a+ at 10 or 22** — at the end of the range: they look and hover as live, and a press does nothing
- **colour dot picked** — the current colour: 2 px ink ring (accent)
- **colour dot other** — not picked: 2 px light grey ring, no hover
- **his own hex** — a colour no dot offers: no dot is ringed, and only the hex box shows it
- **hex box empty** — nothing typed: «#hex» placeholder
- **hex box unfinished, wrong or focused** — as he types: what he typed, with a light grey edge always. the three look the same
- **text colour not saved** — herdr's settings could not be written: nothing is said and the dot shows as picked
- **reset at rest / hover** — pointer: grey, then near-black. it looks the same when nothing was changed

### antenna's settings popup
shot: [antenna-settings](states/antenna-settings.png)
- **switch on** — the setting is on: ink track (accent), white knob at the right
- **switch off** — the setting is off: mid-grey track (input), white knob at the left
- **switch row hover** — pointer on it: the hover wash
- **choice picked** — the setting's value: white (raised) on the mid-grey track, near-black
- **choice other** — another value: dark grey
- **choice hover** — pointer on it: near-black
- **context meter row with no effect** — context fill is off: not dimmed and still clickable (looks the same as a live row)
- **save failed** — a broken settings file or two failed writes: the switch just does not move, with no word

### pin menu
shot: [pin-menu](states/pin-menu.png)
- **pin** — the thread is not pinned: dark grey pin icon, «Pin»
- **unpin** — the thread is pinned: dark grey crossed pin, «Unpin»
- **at rest** — ready for enter: the selected wash
- **hover** — pointer on it: the hover wash (looks almost the same as at rest)

### plan usage popup
shot: [usage-popup](states/usage-popup.png)
- **below 90 %** — a limit: an ink bar (accent) on the hover wash, «N% used» in dark grey
- **90 % and up** — a limit: the bar in orange (blocked), the same orange as below 90 %, and «N% used» in orange. only the words change colour
- **reset passed** — the saved window is over: 0 %, «Reset at …» in place of «Resets at …»
- **empty** — no limits in the file: «No usage yet: it arrives with a Claude session's next turn.» (looks the same as loading)
- **loading** — the first moment of reading: the same sentence
- **no time known** — the file has none: a blank foot
- **«claude.ai ›» at rest / hover** — pointer: grey, then near-black

## herdr's own panels

### side panel
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **hidden** — at first: absent
- **files / changes** — the header's two buttons: one panel shown. white, 1 px light grey edge, radius 10, its own 42 px head, beside a view with radius 11 and a 40 px head

### files tree
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **loading** — the first read: «Loading files…» in grey
- **empty** — no files: «No files» in grey
- **no folder** — none set: «No folder» in grey
- **error** — the read failed: the error's text in grey (looks the same as empty, apart from the words)
- **cut** — past the limits: «File list limited to 500 entries per folder and 5,000 total», grey
- **folder folded / open** — a click: chevron right, or down
- **folder opening** — its list loads: chevron down with nothing under it and no word
- **row hover** — pointer on it: the hover wash. there is no chosen row, since a file replaces the tree
- **new file** — git A: a dark green letter (ansi2)
- **changed file** — git M: an orange letter (blocked)
- **deleted file** — git D: a red letter (ansi1)
- **conflict** — git U: a red letter (looks the same as deleted, apart from the letter)
- **folder with changes inside** — any: no mark
- **preview loading** — opening a file: «Loading file…» in grey
- **preview gone, binary, unreadable** — it can't be shown: one grey sentence each

### changes
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **loading, clean, no repo, no folder, error** — the list's state: one grey sentence each
- **row open** — its diff shows: the selected wash
- **row hover** — pointer on it: the hover wash
- **marks** — a, m, d, u: the same colours as in files
- **no added or deleted lines** — 0 either way: the row leaves the number out, but the head always shows +0 and −0
- **added line** — in a diff: green ground (ansi2 at about 9 %), no + sign
- **deleted line** — in a diff: red ground (ansi1 at about 9 %), no − sign
- **unchanged line** — in a diff: plain
- **no diff open** — he closed it: «Select a file to view its changes» in grey
- **binary, none, unreadable** — the diff can't be shown: one sentence each
- **commit box at rest / focused** — the keyboard: light grey edge, then orange edge
- **commit off** — no message, loading or busy: white, grey text, no hand
- **commit on** — a message is there: near-black (solid), white text
- **committing** — after the press: «Committing…» (looks the same as commit off)
- **commit failed** — git refused: «Commit failed: …» in red (ansi1) above the box, and the message stays
- **committed** — it worked: the box empties and the list refreshes, with no word

### right-click menu
no shot: a terminal's is herdr's own, opened by his hand alone; its look is the theme's colours and nothing more. a pill's is ours (x-herdr-tab-pills `tab-menu.js`), drawn the same, but one line is lit at a time, by keys or pointer, in the hover wash
- **chosen by keys** — the first line at the start: the selected wash
- **hover** — pointer on a line: the hover wash. the keys' choice stays lit, so two lines can be lit, almost the same grey
- **key hint** — bound or not: the key in grey, 11 px, or blank
- **close** — always: the same colour as the other lines, with only a rule above it

### new-tab menu
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **row hover** — pointer on it: the selected wash
- **agent installed** — found: near-black, its number on the right
- **agent not installed** — missing: grey, «not installed», no hover, takes no click
- **checking** — none known yet: «Checking installed agents…» in grey
- **check failed** — the check broke: «Could not check installed agents» in grey, and the known ones stay
- **worktree rows off** — no space: grey, take no click

### worktree dialog
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **looking** — the repo is being read: «…» in dark grey, foot «esc close»
- **not a repo** — no git: «<folder> is not in a git repository.» in dark grey, no box
- **error** — git refused, or no name typed: the text in orange (blocked)
- **working** — after enter: a turning braille mark and «working…» at the foot, and the box looks the same
- **box focused / not** — the keyboard: orange edge, or mid-grey edge
- **row chosen / hover** — keys or pointer: the selected wash, or the hover wash
- **already open** — a space shows it: «open» in orange
- **not open** — otherwise: its age in grey
- **main checkout / detached** — kind of checkout: «main checkout» in grey, or «detached» as its name
- **no match** — the filter hits nothing: «No matching worktrees.» in grey, and the count «2/9 checkouts»

### confirm and prompt
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **cancel** — always: white with a mid-grey edge
- **confirm or save** — always: near-black (solid), white text
- **hover** — pointer on a button: opacity 0.88
- **focused** — the keyboard: no look. enter always confirms here, the reverse of the close-tab question, where enter keeps
- **prompt box focused / not** — the keyboard: orange edge, or mid-grey edge
- **save with an empty box** — nothing typed: the same look, and it works, giving an automatic name

### picker
no shot: a copy of herdr's own (x-herdr-tab-pills `picker.js`), opened by ⌘P or the space chip; it looks the same
- **working tab** — the agent works: a turning sky-blue ring (900 ms), no word
- **needs him** — blocked: an orange ● and «needs you» in orange
- **finished** — done: a leaf-green ● and «finished» in green
- **idle** — nothing to do: a grey ○, no word
- **no agent** — a shell: a grey «·»
- **where he is** — the shown tab: semibold
- **row chosen / hover** — keys or pointer: both the hover wash. they look the same
- **«earlier» folded / open** — a click: ▾ or ▴
- **nothing matches** — a filter with no hit: no word, and only the «new» rows stay
- **search box** — focused or not: an orange edge either way

### notifications
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **error** — something failed: an orange dot (blocked)
- **info or no level** — anything else: an ink dot (accent) (looks the same as error)
- **warning** — a warning: a sky-blue dot (working)
- **success** — it worked: a leaf-green dot (done)
- **has an icon** — the app gave one: the icon replaces the dot, so its level is not shown
- **hover** — pointer on it: the hover wash and a hand, even when a click only closes it
- **tall or short kind** — the app's choice: wrapped whole, or one line cut
- **copy, before / after** — a login command: «Copy», then «Copied»

### peek
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **working** — the agent works: turning braille in sky blue and «working»
- **needs him** — blocked: an orange ● and «needs you»
- **finished** — done: a leaf-green ● and «finished»
- **idle** — nothing to do: a grey ○ and «idle»
- **no agent** — a shell: a grey «·»
- **go to / keep** — has a pane, or has none: «↗ go to» or «↗ keep». not drawn when its machine has no space
- **buttons at rest / hover** — pointer: dark grey, then near-black on the hover wash

### key list
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **global key** — any: in orange
- **a section's key** — terminal only: in orange with «(terminal)» after it
- **nothing matches** — a filter with no hit: empty, with no word
- **row hover** — pointer on it: no look

### add a machine
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **reading hosts** — ~/.ssh/config being read: «Reading ~/.ssh/config…» under a label that already says «Your ssh config lists no hosts»
- **no hosts** — none found: that label alone
- **row idle** — not added: an add button, and the row itself is clickable
- **connecting** — after add: a turning sky-blue ring and «Connecting» in dark grey
- **added** — it worked: a check and «Added» in dark green (ansi2)
- **failed or needs him** — it broke, or he must act: the reason in orange, with copy when there is a command
- **row hover** — pointer on it: the hover wash, also on an added row that takes no click
- **warning cards** — a mac, a logout server: orange ground at 8 %, orange edge at 25 %
- **add beside the box** — empty or typed: opacity 0.4 or full, the hand on both
- **box focused / not** — the keyboard: orange edge, or mid-grey edge

### palette
no shot: herdr's own, opened by his hand alone; its look is the theme's colours and nothing more
- **row chosen** — keys: the selected wash, title near-black
- **row hover** — pointer on it: the hover wash, title dark grey
- **search hits** — letters the search matched: orange, semibold
- **nothing matches** — no hit: «Nothing matches "…". Places are in the picker.» in grey

## states that can't be told apart

1. 🧠 and 🫙 meters: under his warning and at or over it. both are the same orange, so the warning never shows in his light theme.
2. plan usage popup: a limit below 90 % and at 90 % or more. the bar is the same orange, and only the words' colour changes.
3. notifications: error and info. the same orange dot.
4. antenna: idle and unknown, in the signage bar and the plain dot alike. in the second line, idle, unknown and waiting with no text are all empty.
5. antenna second line: blocked with a wait text, and waiting. «needs your answer» is hidden.
6. status mark in the chat: idle, waiting on something and blocked. all three are the same grey ring.
7. thread header status: working, idle and unknown. all draw nothing.
8. chat band buttons: pressed but not answered, and on (or off). the same goes for 🔥 keep hot, pressed and confirmed.
9. 🐦‍🔥 second wind: compacting, cancelled and refused are all drawn as off. only the emoji differs.
10. orbit list: empty, loading, first read failed, and stalled before any good read. stale draws nothing.
11. phases block: no plan, loading and first read failed. glide block: no lanes, loading and unreadable. each is a 1 px seam.
12. reply bubble: being written and done.
13. tool calls: running, done and failed.
14. painted words: taken, joined, sending and sent, all the same green. note rows: joined, sending and sent, apart from the word.
15. note's send buttons: sending and empty draft.
16. send button: at rest, nothing to send, and on its way.
17. send line: a good outcome and a failure. the same dark grey line.
18. orbit card press: being saved, saved and seen by the read. given up, after its 30 s line, and open. a ticked steer box and an open one. added files before and after a tick.
19. phases tick button: read by the thread and open. being saved and ticked.
20. tab pill status dot: idle agent and plain shell. a blocked pane in a split tab is not shown.
21. slash menu: the picked row and the other rows, white on white.
22. his reaction: can be taken off, and read by a turn.
23. picture squares: being made, gone and unreadable. waiting picture in the quill: preview being made and preview failed.
24. file in a reply: there and gone.
25. ↓ pill: with new messages below and without.
26. find: part of the history and all of it. step buttons with and without matches.
27. picture viewer: ← → and − + at their ends and between. ⧉ copied and failed.
28. orbit files: reading and missing, the same grey. orbit area tag and id pill.
29. effort level: locked and live. the current level and any other once the choice moves off it. picker button: unknown and known. permissions row: reading and unreadable, and open and hover.
30. quill and picker button while claude is asking, and at rest.
31. chat empty view: no claude, opening, reading, empty and error. only the words differ. older page loading and older page failed.
32. settings window: word box at rest, focused, unsaved and saved. a refused key's cap and a working one. a missing key and a bound one. a saved key's line is lost in the reload, and refused and failed share one grey line.
33. chat look popup: hex box unfinished, wrong and focused. a− and a+ at their ends and live. text colour not saved and saved.
34. antenna settings popup: the context meter row with no effect and a live row. a failed save and no change.
35. antenna: a refused drop and a good drop. a pinned row and an unpinned one. the open row under the pointer and any hovered row.
36. glide card: all steps done and in progress. lane health is never drawn.
37. close-tab question: close focused and close at rest, both orange.
38. selected and hover washes, almost the same grey: menu keys' choice and pointer row (right-click menu, pin menu, worktree), the antenna rail's open row and hover, his reaction and hover in the seven, the picker's chosen row and hover (the same wash exactly).
39. terminal pane focused and not. tray head focused and not. tray starting, failed to start, and a head left on «Starting…».
40. plan usage popup: loading and empty.
41. orbit thread group: at rest, under the pointer, and ⌘⇧K's target.
42. count pills in the band: loading and never answered. old numbers and fresh ones. pr link: draft and open, and none, loading, failed, no repo and other machine.
43. files tree: error and empty. conflict and deleted share red.
44. commit: committing and off. confirm's focused button and the other.
45. stop pressed and stop at rest. 🍃 pressed and not. 🎛️ with its window open and closed. the antenna count pill with nobody working and with threads working. the cog with its popup open and at rest. the space chip with the picker open and at rest. the tab pill's × while checking and shown.

## one colour, several meanings

- **orange (blocked; until 11 Dec the accent too)** — read on 10 Dec: since the accent turned ink, every accent use below is ink, the blocked ones stay orange. the keyboard focus edge everywhere. his message's bubble, its ✓✓ read mark and his reaction chip. the fold line, the pick line and find's edges and matches. 🧠 and 🫙 below the warning and over it. a band button switched on, the 🔓 override, and ⛽ over the pace, both in the band and in the bottom band. a message not delivered. «Needs you», the ask card, and the blocked dot and bar in tabs, antenna, picker and peek. a pick on its way. the hold disc of send. a switch turned on. id pill, copy, picture and file hovers in orbit, and orbit's web link and error lines. a recording key cap and every refused or lost-word line in settings. the close button and its focus ring. the usage bar at any level. error and info toasts. a changed file (m). worktree errors, worktree «open», failed machine adds and warning cards. palette hits and the key list's keys. the picker's search box. answer 1 on hover. effort xhigh. a model row on its way.
- **leaf green (done)** — antenna's waiting thread. finished while he looked away, in the tab dot, header dot, picker and peek. a success toast. effort medium on the model pill.
- **sky blue (working)** — a working thread in antenna, tabs, picker and peek. glide's progress bar and its done ✓. the «you should know» note. 🐦‍🔥 near. a warning toast. a machine connecting.
- **dark green (ansi2)** — ⛽ within the pace, in the band and in the bottom band. a note taken, joined, sending or sent. orbit's ticked edge. the phases' first step. the context meter's calm level. effort low. the keep button. a new file (a) and added diff lines. a machine added.
- **blue (ansi4)** — a message from another thread. a note waiting to join. orbit's replayed edge.
- **red (ansi1)** — a draft note. the context meter's hot level. effort max. deleted and conflict files and deleted diff lines. commit failed.
- **violet (ansi5)** — a message sent to another thread. orbit's look card. a merged pr.
- **ochre (ansi3)** — the context meter's warm level. effort high.
- **near-black (solid)** — the strong button: send in notes, tick in orbit and phases, save, confirm, answer 1, commit on. 🔥 keep hot on. a lit grade thumb and the whole-message box. a model or effort pick that just applied. signage's count pill.
- **faint grey wash (selected)** — the open thread, the shown tab and the current view. a header button on, a band button on. a picked choice, the open settings page and an off switch's track. his pick in the seven reactions. a pressed card in the drag code. the keys' choice in menus. a stepper's hover.
- **fainter grey wash (hover)** — pointer over almost anything. a picker or the permissions row open. the band's count pills. the choice and stepper tracks. the usage bar's track. the chosen row in herdr's picker.
- **light grey (border)** — every plain edge. unlit meter cells and segments. the hover disc on icons and on send. the slash menu's hover row. stop on hover. glide's progress track.
- **white (background, surface, raised and popover)** — the page, cards, bubbles, popups, and the fills meant to lift a button or a picked row. those fills vanish on white: the send disc, stop, the slash menu's pick, the error strip, the + button's hover, and the ask card's and model switch card's quiet buttons.
