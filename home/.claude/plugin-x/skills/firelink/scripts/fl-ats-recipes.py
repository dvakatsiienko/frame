#!/usr/bin/env python3
"""fl-ats-recipes — carry Against the Storm recipe input settings from map to map.

The game's own preset (Recipes panel, save/load) keeps only production ceilings
and minimum reserves. Which inputs a recipe may use, their priorities and the
recipe's priority live per building inside the settlement save, so every new
map starts blank. This tool keeps them in one growing profile.

  fl-ats-recipes export                    merge the current settlement into the profile (read-only on the save)
  fl-ats-recipes import [--dry-run] [--all] seed the recipes not seeded yet in this settlement
                                        (--all: every building, overwriting your tweaks)
  fl-ats-recipes status                    which buildings are seeded, new, have a new recipe, or no profile yet
  fl-ats-recipes show                      list what the profile holds
  fl-ats-recipes restore                   put back the save from before the last import

Profile (version 2), filed by PRODUCT (coats, dye, pack of provisions), not by tier:
  - inputs (allowed + priority per ingredient) are shared by every building that makes the product
  - recipe priority, on/off and the local limit are kept per building type
    (crude workstation packs at 6, provisioner packs at 40)
  - a version-1 profile (filed by tier) is migrated on first use; clashes between tiers
    are printed, the current map's settings win, then the higher tier

Seeding: every building in a save has its own number (Clothier #702). import notes each
recipe it seeded as building number + recipe (`702/[Vanity] Coats`), per settlement (map seed
+ map name), and skips it next time, so your tweaks stay. A recipe a perk adds to a seeded
building is new and gets seeded; a demolished and rebuilt building has a new number.
A ledger of bare building numbers (before per-recipe seeding) counts every recipe those
buildings hold at that read as seeded.

Files:    ~/projects/firelink/games/against-the-storm/recipes/profile.json (+ history/ before every change)
          ~/projects/firelink/games/against-the-storm/recipes/settlements/ (seeded recipes per settlement)
Backups:  ~/.local/share/fl-ats-recipes/backups/ (the save before every import)
Env:      FL_ATS_RECIPES_HOME overrides the profile folder (tests)

Safety (import):
  - the save must round-trip byte-identical through this tool before any change (checked every run)
  - only these recipe fields change: ingredients[].priority, ingredients[].allowed, prio, active (on/off),
    and limit/isLimitLocal where the profile holds a local override; anything else = refused
  - the result is parsed back and compared with the intended save before it replaces the file
  - refused if the game writes the save during the run; temp file + atomic rename; re-read after
"""
import copy
import json
import os
import re
import shutil
import subprocess
import sys
import time

SAVE_DIR = os.path.expanduser(
    "~/Library/Application Support/Highball/bottles/Games/drive_c/users/dima/AppData/"
    "LocalLow/Eremite Games/Against the Storm/"
)
SAVE = os.path.join(SAVE_DIR, "Save.save")
HOME = os.environ.get("FL_ATS_RECIPES_HOME") or os.path.expanduser("~/projects/firelink/games/against-the-storm/recipes")
PROFILE = os.path.join(HOME, "profile.json")
HISTORY = os.path.join(HOME, "history")
SETTLEMENTS = os.path.join(HOME, "settlements")
BACKUPS = os.path.expanduser("~/.local/share/fl-ats-recipes/backups")

FIELDS = ("prio", "limit", "isLimitLocal", "active")
TIER = re.compile(r"\s*\bT(\d)\b\s*")


def product(model):
    """'[Needs Fullfilment] Coats T3' → '[Needs Fullfilment] Coats'; 'T1 Blight Fuel' → 'Blight Fuel'"""
    return TIER.sub(" ", model).strip()


def tier(model):
    m = TIER.search(model)
    return int(m.group(1)) if m else 0


def short(good):
    return good.split("] ")[-1]


# ---------- save io: byte-exact with the game's writer (Newtonsoft, indent 2, CRLF, uppercase E) ----------

def load_save(path=None):
    raw = open(path or SAVE, "rb").read()
    return raw, json.loads(raw.decode("utf-8"))


def dump_save(obj):
    s = json.dumps(obj, indent=2, ensure_ascii=False)
    s = re.sub(r"(?<=[\d.])e(?=[-+]\d)", "E", s)
    return s.replace("\n", "\r\n").encode("utf-8")


def recipe_holders(save):
    """every building in the save that has recipes with ingredients"""
    for cat, items in save["buildings"].items():
        if not isinstance(items, list):
            continue
        for b in items:
            if not isinstance(b, dict):
                continue
            recs = [r for r in b.get("recipes") or [] if isinstance(r, dict) and "ingredients" in r]
            if recs:
                yield cat, b, recs


