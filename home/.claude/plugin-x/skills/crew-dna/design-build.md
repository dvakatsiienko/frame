# design-build — a lane that builds from a design file

read by codie and the sixth sense when the brief or spec names a design (a studio job's boards); a lane with no design never opens it.

## both

- the 🟢 boards are the source of every value; `contract.md` and `decision.md` carry intent, never a size; where a board and a note disagree, the board wins
- every value means every declaration of the element's style, paint included (gradients, each shadow layer, borders, radius per corner, opacity, `::before` and `::after`), never a chosen few: a hand-picked list leaked a bar's gradient, edges and top light (dima, 2026-12-11: «it is not allowed to make such mistakes»)
- a 1× shot hides 1 px paint: each part is compared by `bun --cwd ~/frame design:board-diff <board.html> <build url | window.png> --part '<selector>[@x,y]'…`, its 8× sheet and its list of differences; exit 1 is a miss
- 1 px off, or a paint layer missing, is a bug

## codie builds

- before a part's first edit, read its whole style off the board's html (`agent-browser get styles <sel> --json` on the board file) and build from that
- a look ask goes up only after the sixth sense's clean on its head; the card carries the 8× pairs
- a part no board draws: take what the drawn parts give, design the rest as a designer would, and say so in the look card

## the sixth sense verifies

- open the 🟢 board itself, never only codie's shots; diff every touched part's whole style (web) or its 8× crops and pixel runs (a native app such as herdr), before any look ask
- a difference is a P1; a part not yet compared is ⬜, never a pass
