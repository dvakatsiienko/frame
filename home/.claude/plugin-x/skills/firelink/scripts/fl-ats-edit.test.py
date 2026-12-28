#!/usr/bin/env python3
"""what must hold before fl ats edit may touch a real save. run: python3 fl-ats-edit.test.py
a tiny made-up town in a temp folder; the game, highball and the real save are out of reach."""
import contextlib
import copy
import importlib.util
import io
import json
import os
import shutil
import tempfile
import unittest

HERE = os.path.dirname(os.path.realpath(__file__))
HOME = tempfile.mkdtemp(prefix="fl-edit.")
SAVE, BACKUPS = f"{HOME}/Save.save", f"{HOME}/backups"
os.environ.update(FL_ATS_SAVE=SAVE, FL_ATS_BACKUPS=BACKUPS)
spec = importlib.util.spec_from_file_location("edit", f"{HERE}/fl-ats-edit.py")
edit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edit)
edit.GAME = "/usr/bin/false"
edit.trash = lambda folders: [shutil.rmtree(f) for f in folders]


def villager(id, name, job="Builder", work=0):
    return {
        "id": id, "name": name, "race": "Foxes", "isMale": False, "isAlive": True, "arrivalTime": 1.0, "profession": job, "workId": work, "lastWorkId": work,
        "workplaceIndex": 1 if work else -1, "house": 9, "needsfulfilled": ["Any Housing", "Boots"], "fulfilledNeedsCategories": {"Housing Need Category": 1},
        "resolveEffects": {"Any Housing Effect": {"ticks": 1}, "Boots Effect": {"ticks": 1}, "Hunger Penalty": {"ticks": 3}, "Comfortable Job": {"ticks": 1}},
        "perks": {"workplacePerks": ["Comfortable Job", "Proficiency"], "workplaceGlobalPerks": [], "workplaceBuildingsPerks": ["x"], "otherPerks": {}, "chanceForExtraProduction": 0.15},
    }


def offer(good, taken):
    return {"good": {"name": good, "amount": 5}, "price": 3, "fuel": 1, "travelTime": 60.0, "accpeted": taken}


TOWN = {
    "conditions": {"seed": 7, "mapName": "Cave"}, "engine": {"time": 100.0}, "stats": {"deadVillagers": 1, "leftVillagers": 0},
    "actors": {"villagers": [villager(1, "Ann", "Woodcutter", 40), villager(3, "Cid", "Woodcutter", 40)]},
    "trade": {"tradeTowns": [{"id": 1, "townName": "t", "hasStaticName": True, "standingLevel": 0, "faction": None, "biome": "Bay", "offers": [offer("Clay", True), offer("Tea", False)]}]},
}


