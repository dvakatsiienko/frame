#!/usr/bin/env python3
"""fl ats edit — change the current Against the Storm settlement by hand, no agent needed.

  edit blueprint   [old] [new]    swap an owned blueprint
  edit blueprint-add [name]       add a blueprint, nothing given up
  edit order       [old] [new]    swap an order's option, or a picked, unfinished order
  edit cornerstone [old] [new]    take one off, the game offers the new one as an extra pick
  edit hunger      [species|all]  clear hunger
  edit revive      [name]         bring back a villager who died, as a builder
  edit payment     [name]         drop a payment you owe, for free
  edit trades      [fair|best]    reroll the trade offers: one fair roll, or the best of 20 for your storage
  edit goods       [good] [n]     add goods to the main warehouse
  edit mystery     [old] [new]    swap a storm mystery, each one explained in the list
  edit movable-buildings          every building movable for free in this town, run again to switch it off
  edit undo                       put back the save from before the last edit here
  --no-start                           leave the game closed after

A name left out opens a type-to-filter list. Names are the ones the game shows, typed loosely.
Every run: the game is closed, the save is copied to ~/.local/share/fl-ats-backups/, written, read back.
Game facts come from the decoded game in ~/.local/share/fl-dump/; FL_ATS_SAVE points at another save (tests).
After any change here: python3 fl-ats-edit.test.py (a second, never touches the game).
"""
import glob
import hashlib
import importlib.util
import json
import os
import random
import re
import subprocess
import sys
import termios
import time
import tty
import unicodedata

HERE = os.path.dirname(os.path.realpath(__file__))
spec = importlib.util.spec_from_file_location("flr", os.path.join(HERE, "fl-ats-recipes.py"))
flr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(flr)

SAVE = os.environ.get("FL_ATS_SAVE") or flr.SAVE
TESTING = SAVE != flr.SAVE
KEEP = 10  # backups, the rest go to the trash
SHARE = os.path.expanduser("~/.local/share")
BACKUPS = os.environ.get("FL_ATS_BACKUPS") or f"{SHARE}/fl-ats-backups"
ORDERS = os.path.expanduser("~/projects/firelink/games/against-the-storm/orders.md")
GAME = os.path.join(HERE, "fl-ats-game.sh")
RACES = ("Human", "Beaver", "Lizard", "Harpy", "Fox", "Frog", "Bat")
STORM = 2
KEEP_HOME = {"Planks", "Parts", "Pipe", "Bricks", "Coal", "Simple Tools", "Pack of Provisions", "Biscuits"}
NEEDS = {"Housing Need Category": "a home", "Food Need Category": "complex food", "Clothing Need Category": "clothing", "Services Need Category": "a service"}
# the game's text for these keeps its numbers in code, so they are written out here (wiki Forest Mysteries, game 1.11)
MYSTERIES = {
    "Absorption": "burning a cyst takes 5 s longer",
    "Acid Rain": "building materials: 50 % fewer made",
    "Aura of Fear": "resolve drops twice as fast",
    "Blight from the Sky": "1 cyst a storm, times the year",
    "Blightrot Infection": "2 cysts for each villager who dies or leaves",
    "Cloudburst": "every villager asks for goods, or resolve drops",
    "Corrosive Rainfall": "copper bars, crystalized dew and what needs them: 50 % fewer made",
    "Creeping Shadows": "opening a glade in a storm: −10 resolve for 3 min",
    "Death and Decay": "each villager who dies becomes a Blood Flower",
    "Devastating Storms": "−20 resolve for everyone",
    "Devastation": "pay 1 pack of building materials times the year, or 3 buildings fall to ruins",
    "Faint Flame": "goods sacrificed in the hearth burn 40 % faster",
    "Flooded Roads": "trade routes take 50 % longer",
    "Greater Threat": "−2 resolve for each dangerous or forbidden glade opened so far",
    "Grim Fate": "1 villager dies a storm, times the year",
    "Horrors from Beneath": "miners get −10 resolve",
    "Humid Climate": "hearths burn 20 % more fuel per hostility level",
    "Hunger Storm": "a missed meal counts twice",
    "Insatiable Hunger": "10 % chance per hostility level to eat double",
    "Leakage": "the Ancient Hearth has 300 less resistance",
    "Muddy Ground": "walking off roads is 30 % slower",
    "No contact": "reputation no longer lowers impatience",
    "Quaking Bog": "gathering is 50 % slower",
    "Rot from the Sky": "food is made 15 % slower per hostility level",
    "Rotten Rain": "a Blood Flower grows in town every 90 s",
    "Rotting Wood": "trees fall 50 % faster but give nothing",
    "Sacred Flame Rituals": "pay 3 wood per villager, or 2 leave",
    "Spreading Contamination": "impatience grows 5 % faster per cyst",
    "Unearthly Element": "one sacrifice stack less in the hearth",
    "Unnatural Erosion": "pay 5 oil times the year, or 2 gathering nodes are destroyed",
    "Unyielding Corruption": "no favoring while the hearth is corrupted",
    "Vanishing Goods": "10 % chance per hostility level that a service uses double goods",
    "Vanishing Water": "rain engines waste 1 water for every 2 used",
    "Vassal Tax": "pay 5 amber times the year, or +1 impatience",
}
PINK, GRAY, GREEN, RED, BOLD, OFF = "\033[38;5;212m", "\033[90m", "\033[32m", "\033[31m", "\033[1m", "\033[0m"


def step(icon, text, note=""):
    print(f"  {icon} {text}" + (f"  {GRAY}{note}{OFF}" if note else ""), flush=True)


