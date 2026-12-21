#!/usr/bin/env python3
# Stop hook: reads the reply that just ended and logs every shape the output-format rules ban.
# it never blocks: a re-prompt reprints a reply dima already read (dima, 2026-10-14, o94). every miss is logged and returns
# as one reminder line on the next prompt (`--prompt`, a UserPromptSubmit hook). `bun reply-check:report` reads the log.
# the exceptions, each refusing the turn end once: a round left out of the closing message (dima, 2026-11-09, o95; FRM-495),
# and a codie's promise of more work with no wait named (FRM-745).
import json
import os
import re
import sys
import time
from urllib.parse import unquote

LOG = os.environ.get("REPLY_CHECK_LOG", os.path.expanduser("~/.local/state/reply-check.tsv"))
REMIND_DIR = os.environ.get("REPLY_CHECK_REMIND", os.path.expanduser("~/.local/state/reply-check-remind"))

FENCE = re.compile(r"```.*?```", re.S)
URL = re.compile(r"https?://\S+")
TABLE_SEPARATOR = re.compile(r"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$", re.M)
INLINE_CODE = re.compile(r"`[^`\n]*`")
MIDDOT = re.compile(r"\w[^\n·]*\s·\s[^\n·]*\w")
HASH = re.compile(r"(?<![\w/.-])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}(?![\w/.-])")
REPORT_STAMP = re.compile(r"📄[^\n]*?\b(\d{1,2}):(\d{2})\b")
# a crow wake is a Stop-hook side effect, never a block: a 🔭 line naming it read as a hang (dima, 2026-10-10)
WAIT_ON_CROW = re.compile(r"^\s*🔭.*\bc?crow\b.*$", re.M)  # read-both: ccrow too
GRILL_ANSWER = re.compile(r"^\s*Q\d+\s*[:\-–]?\s*[a-e]\b", re.M)
GRILL_HEAD = re.compile(r"^🔥 grill:.*$", re.M)
GRILL_QUESTION = re.compile(r"^(\d+)\. \*\*", re.M)
ASK_NUMBER = re.compile(r"\bQ(\d+)\b")
# a link the desktop pane opens: no scheme, no #anchor; the pane resolves it from the session's folder (dima, 2026-10-11, o125)
LOCAL_LINK = re.compile(r"\]\((?![a-z][a-z0-9+.-]*:|#)([^)\s]+)\)")
LINE_SUFFIX = re.compile(r":\d+(?::\d+)?$")
HOME = os.environ.get("REPLY_CHECK_HOME", os.path.expanduser("~"))
# while dima owes clio an answer, her 🔭 names him (o45; missed twice on 10-12 after it was set)
WAIT_LINE = re.compile(r"^\s*🔭.*$", re.M)
# an internal id dima cannot read cold: an orbit ask, a pocket item, a letter-digit label (o54: o56, PK-50, I7); a grill's
# `Q1` is its own label, printed with its question in the same reply
INTERNAL_ID = re.compile(r"(?<![\w/.#-])(o\d{1,4}|[Pp][Kk]-\d{1,4}|[A-PR-Z]\d{1,2})(?![\w/-])")
# glossed: words right after it in brackets, after a colon or a dash, or a comma appositive («PK-219, the cli wish»), at least two of them;
# or the id itself in brackets after its meaning («the cli wish (PK-219)»), the shape a reply to dima takes
GLOSS_AFTER = re.compile(r"^\s*(?:\(|:\s|[—–-]\s|=\s|,\s+(?:the|your|my|our|a|an)\s)\s*[^\s)]+\s+[^\s)]+")
MD_LINK_LABEL = re.compile(r"\[[^\]]*\]\([^)]*\)")
# a can't with no command beside it is an inference dressed as a fact (two unproven can'ts on 10-13: PK-98, the hook claim)
CANT = re.compile(r"\b(?:can't|cannot|can not|impossible)\b", re.I)


def dead_links(prose: str, roots: list[str]) -> list[str]:
    # the event's cwd follows each Bash cd; the launch folder does not, so a link resolving from either one passes
    dead: list[str] = []
    for m in LOCAL_LINK.finditer(prose):
        target = os.path.expanduser(unquote(LINE_SUFFIX.sub("", m.group(1))))
        if not any(os.path.exists(os.path.join(root, target)) for root in roots):
            dead.append(m.group(1))
    return dead


def unglossed(prose: str) -> list[str]:
    # each id judged at its first use only; a link label is its own gloss, inline code is a machine string
    text = INLINE_CODE.sub("", MD_LINK_LABEL.sub("", prose))
    seen: set[str] = set()
    bare: list[str] = []
    for m in INTERNAL_ID.finditer(text):
        token = m.group(1)
        if token.lower() in seen:
            continue
        seen.add(token.lower())
        if not GLOSS_AFTER.match(text[m.end():]) and not text[: m.start()].rstrip().endswith("("):
            bare.append(token)
    return bare


def session_name(session: str) -> str:
    folder = os.path.join(HOME, ".claude/sessions")
    for entry in os.listdir(folder) if os.path.isdir(folder) else []:
        try:
            with open(os.path.join(folder, entry)) as f:
                record = json.load(f)
        except (OSError, json.JSONDecodeError):
            continue
        if record.get("sessionId") == session:
            return str(record.get("name") or "")
    return ""


def open_asks(session: str) -> int:
    # the asks x-mod-stash mirrors for its board: dima's unmarked ones, under a day old, from the newest store file
    entry = store_entry(f"asks:{session}")
    if time.time() * 1000 - float(entry.get("at") or 0) > 24 * 3600 * 1000:
        return 0
    items = entry.get("items")
    if isinstance(items, list):
        return sum(1 for item in items if isinstance(item, dict) and not item.get("mark"))
    return len(entry.get("asks") or [])


def store_entry(key: str) -> dict:
    folder = os.path.join(HOME, ".claude/plugins/store")
    files = [os.path.join(folder, f) for f in os.listdir(folder) if f.startswith("x-mod-stash_")] if os.path.isdir(folder) else []
    if not files:
        return {}
    with open(max(files, key=os.path.getmtime)) as f:
        return (json.load(f) or {}).get(key) or {}


# a sentence ends at . ! ? (past a closing ** ) » " ”), never inside inline code or after e.g., i.e., vs., etc.
SENTENCE_END = re.compile(r"(?<!\be\.g\.)(?<!\bi\.e\.)(?<!\bvs\.)(?<!\betc\.)(?:(?<=[.!?])|(?<=[.!?][)»\"”])|(?<=[.!?]\*\*))\s+")
# a line opens a new unit only as a list item, a heading or an emoji lead; any other line continues the one above
UNIT_START = re.compile(r"^\s*(?:[-*+•]\s|\d+[.)]\s|#|[^\w\s`(«\"'*\[])")


def sentences(prose: str) -> list[str]:
    masked = INLINE_CODE.sub(lambda m: re.sub(r"\s", "\x01", m.group(0)), prose)
    units: list[str] = []
    for para in re.split(r"\n\s*\n", masked):
        for i, line in enumerate(para.split("\n")):
            if i and units and not UNIT_START.match(line):
                units[-1] += " " + line.strip()
            else:
                units.append(line)
    return [s.replace("\x01", " ") for u in units for s in SENTENCE_END.split(u) if s.strip()]


