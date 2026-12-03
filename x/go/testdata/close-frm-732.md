lane: side
repo: bytes
size: S, like FRM-694

## wish

* FRM-281:W26 (2026-12-02 16:12, dima): speak: sometimes F4 (read-aloud) feels slow. when I select a new piece of text and read it aloud, it usually takes longer to start, sometimes up to a second; later read-alouds of the same piece are fast, very fast.
* FRM-281:W27 (2026-12-02 16:12, dima): I want the first read-aloud of freshly selected text to be fast too. I read aloud an incredibly large number of times each day, so every bit of speed at the start of a read-aloud truly matters to me.
* FRM-732:W1 (2026-12-02 16:15, dima, on «cut a short lead piece off the first sentence … it renders alone and starts playing while the rest renders»): yes, something like this. like a staggered approach: let the first read-aloud speak as soon as possible while the rest is processed in parallel.
* FRM-732:W2 (2026-12-02 17:04, dima, on the first-comma cut having shipped 1 Dec): I still want the optimization: a fresh F4 on newly selected text sometimes waits about a second or more, which is too long. I expected lightning-fast read-aloud in speak v2.
* FRM-291:W1 (2026-11-30 17:28, dima, his tick on clio's pick): the admin chunk takes speak's slow first sound as its first step: find where the 80 ms go, fix what is ours. (the miss: hot first audio 233 ms median over his reads of 26 Nov, against FRM-288:W42's 150 ms)
* FRM-291:W3 (2026-12-01 13:49, dima, written into the listening card): sentence 1, «She said the build was green, ⟂ but the deploy never ran.»: slightly different (tone). sentences 2, 3 and 4: same.
* FRM-291:W4 (2026-12-01 13:49, dima, written into the listening card): sentence 5, «After the meeting ended, ⟂ we walked down to the harbour and watched the boats.»: slightly different (a slight pause mid read-aloud, i think at the comma).
* FRM-291:W5 (2026-12-01 14:31, dima, o9 steer): 1. slight tone difference, both ok. 2. same. 3. same. (his 1, 2, 3 are the file's three in order: sentences 1, 3 and 5)

## ⚖️ worth it

none — fix: a faster start of the read he presses hundreds of times a day

## why

* measured 2 Dec from `~/.local/share/x-speak/daemon.err.log`, 306 reads: a fresh text's first sound p50 423 ms, p90 836 ms, max 2.6 s; a repeat 37–99 ms from the sound cache (`daemon/core/sound-cache.swift`)
* a local server renders a chunk whole before its first sound (`daemon/core/chain.swift:65`); kokoro answered 177 ms for 5 words against 521 ms for the whole sentence (30 Nov)
* since 1 Dec (658b43ab) the first sentence is cut at its first comma, but only a comma with three words on each side, or past the 40th character in a long sentence; a first sentence with no such comma stays whole, and the next chunk already renders ahead (`openAhead`, `daemon/core/speaker.swift:213`)

## proposed

* the read's first chunk is always a short lead piece: its first qualifying comma when one falls within the first \~8 words, else a cut at a word boundary after about 5 words (never inside a number, a quote or a name of two capitalised words), then the rest of the sentence renders ahead while the lead plays
* the join keeps today's comma pause for a comma cut, and no added pause for a word cut
* the log line for a read names its first chunk's word count and its first-sound time, so the gain is read off the log, before and after

## decided

* the staggered approach, his 16:15 word (W1); cloud engines keep their own cut (they stream)
* kokoro's streaming out of mlx-audio is out: it means patching the server the swap tool reinstalls at every switch

## 🎯 done test

* given a fresh selection of a long sentence with no comma, when dima presses F4, then the first word sounds about as fast as a repeat does (first sound under \~250 ms at p50 across a day's log), and the seam after the lead piece is not heard as a stumble by his ear

## out

* the cache of repeats, the marks route and the voices: unchanged
* streaming audio out of kokoro (see decided)

## refs

* the measure: wing 1, 2 Dec 16:13; the earlier cut: 658b43ab, d27f28c1 (1 Dec)

## signed

✍️ signed 2026-12-02 · body 67ae155d
✍️ re-signed 2026-12-02 — his W2 (17:04): the first-comma cut shipped 1 Dec, the \~1 s fresh F4 stays the target; first want W26, his typed line · body ed42cc6f
✏️ changed 2026-12-02 — FRM-291:W1 joins: his earlier slow-first-sound tick, its home now that FRM-291 closes, no re-sign: tiny · body ae15bd72
✏️ changed 2026-12-02 — FRM-291:W3–W5 join: his listening notes on the cut, W4 the comma pause bears on the seam, no re-sign: tiny · body d952d48e
✍️ re-signed 2026-12-02 — FRM-291:W3–W5 join (his listening notes on the cut; W4 «a slight pause mid read-aloud, i think at the comma» bears on the seam); first want W26, his typed lines · body d952d48e
✏️ changed 2026-12-03 — closed as landed, the closing word added, no re-sign: tiny · body d952d48e

## closing word

✅ done 2026-12-03, landed: the first read-aloud starts on a short lead piece while the rest renders (#191, merged 15:23), live in his daily speak since 15:45; his look o12: «sounds good so far, stays».

⸻ 🪪 cc·20261022·pm-revamp · Opus 5.5 · agent run stamp — please keep 🙏