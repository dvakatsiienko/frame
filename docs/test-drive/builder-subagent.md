---
status: live
until: 2027-01-07
kill-read: 2026-12-31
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

## verdict