# a claim is cleared by a check inside its own sentence only: a source in another sentence never covers it (crow, 2026-11-02).
# the check may be told in plain words («I ran it», «I tried»); `unevidenced` then asks for the call behind «I checked»
PLAIN_CHECK = re.compile(r"\b(?:i|we)(?:'ve| have)?\s+(?:just\s+)?(?:ran|tried|checked|tested)\b|\(inference\)", re.I)
def unproven_cants(prose: str) -> list[str]:
    return [m.group(0) for s in sentences(prose) if not SOURCE.search(s) and not PLAIN_CHECK.search(s) for m in [CANT.search(s)] if m]


# a page behind his sign-in has a door: the fleet Chrome he signed into (PK-349:W2639, dima 2026-12-02: «instead of making me excuses … propose to do something with an existing working tool»)
SIGNED_PAGE = re.compile(r"\b(?:log ?in|login|sign[- ]?in|signed in|browser|console|dashboard|billing)\b", re.I)
FLEET_CHROME = re.compile(r"\bfleet chrome\b|\bagent-browser\b|--cdp", re.I)
def browser_cants(prose: str) -> list[str]:
    return [m.group(0) for s in sentences(prose) if CANT.search(s) and not FLEET_CHROME.search(s) and not SOURCE.search(s) for m in [SIGNED_PAGE.search(s)] if m]


# an absolute dead end stated with no try behind it (FRM-487: «only path», «every form is down, one door left», both wrong)
DEAD_END = re.compile(
    r"\b(?:(?<!not the )(?<!n't the )only (?:door|path|way)|(?:one|last) (?:door|path|way) left|leaves? (?:just |only )?one (?:door|path|way)|no other (?:door|path|way)"
    r"|(?:every(?:thing)?|all)\b[^.\n]{0,40}?\b(?:is|are) down|nothing works)\b",
    re.I,
)
# the check that clears it: a try, a test, an inference label, or a backticked command (a cli head or a script path, never any backtick)
TRIED = re.compile(r"\b(?:i|we) (?:just )?tried\b|(?<!not )(?<!never )\btested\b|\(inference\)|`(?:(?:x|bun|pnpm|node|go|git|gh|rg|jq|claude|python3)\s[^`]*|[^`\s]*/[^`\s]*\.(?:sh|py|ts|mts))`", re.I)


def dead_ends(prose: str) -> list[str]:
    # a «quoted» claim is named, not made
    return [m.group(0) for s in sentences(prose) if not TRIED.search(s) and not PLAIN_CHECK.search(s) for m in [DEAD_END.search(GUILLEMETS.sub("", s))] if m]


GUILLEMETS = re.compile(r"«[^»\n]*»")


# a claim of «every / all / whole» wider than its check (10-16: «7 quotes stay whole», «every skill», «all the scripts exist»)
WIDE_CLAIM = re.compile(r"\b(?:nothing (?:lost|dropped|missing)|all (?:kept|landed|caught|green|exist)|every (?:one|line|file|skill|quote|check)\b[^.\n]{0,30}\b(?:caught|kept|landed|whole|pass(?:es|ed)?)|stays? whole)\b", re.I)


def wide_claims(prose: str) -> list[str]:
    return [m.group(0) for para in re.split(r"\n\s*\n", prose) if "`" not in para for m in [WIDE_CLAIM.search(para)] if m]


# a claim of how a door works (an api, a cli, a sync, an auth path) needs the file:line, command or doc it was read from beside it
# in the same paragraph (PK-224, FRM-429): inline code, a link or a url is the source
DOOR_NOUN = r"(?:api|cli|mcp|plugin|sync|auth(?:entication)?|endpoint|door|connector|webhook)"
DOOR_CLAIM = re.compile(
    rf"\b{DOOR_NOUN}\b[^.\n]{{0,50}}\b(?:takes no|needs|requires|only (?:takes|accepts|supports|works|reads|writes)|never (?:reads|writes|syncs|takes)|(?:does not|doesn't|cannot|can't) (?:support|take|read|write|sync|reach|accept)|has no (?:way|door|access)|is limited to)\b",
    re.I,
)
# a source is a link, a backticked command (a cli head) or a backticked path, file or file:line; a bare `name` is none
SOURCE = re.compile(r"https?://|\]\(|`(?:x|bun|pnpm|node|go|git|gh|rg|jq|claude|python3)\s[^`]*`|`[^`\s]*(?:/|\.[a-z]{1,4}\b|:\d)[^`]*`", re.I)


def door_claims(prose: str) -> list[str]:
    return [m.group(0)[:40] for s in sentences(prose) if not SOURCE.search(s) and not PLAIN_CHECK.search(s) for m in [DOOR_CLAIM.search(s)] if m]


# a claim stated as checked needs a command or read in the turn (the top #dima-caught type, flat at 10 vs 10, 2026-10-28).
# the claim forms: «copied whole», a first-person «I checked / verified / proved», a label line «proven: …», and «verified by …».
# the bare word was tried first: a week of 3,276 Stop turns flagged 22 replies, most relaying a member's verdict or a promise
CHECKED_CLAIM = re.compile(
    r"\bcopied whole\b|\b(?:i|we)(?:'ve| have)?\s+(?:just\s+)?(?:checked|ran|tried|tested|verified|(?:proven|proved)(?!\s+(?:nothing|none|little)\b))\b|^\W*proven\s*[:—-]|\bverified\s+by\b",
    re.I | re.M,
)
# «not checked», «never verified», «isn't proven»: the word negated is a disclosure, not a claim
NEGATED_CLAIM = re.compile(r"\b(?:not|never|no|isn't|wasn't|aren't|weren't|n't|nothing|un)\s+(?:\w+\s+)?(?:copied whole|checked|verified|proven)\b", re.I)
EVIDENCE = ("Bash", "Read", "Grep", "Glob", "Monitor")
EVIDENCE_MCP = re.compile(r"^mcp__.+?__[^_]*(?:read|get|list|search|query|fetch|find|status)", re.I)


def claims_without_evidence(reply: str, calls: list[tuple[str, dict]]) -> list[str]:
    prose = INLINE_CODE.sub("", FENCE.sub("", reply))
    m = CHECKED_CLAIM.search(NEGATED_CLAIM.sub("", prose))
    if not m or any(name in EVIDENCE or EVIDENCE_MCP.match(name) for name, _ in calls):
        return []
    return [m.group(0).strip().lower()]


def unevidenced(path: str, reply: str) -> list[str]:
    return claims_without_evidence(reply, turn_calls(path))


