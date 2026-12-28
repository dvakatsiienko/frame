---
name: guide-code
description: Load EVERY time you are about to write, edit, refactor or review source code — a .ts/.tsx/.swift/.sh/.py file, a function, a test, a script, a hook — BEFORE the language-specific guides. Not for settings dialogs, snippets, raycast/app configuration, tickets or prose — markdown docs, `AGENTS.md` and memory files included.
---

# Code Guide

The values every language shares. `guide-typescript`, `guide-react` and their siblings refine;
these govern.

## Less is better

The best version of a change leaves the least behind. Volume is not progress; a diff that
removes more than it adds is usually the stronger one.

Reach for, in order:

1. **Delete it.** Code that isn't there needs no tests, no docs, and cannot break.
2. **Derive it.** A fact computed from what exists cannot drift; a hand-maintained list always
   will.
3. **Inline it.** One obvious place beats an abstraction used twice.
4. **Then write it** — the smallest thing that does the job.

Applies to everything countable: files, dependencies, options, verbs, layers, config keys,
branches, lines. **Before adding, ask what it removes** — a change that only adds needs a
reason a subtraction couldn't cover.

Calls this decides:

- A rare operation gets a documented one-liner, not a command.
- A wrapper that only forwards arguments gets deleted, not renamed.
- A config option is a decision you failed to make — pick the default, delete the knob.
- Two ways to do one thing means one is wrong; find out which.

**Less is not fewer characters.** Terse names and clever one-liners spend the reader's
attention to save your keystrokes — that's more, not less. Minimise what a reader holds in
their head.

## File size

- **Do not grow a source file past 1,200 lines** (about one Read): the new concern gets its own module.
- **1,200–2,000 only with a `size:` line** in the first 10 lines saying why; no file starts past 2,000.
- **An exception shares state too tightly to cut**: a split needs a god object or a hot-path call.
  TypeScript's `checker.ts` is the model:
  `// size: one closure over the checker's shared state, kept whole for speed`
- `script/lib/code-size.test.ts` holds it over ts, tsx, js, go and sh, tests included; a giant's capped row rises only on dima's word.

## Complete means whole

- **Reverse states.** A way in ships with the way out and the way to see it — snooze needs
  unsnooze, close needs reopen. A one-way door is a bug.
- **Every entry point.** Before calling a change done, name the other paths reaching the same
  behavior — the most common defect is a fix that works only where you tested it.
- **One rule, one reader.** A rule read in two places goes through one function; two lists of the same
  thing drift, and the next fix lands in only one.
- **Every use site.** Before a rename or a change to a shared name, find every caller with grep.
- **Agent-friendly by default.** Every shipment keeps its project files (`AGENTS.md`, `FTR.md`, README) current with the code, the code tidy, no half-scrapped files, unless the design rules it out (dima, PK-449).
- **Smallest proof.** A commit runs typecheck and the tests its change reaches. A whole suite runs once on the
  finished work: `bun run test:piece` in frame, else test queue or CI; never unasked.
- **A red proof edits the existing line.** Prove a test by mutating the line it reads, never by adding a sibling
  key — the last of two keys wins, so the test reads «hollow» when it is not.
  `x verify red <file> <anchor> <replacement> <test>` runs the test on the file as it is, then on the swap, off the
  real tree; exit 0 only on green, then red. `--pairs` for many lines, `-- <command>` for another runner.
- **A red proof covers each allow, exemption and parse branch**, not only the refusal branch — a parser or
  lint tries ten hostile inputs (`--flag=true`, a spread, a quote) before its first green, few kept.
- **A rule that must hold starts as an allow-list** — the short list of what may pass; a list of what may not leaks a hole per round.

## Tests stay cheap

One badly shaped suite fills the Mac alone, whatever the number of agents.

- **Few processes.** Pure logic is tested with none; the tests of one file share one start.
- **No real waiting.** A wait gets a short limit the test sets itself.
- **Nothing twice.** A new test proves what no type, live run or older test does (`rules/code.md` § tests); extend one
  first. A feature that goes takes its tests.
- **Nothing left behind.** A process a test starts dies with the test, on a failure too.
- **A cost that turns red.** A suite that can fill the Mac has a cpu limit. A test that times out and runs again is
  built wrong: reshape it, never raise the limit.
- **A test reads fixtures, never live state** — no real `origin/main`, no real registry.
- **A test that spawns a paid or networked script runs a copy with the spender stubbed**, never the
  real path.

## state

code that holds state reads [state.md](references/state.md) first: one owner per fact, named states, changes only through events, a timer that dies with its state; code that waits on time or reads events also reads [review-lessons.md](references/review-lessons.md).

## hotkeys

any key in any app, its code or its choice, reads [hotkeys.md](references/hotkeys.md) first: one table a page, what `esc`, `⏎` and `tab` do everywhere, how keys are shown.

## a trap that costs hours

- **a UI order lives in an array, never in object keys.** a formatter's key sort reorders an
  object silently, and the columns move with it.

**Completion criterion:** the diff was walked against the ladder — what got deleted, derived,
or inlined before anything was written — and a change that only adds names the reason. One
sentence in the report, not a section.
