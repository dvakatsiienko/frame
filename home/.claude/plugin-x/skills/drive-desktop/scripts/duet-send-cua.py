#!/usr/bin/env python3
"""sends one message into Claude Duet's chat through Cua Driver, proven: read back before Send, the field empty after.
usage: printf '%s' "$text" | duet-send-cua.py [channel]   with a channel it sends only when that one is open; exit 0 sent · 2 the field holds text (dima typing) · 3 never landed · 4 still there after Send · 5 no chat field on screen"""

import json
import os
import subprocess
import sys
import time

CUA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cua.sh")
FIELD = f"Message #{sys.argv[1]}" if len(sys.argv) > 1 else "Message Claude Duet"


def cua(tool, **args):
    out = subprocess.run([CUA, tool, json.dumps({**args, "session": "duet-send"})], capture_output=True, text=True, timeout=30)
    try:
        return json.loads(out.stdout)
    except json.JSONDecodeError:
        sys.exit(f"duet-send-cua: {tool} answered no json: {(out.stdout + out.stderr)[:300]}")


def stop(code, why):
    print(f"duet-send-cua: {why}", file=sys.stderr)
    sys.exit(code)


def find(pid, window, wanted):
    view = cua("get_window_state", pid=pid, window_id=window, include_screenshot=False, tree_format="elements", max_elements=2000)
    return next((e for e in view.get("elements", []) if wanted(e)), None)


def is_field(e):
    names = [(e.get(key) or "").replace("\u2060", "") for key in ("label", "placeholder")]
    return e["role"] == "AXTextArea" and FIELD in names


def value(e):
    text = (e.get("value") or "").strip()
    return "" if text.replace("\u2060", "") == FIELD else text


text = sys.stdin.read().strip()
apps = [w for w in cua("list_windows").get("windows", []) if w.get("app_name") == "Claude Duet" and w["bounds"]["height"] > 300]
spot = next(((w["pid"], w["window_id"], e) for w in apps if (e := find(w["pid"], w["window_id"], is_field))), None)
if not spot:
    stop(5, "Duet's chat field is not on screen")
pid, window, field = spot
if value(field):
    stop(2, "the field holds text already, dima may be typing")
cua("type_text", pid=pid, window_id=window, element_token=field["element_token"], text=text)
if value(find(pid, window, is_field)) != text:
    stop(3, "the text never landed whole")
send = find(pid, window, lambda e: e["role"] == "AXButton" and e.get("label") == "Send")
if not send:
    stop(4, "no Send button")
cua("click", pid=pid, window_id=window, element_token=send["element_token"])
time.sleep(1.5)
if value(find(pid, window, is_field)):
    stop(4, "the text is still in the field after Send")
print("duet-send-cua: sent, read back before Send and gone from the field after")