# «saved», «pushed», «on main» stated as done needs a git read in the turn (retro 2026-11-16: 9 landed-claims wrong, o185)
LANDED_CLAIM = re.compile(
    r"\b(?:is|are|was|were)\s+(?:now\s+)?(?:saved|pushed|committed|landed)\b|\bcommitt?ed and pushed\b|\b(?:is|are|was|were)\s+on\s+(?:origin(?:/main)?|main)\b|\blanded\s+on\s+main\b",
    re.I,
)
NEGATED_LANDED = re.compile(r"\b(?:not|never|nothing|n't)\s+(?:\w+\s+){0,2}?(?:saved|pushed|committed|landed|on\s+(?:origin|main))\b", re.I)
GIT_READ = re.compile(r"\bgit\s+(?:status|log|rev-parse|ls-remote|branch\s+-r)\b|\bx\s+lane\s+(?:push|commit)\b")
# «my commit is waiting in the queue», «the push is still running»: a commit or push said to be in flight is read from git or the job's output
# «my» or «the» right before the noun: «the codie's commit is waiting» and «waiting on the herdr lane» pass
WAIT_CLAIM = re.compile(r"\b(?:my|the)\s+(?:commit|push)(?:es)?,?\s+(?:(?:is|are)\s+)?(?:still\s+)?(?:waiting|waits?|queued|running)\b", re.I)
JOB_FILE = r"(?:/tasks/\S*\.output|\.log)\b"
JOB_READ = re.compile(rf"\b(?:tail|head|cat|sed|rg|grep)\b[^|;&>\n]*{JOB_FILE}")
# a launch of a commit or a push reads nothing of its wait
GIT_STATE = re.compile(r"\bgit\s+(?:status|log|rev-parse|ls-remote|branch\s+-r)\b")


# «sent», «stopped», «fixed», «queued» stated as done needs a read in the turn (29 Nov: five such claims to dima were wrong, crow 17:54)
STATE_CLAIM = re.compile(
    r"\b(?:i|we)(?:'ve| have)?\s+(?:just\s+|already\s+)?(?:sent|stopped|fixed|queued)\b|\b(?:is|are|was|were)\s+(?:now\s+|already\s+|all\s+)?(?:sent|stopped|fixed|queued)\b|\bnow\s+(?:fixed|stopped|queued)\b",
    re.I,
)
NEGATED_STATE = re.compile(r"\b(?:not|never|nothing|n't)\s+(?:\w+\s+){0,2}?(?:sent|stopped|fixed|queued)\b", re.I)


def state_unread(path: str, reply: str) -> list[str]:
    calls = turn_calls(path)
    if any(name in EVIDENCE or EVIDENCE_MCP.match(name) for name, _ in calls):
        return []
    m = STATE_CLAIM.search(NEGATED_STATE.sub("", INLINE_CODE.sub("", FENCE.sub("", reply))))
    return [m.group(0).strip().lower()] if m else []


def landed_unread(path: str, reply: str) -> list[str]:
    # a one-word span is a branch or path name that stays in the sentence («is on `main`»); a spaced span is a quoted claim
    prose = lambda text: INLINE_CODE.sub(lambda m: m.group(0).strip("`") if " " not in m.group(0) else "", FENCE.sub("", text))
    calls = turn_calls(path)
    bash = [str(args.get("command", "")) for name, args in calls if name == "Bash"]
    m = None if any(GIT_READ.search(c) for c in bash) else LANDED_CLAIM.search(NEGATED_LANDED.sub("", prose(reply)))
    if m:
        return [m.group(0).strip().lower()]
    texts = [prose(reply), *(prose(str(args.get("message", ""))) for name, args in calls if name == "SendMessage")]
    m = next((hit for text in texts for hit in [WAIT_CLAIM.search(text)] if hit), None)
    files = [str(args.get("file_path", "")) for name, args in calls if name == "Read"]
    is_read = any(GIT_STATE.search(c) or JOB_READ.search(c) for c in bash) or any(re.search(JOB_FILE, f) for f in files)
    if m and not is_read:
        return [m.group(0).strip().lower()]
    return []


# an orbit ask added for a grill round (its text names «Q<n>» or a round) with no «❓ **Q<n>**» line in the reply: dima sees the ask
# on the board but never read the question (dima o18, 2026-10-29)
# «round» alone is a verifier's or a review's too (the week replay: 31 of ~40 distinct hits), so a round counts beside «grill»
GRILL_ASK_TEXT = re.compile(r"\bQ\d+\b|\bgrill\b[^\n]{0,40}\bround\b|\bround\b[^\n]{0,40}\bgrill\b", re.I)
# the label may carry its title in the bold («❓ **Q5, build or reuse**», «❓ **Q1 - the birth test**»)
Q_NUMBER = re.compile(r"\bQ(\d+)\b", re.I)
GRILL_PRINTED_NUMBER = re.compile(r"^\W*❓\s*\*\*Q(\d+)\b", re.M)


def asked_words(a: dict) -> str:
    return str(a.get("title") or a.get("text", ""))


def grill_asks_unprinted(reply: str, calls: list[tuple[str, dict]]) -> list[str]:
    ops = [op for name, args in calls if name == "mcp__x-mod-stash__orbit" for op in [args, *(args.get("ops") or [])] if isinstance(op, dict)]
    texts = [asked_words(a) for op in ops if op.get("op") == "add" for a in op.get("asks") or [] if isinstance(a, dict)]
    named = [t for t in texts if GRILL_ASK_TEXT.search(t)]
    printed = {int(n) for n in GRILL_PRINTED_NUMBER.findall(FENCE.sub("", reply))}
    # an ask naming Q3 needs its own «❓ **Q3**» line; a grill-round ask with no number needs any one
    lost = [t for t in named if (({int(n) for n in Q_NUMBER.findall(t)} - printed) if Q_NUMBER.search(t) else not printed)]
    return [lost[0][:40]] if lost else []


# the reverse: a «❓ **Q<n>**» line in the reply with no orbit ask added for it that turn (grill.md: one ask per question; 3 Dec, the third sighting)
def grill_printed_unasked(reply: str, calls: list[tuple[str, dict]]) -> list[str]:
    ops = [op for name, args in calls if name == "mcp__x-mod-stash__orbit" for op in [args, *(args.get("ops") or [])] if isinstance(op, dict)]
    texts = [asked_words(a) for op in ops if op.get("op") == "add" for a in op.get("asks") or [] if isinstance(a, dict)]
    asked = {int(n) for t in texts for n in Q_NUMBER.findall(t)}
    printed = sorted({int(n) for n in GRILL_PRINTED_NUMBER.findall(FENCE.sub("", reply))} - asked)
    return [f"Q{printed[0]}"] if printed else []


# an ask that points at a reply not written yet («printed now», «as in my reply»): his tick lands before he read it (24 Nov, FRM-638)
PRINTED_CLAIM = re.compile(r"\bprinted\b(?! (?:tonight|on|to|by|apart))|\b(?:in|from) my reply\b", re.I)


def asks_printed_early(calls: list[tuple[str, dict]]) -> list[str]:
    ops = [op for name, args in calls if name == "mcp__x-mod-stash__orbit" for op in [args, *(args.get("ops") or [])] if isinstance(op, dict)]
    asks = [a for op in ops for a in ([op] if op.get("op") == "follow" else op.get("asks") or [] if op.get("op") == "add" else []) if isinstance(a, dict)]
    early = [a for a in asks if PRINTED_CLAIM.search(f"{a.get('text', '')} {a.get('title', '')} {a.get('body', '')} {a.get('why', '')}")]
    return [str(early[0].get("text") or early[0].get("title") or "")[:40]] if early else []


