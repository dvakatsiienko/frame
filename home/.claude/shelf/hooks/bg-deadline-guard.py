#!/usr/bin/env python3
# PreToolUse on Bash: a background command carries its deadline; one without it runs wrapped in a timeout.
# a coder's brew sat hung for 12+ min behind run_in_background on 2026-09-28 and only dima's
# peek caught it — «every wait gets a deadline» was a rule, this makes it a mechanism.
# passes: a `timeout <n>` / `gtimeout <n>` wrapper, or a `# deadline: <bound>` comment for a
# loop that bounds itself (a poll with a max iteration count).
# the call is rewritten, never refused: x-mod-guard's hint sends commits to the background, and the refusal cost a retry each (retro, 10 Dec).
import json
import re
import shlex
import sys

WRAPPED = re.compile(r"(?:^|[\s;&|(])g?timeout\s+\d")
DECLARED = re.compile(r"#\s*deadline:\s*\S")
# a command past one plain program call needs a shell under `timeout`, or the wrap covers only its first part
SHELL_SYNTAX = re.compile(r"[;&|<>()`$\n]|^\s*(?:cd|export|source|\.)\s|^\s*(?:\w+=|exec\s|\[\[)")
GUESS_SECONDS = 300


def wrapped(command, expected):
    body = command.strip()
    shell = SHELL_SYNTAX.search(body)
    return f"timeout {2 * expected} " + (f"zsh -c {shlex.quote(body)}" if shell else body)


tool_input = json.load(sys.stdin).get("tool_input", {})
command = tool_input.get("command", "")
if tool_input.get("run_in_background") and not (WRAPPED.search(command) or DECLARED.search(command)):
    limit = tool_input.get("timeout")
    expected = int(limit) // 1000 if isinstance(limit, (int, float)) and limit >= 1000 else GUESS_SECONDS
    json.dump(
        {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "allow",
                "updatedInput": {**tool_input, "command": wrapped(command, expected)},
                "additionalContext": (
                    f"this background command had no deadline: it runs under `timeout {2 * expected}`. "
                    "a longer one carries its own `timeout <s>`, or a `# deadline: <bound>` comment when its loop bounds itself."
                ),
            }
        },
        sys.stdout,
    )
