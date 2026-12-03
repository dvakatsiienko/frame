lane: side
repo: frame

## wish

* FRM-726:W1 (2026-11-30 14:16, dima, written on his shot): after triple click on a text inside mini quill
* FRM-726:W2 (2026-11-30 14:17, dima): mini quill wisp: it selects text «behind» the annotation popup.
* FRM-726:W3 (2026-11-30 17:52, dima, on his shot `~/.local/state/looks/FRM-726/1752-dima-spot.jpg`): right here. «tripple clicked right here» (inside the note box's text field, on his typed words) and «this got selected» (the reply's line behind the box, to its right on the same row, beside the words selected in the field).
* FRM-726:W4 (2026-12-01 14:45, dima, o8 steer, on the probe window): for now my drafts survive, and the second herdr window on the side screen is better. ideally it would not steal my focus, though.
* FRM-726:W5 (2026-12-01 16:05, dima, on «wing 1's tab was closed again at about 15:56, this time by our own probe»): prevent it from happening again, please.
  * → what happened (1 Dec 15:56): the probe window on a scratch home shares herdr's core with his window; a probe script's close command read the core's focus, which sat on wing 1, and the script clicked «Close tab» in the confirm without reading its title
  * → the prevention, in code, before any further probe run (frame #206, its own commit and review): the kit refuses a close, a kill or a closing key unless its target is a tab or terminal this probe run created; the core's focus is never a target; a confirm's button is clicked only after its title names a probe-made tab; an empty id lookup stops the run

## ⚖️ worth it

none — fix: a wisp in the chat he uses all day

## why

* his 14:16 shot shows the typed note selected in the note box and, under the popup, a paragraph of the reply selected at the same time
* a triple click in the note box of an annotation selects the note's words and, under the popup, a paragraph of the reply; the stray selection then feeds the copy menu and the next annotation

## decided

* ours, not herdr's (the herdr codie's bare probe, 30 Nov 14:21): a box that stops presses over a selectable paragraph, holding the same text field, selected only the field's words; 5 box presses, 0 reports from behind (`~/.cache/herdr-probe/data/probe-occlude-log.jsonl`)
* the next probe names our layer: the same box over a paragraph in a nested view, then in a virtual list row; it rides the proof session of the follow pause ([FRM-723](https://linear.app/x-com/issue/FRM-723))
* proven by automated clicks in the probe window before any look of his (FRM-723:W6–W8)
* order: right after FRM-723, by the same codie, so everything about text selection is finished at once (dima, 30 Nov 18:46, PK-346:W149); the build opens with the probe of a text field over a reply in a nested view and a virtual list row, no clipboard in any probe

## 🎯 done test

* given an open note box over a reply, when he double or triple clicks the text he typed in it, then only the note's words are selected and nothing behind the popup is

## refs

* his shot: `~/Library/Application Support/CleanShot/media/media_EGPDKjDbsk/CleanShot 2026-11-30 at 14.16.05.jpg`

⸻ 🪪 cc·20261022·pm-revamp · Fable 5.2 · agent run stamp — please keep 🙏

## signed

✍️ signed 2026-11-30 · body 1b257264
✏️ changed 2026-12-01 — W4, the probe window should not steal his focus, no re-sign: tiny · body eaa8840b
✏️ changed 2026-12-01 — W5, his word after the probe closed wing 1: the kit acts only on what it made, no re-sign: tiny · body e937200e
✏️ changed 2026-12-03 — closed as stale, the closing word added, no re-sign: tiny · body eaa8840b
👀 look sent 2026-12-02

## closing word

✅ done 2026-12-03, stale: its pr #200 merged 2 Dec after a clean round 2; the stray selection behind the reply is herdr's own bug, [herdr-app#1640](<https://github.com/herdrdev/herdr-app/issues/1640>), and dima's o1 said no workaround, so nothing is left to build here.

⸻ 🪪 cc·20261022·pm-revamp · Opus 5.5 · agent run stamp — please keep 🙏