#!/usr/bin/env python3
# PreToolUse on Bash: a background command carries its deadline, or it does not run.
# a coder's brew sat hung for 12+ min behind run_in_background on 2026-09-28 and only dima's
# peek caught it — «every wait gets a deadline» was a rule, this makes it a mechanism.
# passes: a `timeout <n>` / `gtimeout <n>` wrapper, or a `# deadline: <bound>` comment for a
# loop that bounds itself (a poll with a max iteration count).
# the refusal quotes the caller's own command wrapped, ready to copy: a retry costs one paste.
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
                "permissionDecision": "deny",
                "permissionDecisionReason": (
                    "a background command needs a deadline, or a hang runs unseen. "
                    f"retry it as (2× an expected {expected} s; change the number to 2× your own guess):\n\n"
                    f"{wrapped(command, expected)}\n\n"
                    "an alias needs its real program there; or add a `# deadline: <bound>` comment when the loop bounds itself."
                ),
            }
        },
        sys.stdout,
    )