def grill_drift(prose: str, session: str) -> str:
    # the reply's grill and its orbit asks are one list: the numbers must match (dima, 2026-10-14: the reply held 5, orbit Q1–Q6)
    head = GRILL_HEAD.search(prose)
    if not head:
        return ""
    entry = store_entry(f"asks:{session}")
    if time.time() * 1000 - float(entry.get("at") or 0) > 24 * 3600 * 1000:
        return ""
    in_reply = {int(n) for n in GRILL_QUESTION.findall(prose[head.end():])}
    items = [i for i in entry.get("items") or [] if isinstance(i, dict) and not i.get("mark")]
    in_orbit = {int(m.group(1)) for i in items for m in ASK_NUMBER.finditer(asked_words(i))}
    if in_orbit and in_reply != in_orbit:
        return f"reply {sorted(in_reply)}, orbit Q{sorted(in_orbit)}"
    return ""


def waits_without_dima(prose: str, session: str) -> bool:
    if not re.search(r"(^|\s)c?clio$", session_name(session)) or not open_asks(session):  # read-both: cclio before the 10-29 rename
        return False
    return not any("dima" in line for line in WAIT_LINE.findall(prose))


def minutes_now() -> int:
    hours, minutes = os.environ.get("REPLY_CHECK_NOW", time.strftime("%H:%M")).split(":")
    return int(hours) * 60 + int(minutes)


def future_stamps(prose: str) -> list[str]:
    now = minutes_now()
    late: list[str] = []
    for m in REPORT_STAMP.finditer(prose):
        ahead = (int(m.group(1)) * 60 + int(m.group(2)) - now) % 1440
        # over 12 h «ahead» is a stamp from before midnight; one minute of slack for the clock tick
        if 1 < ahead < 720:
            late.append(f"{m.group(1)}:{m.group(2)}")
    return late


PROMPT_NOW = re.compile(r"hook additional context: now (\d{1,2}):(\d{2})")


def prompt_now(path: str) -> int | None:
    with open(path) as transcript:
        lines = transcript.readlines()
    # only the hook's own attachment counts: a tool result quoting «now 10:39» once matched first
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if entry.get("type") != "attachment" or (entry.get("attachment") or {}).get("hookEvent") != "UserPromptSubmit":
            continue
        m = PROMPT_NOW.search(json.dumps(entry.get("rendered"), ensure_ascii=False))
        if m:
            return int(m.group(1)) * 60 + int(m.group(2))
    return None


def is_rewind(path: str) -> bool:
    # a `rewind` reprints an old report with its true time, so its 📄 line is meant to be behind the clock
    with open(path) as transcript:
        lines = transcript.readlines()
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if entry.get("type") != "user":
            continue
        content = (entry.get("message") or {}).get("content")
        if isinstance(content, list):
            if any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
                continue
            content = " ".join(b.get("text", "") for b in content if isinstance(b, dict))
        return isinstance(content, str) and content.strip().lower().startswith("rewind")
    return False


def stale_stamps(prose: str, prompted: int) -> list[str]:
    stale: list[str] = []
    for m in REPORT_STAMP.finditer(prose):
        behind = (prompted - (int(m.group(1)) * 60 + int(m.group(2)))) % 1440
        # a stamp copied at the prompt or from a later `date` is never behind the prompt's own clock
        if 2 < behind < 720:
            stale.append(f"{m.group(1)}:{m.group(2)}")
    return stale


def last_reply(path: str) -> str:
    texts: list[str] = []
    with open(path) as transcript:
        lines = transcript.readlines()
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        message = entry.get("message") or {}
        content = message.get("content")
        if entry.get("type") == "user":
            is_tool_result = isinstance(content, list) and any(
                isinstance(block, dict) and block.get("type") == "tool_result" for block in content
            )
            if not is_tool_result:
                break
            continue
        if entry.get("type") == "assistant" and isinstance(content, list):
            for block in reversed(content):
                if isinstance(block, dict) and block.get("type") == "text":
                    texts.append(block.get("text", ""))
    return "\n".join(reversed(texts))


BOOKKEEPING = ("mcp__x-mod-stash__", "mcp__ccd_turn__")


def lone_wishkeeper(path: str) -> bool:
    # a siesta's freebie starts beside the wishkeeper spawn: a turn whose last real tool call is the spawn skipped it
    with open(path) as transcript:
        lines = transcript.readlines()
    calls: list[tuple[str, str, str]] = []  # (message id, tool name, subagent card)
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        message = entry.get("message") or {}
        content = message.get("content")
        if entry.get("type") == "user":
            if not (isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)):
                break
            continue
        if entry.get("type") == "assistant" and isinstance(content, list):
            for block in reversed(content):
                if isinstance(block, dict) and block.get("type") == "tool_use":
                    card = (block.get("input") or {}).get("subagent_type", "")
                    calls.append((message.get("id", ""), block.get("name", ""), card))
    calls.reverse()
    spawns = [i for i, (_, name, card) in enumerate(calls) if name == "Agent" and card == "wishkeeper"]
    if not spawns:
        return False
    spawn_message = calls[spawns[-1]][0]
    work = [
        name
        for i, (message_id, name, card) in enumerate(calls)
        if (i > spawns[-1] or (message_id and message_id == spawn_message))
        and not name.startswith(BOOKKEEPING)
        and not (name == "Agent" and card == "wishkeeper")
    ]
    return not work


PROPOSED_IN_ORBIT = re.compile(r"\bproposed in orbit\b", re.I)
NOW_REDS = re.compile(r"\bnow reds\b", re.I)


def turn_calls(path: str) -> list[tuple[str, dict]]:
    # the tool calls of the turn that just ended, as (name, input)
    with open(path) as transcript:
        lines = transcript.readlines()
    calls: list[tuple[str, dict]] = []
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        message = entry.get("message") or {}
        content = message.get("content")
        if entry.get("type") == "user":
            if not (isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)):
                break
            continue
        if entry.get("type") == "assistant" and isinstance(content, list):
            calls += [(b.get("name", ""), b.get("input") or {}) for b in content if isinstance(b, dict) and b.get("type") == "tool_use"]
    return calls


def empty_promises(path: str, reply: str) -> list[str]:
    # a promise lands with its call (FRM-427's rider): «proposed in orbit» needs an orbit add, «now reds» a command
    prose = FENCE.sub("", reply)
    calls = turn_calls(path)
    ops = [op for name, args in calls if name == "mcp__x-mod-stash__orbit" for op in [args, *(args.get("ops") or [])] if isinstance(op, dict)]
    found: list[str] = []
    if PROPOSED_IN_ORBIT.search(prose) and not any(op.get("op") == "add" for op in ops):
        found.append("proposed in orbit")
    if NOW_REDS.search(prose) and not any(name in ("Bash", "Monitor") for name, _ in calls):
        found.append("now reds")
    return found


MID_TEXT_MIN = 300
LIST_LEAD = re.compile(r"^[\s\-*#>]*(?:\d+[.)]\s*)?")


def closes_earlier_reply(entry: dict, has_later_tool: bool) -> bool:
    # a stop hook's context opens the turn again: a message that ended it before a later call was dima's to read already
    # (12-21 12:30: the hint called such a reply lost, and he got it twice)
    return has_later_tool and (entry.get("message") or {}).get("stop_reason") == "end_turn"


