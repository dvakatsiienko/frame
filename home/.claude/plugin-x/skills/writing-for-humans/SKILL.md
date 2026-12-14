---
name: writing-for-humans
description: >
  Load EVERY time a message for a human is about to be written — Dima says «write an email»,
  «reply to this», «compose a message», «answer the recruiter», pastes a message asking for a
  response, or an outward-facing text (health update, announcement, readme prose) is about to
  ship; and «frame» before a text of his own. Not for answering dima's own question in the chat, nor for our own tickets, docs or
  memory.
---

# writing-for-humans

The front door to humanize (dima, 2026-09-27: «writing-for-humans is an alias for humanize»): every run loads `humanize:ai-check` AND `humanize:humanize`, no condition, any length.

The output is a message a real person reads without smelling a robot. Dima is the validator of
record; detectors are directional signals only ([references/sources.md](references/sources.md)).

## The process

1. **Pick the register.** `casual` (chats, messengers, friends) or `professional` (email,
   job-related, strangers). Unstated → infer from the destination and say which you picked.
2. **Reset the voice.** Whatever output style or fleet formatting is active in the session, the
   draft ignores it — no fleet emoji prefixes, no bullet skeletons, no lowercase law, no ➡️
   lines. The draft obeys only this skill and the register.
3. **Draft in Dima's voice, not «a human» voice.** Read
   [references/dima-voice.md](references/dima-voice.md) first — few-shot samples and the tell
   list. Rewriting an AI-shaped draft never fully escapes the footprint; drafting in-voice from
   the start is the lever this skill exists for. A job message (an apply, a recruiter reply,
   a founder note) also reads `~/projects/lookout/style.md` § outreach-message-style first: the
   shape his own edits taught, which wins over the samples where they differ.
4. **Check, then humanize — both, every draft, any length.** Load `humanize:ai-check` with the
   Skill tool and score the draft. Then load `humanize:humanize` and run its pass: repair every
   spot the check scored 1 or higher, targeted, not wholesale; nothing scored → the pass still
   runs and says «no changes». Re-score once after the repair.
5. **Verify when the message matters** — job mail and anything with an audience. two lanes: `humanize:ai-check`'s forensic score first, then the manual
   gold gate — [pangram.com](https://www.pangram.com) (2,000 words/day free, the accuracy leader),
   run by Dima's hand, never automated. print lane 1, hand the draft to Dima; disagreement between
   the two is itself signal; light editing swings
   every detector 15–30 points. This step alone may be
   skipped for a two-line chat reply; step 4 never is.
6. **Hand over fenced.** The final draft ships in a copy fence with a destination ribbon.
   Done when the reply's skills line names both `humanize:ai-check` and `humanize:humanize` — a
   missing name means the pipeline did not run — and the draft reads like the samples.

## Register notes

- **casual** — short, warm, lowercase-friendly, an emoji where Dima would put one, contractions
  everywhere. It may trail off. It never wraps up with a summary sentence.
- **professional** — full sentences, correct casing, still direct and human: no «I hope this
  email finds you well», no «I am writing to», open with the point. Warmth through specificity,
  not through formulas.

## The frame keyword

- «frame» before a text of his = edit it out of the frame: cut the habitual «i», «i'm», «i've»; keep the tactical ones (ownership, a call, a real doubt). his words: «stay outside the frame, and appear suddenly, tactically, when it matters» (dima, carried from his claude.ai memory 2026-12-14)
- the rest of his text stays his: only the frame pass, then steps 4 and 6

## Standing grants

- Health updates and the gazette's outward texts may be proxied through this skill — Dima's
  standing word, given because the first health updates read «machinic».
- The voice corpus is Dima-owned: he refreshes [references/dima-voice.md](references/dima-voice.md)
  samples; agents fix only mechanical rot (dead links, renames) there.
