# a stacked lane — read only when the brief says `pr mode: stacked`

each layer gets its one ci review, last (dima, 2026-11-05).

stacked prs are adopted and parked (`docs/test-drive/stacked-prs.md`): a plain pr is the default, a stack only on a brief that names one.

- one layer per dependent part, each its own branch and pr: `x lane pr-open --base <the layer below>`; the bottom layer goes onto main; each layer stays one concern, reviewable alone
- once the layers are open, `x lane stack link --apply` links them and `x lane stack view` reads them back
- a layer sitting local: `x lane gate --held` before any rebase, so a purpose lint red never waits for one
- main moved or a lower layer changed: restack, never merge main into an upper layer — `x lane restack`, until it lands `x lane rebase-main` per layer bottom-up; here § 4's «never a rebase of a pushed branch» is lifted for your own layers only (dima, 2026-10-23)
- a fix that belongs to a lower layer lands there, then the stack restacks; a scope add on a lower layer's code that arrives once sixth sense has cleaned that layer lands on the top layer instead (FRM-423)
- clio merges the stack in one call; you never merge a layer
- at every layer's land, your retro gains a «stack» block apart from its 12 lines: the layer and its size, the hand steps only the stack cost (restacks, retargets, re-reviews) with their minutes, and your verdict in plain words — did the stack help or get in the way, would you pick it again
