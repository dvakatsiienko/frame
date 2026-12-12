# fl-ats-recipes — against the storm recipe settings, map to map

the tool: `scripts/fl-ats-recipes.py` (mac alias `fl-ats-recipes`); `--help` lists verbs and safety. data: firelink `games/against-the-storm/recipes/` (`profile.json`, `history/`, `settlements/`), local `~/.local/share/fl-ats-recipes/` (`backups/`, `script-backups/`). built in the «stuff» project's ats threads, 26–28 Nov 2026; his per-game notes stay in project file `games/against-the-storm/`.

the save peek: `scripts/fl-ats-peek-save.sh` (alias `fl-ats-peek-save`) prints the last two saves in clock and in-game time.

## why it exists

- the game's own recipes preset keeps only production ceilings and reserves; which inputs a recipe may use, their priorities and the recipe's priority live per building in the settlement save, so every new map starts blank
- dima: makeshift fabric vs clothier bricks set apart by hand «was a mistake. this is why i want this script»

## what it does (v3, 28 Nov 2026)

- `export` reads `Save.save` (never writes it) and merges into `profile.json`: grow, never shrink; goods a map lacks are kept; `history/` gets a copy on every change
- the profile (v2) is filed by product: input on/off and input priority shared by every building making the item [his ask: tea doctor coats vs clothier coats, apothecary vs tinctury dye]
- max amount (local limit), recipe priority and recipe on/off stay per building type [his ask: crude workstation packs 6–12 early, provisioner ~60]
- no per-building input exception: inputs are always shared [dima: «was a mistake»]
- an export clash block when buildings on one map disagree: a good-by-good diff, the building that moved from the profile is kept (else the highest tier), and the fix is said [his ask: «maximum clear, and explain how to solve»]
- `import` seeds each recipe once per settlement (ledger by map seed + map name, `<building id>/<recipe>`); a recipe a perk adds later and a rebuilt building are seeded next time; `--all` redoes the whole map, overwriting his tweaks [his ask]
- `status`: seeded / new / new recipe / no profile yet; every import ends with the same report [his ask]
- `import --dry-run` previews every change and writes nothing
- `restore` puts back the save from before the last import (`backups/`)
- a building model never exported (granary, cooperage) gets its inputs from the product and borrows max amount + recipe prio from another building making it: check those two after import

## how he runs it

- 📌 import only from the game's main menu: the tool refuses while `Against the Storm.exe` runs or while the game writes the save; never write a save while the game runs
- his flow: place building → main menu → `import` → Continue; tweak one building → main menu → `export` whenever happy
- to change a shared scheme (blight fuel prios): change one building, `export`; the clash block keeps the moved one. the map's other already-seeded copies need a hand fix or `import --all` (which resets every building on the map). two copies changed differently before an export → the highest tier wins
- in use since 29 Nov 2026: granary (glade find) and a new blight post seeded from product settings; his verdict «it worked ✓. it is much better… this is how it should be in the game»

## safety, proven

- byte-exact writer: the save round-trips byte-identical before any change, checked every run; only recipe fields change (`ingredients[].priority`, `ingredients[].allowed`, `prio`, `active`, `limit`/`isLimitLocal`), anything else is refused; parsed back and compared before an atomic rename; re-read after
- tested 26 Nov on a scrambled copy (import restored it byte-identical); in-game probe passed 27 Nov on Cave Map 02 (menu → import, 39 changes → Continue picks them up); v3 tested on copies incl. tweak → skip → export clash → rebuilt-as-new seeding
- his profile migrated to v2 on 28 Nov (37 products); v1, v2 and the v1 profile are kept in `script-backups/`

## backlog: map-off (logged, not built, his call 28 Nov 2026)

- the story: each map has its quirk, so baseline inputs aren't always right
  - coastal grove without a T2 fishing hut: algae shaved from trees fed the strider port, so he turned algae off as an input in almost every recipe so they wouldn't burn it
  - rocky ravine has no wood from trees: he turned wood off as an input for all recipes (3 recipes in the profile had wood off on 28 Nov because of this)
- his thought: a per-map filter config on top of one baseline config for all buildings
- the proposal: `map-off <good>` turns a good off in every recipe for this settlement only (keyed by map seed); import lays the baseline, then the map rules; export never learns a map-off good into the baseline. names offered: map-off (pick), ban, off, skip, exclude, mute, reserve
- his doubt: «map-specific tweaks are a good idea. but not sure how to make the UX work well» → he tests v3 first, then decides

## ideas not taken

- mining old runs from import backups: low value, the game keeps only the current settlement save