def stop(text, fix=""):
    print(f"  ❌ {RED}{text}{OFF}" + (f"\n     {fix}" if fix else ""), file=sys.stderr)
    sys.exit(1)


def cancel():
    step("💤", "nothing changed")
    sys.exit(0)


# --- the game's own facts, boiled down once per game version


def pointer(ref):
    return (ref or {}).get("m_PathID")


def penalty(effect, assets):
    """what a missed-need mystery does to a villager, in plain words, from the effect's own numbers."""
    percent = lambda key: f"{abs(effect[key]) * 100:.0f} %"
    kind = effect["displayName"]["key"]
    if kind.startswith("ResolveEffect_"):
        resolve = f"−{abs(assets[pointer(effect['effect'])]['resolve'])} resolve"
        return f"{resolve}, again every {effect['interval']:.0f} s" if effect.get("interval") else resolve
    return {
        "Perk_VillagerSpeed_Exhausted_Name": lambda: f"walks {percent('amount')} slower",
        "Perk_NoProductionChance_Distracted_Name": lambda: f"{percent('chance')} chance to lose what they make",
        "Perk_VillagerExtraConsumption_Gluttonous_Name": lambda: f"{percent('chance')} chance to eat double",
        "Perk_VillagerBreakTime_Stagnant_Name": lambda: f"breaks come {percent('amount')} sooner",
        "Perk_VillagerDeathChance_Fading_Name": lambda: f"{percent('chance')} chance to die every {effect['interval']:.0f} s",
        "Perk_VillagerDeathChance_Danger_Name": lambda: f"{percent('chance')} chance to die every {effect['interval']:.0f} s",
    }[kind]()


def reward_words(own, title, about, amount, good):
    """an order's reward the way he would say it; `good` = the good's title or None."""
    if good and own.endswith("pm"):
        return f"{amount} {good} a minute"
    if good and re.search(r"\+\d+$", own):
        return f"+{amount} {good} a batch"
    if good:
        return f"{amount} {good}"
    if own.endswith("Blueprint"):
        return f"{title} blueprint"
    if m := re.match(r"NewRandomVillagers (\d+)$", own):
        return f"{m[1]} new villagers"
    if title.startswith("Group of "):
        return f"{own.split()[-1]} {title.removeprefix('Group of ')}"
    if m := re.match(r"(.+?)  ?\+(\d+)(?: \(Composite\))?$", own):
        return f"{title} (+{m[2]} % in the {m[1]})" if "goods produced in the" in about or "Composite" in own else f"{title} (+{m[2]})"
    return title


def build_catalog(dump):
    text = json.load(open(f"{dump}/data/text/en.txt", encoding="utf-8-sig"))
    assets = {}
    for path in glob.glob(f"{dump}/data/mono/sharedassets0/*.json"):
        assets[int(path.rsplit(".", 2)[1])] = json.load(open(path))
    name = lambda pid: (assets.get(pid) or {}).get("m_Name")

    def words(ref):
        return re.sub(r"<[^>]+>", "", text.get((ref or {}).get("key") or "", "")).strip()

    def named(asset):
        return words(asset.get("displayName")) or asset["m_Name"]

    kinds = {}
    for asset in assets.values():
        for kind, sample in (("per-minute", "Grain 3pm"), ("raw", "Berries +2"), ("newcomers", "NewNewcomersBonus_Random"), ("hooked", "Hostility for Sales")):
            if asset.get("m_Name") == sample and "rarity" in asset:
                kinds[pointer(asset["m_Script"])] = kind
    out = {"buildings": {}, "cornerstones": {}, "goods": {}, "rewards": {}, "reward_titles": {}, "wanted": {}, "payments": {}, "titles": {}, "mysteries": {}}
    for asset in assets.values():
        own = asset.get("m_Name") or ""
        if own.startswith("BlueprintCollection"):
            for entry in asset["buildings"]:
                b = assets[pointer(entry["building"])]
                if b["m_Name"] not in [f"{r} House" for r in RACES]:
                    out["buildings"][b["m_Name"]] = {"title": named(b), "replaces": name(pointer(b.get("replaces")))}
        elif own.startswith("Default ") and "effects" in asset:
            for pid in map(int, re.findall(r'"m_PathID": (\d+)', json.dumps(asset["effects"]))):
                e = assets.get(pid) or {}
                if "rarity" not in e:
                    continue
                good = e.get("good") if isinstance(e.get("good"), dict) else {}
                about = re.sub(r"\{[^}]*\}", "N", words(e.get("description"))).replace("\n", " ")
                out["cornerstones"][e["m_Name"]] = {
                    "title": named(e),
                    "about": about if len(about) > 12 else "",
                    "kind": kinds.get(pointer(e["m_Script"])),
                    "tangled": bool(e.get("instantEffects") or e.get("clearEffectsOnRemove") or e.get("fireAndRemove")),
                    "good": name(pointer(good.get("good"))),
                    "amount": good.get("amount", e.get("amount")),
                }
        elif "rewards1" in asset:
            out["rewards"][own] = [[[name(pointer(r["effect"])), r["chance"]] for r in asset[k]] for k in ("rewards1", "rewards2", "rewards3")]
            for e in (assets[pointer(r["effect"])] for k in ("rewards1", "rewards2", "rewards3") for r in asset[k]):
                good = e.get("good") if isinstance(e.get("good"), dict) else {}
                box = assets.get(pointer(good.get("good")))
                out["reward_titles"][e["m_Name"]] = reward_words(e["m_Name"], named(e), words(e.get("description")), good.get("amount"), box and named(box))
        elif "wantedGoods" in asset:
            out["wanted"][own] = [name(pointer(g)) for g in asset["wantedGoods"]]
        if "seasonsToPay" in asset:
            out["payments"][own] = named(asset)
        if "tradingSellValue" in asset:
            out["goods"][own] = asset["tradingSellValue"]
            if not own.startswith(("_Meta", "TEMP", "[WE]")) and "tutorial" not in own:
                out["titles"][own] = named(asset)
        if "hostilityLevel" in asset and asset["season"] == STORM and "[BIOME]" not in own and "TO DELETE" not in own:
            needs = [NEEDS[name(pointer(c["category"]))] for c in asset.get("conditions", [])]
            effect = assets[pointer(asset.get("villagerEffect") or asset["effect"])]
            if asset.get("isPositive", effect.get("isPositive")):
                continue
            title = named(asset if needs else effect)
            listing = " or ".join(filter(None, [", ".join(needs[:-1]), needs[-1]])) if needs else ""
            out["mysteries"][own] = {
                "title": title, "about": f"without {listing}: {penalty(effect, assets)}" if needs else MYSTERIES.get(title, ""), "level": asset["hostilityLevel"],
                "cost": asset["difficultyCost"], "offered": bool(needs and asset["isInCustomMode"]),
            }
    towns = json.load(open(f"{dump}/data/wanted-goods.json"))
    out["wanted"].update({biome: lists[0] for biome, lists in towns.items()})
    return out