def put(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(edit.flr.dump_save(data))


def raw():
    return open(SAVE, "rb").read()


class SaveEdit(unittest.TestCase):
    def setUp(self):
        shutil.rmtree(HOME, ignore_errors=True)
        put(SAVE, TOWN)
        for stream in (contextlib.redirect_stdout, contextlib.redirect_stderr):
            quiet = stream(io.StringIO())
            quiet.__enter__()
            self.addCleanup(quiet.__exit__, None, None, None)

    def change(self, time):
        save = edit.Save()
        save.data["engine"]["time"] = time
        save.write("goods")

    def test_undo_brings_back_every_byte(self):
        before = raw()
        self.change(200.0)
        self.assertNotEqual(raw(), before)
        edit.undo(False)
        self.assertEqual(raw(), before)

    def test_undo_refuses_another_settlement(self):
        self.change(200.0)
        put(SAVE, {**TOWN, "conditions": {"seed": 8, "mapName": "Bay"}})
        now = raw()
        self.assertRaises(SystemExit, edit.undo, False)
        self.assertEqual(raw(), now)

    def test_an_unknown_layout_is_not_touched(self):
        with open(SAVE, "w") as f:
            json.dump(TOWN, f)
        self.assertRaises(SystemExit, edit.Save)

    def test_nothing_is_written_over_a_running_game_or_a_newer_save(self):
        save = edit.Save()
        save.data["engine"]["time"] = 200.0
        running, testing = edit.flr.game_running, edit.TESTING
        edit.flr.game_running, edit.TESTING = lambda: True, False
        try:
            self.assertRaises(SystemExit, save.write, "goods")
        finally:
            edit.flr.game_running, edit.TESTING = running, testing
        newer = copy.deepcopy(TOWN)
        newer["engine"]["time"] = 150.0
        put(SAVE, newer)
        self.assertRaises(SystemExit, save.write, "goods")
        self.assertEqual(json.loads(raw())["engine"]["time"], 150.0)

    def test_only_the_newest_backups_stay(self):
        for day in range(10, 22):
            os.makedirs(f"{BACKUPS}/202601{day}-1200-before-x")
        self.change(200.0)
        kept = sorted(os.listdir(BACKUPS))
        self.assertEqual(len(kept), edit.KEEP)
        self.assertTrue(kept[-1].endswith("-edit-goods"))
        self.assertTrue(kept[0].startswith("20260113"))

    def test_revive_returns_a_free_fed_builder_and_changes_nobody_else(self):
        earlier = copy.deepcopy(TOWN)
        earlier["engine"]["time"] = 50.0
        earlier["actors"]["villagers"].insert(1, villager(2, "Bea", "Woodcutter", 41))
        put(f"{BACKUPS}/20260101-1200-before-x/Save.save", earlier)
        save = edit.Save()
        edit.edit_revive(save, {}, ["bea", None])
        ann, bea, cid = save.data["actors"]["villagers"]
        self.assertEqual([ann, cid], TOWN["actors"]["villagers"])
        self.assertEqual((bea["id"], bea["profession"], bea["workId"], bea["workplaceIndex"], bea["house"]), (2, "Builder", 0, -1, 0))
        self.assertEqual(list(bea["resolveEffects"]), ["Boots Effect"])
        self.assertEqual((bea["perks"]["workplacePerks"], round(bea["perks"]["chanceForExtraProduction"], 6)), ([], 0.05))
        self.assertEqual(save.data["stats"]["deadVillagers"], 0)

    def test_movable_buildings_off_leaves_the_games_own_switch(self):
        save = edit.Save()
        owners = save.data["effects"] = {"movingAllBuildingsEnablers": ["Levitating Monument"]}
        edit.edit_movable_buildings(save, {}, [None, None])
        self.assertEqual(len(owners["movingAllBuildingsEnablers"]), 2)
        edit.edit_movable_buildings(save, {}, [None, None])
        self.assertEqual(owners["movingAllBuildingsEnablers"], ["Levitating Monument"])

    def test_an_order_shows_the_variant_the_save_gets(self):
        edit.ORDERS = f"{HOME}/orders.md"
        with open(edit.ORDERS, "w") as f:
            f.write("- **Rush** (`I TO Rush`, tier I/II, ⏱ 90.0 s to fail): [1] deliver 2 Clay | [6] deliver 5 Clay + open 1 glade → Clay 40 | Coal 15 ; Bat 2 , not on Bay\n")
        order = edit.all_orders()["I TO Rush"]
        self.assertEqual((order["sets"], order["asks"][1], order["tier"], order["seconds"], order["not_on"]), ([1, 6], "deliver 5 Clay + open 1 glade", ["I", "II"], 90.0, ["Bay"]))

    def test_a_reroll_keeps_the_offers_he_accepted(self):
        save = edit.Save()
        prices = {"Clay": 1.8, "Tea": 5.0, "Dye": 1.1, "[Packs] Pack of Provisions": 6.0, "[Valuable] Amber": 12.0}
        edit.edit_trades(save, {"goods": prices, "wanted": {"Bay": ["Clay", "Tea", "Dye"]}}, [None, None])
        offers = save.data["trade"]["tradeTowns"][0]["offers"]
        self.assertEqual(offers[0], offer("Clay", True))
        self.assertEqual(len(offers), 2)
        self.assertNotEqual(offers[1]["good"]["name"], "Clay")

    def test_the_best_reroll_counts_only_what_storage_can_sell(self):
        rich, dear = offer("Tea", False), {**offer("Dye", False), "price": 90}
        self.assertEqual(edit.amber_now([[offer("Clay", True), rich, dear]], {"Clay": 99, "Tea": 11, "Dye": 4}), 6)
        self.assertEqual(edit.amber_now([[offer("[Mat Processed] Planks", False)]], {"[Mat Processed] Planks": 99}), 0)


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(HOME, ignore_errors=True)