def unreached(path: str, reply: str) -> list[str]:
    # a long text block printed before a tool call may never reach dima; its lines must live on in the last message
    # (the sweep's comms read, 10-16: 8 «where is it» turns; the step list and the top-seven names were lost this way)
    with open(path) as transcript:
        lines = transcript.readlines()
    turn: list[tuple[str, str]] = []  # (kind, text) in order: «text» or «tool»
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        message = entry.get("message") or {}
        content = message.get("content")
        if entry.get("type") == "user":
            if not (isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)):
                break
            continue
        if entry.get("type") == "assistant" and isinstance(content, list):
            if closes_earlier_reply(entry, any(kind == "tool" for kind, _ in turn)):
                break
            for block in reversed(content):
                if isinstance(block, dict) and block.get("type") == "text":
                    turn.append(("text", block.get("text", "")))
                elif isinstance(block, dict) and block.get("type") == "tool_use":
                    turn.append(("tool", ""))
    turn.reverse()
    last_tool = max((i for i, (kind, _) in enumerate(turn) if kind == "tool"), default=-1)
    final = " ".join(reply.split())
    lost: list[str] = []
    for kind, text in turn[:last_tool]:
        if kind != "text" or len(text) < MID_TEXT_MIN:
            continue
        lines_of = [" ".join(LIST_LEAD.sub("", l).split()) for l in FENCE.sub("", text).splitlines()]
        lines_of = [l for l in lines_of if len(l) > 30]
        if lines_of and not any(l in final for l in lines_of):
            lost.append(lines_of[0][:40])
    return lost


TOP_LINE = re.compile(r"^\s*\d\.\s*⭐", re.M)
TOP_ASK = re.compile(r"\btop[ -]?(?:7|seven)\b", re.I)


def lost_round(path: str, reply: str) -> list[str]:
    # a round shown mid-turn or sent to orbit must sit whole in the closing message: text between tool calls and the
    # board may never reach dima (FRM-495:W1622; seven rounds lost this way on 2026-11-09)
    with open(path) as transcript:
        lines = transcript.readlines()
    turn: list[tuple[str, object]] = []
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        content = (entry.get("message") or {}).get("content")
        if entry.get("type") == "user":
            if not (isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)):
                break
            continue
        if entry.get("type") == "assistant" and isinstance(content, list):
            if closes_earlier_reply(entry, any(kind == "tool" for kind, _ in turn)):
                break
            for block in reversed(content):
                if isinstance(block, dict) and block.get("type") == "text":
                    turn.append(("text", block.get("text", "")))
                elif isinstance(block, dict) and block.get("type") == "tool_use":
                    turn.append(("tool", (block.get("name", ""), block.get("input") or {})))
    turn.reverse()
    last_tool = max((i for i, (kind, _) in enumerate(turn) if kind == "tool"), default=-1)
    mid = FENCE.sub("", "\n".join(str(text) for kind, text in turn[:last_tool] if kind == "text"))
    calls = [call for kind, call in turn if kind == "tool"]
    ops = [op for name, args in calls if name == "mcp__x-mod-stash__orbit" for op in [args, *(args.get("ops") or [])] if isinstance(op, dict)]
    asks = [asked_words(a) for op in ops if op.get("op") == "add" for a in op.get("asks") or [] if isinstance(a, dict)]
    final = FENCE.sub("", reply)
    wanted = {int(n) for n in GRILL_PRINTED_NUMBER.findall(mid)} | {int(n) for t in asks for n in Q_NUMBER.findall(t)}
    missing = sorted(wanted - {int(n) for n in GRILL_PRINTED_NUMBER.findall(final)})
    lost = [", ".join(f"❓ Q{n}" for n in missing)] if missing else []
    showed_top = len(TOP_LINE.findall(mid)) >= 5 or any(TOP_ASK.search(t) for t in asks)
    if showed_top and len(TOP_LINE.findall(final)) < 5:
        lost.append("the top 7")
    return lost


NOT_DIMA = ("Another Claude session sent", "<task-notification", "<system-reminder", "[SYSTEM NOTIFICATION", "<cross-session-message")
ON_THE_BOARD = re.compile(r"\bon (?:your|the) board\b", re.I)
NOTE_MIN, SHORT_REPLY = 300, 600


def turn_opener(path: str) -> tuple[str, list[dict]]:
    # the text that started this turn, and the orbit asks the turn added
    with open(path) as transcript:
        lines = transcript.readlines()
    asks: list[dict] = []
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        content = (entry.get("message") or {}).get("content")
        if entry.get("type") == "user":
            if isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
                continue
            text = content if isinstance(content, str) else " ".join(str(b.get("text", "")) for b in content or [] if isinstance(b, dict))
            return text.strip(), asks
        if entry.get("type") == "assistant" and isinstance(content, list):
            for block in content:
                if isinstance(block, dict) and block.get("type") == "tool_use" and block.get("name") == "mcp__x-mod-stash__orbit":
                    args = block.get("input") or {}
                    for op in [args, *(args.get("ops") or [])]:
                        if isinstance(op, dict) and op.get("op") == "add":
                            asks += [a for a in op.get("asks") or [] if isinstance(a, dict)]
    return "", asks


def buried_round(path: str, reply: str) -> bool:
    # a round that closes a turn dima did not start is pushed out of his view by the next wake
    # (wing 3, 2026-11-09 19:51, 19:54, 20:01: three rounds, each a closing message, none seen)
    opener, _ = turn_opener(path)
    final = FENCE.sub("", reply)
    return opener.startswith(NOT_DIMA) and (bool(GRILL_PRINTED_NUMBER.search(final)) or len(TOP_LINE.findall(final)) >= 5)


def note_only(path: str, reply: str) -> bool:
    # a proposal that lives only in an ask's hidden note: the reply points at the board and says nothing (wing 2, 2026-11-09 19:59)
    _, asks = turn_opener(path)
    final = FENCE.sub("", reply)
    return len(final) < SHORT_REPLY and bool(ON_THE_BOARD.search(final)) and any(len(str(a.get("hiddenNote", ""))) >= NOTE_MIN for a in asks)


QUIET_WAKE_MAX = 450
COMMIT_NEWS = re.compile(r"\b(?:commit(?:ted|s)?|push(?:ed|es)?|landed|origin)\b", re.I)
# a failure, a finding, a question or a turn in the news is something dima may need, so the reply stays
OTHER_NEWS = re.compile(r"\b(?:red|fail\w*|refus\w+|errors?|found|finding\w*|bugs?|wisps?|blocked|stuck|declin\w+|conflicts?|rejected|broke\w*|missed|unexpected|surprising|but|however|not|denied|abort\w*|timed out|exit(?:ed)? [1-9]|nothing to)\b|n[’']t\b|[?⚠🔴❌]", re.I)


def quiet_wake(path: str, reply: str) -> bool:
    # a wake that only reports a commit or push has nothing dima needs; it rides the next reply (dima, o154: 109 such replies over 14-20 Nov)
    opener, _ = turn_opener(path)
    final = FENCE.sub("", reply).strip()
    return "<task-notification" in opener and 0 < len(final) < QUIET_WAKE_MAX and bool(COMMIT_NEWS.search(final)) and not OTHER_NEWS.search(final)


QUEUE_DIR = os.environ.get("CLIO_QUEUE_RUN", os.path.expanduser("~/.local/state/clio/queue-run"))
QUEUE_TTL_S = 12 * 3600
NEXT_ITEM = re.compile(r"next catch:", re.I)
# an item finished, never a report mid-item (dima, 2026-11-25 17:57)
DONE_REPORT = re.compile(r"^\W*✅ \*\*done", re.I | re.M)
MEMBER_OPENERS = ("Another Claude session sent", "<task-notification", "[SYSTEM NOTIFICATION", "<cross-session-message")


