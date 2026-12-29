---
status: live
until: 2027-01-11
kill-read: 2027-01-04
dies-when: the verdict line below is written
---

# dictation-handy — Handy, free offline dictation, as the backup for Wispr Flow

Ticket: none

dima, 28 Dec 2026: my Wispr subscription runs out tomorrow, so I look for a backup; from what I saw, Handy is if not the best free alternative to Wispr. I test drive it.

**test card:** we believe Handy can carry his daily dictation for free · we test it by his normal prompts into herdr, Chrome and Duet once Wispr stops · we measure the seconds from key release to text, the words he has to fix in a prompt, and the apps where the text doesn't land · we're right if after a week he dictates with it without reaching back for Wispr
**kill rule:** he goes back to typing or to Wispr on two days of the first week, or our fleet names stay misheard after his word list is in

## what is installed

- 0.10.3, the developer's own build of 22 Dec (run 50936569657, pull request 2559), signed and notarized by the same developer as the release: the released 0.10.3 gets stuck at its permission step on macOS 27.3, and his Mac is on 27.3.1 ([issue 2546](https://github.com/cjpais/Handy/issues/2546))
- the app itself comes back to normal releases with the first one after 0.10.3

## known before the first use

- pasting by itself needs macOS's «System & App Protection Override» in full, «Choose Apps» is not enough; without it the text is copied and he presses ⌘V
- in the Claude Duet app the text doesn't paste by itself for some people ([issue 2677](https://github.com/cjpais/Handy/issues/2677))
- ⌥Space is its key; superwhisper holds the same one when it runs
- the raw words are pasted as spoken; Wispr's clean-up of a sentence is a separate step here (⌥⇧Space, needs a model wired)

## stress list

- plain English prompt into herdr — seconds to text, words fixed
- fleet names (clio, codie, chords, trophy-sys) — misheard before and after the word list
- a long dictation, over a minute — seconds, lost words
- Duet's message box — lands or not
- a Ukrainian sentence — readable or not

## rounds

- 2026-12-28, setup and first dictations by dima: works, pasting allowed, the model is Parakeet Ultra. miss: his music went silent on each dictation. cause: `mute_while_recording` was on, and the AirPods' own mic was used, which drops their sound to call quality. fix: mute off, the MacBook's mic picked. his ear, 16:1x: «nice! ty.», the music plays on. no seconds measured yet

- 2026-12-28 16:17, he counts from 1 to 20 while he walks from the keyboard to the kitchen and back: Wispr got all 20, Handy lost 7 to 18. cause: the recording was 33 s and only 11 s were kept, `vad_enabled` threw the quiet speech away as silence; the MacBook's mic also stood at 34 % (the kept part: mean -49 dB). fix: `vad_enabled` off, the mic at 80 %. waits for the same walk again

- 2026-12-28 16:23, the same walk with `vad_enabled` off and the MacBook mic at 80 %: all 20 spoken numbers left a word, 18 right, «ten» came out as «and», «twenty» as «twelve». before: 12 lost. grade: good enough as a backup, Wispr still cleaner (20 of 20)

- 2026-12-29, clean-up by the Mac's own model (`apple_intelligence`), called the way Handy calls it, off his window: 0.6 to 2.5 s for a message, three prompts tried on 17 of his real dictations, then the best one on 48 unseen: «question mark», «slash», herdr, codie and Claude Desktop come out right, but 14 of 48 came back with a word changed, dropped or added; two whole messages were replaced by an example out of the prompt, two lost whole sentences, one was refused as «unsafe content». grade: not switched on, it loses his words. the door left: exact swaps with no model, in Handy itself once [pull request 2711](https://github.com/cjpais/Handy/pull/2711) or [1533](https://github.com/cjpais/Handy/pull/1533) lands, or a small local script behind its «Custom» provider

## verdict