def catalog():
    dumps = glob.glob(f"{SHARE}/fl-dump/against-the-storm/*/data/wanted-goods.json")
    if not dumps:
        stop("the decoded game data is missing", "ask a firelink thread to run dump-data.py and dump-wanted-goods.py")
    newest = max(dumps, key=os.path.getmtime)
    dump = os.path.dirname(os.path.dirname(newest))
    cache = f"{SHARE}/fl-ats-edit/catalog-{os.path.basename(dump)}.json"
    if not os.path.exists(cache) or os.path.getmtime(cache) < max(os.path.getmtime(newest), os.path.getmtime(__file__)):
        step("📚", "reading the game's names", "a few seconds, only after an update")
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        facts = json.dumps(build_catalog(dump))
        with open(cache, "w") as f:
            f.write(facts)
    return json.load(open(cache))


# --- asking


def gum(*args, rows=None):
    run = subprocess.run(["gum", *args], input="\n".join(rows) if rows else None, stdout=subprocess.PIPE, text=True)
    if run.returncode:
        cancel()
    return run.stdout.rstrip("\n")


def squash(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def cells(char):
    return 0 if unicodedata.combining(char) else 2 if unicodedata.east_asian_width(char) == "W" else 1


def fit(line, room):
    """cut a line to `room` cells, before any color goes in."""
    for i, char in enumerate(line):
        room -= cells(char)
        if room < 0:
            return line[:i].rstrip()
    return line.rstrip()


def paint(line, wide):
    """the title and every number in the note bold; gum prints the picked line back with the color gone."""
    return f"{BOLD}{line[:wide]}{OFF}" + re.sub(r"\d[\d:.]*( %)?", lambda m: f"{BOLD}{m[0]}{OFF}", line[wide:])


def choose(title, rows, typed=None):
    """rows: [(key, title, note)]; a typed name that fits one row is taken, anything else opens the list."""
    if not rows:
        stop(f"{title}: nothing to pick from")
    value = ""
    if typed:
        want = squash(typed)
        loose = re.compile(".*".join(map(re.escape, want)))
        for fits in (
            [r for r in rows if want in (squash(r[1]), squash(str(r[0])))],
            [r for r in rows if want in squash(r[1])],
            [r for r in rows if loose.search(squash(r[1]))],
        ):
            if len(fits) == 1:
                return fits[0][0]
            if fits:
                break
        if not sys.stdin.isatty():
            stop(f"{title}: «{typed}» fits {len(fits)} names", ", ".join(r[1] for r in (fits or rows)[:12]))
        value = typed if fits else ""
        if not fits:
            step("🔎", f"no «{typed}» here", "pick from the list")
    elif not sys.stdin.isatty():
        stop(f"{title}: a name is needed", ", ".join(r[1] for r in rows[:12]))
    wide = max(len(r[1]) for r in rows)
    room = os.get_terminal_size(sys.stderr.fileno()).columns - 4
    lines = {}
    for key, name, note in rows:
        line = fit(f"{name:<{wide}}  {note}", room)
        while line in lines:
            line += " "
        lines[line] = key
    picked = gum(
        "filter", "--header", f"{title}  ({len(rows)})", "--placeholder", "type a few letters…", "--value", value,
        "--height", str(min(len(rows) + 4, 18)), "--indicator", "›", "--no-strip-ansi", rows=[paint(line, wide) for line in lines],
    )
    return lines.get(picked) or next(k for line, k in lines.items() if line.rstrip() == picked.rstrip())


def confirm(change, start):
    print(f"\n  {BOLD}{PINK}{change}{OFF}\n")
    if not sys.stdin.isatty():
        return start
    keyboard = sys.stdin.fileno()
    calm = termios.tcgetattr(keyboard)
    try:
        tty.setcbreak(keyboard)
        while True:
            box = f"{PINK}[✓]{OFF}" if start else f"{GRAY}[ ]{OFF}"
            print(f"\r\033[K  {box} start the game after   {GRAY}enter does it, space ticks, esc cancels{OFF}", end="", flush=True)
            key = os.read(keyboard, 8)
            if key == b" ":
                start = not start
            elif key in (b"\r", b"\n"):
                return start
            elif key in (b"\x1b", b"q", b""):
                print("\r\033[K", end="")
                cancel()
    finally:
        termios.tcsetattr(keyboard, termios.TCSADRAIN, calm)
        print("\r\033[K", end="", flush=True)


# --- the save


class Save:
    def __init__(self):
        if not os.path.exists(SAVE):
            stop("no settlement is running", "start or continue one in the game first")
        self.raw = open(SAVE, "rb").read()
        self.data = json.loads(self.raw.decode("utf-8-sig"))
        if flr.dump_save(self.data) != self.raw:
            stop("this save has a layout the tool doesn't know, so it won't touch it", "a game update may have changed it: ask a firelink thread")

    def write(self, what):
        out = flr.dump_save(self.data)
        if json.loads(out.decode("utf-8")) != self.data:
            stop("the new save doesn't read back the same, nothing written")
        replace_save(self.raw, out, what)


def trash(folders):
    subprocess.run(["/usr/bin/trash", *folders], check=False)


def replace_save(before, after, what):
    if not TESTING and flr.game_running():
        stop("the game started meanwhile, nothing written")
    if open(SAVE, "rb").read() != before:
        stop("the game wrote the save meanwhile, nothing written", "run it again")
    now = time.time()
    folder = f"{BACKUPS}/{time.strftime('%Y%m%d-%H%M%S', time.localtime(now))}.{int(now % 1 * 1000):03}-edit-{what}"
    os.makedirs(folder)
    with open(f"{folder}/Save.save", "wb") as f:
        f.write(before)
    with open(f"{folder}/after.sha", "w") as f:
        f.write(hashlib.sha256(after).hexdigest())
    temp = SAVE + ".fl-tmp"
    with open(temp, "wb") as f:
        f.write(after)
    os.replace(temp, SAVE)
    if open(SAVE, "rb").read() != after:
        stop("the save didn't read back right", f"the old one is in {folder}")
    step("💾", "backed up", folder.replace(os.path.expanduser("~"), "~"))
    old = sorted(glob.glob(f"{BACKUPS}/2*/"))[:-KEEP]
    if old:
        trash(old)


def close_game():
    if TESTING or not flr.game_running():
        return
    step("🎮", "the game is running")
    if not sys.stdin.isatty():
        stop("close the game first", "save and exit to the main menu, then quit")
    gum("confirm", "Save and exit to the main menu first. Close the game now?", "--affirmative", "close it", "--negative", "cancel")
    if subprocess.run([GAME, "stop"]).returncode or flr.game_running():
        stop("the game is still running")


def built(data, model):
    return sum(b.get("model") == model for kind in data["buildings"].values() if isinstance(kind, list) for b in kind if isinstance(b, dict))


# --- the edits: each asks, changes save.data and returns (the change in words, a name for the backup)


def not_owned(save, cat):
    owned = save.data["content"]["buildings"]
    return sorted(((n, b["title"], "") for n, b in cat["buildings"].items() if n not in owned), key=lambda r: r[1])


def lock_small_camp(content, small):
    """what the game does when a big camp is unlocked: its small one leaves the build menu (GameContentService.Replace)."""
    if small:
        content["replacedBuildings"].append(small)
        if small in content["buildings"]:
            content["buildings"].remove(small)


def edit_blueprint(save, cat, args):
    content, known = save.data["content"], cat["buildings"]
    owned = content["buildings"]

    def note(name):
        n = built(save.data, name)
        return f"built ×{n}: they stay, no new ones" if n else ""

    old = choose("🏡 blueprint to give up", [(n, known[n]["title"], note(n)) for n in reversed(owned) if n in known], args[0])
    new = choose(f"🏡 {known[old]['title']} →", not_owned(save, cat), args[1])
    owned[owned.index(old)] = new
    small = known[old]["replaces"]
    if small in content["replacedBuildings"]:
        content["replacedBuildings"].remove(small)
        owned.append(small)
    lock_small_camp(content, known[new]["replaces"])
    return f"🏡 {known[old]['title']} → {known[new]['title']}" + (f"  ({note(old)})" if note(old) else ""), "blueprint"


def edit_blueprint_add(save, cat, args):
    new = choose("🏡 blueprint to add", not_owned(save, cat), args[0])
    content, b = save.data["content"], cat["buildings"][new]
    content["buildings"].append(new)
    lock_small_camp(content, b["replaces"])
    return f"🏡 added: {b['title']}", "blueprint-add"


ORDER_LINE = re.compile(r"- \*\*(.+?)\*\* \(`(.+?)`, tier ([^,)]+)(.*?)\): (.*) → (.*)$")


def all_orders():
    """orders.md, one dict an order; `sets` = the difficulty flag of each variant, `asks` = what it wants, both by the save's setIndex."""
    out = {}
    for line in open(ORDERS, encoding="utf-8"):
        m = ORDER_LINE.match(line)
        if not m:
            continue
        title, model, tier, flags, ask, rewards = m.groups()
        variants = [re.match(r"\[(\d+)\] (.*)$", x).groups() for x in ask.split(" | ")]
        out[model] = {
            "title": title, "tier": tier.split("/"), "active": "inactive" not in flags, "seconds": float(limit[1]) if (limit := re.search(r"⏱ ([\d.]+) s", flags)) else 0,
            "sets": [int(flag) for flag, _ in variants], "asks": [text for _, text in variants], "not_on": rewards.partition(" , not on ")[2].split(", "),
        }
    return out


def clock(order):
    """the time limit as a column, blank for an order without one."""
    return f"⏰ {order['seconds'] // 60:.0f}:{order['seconds'] % 60:02.0f}" if order and order["seconds"] else ""


def timed_first(rows):
    """rows: [(key, title, clock, note)]; the timed ones on top, their clock in its own column."""
    wide = max((len(r[2]) for r in rows), default=0)
    blank = " " * (wide + 1)
    return [(k, title, (f"{time:<{wide}}  " if time else f"{blank}  " if wide else "") + note) for k, title, time, note in sorted(rows, key=lambda r: not r[2])]


def edit_order(save, cat, args):
    known, current = all_orders(), save.data["orders"]["currentOrders"]
    title = lambda model: known[model]["title"] if model in known else model
    rows, slots = [], {}
    for number, order in enumerate(current, 1):
        if order["completed"] or order["isFailed"]:
            continue
        if order["picked"]:
            choices = [(None, title(order["model"]), clock(known.get(order["model"])), f"order {number}, picked: its progress is lost")]
        elif order["picks"]:
            choices = [(i, title(p["model"]), clock(known.get(p["model"])), f"order {number}, one of {len(order['picks'])} options") for i, p in enumerate(order["picks"])]
        else:
            choices = [(None, f"Order {number}", "", "not opened yet")]
        for option, name, time_limit, note in choices:
            key = f"{number}.{option}"
            slots[key] = (order, option, name)
            rows.append((key, name, time_limit, note))
    order, option, old = slots[choose("📜 order to replace", timed_first(rows), args[0])]
    used = {o["model"] for o in current} | {p["model"] for o in current if not o["picked"] for p in o["picks"] or []}
    biome = save.data["conditions"]["biomeName"]
    variants = {}
    for model, o in known.items():
        fits = [i for i, flag in enumerate(o["sets"]) if flag & order["difficulty"]]
        if fits and o["active"] and order["tierModel"] in o["tier"] and model not in used and biome not in o["not_on"] and model in cat["rewards"]:
            variants[model] = random.choice(fits)
    rows = sorted(((m, title(m), clock(known[m]), known[m]['asks'][i]) for m, i in variants.items()), key=lambda r: r[1])
    new = choose(f"📜 {old} →", timed_first(rows), args[1])
    rewards = [random.choices([r[0] for r in pool], [r[1] for r in pool])[0] for pool in cat["rewards"][new] if pool]
    pick = {"model": new, "setIndex": variants[new], "firstSeenTime": float(order["startTime"]), "failed": False, "rewards": rewards}
    if option is None:
        # the game fills an order in when its option is clicked (OrdersService.OrderPicked), so a picked one goes back to unpicked
        order.update(model=None, setIndex=0, picked=False, tracked=False, timeLeft=0.0, rewards=None, complied=False, anyObjectiveTimed=False, objectives=None, picks=[pick])
    else:
        pick["firstSeenTime"] = order["picks"][option]["firstSeenTime"]
        order["picks"][option] = pick
    return f"📜 {old} → {title(new)}: {known[new]['asks'][variants[new]]}{'  ' + clock(known[new]) if clock(known[new]) else ''}\n     rewards: {', '.join(cat['reward_titles'][r] for r in rewards)}\n     open the orders in the game and pick it", "order"


def why_it_stays(save, cat, name):
    """the reason a cornerstone can't be taken off cleanly, or None. only the kinds whose removal is known pass."""
    c, data = cat["cornerstones"].get(name), save.data
    if not c or not c["kind"] or c["tangled"]:
        return "changes too many things at once"
    if data["effects"]["perks"].get(name, {}).get("stacks") != 1:
        return "you have it more than once"
    if any(name in json.dumps(x) for x in data["hookedEffects"]["toAdd"] + data["hookedEffects"]["toRemove"]):
        return "the game is still applying it"


def edit_cornerstone(save, cat, args):
    data, known = save.data, cat["cornerstones"]
    stones, effects, hooks = data["cornerstones"], data["effects"], data["hookedEffects"]
    if stones["currentPicks"]:
        stop("a cornerstone pick is waiting in the game", "take it first, then come back")
    title = lambda n: known[n]["title"] if n in known else n
    rows = []
    for name in stones["activeCornerstones"]:
        reason = why_it_stays(save, cat, name)
        if reason:
            step("🔒", f"{title(name)} stays", reason)
        else:
            rows.append((name, title(name), known[name]["about"]))
    old = choose("💎 cornerstone to give up", rows, args[0])
    rows = sorted(((n, c["title"], c["about"]) for n, c in known.items() if n not in stones["activeCornerstones"]), key=lambda r: r[1])
    new = choose(f"💎 {title(old)} →", rows, args[1])
    c = known[old]
    if c["kind"] == "per-minute":
        effects["goodsPerMin"].remove(next(g for g in effects["goodsPerMin"] if g["model"] == old))
    elif c["kind"] == "raw":
        effects["rawGoodsProductionBonus"][c["good"]] -= c["amount"]
    elif c["kind"] == "newcomers":
        effects["newcomersBonus"] -= c["amount"]
    elif c["kind"] == "hooked":
        hooks["activeEffects"] = [h for h in hooks["activeEffects"] if h["model"] != old]
    del effects["perks"][old]
    stones["activeCornerstones"].remove(old)
    stones["currentPicks"].append({
        "date": dict(stones["lastPickDate"]), "seed": random.randrange(1, 2**31 - 1), "isExtra": True,
        "id": random.randrange(900000, 999999), "viewConfiguration": None, "options": [new],
    })
    return f"💎 {title(old)} → {title(new)}\n     the game offers it as a cornerstone pick: take it there", "cornerstone"


def edit_hunger(save, cat, args):
    hungry = {}
    for v in save.data["actors"]["villagers"]:
        if "Hunger Penalty" in v["resolveEffects"]:
            hungry.setdefault(v["race"], []).append(v)
    if not hungry:
        step("🍲", "nobody is hungry")
        sys.exit(0)
    total = sum(map(len, hungry.values()))
    rows = [("all", "All", f"{total} hungry")] + [(r, r, f"{len(v)} hungry") for r, v in sorted(hungry.items())]
    typed = args[0]
    if typed and typed.lower().endswith("s") and typed.lower() != "s":
        typed = {"harpies": "harpy", "foxes": "fox"}.get(typed.lower(), typed[:-1])
    who = choose("🍲 whose hunger to clear", rows, typed)
    fed = [v for race, group in hungry.items() if who in ("all", race) for v in group]
    for v in fed:
        del v["resolveEffects"]["Hunger Penalty"]
    return f"🍲 hunger cleared: {len(fed)} {'villagers' if who == 'all' else who}", "hunger"


def missing_villagers(save):
    """villagers an earlier save of this settlement still holds, newest save first."""
    data, stats, found = save.data, save.data["stats"], {}
    here = {v["id"] for v in data["actors"]["villagers"]}
    place = lambda d: (d["conditions"]["seed"], d["conditions"]["mapName"])
    earlier = [os.path.join(os.path.dirname(SAVE), "Save_Backup.save"), *glob.glob(f"{BACKUPS}/*/Save.save")]
    for path in sorted(filter(os.path.exists, earlier), key=os.path.getmtime, reverse=True):
        if len(found) >= stats["deadVillagers"] + stats["leftVillagers"]:
            break
        old = json.load(open(path, encoding="utf-8-sig"))
        if place(old) == place(data) and old["engine"]["time"] <= data["engine"]["time"]:
            for v in old["actors"]["villagers"]:
                if v["id"] not in here and v["isAlive"]:
                    found.setdefault(v["id"], (v, old["engine"]["time"]))
    return found


def edit_revive(save, cat, args):
    data = save.data
    villagers, now = data["actors"]["villagers"], data["engine"]["time"]
    if not data["stats"]["deadVillagers"]:
        step("🌱", "nobody died here")
        sys.exit(0)
    found = missing_villagers(save)
    if not found:
        stop("no earlier save still has them alive")
    ago = lambda t: f"{(now - t) // 60:.0f}:{(now - t) % 60:02.0f}"
    rows = [(i, v["name"], f"{v['race']}, {v['profession']}, alive {ago(t)} before this save") for i, (v, t) in found.items()]
    who = choose("🌱 who to bring back", rows, args[0])
    gone = found[who][0]
    # a living one of the same species carries every effect the town has on right now, so the revived one is a copy of it, job taken off
    kin = [v for v in villagers if v["race"] == gone["race"] and not v["perks"]["otherPerks"] and not v["perks"]["workplaceGlobalPerks"] and set(v["perks"]["workplacePerks"]) <= {"Comfortable Job", "Proficiency"}]
    model = min(kin, key=lambda v: (bool(v["workId"]), len(v["perks"]["workplacePerks"])), default=None)
    if not model:
        stop(f"no living {gone['race']} to copy the town's effects from", "take one off a job in the game, save, then come back")
    back = json.loads(json.dumps(model))
    back.update({k: gone[k] for k in ("id", "name", "isMale", "arrivalTime")})
    perks = back["perks"]
    if "Comfortable Job" in perks["workplacePerks"]:
        back["resolveEffects"].pop("Comfortable Job", None)
    if "Proficiency" in perks["workplacePerks"]:
        perks["chanceForExtraProduction"] = max(0.0, round(perks["chanceForExtraProduction"] - 0.1, 6))
    perks.update(workplacePerks=[], workplaceBuildingsPerks=[])
    for need in [n for n in back["needsfulfilled"] if n.endswith(" Housing")]:
        back["needsfulfilled"].remove(need)
        back["resolveEffects"].pop(f"{need} Effect", None)
    back["fulfilledNeedsCategories"].pop("Housing Need Category", None)
    back["resolveEffects"].pop("Hunger Penalty", None)
    # homeless and standing idle, as the game itself saves a builder with nothing to do; it finds a bed on load
    back.update(
        profession="Builder", behaviour=5, workId=0, lastWorkId=0, workplaceIndex=-1,
        house=0, isHavingBreak=False, restProgress=0.0, isInTransition=False, isIdleStanding=True, isWorking=False,
        lastNeedsFulfillment=now, lastUpdate=now, lastIdleMove=now, lastActionStart=now, carriedGood={"name": "", "amount": 0},
        servedGoodRequest={"fromId": 0, "toId": 0, "good": {"name": None, "amount": 0}}, tasksIntStates={}, tasksStringStates={},
        tasksStack=[{"type": 204, "started": True, "completed": False, "progress": 0.0}, {"type": 5, "started": True, "completed": True, "progress": 0.0}],
    )
    villagers.insert(next((i for i, v in enumerate(villagers) if v["id"] > who), len(villagers)), back)
    data["stats"]["deadVillagers"] -= 1
    return f"🌱 {gone['name']} is back ({gone['race']}), as a builder", "revive"


def edit_payment(save, cat, args):
    owed, seasons = save.data["effects"]["payments"], ("drizzle", "clearance", "storm")
    if not owed:
        step("🧾", "you owe nothing")
        sys.exit(0)
    rows = []
    for i, p in enumerate(owed):
        good = re.sub(r"^\[[^]]*\] ", "", p["payment"]["name"])
        due = f"due year {p['dueDate']['year']}, {seasons[p['dueDate']['season']]}"
        rows.append((i, f"{p['payment']['amount']} {good}", f"{cat['payments'].get(p['model'], p['model'])}, {due}"))
    typed = args[0]
    by_name = [r[0] for r in rows if typed and squash(typed) in squash(r[2].rpartition(", due")[0])]
    index = by_name[0] if len(by_name) == 1 else choose("🧾 payment to drop", rows, typed)
    del owed[index]
    _, title, note = rows[index]
    return f"🧾 payment dropped: {title}\n     {note}", "payment"


def roll_offer(town, taken, cat):
    """one offer as TradeRoutesGenerator.GenerateNewOffer rolls it (1.11.5R, numbers from Trade Routes Config)."""
    value, standing = cat["goods"], town["standingLevel"]
    parts = [random.uniform(0.5, 1.5) for _ in range(4)]
    scale = random.uniform(3, 5) / sum(parts)
    size, price, fuel, travel = (p * scale for p in parts)
    good = random.choice([g for g in cat["wanted"][town["faction"] or town["biome"]] if g not in taken])
    amount = max(1, round(20 / value[good] * (1 + 0.4 * standing) * size))
    worth = value[good] * amount
    return {
        "townId": town["id"], "townName": town["townName"], "hasStaticName": town["hasStaticName"], "good": {"name": good, "amount": amount},
        "fuel": max(1, round(worth / value["[Packs] Pack of Provisions"] * (1 - 0.1 * standing) * 0.4 / fuel)),
        "price": max(1, round(worth / value["[Valuable] Amber"] * (1 + 0.1 * standing) * 1.8 * price)),
        "amount": 1, "travelTime": float(max(1, round(worth * 5 * (1 - 0.1 * standing) * travel))), "accpeted": False,
    }


def amber_now(towns, stock):
    """the amber he could take from storage today, each offer at up to x5; what the town builds and burns stays home."""
    total = 0
    for offer in (o for t in towns for o in t if not o["accpeted"]):
        name, amount = offer["good"]["name"], offer["good"]["amount"]
        if re.sub(r"^\[[^]]*\] ", "", name) not in KEEP_HOME:
            total += offer["price"] * min(5, stock.get(name, 0) // amount)
    return total


def edit_trades(save, cat, args):
    towns = save.data["trade"]["tradeTowns"]
    if not towns:
        stop("no trade towns here yet")
    rolls = {"fair": 1, "best": 20}
    how = "fair" if not args[0] and not sys.stdin.isatty() else choose("🎲 reroll", [("fair", "Fair", "one roll by the game's own odds"), ("best", "Best of 20", "20 rolls, keeps the one that pays most for what you have in storage")], args[0])

    def board():
        out = []
        for town in towns:
            offers = [o for o in town["offers"] if o["accpeted"]]
            while len(offers) < len(town["offers"]):
                offers.append(roll_offer(town, {o["good"]["name"] for o in offers}, cat))
            out.append(offers)
        return out

    stock = {g["Key"]: g["Value"] for g in save.data["goods"]["goods"]["goods"]} if how == "best" else {}
    before = amber_now([t["offers"] for t in towns], stock)
    new = max((board() for _ in range(rolls[how])), key=lambda b: amber_now(b, stock))
    for town, offers in zip(towns, new):
        town["offers"] = offers
    count = sum(not o["accpeted"] for offers in new for o in offers)
    if how == "best":
        return f"🎲 {count} trade offers rerolled, the best of 20\n     your storage could earn {before} → {amber_now(new, stock)} amber; accepted ones stay", "trades"
    return f"🎲 {count} trade offers rerolled once, accepted ones stay", "trades"


def edit_goods(save, cat, args):
    stock = save.data["goods"]["goods"]["goods"]
    have = {g["Key"]: g for g in stock}
    rows = [(n, title, f"{have[n]['Value']} now" if n in have else "none now") for n, title in cat["titles"].items()]
    good = choose("📦 good to add", sorted(rows, key=lambda r: r[1]), args[0])
    title, typed = cat["titles"][good], args[1]
    if typed is None and sys.stdin.isatty():
        typed = gum("input", "--header", f"📦 how many {title}?", "--placeholder", "a number, 1 to 999")
    if not re.fullmatch(r"[1-9]\d{0,2}", typed or ""):
        stop(f"{title}: «{typed or ''}» is no amount", "a whole number, 1 to 999")
    before = have[good]["Value"] if good in have else 0
    if good in have:
        have[good]["Value"] += int(typed)
    else:
        stock.append({"Key": good, "Value": int(typed)})
    return f"📦 {title}: {before} → {before + int(typed)}", "goods"


def edit_mystery(save, cat, args):
    data, known = save.data, cat["mysteries"]
    listed, state = data["conditions"]["seasonalEffects"], data["seasonalEffects"]
    here = {n: m for n, m in state["effects"].items() if n in known}
    if any(m["isActive"] or m["stacks"] for m in here.values()) or any(v["perks"]["weatherPerks"] for v in data["actors"]["villagers"]) or any(n in json.dumps(state["scheduledToRemove"]) for n in here):
        stop("a mystery is at work right now", "wait until the storm is over, save, then come back")
    note = lambda n, level: f"hostility {level}+  {known[n]['about']}"
    old = choose("🔮 storm mystery to give up", [(n, known[n]["title"], note(n, m["minHostility"])) for n, m in here.items()], args[0])
    price = known[old]["cost"]
    size = lambda n: "same size" if known[n]["cost"] == price else "milder" if known[n]["cost"] < price else "harsher"
    new_ones = sorted((n for n in known if known[n]["offered"] and n not in here), key=lambda n: (abs(known[n]["cost"] - price), known[n]["title"]))
    new = choose(f"🔮 {known[old]['title']} →", [(n, known[n]["title"], f"{size(n):<9}  {note(n, known[n]['level'])}") for n in new_ones], args[1])
    next(e for e in listed if e["name"] == old).update(name=new, type=2)
    here[old].update(model=new, minHostility=known[new]["level"], type=2, progress=0.0)
    state["effects"] = {new if n == old else n: m for n, m in state["effects"].items()}
    return f"🔮 {known[old]['title']} → {known[new]['title']} ({size(new)})\n     {note(new, known[new]['level'])}", "mystery"


def edit_movable_buildings(save, cat, args):
    # the owners of the game's own «all buildings can be moved» effect; any entry turns it on (ConstructionService.CanBeMoved); ours is already in his saves, so its text never changes
    owners, ours = save.data["effects"]["movingAllBuildingsEnablers"], "firelink free moving"
    if ours in owners:
        owners.remove(ours)
        return "🏗️ movable buildings off in this town", "movable-buildings"
    owners.append(ours)
    return "🏗️ movable buildings on in this town\n     every building but the Ancient Hearth, no cost; a new town starts without it", "movable-buildings"


def show_trades(save):
    for number, town in enumerate(save.data["trade"]["tradeTowns"], 1):
        print(f"\n  {BOLD}town {number}{OFF}  {GRAY}{town['faction'] or town['biome']}{OFF}")
        for o in town["offers"]:
            good = re.sub(r"^\[[^]]*\] ", "", o["good"]["name"])
            tag = f"  {GRAY}accepted{OFF}" if o["accpeted"] else ""
            print(f"    {o['good']['amount']:>3} {good:<24} → {o['price']:>2} amber  {GRAY}{o['fuel']} provisions, {o['travelTime']:.0f} s{OFF}{tag}")
    print()


def undo(start):
    folders = [f for f in sorted(glob.glob(f"{BACKUPS}/*-edit-*"), reverse=True) if os.path.exists(f"{f}/after.sha") and not os.path.exists(f"{f}/undone")]
    folders = [f for f in folders if not f.endswith("-undo")]
    if not folders:
        stop("no edit to undo")
    folder = folders[0]
    if not os.path.exists(SAVE):
        stop("no settlement is running, so there is nothing to undo")
    now, before = open(SAVE, "rb").read(), open(f"{folder}/Save.save", "rb").read()
    a, b = (json.loads(x.decode("utf-8-sig"))["conditions"] for x in (now, before))
    if (a["seed"], a["mapName"]) != (b["seed"], b["mapName"]):
        stop("the last edit was on another settlement, so its save can't come back here")
    stamp, what = os.path.basename(folder).split("-edit-")
    when = time.strftime("%d %b %H:%M", time.strptime(stamp.split(".")[0], "%Y%m%d-%H%M%S"))
    text = f"⏪ undo: {what}, {when}"
    if hashlib.sha256(now).hexdigest() != open(f"{folder}/after.sha").read():
        text += f"\n     ⚠️  you played since: everything after {when} is lost"
    start = confirm(text, start)
    replace_save(now, before, "undo")
    open(f"{folder}/undone", "w").close()
    step("✅", f"{what} undone")
    return start


EDITS = {"blueprint": edit_blueprint, "blueprint-add": edit_blueprint_add, "order": edit_order, "cornerstone": edit_cornerstone, "hunger": edit_hunger, "revive": edit_revive, "payment": edit_payment, "trades": edit_trades, "goods": edit_goods, "mystery": edit_mystery, "movable-buildings": edit_movable_buildings}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    flags = [a for a in sys.argv[1:] if a.startswith("-")]
    if {"-h", "--help"} & set(flags) or not args or args[0] not in (*EDITS, "undo") or set(flags) - {"--no-start"}:
        print(__doc__.strip())
        sys.exit(0 if {"-h", "--help"} & set(flags) else 2)
    what, start = args[0], "--no-start" not in flags
    limit = {"blueprint-add": 1, "hunger": 1, "revive": 1, "payment": 1, "trades": 1, "movable-buildings": 0, "undo": 0}.get(what, 2)
    if len(args) - 1 > limit:
        stop(f"{what} takes {limit or 'no'} name{'s' if limit != 1 else ''}", "a name with a space goes in quotes: \"small farm\"")
    close_game()
    if what == "undo":
        start = undo(start)
    else:
        cat, save = catalog(), Save()
        change, label = EDITS[what](save, cat, (args[1:] + [None, None])[:2])
        start = confirm(change, start)
        save.write(label)
        step("✅", f"{GREEN}done{OFF}")
        if what == "trades":
            show_trades(save)
    if start and not TESTING:
        try:
            subprocess.run([GAME, "start"])
        except KeyboardInterrupt:
            print()
            step("🎮", "stopped waiting for the game", "your edit is saved")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
        cancel()