def queue_run(session: str) -> bool:
    if not session:
        return False
    try:
        return time.time() - os.path.getmtime(os.path.join(QUEUE_DIR, session)) < QUEUE_TTL_S
    except OSError:
        return False


WOKEN_OPENERS = (*MEMBER_OPENERS, "The x-mod-stash plugin sent")
WOKEN_MIN = 300
# cc sends an empty turn back for visible text, so one short line is the quietest a woken turn can be (10 Dec)
WOKEN_LINE = 160
# his joined line by its whole head, since a member may quote him behind an emoji; any emoji opens it, «?» when the emoji store did not read: a swap there keeps his words his (FRM-759)
EMOJI_HEAD = r"(?:[\u00A9\u00AE\u200D\u203C-\u303D\uFE0F\U0001F000-\U0001FAFF\U000E0020-\U000E007F]|[0-9#*]\uFE0F?\u20E3|\?)+"
DIMA_VIA_PLUGIN = re.compile(rf"^(?:orbit: dima marked|{EMOJI_HEAD} dima wrote (?:this|these \d+, in order,) in herdr while you worked)", re.M)
WOKEN_TURN = "🔕 woken turn: nothing for him → one plain line under 20 words, no 🔭 and no chores (cc refuses an empty turn); more only for a question, a ⚠️/📌 hazard or an orbit ask; a commit, push, memory edit or plan line goes to phases."
NEEDS_HIM = re.compile(r"[?❓⚠🔴]|\b(?:your (?:board|word|call|tick|hands?)|you can now|for you to|ready for you|needs you)\b", re.I)


def woken_noise(path: str, reply: str) -> bool:
    # a reply in a turn he did not start, with no question, hazard or thing he can use: 830 of 997 such were ignored (FRM-721 P1, c3 c8 c9, his o1)
    opener, _ = turn_opener(path)
    final = FENCE.sub("", reply).strip()
    return opener.startswith(WOKEN_OPENERS) and len(final) > WOKEN_MIN and not NEEDS_HIM.search(final)


CHORE_LINE = re.compile(r"\b(?:committed|pushed|on origin|filed|written to|trimmed)\b", re.I)
FOR_HIM = re.compile(r"\b(?:you|your)\b", re.I)


def chores_as_news(prose: str) -> list[str]:
    # own-step lines told as news: 934 lines, 5 quoted (FRM-721 P2, c6 c8 c9, his o2)
    lines = [l for l in prose.split("\n") if not l.lstrip().startswith(("📄", "🔭", ">"))]
    chores = [l.strip()[:40] for l in lines if CHORE_LINE.search(INLINE_CODE.sub("", l)) and not FOR_HIM.search(l)]
    # one such line is a status; two or more is a done list
    return chores if len(chores) >= 2 else []


def woken_pile(path: str, reply: str) -> bool:
    # a second woken-turn reply before he answered: 4.7 replies between two of his prompts (FRM-721 P4, c1 c3, his o4)
    with open(path) as transcript:
        lines = transcript.readlines()
    woken = 0
    for raw in reversed(lines):
        try:
            entry = json.loads(raw)
        except json.JSONDecodeError:
            continue
        if entry.get("type") != "user" or entry.get("isMeta"):
            continue
        content = (entry.get("message") or {}).get("content")
        if isinstance(content, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content):
            continue
        text = (content if isinstance(content, str) else " ".join(str(b.get("text", "")) for b in content or [] if isinstance(b, dict))).strip()
        if not text.startswith(WOKEN_OPENERS):
            break
        woken += 1
    return woken >= 2 and len(FENCE.sub("", reply).strip()) > WOKEN_LINE


def no_next_item(path: str, reply: str, session: str) -> bool:
    # in a queue run, a reply to dima ends with the next item and my take (dima, 2026-11-20 15:41: asked ~10 times)
    opener, _ = turn_opener(path)
    shown = FENCE.sub("", reply)
    is_done = DONE_REPORT.search(shown) is not None
    return queue_run(session) and not opener.startswith(MEMBER_OPENERS) and is_done and not NEXT_ITEM.search(shown)


# a time told for a lane's work («about an hour», «~35 min», «3 hours», «by 22:10», «earliest tomorrow») needs the member's own count,
# a member message or a SendMessage asking it that turn; a «my guess» in its sentence labels it
ESTIMATE = re.compile(r"\babout (?:an hour|\d+ ?(?:min|minutes|hours?))\b|~ ?\d+ ?(?:min|minutes|h|hours?)\b|\b\d+ hours?\b(?! ago)|\bby \d{1,2}:\d{2}\b|\bearliest (?:tomorrow|tonight)\b", re.I)
MY_GUESS = re.compile(r"\bmy guess\b", re.I)


def estimate_unread(path: str, reply: str) -> list[str]:
    opener, _ = turn_opener(path)
    if opener.startswith(MEMBER_OPENERS) or any(name == "SendMessage" for name, _ in turn_calls(path)):
        return []
    prose = INLINE_CODE.sub("", FENCE.sub("", reply))
    return [m.group(0).lower() for s in sentences(prose) if not MY_GUESS.search(s) for m in [ESTIMATE.search(GUILLEMETS.sub("", s))] if m][:1]


VERDICT_BADGED = re.compile(r"(?<!\*\*)(🌼 clean|🩹 fix|🪜 escalate)(?!\*\*)")
BARE_CLEAN = re.compile(r"(?<![\w🌼*-])(?<!🌼 )clean\b(?!\*\*)")
NOT_A_VERDICT = re.compile(r"\b(?:typecheck|lint|biome|tree|checkout|build|tests?|suite|status|merge state)\W+(?:is |was |ran |reads? )?$", re.I)


def plain_verdicts(prose: str) -> list[str]:
    # a verdict is a fleet word: bold with its badge (PK-317; 20 plain against 9 bold in 714 replies, every one «clean»)
    found = [m.group(1) for m in VERDICT_BADGED.finditer(prose)]
    for unit in sentences(prose):
        if not re.search(r"\bsixth sense\b", unit, re.I):
            continue
        for m in BARE_CLEAN.finditer(unit):
            if not NOT_A_VERDICT.search(unit[: m.start()]):
                found.append("clean")
    return found[:1]


# a step pushed to a later time with no why on its line: run it now or name the blocker or his word (craft-pm § the freebie rule)
POSTPONE = re.compile(r"\b(?:at (?:the )?boot|tomorrow(?!['’]s)|next (?:session|boot))\b", re.I)
# the why: a blocker word, dima's word, or a «quote» of him
POSTPONE_WHY = re.compile(
    r"\b(?:waits for|waits on|waiting on|blocked by|needs|after|until|once|when|dima|his word|his tick|your word|your tick|you said|as you said|on your)\b|«[^»\n]*»",
    re.I,
)


def postponed_unblocked(prose: str) -> list[str]:
    # the 🔭 line and a `>` quote are judged elsewhere; a fence is gone before this
    lines = [l for l in prose.split("\n") if not l.lstrip().startswith(("🔭", ">"))]
    return [m.group(0) for l in lines if not POSTPONE_WHY.search(l) for m in [POSTPONE.search(l)] if m]


