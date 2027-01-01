---
status: live
until: 2027-01-08
kill-read: '2027-01-01 not fired: one round so far, its report held no false «done»'
dies-when: the verdict line below is written
---

# builder-subagent — a fresh subagent builds a sealed ticket, the coder checks it

Ticket: none

**test card:** we believe a fresh subagent that builds one sealed ticket keeps the coder's own thread thin, with no more faults than the coder building it · we test it on 6 to 8 sealed tickets of one lane, starting with that lane's next ticket · we measure per ticket: finds in round 1, rounds to clean, tokens to clean (coder and builder together), refreshes of the coder a day, claims in the builder's report the diff disproves · we're right if finds and rounds are no worse than the lane's tickets of the week before, and the coder refreshes less often
**kill rule:** two builder reports that say «done» falsely and that the coder passes on
**how it runs:** one builder at a time, a fresh subagent on Opus, never a fork; a ticket whose spec stands alone, about 15 steps or more, mostly new files. small fixes, merges and repairs stay with the coder. the builder returns a commit, the commands it ran with their exit codes, what it did not run, its doubts; the coder reads the diff and runs the checks itself, with one input the builder never tried
**what it can't show:** a feel over 6 to 8 tickets, no proof; outside studies found no free gain (`docs/research-log/2026-12-24-ai-agents.md`)

## stress list
- a ticket mostly in new files — round 1 finds, tokens
- a ticket that changes shared code — what the short brief missed
- a refresh of the coder while the builder works — whether the result still lands

## rounds

### 1 · FRM-760, fewer GitHub check minutes · 24 Dec 2026

- **shape:** a sealed ticket, half new files, half a shared workflow; a brief of 45 lines beside the spec. the builder: a fresh `helper` card run on Opus 5.6, since dima's settings refuse the general-purpose agent
- **the builder:** 7.5 minutes, 18 requests, 39k tokens written, 157k put in the cache, 2.0M read from it. two commits, a test file left out because its commit would run four suites
- **its report:** no claim the diff disproves. it named its own slip, a shallow fetch that cut the shared repo's history for a moment, with the undo and a test for it, and found that three Go tests no list covers would go unrun
- **what the coder changed:** both commit messages (no blank line under the subject), those three tests at every check, two comment and doc lines
- **what two reviews found in its code:** one hole that counts, a stranger's pull request posing as a green night run, and three small ones; the coder fixed all four in a commit of about 30 lines
- **the coder's part:** the diff read twice, hostile inputs of its own, twenty runs on GitHub
- **still open:** the sixth sense's round 1, finds and rounds to clean beside the week before

## verdict
