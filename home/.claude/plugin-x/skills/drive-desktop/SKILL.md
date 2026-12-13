---
name: drive-desktop
description: Load BEFORE reading or operating a native mac app's window in any session — «agent-desktop», «click in the app», «type into Duet», «read the app's screen», «what does the window show», a game or the steamac vm window, Claude Duet, any app with no web page or cli. Not for a web page (that is drive-browser).
---

# drive-desktop — `agent-desktop` drives the mac's native apps

The binary is on the mac (`brew install agent-desktop`), reads an app through the accessibility tree and acts on it without taking focus. **The HOW is one command, version-matched — read it before the first verb:**

```bash
agent-desktop skills get desktop    # the snapshot → ref → act loop
agent-desktop skills get platform   # what macos changes
```

## the loop

- `find --app '<name>' --role <role>` or `snapshot` → an `@<snapshot>:eN` ref → `click`, `type`, `set-value` on that ref; a ref dies with its snapshot, so a new action takes a fresh one
- every call answers in ~15 ms; a whole window's tree is ~17 KB, so read the tree before any screenshot
- a reply's `delivered_unverified` means sent, never done: read the result back (a fresh `find`, or a capture)

## the traps

- an app with two windows open refuses `--app` (`AMBIGUOUS_TARGET`): take the id from the error's candidates and pass `--window-id w-<n>` alone
- a key sent to a process (`press return --app`) can type without submitting: click the app's own Send button instead
- text with quotes or several lines goes in a file, `type <ref> --stdin < file`
- the silent read of a window, no focus and no click: `screencapture -x -o -l <window number>`, the number from macos's window list (CGWindowListCopyWindowInfo); agent-desktop's `screenshot` refuses a multi-window app the same way
- accessibility is granted to the terminal it runs from (herdr today); a `PERMISSION_DENIED` is his grant in System Settings › Privacy & Security › Accessibility, never a retry
- a physical action (`hover`, `drag`, `double-click`) needs `--headed`, which takes focus: ask dima first, since it moves his screen

## the trial

[FRM-667](https://linear.app/x-com/issue/FRM-667): each real task is a line there; it closes with keep or drop against computer use.