# a codie that ends its turn on a promise of more work with no wait named parks falsely: nothing wakes a stopped session
# (FRM-745, 11 Dec: «meanwhile I'm fixing…» twice, the lane sat); a hint once, never a standing refusal
PROMISE = re.compile(r"\b(?:meanwhile|next|then|after that),?\s+(?:i['’]m|i['’]ll|i am|i will)\b|\bi['’]ll\s+(?:carry on|continue|keep going|go on)\b", re.I)
# a wait on the last line: a 🔭 line, a waiting word, or a wait phrase naming who or what holds it (for dima, on ci, until a review);
# a bare «the reviewer found» is no wait (the real miss of 11 Dec: «meanwhile I'm fixing what the reviewer found»)
NAMED_WAIT = re.compile(
    r"🔭|\b(?:waiting|awaiting|waits?\s+(?:for|on)|pending)\b|\b(?:for|on|until|once|after)\s+(?:the\s+|a\s+|an\s+|his\s+|your\s+)?(?:dima|clio|sixth sense|reviews?|reviewer|ci|word|tick|call)\b",
    re.I,
)


def thread_role(session: str) -> str:
    # x's thread record by session id, never the name (mods AGENTS.md)
    try:
        with open(os.path.join(HOME, ".claude/shelf/threads.json")) as f:
            records = (json.load(f) or {}).get("threads") or []
    except (OSError, ValueError, AttributeError):
        return ""
    return next((str(t.get("role") or "") for t in records if isinstance(t, dict) and t.get("sessionId") == session), "")


def false_park(reply: str, calls: list[tuple[str, dict]], session: str) -> list[str]:
    prose = GUILLEMETS.sub("", INLINE_CODE.sub("", FENCE.sub("", reply)))
    lines = [l for l in prose.split("\n") if l.strip()]
    if not lines or thread_role(session) != "codie":
        return []
    # a background job or a monitor armed this turn wakes the session itself
    if any(name == "Monitor" or args.get("run_in_background") for name, args in calls):
        return []
    last_paragraph = re.split(r"\n\s*\n", prose.strip())[-1]
    promise = PROMISE.search(last_paragraph)
    if not promise or NAMED_WAIT.search(lines[-1]):
        return []
    return [promise.group(0).lower()]


def findings(reply: str) -> list[tuple[str, str]]:
    prose = FENCE.sub("", reply)
    found: list[tuple[str, str]] = []
    found += [("table", m.group(0).strip()[:40]) for m in TABLE_SEPARATOR.finditer(prose)]
    # inline code quotes a machine string, and the 📄 line is a stamp, not a list
    for line in INLINE_CODE.sub("", prose).split("\n"):
        if "📄" not in line:
            found += [("middot", m.group(0)[:40]) for m in MIDDOT.finditer(line)]
    found += [("commit-hash", m.group(0)) for m in HASH.finditer(URL.sub("", prose))]
    found += [("future-stamp", stamp) for stamp in future_stamps(prose)]
    found += [("wait-on-crow", m.group(0)[:40]) for m in WAIT_ON_CROW.finditer(prose)]
    # each fence is judged alone: a Q line in prose between two command fences once matched across them
    found += [("grill-fence", f.group(0)[3:43]) for f in FENCE.finditer(reply) if GRILL_ANSWER.search(f.group(0))]
    found += [("unglossed-id", token) for token in unglossed(prose)]
    found += [("unproven-cant", word) for word in unproven_cants(prose)]
    found += [("browser-cant", word) for word in browser_cants(prose)]
    found += [("chore-news", line) for line in chores_as_news(prose)][:1]
    found += [("wide-claim", claim) for claim in wide_claims(prose)]
    found += [("door-claim", claim) for claim in door_claims(prose)]
    found += [("dead-end", claim) for claim in dead_ends(prose)]
    found += [("plain-verdict", word) for word in plain_verdicts(prose)]
    found += [("postponed-no-blocker", words) for words in postponed_unblocked(prose)]
    # a reply that is only the 📄 stamp and the 🔭 line hid its answer in a mid-turn block dima never sees (crow, 2026-10-12: three in one evening)
    body = [l for l in reply.splitlines() if l.strip()]
    if body and all(l.lstrip().startswith(("📄", "🔭")) for l in body) and any(l.lstrip().startswith("📄") for l in body):
        found.append(("empty-reply", body[0][:40]))
    return found