def map_name(save):
    c = save.get("conditions") or {}
    return f'{c.get("mapName", "?")} ({c.get("biomeName", "?")}, {c.get("difficulty", "?")})'


# ---------- settlement ledger: which recipes import already seeded ----------

def recipe_key(bid, recipe):
    return f'{bid}/{recipe["model"]}'


def per_recipe(save, keys):
    """a bare building number from an older ledger stands for every recipe it holds now"""
    held = {str(b.get("id")): [recipe_key(b.get("id"), r) for r in recs] for _, b, recs in recipe_holders(save)}
    out = set()
    for k in keys:
        out |= {k} if "/" in k else set(held.get(k, []))
    return sorted(out)

def ledger_path(save):
    c = save.get("conditions") or {}
    key = re.sub(r"[^A-Za-z0-9_-]+", "-", f'{c.get("mapName", "map")}-{c.get("seed", "0")}')
    return os.path.join(SETTLEMENTS, key + ".json")


def load_ledger(save):
    p = ledger_path(save)
    if os.path.exists(p):
        led = json.load(open(p, encoding="utf-8"))
        for k in ("seeded", "previous"):
            led[k] = per_recipe(save, led.get(k, []))
        return led
    return {"map": map_name(save), "seeded": [], "previous": []}


def write_ledger(save, led):
    os.makedirs(SETTLEMENTS, exist_ok=True)
    p = ledger_path(save)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(led, f, indent=2, ensure_ascii=False)
    os.replace(tmp, p)


# ---------- profile ----------

def merge_slots(base, top):
    """grow, never shrink: top's goods overwrite base's, goods only base knows stay"""
    out = copy.deepcopy(base)
    while len(out) < len(top):
        out.append({})
    for i, slot in enumerate(top):
        out[i].update(copy.deepcopy(slot))
    return out


def migrate_v1(p, newest_from):
    """version 1 (one entry per tier) → version 2 (one entry per product)"""
    groups = {}
    for model, e in p["recipes"].items():
        groups.setdefault(product(model), []).append((model, e))
    out = {}
    for prod, entries in sorted(groups.items()):
        # older maps first, then lower tiers: the current map's highest tier lands on top
        entries.sort(key=lambda me: (me[1].get("from") == newest_from, tier(me[0])))
        if len(entries) > 1 and any(e["slots"] != entries[-1][1]["slots"] for _, e in entries):
            print(f"  📌 {prod}: tiers had different inputs, kept {entries[-1][0]} ({entries[-1][1].get('from')})")
        slots, buildings = [], {}
        for model, e in entries:
            slots = merge_slots(slots, e["slots"])
            buildings.update(copy.deepcopy(e.get("buildings") or {}))
        out[prod] = {"slots": slots, "buildings": buildings,
                     "tiers": sorted(m for m, _ in entries), "from": entries[-1][1].get("from")}
    return {"version": 2, "products": out, "updated": p.get("updated"), "migrated": time.strftime("%Y-%m-%d %H:%M:%S")}


def load_profile(newest_from=None):
    if not os.path.exists(PROFILE):
        return {"version": 2, "products": {}}
    p = json.load(open(PROFILE, encoding="utf-8"))
    if p.get("version", 1) == 1:
        print("🔁 profile version 1 (per tier) → version 2 (per product):")
        p = migrate_v1(p, newest_from)
        write_profile(p)
        print(f"   migrated: {len(p['products'])} products; the old file is in {HISTORY}")
    for e in p["products"].values():  # an earlier v2 build kept per-building inputs: shared now
        for st in (e.get("buildings") or {}).values():
            st.pop("slots", None)
    return p


def write_profile(p):
    os.makedirs(HISTORY, exist_ok=True)
    if os.path.exists(PROFILE):
        shutil.copy2(PROFILE, os.path.join(HISTORY, f"profile-{time.strftime('%Y%m%d-%H%M%S')}.json"))
    tmp = PROFILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(p, f, indent=2, ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, PROFILE)


def slots_of(recipe):
    return [{i["good"]["name"]: {"priority": i["priority"], "allowed": i["allowed"]} for i in slot}
            for slot in recipe["ingredients"]]


def settings_of(recipe):
    return {
        "prio": recipe.get("prio"),
        "limit": recipe.get("limit") if recipe.get("isLimitLocal") else None,  # a non-local limit is a stale leftover: the global one applies
        "isLimitLocal": recipe.get("isLimitLocal"),
        "active": recipe.get("active"),
    }


