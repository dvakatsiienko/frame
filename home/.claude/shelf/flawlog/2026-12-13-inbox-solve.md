# 2026-12-13 inbox-solve

flaws of the 13 Dec mini boot and inbox solve; shape: clio:flawlog

## 13:55 the credit door ran a card with Bash it was never given
- what: `credit-run.sh` passed only `--allowedTools`; under `--bare` that allows, it never restricts, so the Duet research card got Bash, Edit, Read (no WebFetch, no WebSearch) and curled pages into /private/tmp with no guard loaded
- fixed: `--tools "$CR_TOOLS"` added; probe before: Bash ran `echo PROBE_SHELL_RAN`; probe after: only Read
- still open: a bare run never offers WebFetch or WebSearch, so the crew-subagent line that names them for the credit door is wrong; web research stays on the plan
- fixed: crew-subagent already reads «no Bash, no web» for the credit door, nothing left open

read 2026-12-19 in the lowtide: the fixes landed or sit in a ticket, the rest are lessons; nothing here is owed.
