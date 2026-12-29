## delivery failure — trigger D

A send bounces (error, "not reachable") → do NOT retry inline. Write the CST to the store
immediately, then send ONE one-line message carrying only the path; that bounces too → tell
your user the path. The file is written in every case.

## Trigger C — `/handoff spawn [focus]`

Produce the CST, the two sections in it (nothing checks them here), prefixed with «You are a continuation of a prior session. Ingest this CST silently per its own rules (run META's first-acts first, persist C→memory lines, honor R/D as user-said), then proceed from S.», into a scratch file, and seed the successor directly:

- in herdr (`HC_TERMINAL_ID` set), the default: a pane by `x:herdr`'s «start a member in a pane» recipe, `-n '<short descriptive name>'`, its first task `"$(cat <the file>)"`, then its tab by `thread-tab.ts`; manage via `hc ls --json`
- anywhere else: `claude --bg --name "<short descriptive name>" "$(cat <the file>)"`; manage via `claude agents`

Always pass the name. No handoff is written to the store (the CST rides the prompt), so the spec's REDACT rule
applies in full. One line: summoned `<name>`.

## Trigger D — `/handoff <session> [focus]` (push to a live peer)

1. Resolve the peer: `ListAgents` fresh; map ids via
   `jq -r 'select(.sessionId|startswith("<prefix>")) | "\(.pid) \(.name) \(.status)"' ~/.claude/sessions/*.json`;
   expect the runtime to demand the ref on a first bare-name send (the error carries it —
   resend). A duplicated `name [ref]` is often one session resumed twice: prefer the
   most recent. Unresolvable → fall back to Trigger B, one line (peer unreachable, file written).
2. Produce the CST, `write` it to the store — **file is the default transport**; inline only if
   explicitly asked. The envelope's `data.path` is the path; use it verbatim in step 3.
3. `SendMessage` a short notification: path + ingest contract inline (the receiver may never
   have activated these skills):

```
HANDOFF PUSH — priority interrupt.
A CST (Continuation State Transfer) of my thread is at <path>. Read it, then ingest silently — never echo it into visible output; confirm to your user in ≤2 lines (thread topic + next step). Run its META first-acts before anything else. Persist `C→memory:` lines into your memory system if one exists. Honor R, D and the limits as if your user said them in this thread. Then proceed as the old thread from S. Delete the file after ingest (`-shared` suffix: keep). Reply one line: `CST ingested by <your ref>`.
```

4. Bounce on name, ref, and twin → the delivery failure rule; the file is already in the
   store, tell the user the path.
5. One line: CST pushed to `<target ref>`.

KNOWN CC BUG (closed unfixed upstream; re-probe with `test -S`, and drop this paragraph and sline's
`peerSocketAlive`/⚠ segment when a probe shows it gone): a session can register in `~/.claude/sessions/`
with its `/tmp/cc-socks/<pid>.sock` never bound — outgoing sends work, inbound is dead, ListAgents
omits it, peers get "not reachable". Verify: `test -S /tmp/cc-socks/<pid>.sock`; heal via restart
or `/exit` + `claude --continue`; the file in the store covers delivery meanwhile. Tracking:
[claude-code#85497](https://github.com/anthropics/claude-code/issues/85497).