def flat(slots):
    out = {}
    for s in slots:
        out.update(s)
    return out


def say(v):
    return f"on {v['priority']}" if v["allowed"] else f"off ({v['priority']})"


# ---------- verbs ----------

def export():
    _, save = load_save()
    where = map_name(save)
    prof = load_profile(where)
    by_building = {}  # product → {building model: (slots, recipe model)}
    per_building = {}
    for cat, b, recs in recipe_holders(save):
        bm = b.get("model")
        for r in recs:
            prod = product(r["model"])
            by_building.setdefault(prod, {})[bm] = (slots_of(r), r["model"])
            bset = settings_of(r)
            prev = per_building.setdefault(prod, {}).get(bm)
            if prev is not None and prev != bset:
                print(f"  📌 {prod}: two {bm} buildings differ in on/off, prio or max amount, kept the last one")
            per_building[prod][bm] = bset
    new = changed = same = clashes = 0
    for prod, holders in sorted(by_building.items()):
        old = prof["products"].get(prod)
        kinds = {json.dumps(s, sort_keys=True) for s, _ in holders.values()}
        if len(kinds) == 1:
            snap = next(iter(holders.values()))[0]
        else:
            clashes += 1
            # the building(s) that moved away from the profile carry your latest tweak
            moved = [bm for bm, (s, _) in holders.items() if old and flat(merge_slots(old["slots"], s)) != flat(old["slots"])]
            moved_kinds = {json.dumps(holders[bm][0], sort_keys=True) for bm in moved}
            if old and len(moved_kinds) == 1:
                keep, why = moved[0], "it's the one you changed since the profile"
            else:
                keep = max(holders, key=lambda bm: tier(holders[bm][1]))
                why = "the highest tier; I couldn't tell which one you changed"
            snap = holders[keep][0]
            print(f"\n  📌 {short(prod)}: your buildings use DIFFERENT inputs on this map")
            goods = sorted({g for s, _ in holders.values() for g in flat(s)})
            for g in goods:
                vals = {bm: flat(s).get(g) for bm, (s, _) in holders.items()}
                if len({json.dumps(v, sort_keys=True) for v in vals.values()}) > 1:
                    print(f"     {short(g)}: " + " | ".join(f"{bm} {say(v) if v else '—'}" for bm, v in sorted(vals.items())))
            print(f"     kept {keep}'s inputs: {why}")
            print(f"     the profile now says what {keep} has; the others get it on `fl-ats-recipes import --all` or when rebuilt")
            print(f"     wrong pick? set {keep} like the others in game, quit to the menu, and export again\n")
        if old is None:
            new += 1
            entry = {"slots": copy.deepcopy(snap), "buildings": {}, "tiers": []}
        else:
            entry = copy.deepcopy(old)
            entry["slots"] = merge_slots(old["slots"], snap)
        entry["buildings"].update(per_building[prod])
        entry["tiers"] = sorted(set(entry.get("tiers", [])) | {m for _, m in holders.values()})
        if old is not None:
            if {k: v for k, v in entry.items() if k != "from"} == {k: v for k, v in old.items() if k != "from"}:
                same += 1
            else:
                changed += 1
        entry["from"] = where
        prof["products"][prod] = entry
    prof["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
    write_profile(prof)
    print(f"✅ export from {where}: {len(by_building)} products read — {new} new, {changed} updated, {same} unchanged")
    if clashes:
        print(f"   📌 {clashes} product(s) with different inputs between buildings, see above")
    print(f"   profile now holds {len(prof['products'])} products: {PROFILE}")


def apply(save, prof, skip=()):
    """apply the profile to a parsed save in place.
    returns (change lines, seeded recipe keys, skipped building names, buildings with no profile)"""
    log, seeded, skipped, unknown = [], set(), [], []
    for cat, b, recs in recipe_holders(save):
        bm, bid = b.get("model"), str(b.get("id"))
        known = [r for r in recs if product(r["model"]) in prof["products"]]
        missing = [short(product(r["model"])) for r in recs if r not in known]
        if missing:
            unknown.append(f"{bm} #{bid}: {', '.join(missing)}")
        if not known:
            continue
        fresh = [r for r in known if recipe_key(bid, r) not in skip]
        if not fresh:
            skipped.append(f"{bm} #{bid}")
            continue
        seeded |= {recipe_key(bid, r) for r in fresh}
        for r in fresh:
            entry = prof["products"][product(r["model"])]
            where = f'{bm} #{bid} · {r["model"]}'
            bset = (entry.get("buildings") or {}).get(bm)
            if bset:  # per building type; a type the profile never saw keeps its own prio, on/off and max amount
                if bset.get("prio") is not None and r.get("prio") != bset["prio"]:
                    log.append(f"{where}: recipe prio {r.get('prio')} → {bset['prio']}")
                    r["prio"] = bset["prio"]
                if bset.get("active") is not None and r.get("active") != bset["active"]:
                    log.append(f"{where}: recipe on {r.get('active')} → {bset['active']}")
                    r["active"] = bset["active"]
                if bset.get("isLimitLocal"):
                    if r.get("isLimitLocal") is not True or r.get("limit") != bset["limit"]:
                        was = r.get("limit") if r.get("isLimitLocal") else "global"
                        log.append(f"{where}: max amount {was} → {bset['limit']}")
                        r["isLimitLocal"] = True
                        r["limit"] = bset["limit"]
            shared = entry["slots"]
            for i, slot in enumerate(r["ingredients"]):
                for ing in slot:
                    name = ing["good"]["name"]
                    want = shared[i].get(name) if i < len(shared) else None
                    if want is None:  # another tier may order its slots differently: find the good by name
                        want = next((s[name] for s in shared if name in s), None)
                    if not want:
                        continue
                    for k in ("priority", "allowed"):
                        if ing[k] != want[k]:
                            log.append(f"{where}: {short(name)} {k} {ing[k]} → {want[k]}")
                            ing[k] = want[k]
    return log, seeded, skipped, unknown


ALLOWED_PATH = re.compile(
    r"^/buildings/[^/]+\[\d+\]/recipes\[\d+\]/("
    r"prio|limit|isLimitLocal|active|ingredients\[\d+\]\[\d+\]/(priority|allowed))$"
)


def diff(a, b, path=""):
    """yield every path where a and b differ"""
    if type(a) is not type(b):
        yield path
    elif isinstance(a, dict):
        if a.keys() != b.keys():
            yield path + " (keys)"
        for k in a:
            if k in b:
                yield from diff(a[k], b[k], f"{path}/{k}")
    elif isinstance(a, list):
        if len(a) != len(b):
            yield path + " (len)"
        for i, (x, y) in enumerate(zip(a, b)):
            yield from diff(x, y, f"{path}[{i}]")
    elif a != b:
        yield path


def game_running():
    r = subprocess.run(["pgrep", "-f", "Against the Storm.exe"], capture_output=True, text=True)
    return r.returncode == 0


def report(seeded, skipped, unknown):
    print(f"   seeded now: {len(seeded)} recipes in {len({k.split('/')[0] for k in seeded})} buildings")
    if skipped:
        print(f"   left alone (seeded before, your tweaks stay; --all redoes them): {', '.join(skipped)}")
    if unknown:
        print("   no profile yet (set them by hand, then export):")
        for u in unknown:
            print(f"     - {u}")


def do_import(dry, path=None, everything=False):
    path = os.path.abspath(path or SAVE)
    mtime0 = os.path.getmtime(path)
    raw, save = load_save(path)
    prof = load_profile(map_name(save))
    if not prof["products"]:
        sys.exit("profile is empty: run `fl-ats-recipes export` on a map you configured first")
    if dump_save(save) != raw:
        sys.exit("🚫 the save does not round-trip byte-identical through this tool: nothing written")
    led = load_ledger(save)
    new = copy.deepcopy(save)
    log, seeded, skipped, unknown = apply(new, prof, skip=() if everything else set(led["seeded"]))
    print(f"{map_name(save)} — save written {time.ctime(mtime0)}")
    for line in log:
        print("  ", line)

    def remember():
        led["previous"] = list(led["seeded"])
        led["seeded"] = sorted(set(led["seeded"]) | seeded)
        led["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
        write_ledger(save, led)

    if not log:
        print("✅ nothing to change: the buildings to seed already match the profile")
        if not dry:
            remember()
        report(seeded, skipped, unknown)
        return
    bad = [p for p in diff(save, new) if not ALLOWED_PATH.match(p)]
    if bad:
        sys.exit(f"🚫 unexpected change outside recipe settings, nothing written: {bad[:5]}")
    if dry:
        print(f"🔎 dry run: {len(log)} changes, nothing written")
        report(seeded, skipped, unknown)
        return
    if game_running():
        print("📌 the game is open: fine at the main menu; inside a settlement the game would overwrite this on its next save")
    out = dump_save(new)
    if json.loads(out.decode("utf-8")) != new:
        sys.exit("🚫 the written bytes do not parse back to the intended save: nothing written")
    bdir = BACKUPS if os.path.samefile(path, SAVE) else os.path.dirname(path)  # a test copy never lands in the real backups
    os.makedirs(bdir, exist_ok=True)
    bak = os.path.join(bdir, f"Save-{time.strftime('%Y%m%d-%H%M%S')}.save")
    shutil.copy2(path, bak)
    if os.path.getmtime(path) != mtime0:
        sys.exit("🚫 the game wrote the save during this run: nothing written, try again from the main menu")
    tmp = os.path.join(os.path.dirname(path), ".Save.save.fl-ats-recipes.tmp")
    with open(tmp, "wb") as f:
        f.write(out)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)
    _, check = load_save(path)
    left = list(diff(new, check))
    if left:
        shutil.copy2(bak, path)
        sys.exit(f"🚫 re-read mismatch, the backup was put back: {left[:5]}")
    remember()
    print(f"✅ {len(log)} changes written; backup {bak}")
    report(seeded, skipped, unknown)


def status():
    _, save = load_save()
    prof = load_profile(map_name(save))
    led = load_ledger(save)
    done = set(led["seeded"])
    seeded, new, partial, unknown = [], [], [], []
    for cat, b, recs in recipe_holders(save):
        bm, bid = b.get("model"), str(b.get("id"))
        missing = [short(product(r["model"])) for r in recs if product(r["model"]) not in prof["products"]]
        if missing:
            unknown.append(f"{bm} #{bid}: {', '.join(missing)}")
        if len(missing) == len(recs):
            continue
        todo = [short(product(r["model"])) for r in recs
                if product(r["model"]) in prof["products"] and recipe_key(bid, r) not in done]
        if not todo:
            seeded.append(f"{bm} #{bid}")
        elif len(todo) < len(recs) - len(missing):
            partial.append(f"{bm} #{bid}: {', '.join(todo)}")
        else:
            new.append(f"{bm} #{bid}")
    print(f"{map_name(save)}")
    print(f"✅ seeded ({len(seeded)}): {', '.join(seeded) or '—'}")
    print(f"🆕 not seeded yet, next import sets them ({len(new)}): {', '.join(new) or '—'}")
    print(f"➕ a new recipe in a seeded building, next import sets only it ({len(partial)}): {', '.join(partial) or '—'}")
    print(f"❔ no profile yet, set by hand then export ({len(unknown)}):")
    for u in unknown:
        print(f"   - {u}")


def restore():
    if not os.path.isdir(BACKUPS) or not os.listdir(BACKUPS):
        sys.exit("no backups yet")
    last = sorted(f for f in os.listdir(BACKUPS) if not f.startswith("Save-before-restore"))[-1]
    src = os.path.join(BACKUPS, last)
    _, back = load_save(src)
    shutil.copy2(SAVE, os.path.join(BACKUPS, f"Save-before-restore-{time.strftime('%Y%m%d-%H%M%S')}.save"))
    shutil.copy2(src, SAVE)
    led = load_ledger(back)
    if led.get("previous") is not None and os.path.exists(ledger_path(back)):
        led["seeded"], led["previous"] = led["previous"], []
        write_ledger(back, led)
    print(f"✅ restored {last} (the seeded list went back one import too)")


def show():
    try:
        where = map_name(load_save()[1])
    except (OSError, ValueError):
        where = None
    prof = load_profile(where)
    print(f"profile: {len(prof['products'])} products, updated {prof.get('updated', '—')}")
    for prod, e in sorted(prof["products"].items()):
        print(f"- {prod}")
        for slot in e["slots"]:
            on = sorted(((v["priority"], g) for g, v in slot.items() if v["allowed"]), reverse=True)
            off = [g for g, v in slot.items() if not v["allowed"]]
            s = " > ".join(f"{short(g)} {p}" for p, g in on)
            if off:
                s += "  (off: " + ", ".join(short(g) for g in off) + ")"
            print(f"    {s}")
        for bm, st in sorted((e.get("buildings") or {}).items()):
            lim = f", max amount {st['limit']}" if st.get("isLimitLocal") else ""
            print(f"    · {bm}: {'on' if st.get('active') else 'off'}, prio {st.get('prio')}{lim}")


if __name__ == "__main__":
    args = sys.argv[1:]
    verb = args[0] if args else ""
    if verb == "export":
        export()
    elif verb == "import":
        target = next((a.split("=", 1)[1] for a in args if a.startswith("--save=")), None)
        do_import("--dry-run" in args, target, "--all" in args)
    elif verb == "status":
        status()
    elif verb == "show":
        show()
    elif verb == "restore":
        restore()
    else:
        print(__doc__)
