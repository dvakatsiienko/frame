---
name: drive-desktop
description: Load BEFORE reading or operating a native mac app's window in any session — «agent-desktop», «click in the app», «type into Duet», «read the app's screen», «what does the window show», «check the Mac app's UI», «Cua Driver», a game or the steamac vm window, Claude Duet, any app with no web page or cli. Not for a web page (that is drive-browser).
---

# drive-desktop — `agent-desktop` drives the mac's native apps

The binary is on the mac (`brew install agent-desktop`), reads an app through the accessibility tree and acts on it without taking focus. **The HOW is one command, version-matched — read it before the first verb:**

```bash
agent-desktop skills get desktop    # the snapshot → ref → act loop
agent-desktop skills get platform   # what macos changes
```

## Cua Driver first, on trial

every job tries Cua first and logs its round in `~/frame/docs/test-drive/cua-driver.md`; a job it can't do goes to `agent-desktop` below, logged too.

- it sees, presses, hovers, drags and records any Mac window behind his own: [references/cua.md](references/cua.md), read before any check of a native UI
- `scripts/cua.sh <tool> '<json>'` starts its server when needed; the how: `cua-driver describe <tool>`
- `list_windows` → `get_window_state` with `pid`, `window_id`, `"include_screenshot":false` and a `query` (a few lines back; a whole tree needs `"max_elements":2000`, else it stops at 250) → `click`, `type_text`, `set_value` with that read's `element_token`; one `session` name on every call
- «unverifiable» is no failure: read the result back
- a message into Duet: `scripts/duet-send-cua.py`, the text on stdin
- 🚫 `kill_app`, `clipboard_write`, `cua-driver update`: his apps and clipboard are his, the version is pinned

## the loop, agent-desktop

- `find --app '<name>' --role <role>` or `snapshot` → an `@<snapshot>:eN` ref → `click`, `type`, `set-value` on that ref; a ref dies with its snapshot, so a new action takes a fresh one
- pass your own `--session <name>` on every call: a shared store evicts refs
- every call answers in ~15 ms; a whole window's tree is ~17 KB, so read the tree before any screenshot
- a reply's `delivered_unverified` means sent, never done: read the result back (a fresh `find`, or a capture)
- a message into Duet's chat goes by `scripts/duet-send-cua.py`, never by hand: it reads the text back before Send and the empty field after, exit 0 only when both held

## the traps

- an app with two windows open refuses `--app` (`AMBIGUOUS_TARGET`): take the id from the error's candidates and pass `--window-id w-<n>` alone
- a key sent to a process (`press return --app`) can type without submitting: headless `return` and `escape` are an accessibility action on the focused field, not a keystroke, and a cmd, ctrl or alt combo to a background app sends nothing; so a send clicks the «Send» button ref (Duet: Return sent nothing)
- text with quotes or several lines goes through `type <ref> --stdin`, fed by `printf '%s' "$text"`: `--stdin` keeps a trailing newline, and most files end in one; cap 10,000 bytes
- in a web or Electron field a headless `type` can answer ok and insert nothing ([#953](https://github.com/vercel-labs/agent-desktop/issues/953)): read it back
- the silent read of a window, no focus and no click: `screencapture -x -o -l <window number>`, the number from macos's window list (CGWindowListCopyWindowInfo); agent-desktop's `screenshot` takes `--window-id w-<n>` the same way, and fails for a window on another Space
- accessibility is granted to the terminal it runs from (herdr today), Screen Recording too for a screenshot; a `PERM_DENIED` is his grant in System Settings › Privacy & Security, never a retry
- a physical action (`hover`, `drag`, `double-click`) needs `--headed`, which takes focus: ask dima first, since it moves his screen; a point click with no ref stays headless as `mouse-click --window-id <id> --window-xy X,Y`, which refuses a click that opens a menu or dialog
