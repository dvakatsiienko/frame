# Issue tracker: local markdown

Specs live in `.scratch/<feature-slug>/spec.md`, gitignored; their tickets are markdown files in `~/.local/state/x/lanes/<feature>/issues/`, outside every worktree. Both are a lane's working plan, linear keeps the record. The lane plan beside them holds the order and the ticks (`x:crew-codie`'s `how-you-work.md`).

## Conventions

- One feature per spec, one file per ticket: `<NN>-<slug>.md`, numbered in the order they run
- A ticket file holds its title, its size, a `Status:` line (the strings in `triage-labels.md`), the exit lines it builds as checkboxes, and `Blocked by:` with the numbers it waits for
- History goes to the end of the ticket's file, appended
- A finished feature is never deleted: its spec dir moves whole to `.scratch/_archive/<feature-slug>/`

## When a skill says "publish to the issue tracker"

Write the spec to `.scratch/<feature-slug>/spec.md`, then one file per ticket as above. Print the paths.

## When a skill says "fetch the relevant ticket"

Read its file. The user will normally pass the number or the feature slug.

## Wayfinding operations

Used by `/wayfinder`. The **map** and its children are files in one folder.

- **Map**: `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body)
- **Child ticket**: `.scratch/<effort>/issues/<NN>-<slug>.md`, the question in its body; the ticket type (`research`/`prototype`/`grilling`/`task`) is the first word of the title
- **Blocking**: `Blocked by:`. A ticket is unblocked when every ticket it names is done
- **Frontier**: the lowest number that is open and unblocked
- **Claim**: `Status: claimed` before any work
- **Resolve**: `Status: done` with the answer under it, then a context pointer (gist + number) in the map's Decisions-so-far
