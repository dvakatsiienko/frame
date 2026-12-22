# surface boundaries — what stays separate

**belongs here:** what stays separate and never syncs. **not here →** where a skill runs: `sys-skills`.

**An agent mutates only its own memory** — duet and cloud `cc` keep their own stores.

**Domains never merge either**: repo context, tracker context (`docs/tracker/`, TRK-nnnn) and the
fleet vocabulary are separate by design — cross-reference by pointer, never fold one into another
(the layout itself lives in `frame/AGENTS.md`). The fleet vocabulary is a bounded-context
glossary (test drive, slay, run id, CST, freebie) belonging in ONE file every surface reads —
`rules/fleet-vibe.md`, resident everywhere. Grow it lazily during real work; challenge
conflicting terms on sight; ADR only for hard-to-reverse, surprising decisions.

- 🎯 a «surfaces are out of sync» symptom → ask whether the two sides need to be two sides;
  never propose another sync mechanism. The old sync program died by deletion, and that was the
  fix.
- 🗼 `lookout` — dima's private job-hunting repo, `~/projects/lookout`, fully ours to maintain: his job sessions, research per company, the application log, the job knowledge (PK-452)