def main() -> None:
    event = json.load(sys.stdin)
    # the transcript can lag the stop by one text block; the event's own field cannot
    reply = event.get("last_assistant_message")
    if not isinstance(reply, str):
        path = event.get("transcript_path")
        if not path or not os.path.exists(path):
            return
        reply = last_reply(path)
    hits = findings(reply)
    roots = [r for r in (event.get("cwd"), os.environ.get("CLAUDE_PROJECT_DIR")) if r]
    if roots:
        hits += [("dead-link", link) for link in dead_links(FENCE.sub("", reply), roots)]
    if waits_without_dima(FENCE.sub("", reply), str(event.get("session_id", ""))):
        hits.append(("wait-without-dima", "🔭"))
    drift = grill_drift(FENCE.sub("", reply), str(event.get("session_id", "")))
    if drift:
        hits.append(("grill-drift", drift))
    path = event.get("transcript_path")
    prompted = prompt_now(path) if path and os.path.exists(path) else None
    if prompted is not None and not is_rewind(path):
        prose = FENCE.sub("", reply)
        hits += [("stale-stamp", s) for s in stale_stamps(prose, prompted)]
    if path and os.path.exists(path) and lone_wishkeeper(path):
        hits.append(("lone-wishkeeper", "siesta"))
    if path and os.path.exists(path):
        hits += [("unreached", head) for head in unreached(path, reply)]
        hits += [("empty-promise", said) for said in empty_promises(path, reply)]
        hits += [("unevidenced", said) for said in unevidenced(path, reply)]
        hits += [("landed-unread", said) for said in landed_unread(path, reply)]
        hits += [("state-unread", said) for said in state_unread(path, reply)]
        hits += [("estimate-unread", said) for said in estimate_unread(path, reply)]
        hits += [("grill-unprinted", head) for head in grill_asks_unprinted(reply, turn_calls(path))]
        hits += [("grill-unasked", q) for q in grill_printed_unasked(reply, turn_calls(path))]
        hits += [("printed-early", head) for head in asks_printed_early(turn_calls(path))]
        lost = lost_round(path, reply)
        hits += [("round-lost", what) for what in lost]
        parked = false_park(reply, turn_calls(path), str(event.get("session_id", "")))
        hits += [("false-park", said) for said in parked]
        if buried_round(path, reply):
            hits.append(("round-buried", "a round in a turn dima did not start"))
        if note_only(path, reply):
            hits.append(("note-only", "a proposal only in a hidden note"))
        if quiet_wake(path, reply):
            hits.append(("quiet-wake", reply.strip()[:40]))
        if no_next_item(path, reply, str(event.get("session_id", ""))):
            hits.append(("no-next-item", "queue run"))
        if woken_noise(path, reply):
            hits.append(("woken-noise", reply.strip()[:40]))
        if woken_pile(path, reply):
            hits.append(("woken-pile", reply.strip()[:40]))
        # refused once: on the re-stop the hook lets the turn end whatever the reply holds
        if lost and not event.get("stop_hook_active"):
            reason = f"a round never reached your closing message ({'; '.join(lost)}): text between tool calls and the board may never reach dima. print the whole round in the closing message, then end the turn"
            print(json.dumps({"decision": "block", "reason": reason}, ensure_ascii=False))
        elif parked and not event.get("stop_hook_active"):
            reason = f"your last message promises more work («{parked[0]}…») and names no wait, so nothing will wake you after this stop. do that work now in this turn, or end on `🔭 waiting on <who>`. this hint comes once"
            print(json.dumps({"decision": "block", "reason": reason}, ensure_ascii=False))
    if not hits:
        return
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    stamp = time.strftime("%Y-%m-%dT%H:%M:%S")
    session = str(event.get("session_id", ""))[:8]
    where = os.path.basename(event.get("cwd") or os.getcwd())
    with open(LOG, "a") as log:
        for rule, snippet in hits:
            clean = snippet.replace("\t", " ").replace("\n", " ")
            log.write(f"{stamp}\t{session}\t{where}\t{rule}\t{clean}\n")
    by_rule = lambda name: [snippet for rule, snippet in hits if rule == name]
    reminds: list[str] = []
    if by_rule("lone-wishkeeper"):
        reminds.append("wishkeeper ran alone — start the siesta freebie now (clio:siesta step 2.2)")
    if by_rule("unreached"):
        reminds.append(f"text printed before a tool call never reached dima («{by_rule('unreached')[0]}…») — what he must read goes in the last message")
    for said in by_rule("empty-promise"):
        reminds.append(f"the reply says «{said}» with no {'orbit add' if said == 'proposed in orbit' else 'command'} that turn — a promise lands with its call")
    if by_rule("landed-unread"):
        reminds.append(f"«{by_rule('landed-unread')[0]}» with no git or job read that turn — read `git log` or the job's output before saying it")
    if by_rule("state-unread"):
        reminds.append(f"«{by_rule('state-unread')[0]}» with no read that turn — read the thing back (a pid, a file, the target) before saying it")
    if by_rule("estimate-unread"):
        reminds.append("an estimate with no member read — ask the member for its count, or label it «my guess»")
    if by_rule("empty-reply"):
        reminds.append("the answer sat in a mid-turn block dima never sees — open this reply with it in full")
    if by_rule("wait-on-crow"):
        reminds.append("a 🔭 line named crow — a wake never holds the session")
    if by_rule("wait-without-dima"):
        reminds.append("an open orbit ask and no 🔭 line naming **🙋‍♂️ dima** — end on `🔭 waiting on **🙋‍♂️ dima**`")
    if by_rule("round-buried"):
        reminds.append("a round closed a turn dima did not start, the next wake buries it — reprint it whole in your reply to his next prompt")
    if by_rule("printed-early"):
        reminds.append("an ask said «printed» or «in my reply» before the reply went out, so his tick may land on nothing read — post such an ask after the reply, or drop the word")
    if by_rule("note-only"):
        reminds.append("the reply pointed at the board while the proposal sat only in an ask's hidden note — print the proposal in the thread")
    if by_rule("no-next-item"):
        reminds.append("a queue-run done report with no «next catch:» — end it with the next big item, never a substep, and «my take:» (clio:lowtide), its pick an orbit ask")
    if by_rule("quiet-wake"):
        reminds.append("a wake that only reports a commit or push prints nothing; it rides the next reply")
    if by_rule("plain-verdict"):
        reminds.append(f"a verdict word printed plain («{by_rule('plain-verdict')[0]}») — bold with its badge: **🌼 clean**, **🩹 fix**, **🪜 escalate**")
    if by_rule("postponed-no-blocker"):
        reminds.append(f"a step postponed with no blocker named («{by_rule('postponed-no-blocker')[0]}») — run it now, or name the blocker or his word on that line (craft-pm § the freebie rule)")
    if by_rule("woken-noise"):
        reminds.append("a reply in a turn dima did not start, with no question, hazard or thing he can use — hold it for his next prompt (FRM-721 P1)")
    if by_rule("woken-pile"):
        reminds.append("a second woken-turn reply before he answered the last one — hold it for his next prompt (FRM-721 P4)")
    if by_rule("chore-news"):
        reminds.append(f"a chore told as news («{by_rule('chore-news')[0]}») — say what it changes for him, or cut it (FRM-721 P2)")
    if by_rule("browser-cant"):
        reminds.append(f"a can't about a signed-in page («{by_rule('browser-cant')[0]}») — try the fleet Chrome first (`agent-browser --cdp 9333`, x:drive-browser); say can't only after it failed there")
    if by_rule("dead-end"):
        reminds.append(f"«{by_rule('dead-end')[0]}» with no check in its sentence — say in plain words what you tried or ran, or mark it (inference)")
    if by_rule("table"):
        reminds.append("a markdown table — `- key — value` bullets")
    late, stale = by_rule("future-stamp"), by_rule("stale-stamp")
    if late or stale:
        reminds.append(f"📄 stamp {(late or stale)[0]} was off the clock — copy the prompt hook's now")
    if by_rule("middot"):
        reminds.append("a ·-joined list — one bullet per item")
    if by_rule("grill-fence"):
        reminds.append("a grill answer fence — grill picks go to orbit")
    if by_rule("grill-drift"):
        reminds.append(f"the grill drifted from orbit ({by_rule('grill-drift')[0]}) — write the grill once, each ask copies its number")
    if by_rule("grill-unasked"):
        reminds.append(f"a grill question ({by_rule('grill-unasked')[0]}) printed with no orbit ask — add one ask per question now (shape-idea grill.md)")
    if by_rule("unglossed-id"):
        reminds.append(f"unglossed ids ({', '.join(by_rule('unglossed-id'))}) — say what each is in plain words, the id after it in brackets, or leave the id out")
    if by_rule("dead-link"):
        reminds.append(f"a dead relative link ({by_rule('dead-link')[0]}) — path from the session folder")
    if reminds:
        os.makedirs(REMIND_DIR, exist_ok=True)
        with open(os.path.join(REMIND_DIR, f"{event.get('session_id') or 'none'}.txt"), "w") as f:
            f.write("; ".join(reminds))


def prompt() -> None:
    # UserPromptSubmit: the last reply's style misses join this prompt once, then the file is gone
    event = json.load(sys.stdin)
    lines: list[str] = []
    path = os.path.join(REMIND_DIR, f"{event.get('session_id') or 'none'}.txt")
    if os.path.exists(path):
        with open(path) as f:
            line = f.read().strip()
        os.remove(path)
        if line:
            lines.append(f"↩️ reply-check, your last reply: {line}. fix the shape from now on; no reprint needed.")
    # before the fact: a Stop hook cannot unprint a woken reply (FRM-721 P1, P4)
    said = str(event.get("prompt") or "").lstrip()
    # the plugin also carries dima's own orbit ticks and herdr lines: those are his turn, never a woken one
    if said.startswith(WOKEN_OPENERS) and not DIMA_VIA_PLUGIN.search(said):
        lines.append(WOKEN_TURN)
    if lines:
        context = "\n".join(lines)
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": context}}, ensure_ascii=False))

if __name__ == "__main__":
    try:
        prompt() if sys.argv[1:] == ["--prompt"] else main()
    except Exception as error:  # a logging hook must never break a session's stop
        print(f"reply-check: {error}", file=sys.stderr)
    sys.exit(0)
