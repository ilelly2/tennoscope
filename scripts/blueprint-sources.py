#!/usr/bin/env python3
"""Regenerate crates/warframe-acquisition/data/blueprint-sources.json.

Says where the blueprint of each masterable item and Warframe part comes from: the Market, a clan
research lab, a quest, a vendor or a syndicate. WFCD's catalogue lists drops but none of those.

Inputs, both plain JSON:
  1. a folder holding ExportDojoRecipes, ExportKeys, ExportRecipes, ExportResources,
     ExportSentinels, ExportSyndicates, ExportVendors, ExportWarframes, ExportWeapons and dict.en
     from https://github.com/calamity-inc/warframe-public-export-plus (MIT)
  2. the app's own catalog/catalog-generation.json

  python scripts/blueprint-sources.py <export folder> <catalog-generation.json>
"""

import collections
import json
import pathlib
import sys

EXPORT, CATALOG = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
OUT = pathlib.Path(__file__).resolve().parent.parent / "crates/warframe-acquisition/data/blueprint-sources.json"


def load(name):
    return json.loads((EXPORT / f"{name}.json").read_text(encoding="utf-8"))


words = load("dict.en")
research = load("ExportDojoRecipes")["research"]
recipes = load("ExportRecipes")
quests = load("ExportKeys")
syndicates = load("ExportSyndicates")
vendors = load("ExportVendors")
sentinels = load("ExportSentinels")
named = {}
for table in ("ExportResources", "ExportWeapons", "ExportWarframes", "ExportSentinels"):
    for path, entry in load(table).items():
        named[path] = words.get(entry.get("name"), "")
named["/Lotus/Types/Items/MiscItems/PrimeBucks"] = "Ducats"
catalog = json.loads(CATALOG.read_text(encoding="utf-8"))["catalog"]

# The lab is the root of an item's research chain. The three labs with a chain of their own start
# at their component; everything else is Tenno Lab, or a room named here.
LAB_ROOT = {
    "EnergyComponentBlueprint": "Energy Lab",
    "BioComponentBlueprint": "Bio Lab",
    "ChemComponentBlueprint": "Chem Lab",
    "CrpVenusHatchetBlueprint": "Energy Lab",
    "GrnGhoulSawBlueprint": "Ventkids' Bash Lab",
    "DagathBlueprint": "Dagath's Hollow",
    "DagathChassisBlueprint": "Dagath's Hollow",
    "DagathHelmetBlueprint": "Dagath's Hollow",
    "DagathSystemsBlueprint": "Dagath's Hollow",
    "TnDagathBladeWhipBlueprint": "Dagath's Hollow",
    "YareliChassisBlueprint": "Ventkids' Bash Lab",
    "YareliHelmetBlueprint": "Ventkids' Bash Lab",
    "YareliSystemsBlueprint": "Ventkids' Bash Lab",
}
EVENT_SHOP = "Limited-time event shops, only while the event runs"
# Vendors that sell all year. An event's own shop is not named: it comes and goes.
VENDOR = {
    "Deimos/OtakLastWishManifest": "Otak in the Necralisk on Deimos",
    "Duviri/AcrithisKullervoShopManifest": "Acrithis in Duviri",
    "Duviri/AcrithisVendorManifest": "Acrithis in Duviri",
    "EntratiLabs/EntratiLabsDisruptionVendorManifest": "Loid in the Sanctum Anatomica on Deimos",
    "Events/DuviriMurmurPostEventVendorManifest": "Acrithis in the Dormizone",
    "GameModes/AscensionVendorManifest": "Ordis in the Larunda Relay on Mercury",
    "Hubs/AspirantZorbaVendorManifest": "Aspirant Zorba, outside the Arbiters of Hexis room in a Relay",
    "Hubs/HunhowVendorManifest": "Hunhow at Pontis Tower in Uranus Proxima",
    "Hubs/MelicaVendorManifest": "Cephalon Melica at Yuvan Peak or the Chrysalith",
    "Hubs/PerrinSequenceWeaponVendorManifest": "Ergo Glast in a Relay",
    "Kahl/ChipperVendorManifest": "Chipper in the Drifter's Camp, after Kahl's weekly mission",
    "Ostron/FiveFatesVendorManifest": "Saya in Cetus",
    "Solaris/NightcapVendorManifest": "Nightcap in Fortuna",
    "Tau/Prequel/TriadPityVendorManifest": "Roathe in La Cathédrale, Sanctum Anatomica",
    "TheHex/HexScaldranWeaponsVendorManifest": "Minerva and Velimir in the Höllvania Central Mall, for The Hex standing",
    "TheHex/InfestedLichWeaponVendorManifest": "Eleanor in the Höllvania Central Mall",
    "TheHex/Temple1999VendorManifest": "Flare in the Höllvania Central Mall",
    "Zariman/ArchimedeanVoidEclipseManifest": "Archimedean Yonta on the Zariman",
    "Hubs/EliteAlertVendorManifest": "Arbitration Honors in a Relay",
    "Hubs/TeshinHardModeVendorManifest": "Teshin in a Relay, as a Steel Path Honor",
    "Hubs/IronwakeDondaVendorManifest": "Palladino in Iron Wake",
}
SYNDICATE_AT = {
    "EntratiSyndicate": "Mother and the Entrati family in the Necralisk on Deimos",
    "NecraloidSyndicate": "Loid in the Necralisk on Deimos",
    "EntratiLabSyndicate": "Cavia in the Sanctum Anatomica on Deimos",
    "HexSyndicate": "The Hex in the Höllvania Central Mall",
    "LibrarySyndicate": "Cephalon Simaris in a Relay",
    "CetusSyndicate": "Ostron vendors in Cetus on Earth",
    "QuillsSyndicate": "The Quills in Cetus on Earth",
    "SolarisSyndicate": "Solaris United vendors in Fortuna on Venus",
    "VentKidsSyndicate": "Ventkids in Fortuna on Venus",
    "VoxSyndicate": "Vox Solaris (Little Duck) in Fortuna on Venus",
    "ZarimanSyndicate": "The Holdfasts on the Zariman",
}
SYNDICATE_SKIP = {"ConclaveSyndicate", "EventSyndicate"}
QUEST_FOLDER = {
    "ArchwingQuest": "The Archwing",
    "MirageQuest": "Hidden Messages",
    "MummyQuest": "Sands of Inaros",
    "LimboQuest": "The Limbo Theorem",
    "FairyQuest": "The Silver Grove",
    "SacrificeQuest": "The Sacrifice",
}
QUEST_SKIP = {"SpyQuestKeyChain", "DevilTower"}
BY_HAND = {
    "Braton": ["In-game Market: sold built, for credits", "One of the starter weapons"],
    "Lato": ["In-game Market: sold built, for credits", "One of the starter weapons"],
    "Skiajati": ["Quest: The Sacrifice"],
    "Cinta": ["Duviri: Enigma puzzles"],
    "Mara Detron": ["Baro Ki'Teer, for credits and Ducats, when he brings it"],
    "Vastilok": ["Baro Ki'Teer, for credits and Ducats, when he brings it"],
    "Vericres": ["Baro Ki'Teer, for credits and Ducats, when he brings it"],
    "Zylok": ["Baro Ki'Teer, for credits and Ducats, when he brings it"],
}


def plain(path):
    return path.replace("/Lotus/StoreItems/", "/Lotus/", 1)


def lab_of(blueprint, otherwise="Tenno Lab"):
    seen = set()
    while blueprint in research and blueprint not in seen:
        seen.add(blueprint)
        before = research[blueprint].get("techPrereq")
        if before not in research:
            break
        blueprint = before
    return LAB_ROOT.get(blueprint.rsplit("/", 1)[-1], otherwise)


blueprints = collections.defaultdict(list)
for path, recipe in recipes.items():
    blueprints[recipe["resultType"]].append(path)

vendor_lines = collections.defaultdict(list)
for manifest, shop in vendors.items():
    who = VENDOR.get(manifest.removeprefix("/Lotus/Types/Game/VendorManifests/"))
    nightwave = "RadioLegionIntermission" in manifest
    event = not who and not nightwave and "/VendorManifests/Events/" in manifest
    if not who and not nightwave and not event:
        continue
    for offer in shop["items"]:
        prices = [(p["ItemCount"], named.get(p["ItemType"], "")) for p in offer.get("itemPrices", [])]
        if nightwave:
            line = "Nightwave Cred Offerings, when it is on rotation"
        elif event:
            line = EVENT_SHOP
        elif prices and all(name for _, name in prices):
            line = f"{who}, for " + " and ".join(f"{count:,}× {name.title() if name.isupper() else name}" for count, name in prices)
        else:
            line = who
        vendor_lines[plain(offer["storeItem"])].append(line)

syndicate_lines = collections.defaultdict(list)
for key, syndicate in syndicates.items():
    if key in SYNDICATE_SKIP or key.startswith("RadioLegion"):
        continue
    who = SYNDICATE_AT.get(key) or f"{words[syndicate['name']]}, a Relay syndicate"
    ranks = {title.get("level"): words.get(title.get("name"), "") for title in syndicate.get("titles", [])}
    for favour in syndicate.get("favours", []):
        rank = ranks.get(favour.get("requiredLevel")) or ""
        rank = rank.title() if rank.isupper() else rank
        need = f" at rank {rank}" if rank and favour.get("requiredLevel") else ""
        syndicate_lines[plain(favour["storeItem"])].append(
            f"{who}{need}, for {favour['standingCost']:,} standing")

quest_text = {key: json.dumps(entry) for key, entry in quests.items()}


def quest_lines(path):
    lines = []
    stored = path.replace("/Lotus/", "/Lotus/StoreItems/", 1)
    for key, text in quest_text.items():
        if f'"{path}"' not in text and f'"{stored}"' not in text:
            continue
        folder = key.split("/")[4] if len(key.split("/")) > 5 else ""
        name = words.get(quests[key].get("name"), "")
        if folder in QUEST_SKIP or not name:
            continue
        if key.rsplit("/", 1)[-1].startswith("GrendelKey"):
            lines.append(f"{name} mission; the locator costs 25 Vitus Essence at Arbitration Honors in a Relay")
        else:
            lines.append(f"Quest: {QUEST_FOLDER.get(folder, name)}")
    return lines


def item_lab(path):
    return next((lab_of(b) for b in blueprints[path] if b in research), "Tenno Lab")


def lines_for(path, lab="Tenno Lab"):
    lines = []
    for source in [path, *blueprints[path]]:
        recipe = recipes.get(source, {})
        if recipe.get("creditsCost") and not recipe.get("excludeFromMarket"):
            lines.append(f"In-game Market: blueprint for {recipe['creditsCost']:,} credits")
        lines += quest_lines(source)
        if source in research:
            cost = research[source].get("replicatePrice")
            copy = f"; each copy costs {cost:,} credits" if cost else ""
            lines.append(f"Clan Dojo: {lab_of(source, lab)} research{copy}")
        lines += vendor_lines[source] + syndicate_lines[source]
    # An event shop is the last resort, whatever order the vendors were read in.
    return sorted(dict.fromkeys(lines), key=lambda line: line == EVENT_SHOP)


carried = {}
for sentinel in sentinels.values():
    weapon, name = sentinel.get("defaultWeapon"), words.get(sentinel.get("name"), "")
    if weapon and name:
        carried.setdefault(weapon, f"Comes with the {name} sentinel")

own_records = {item["uniqueName"] for item in catalog}
table, bare = {}, []
for item in catalog:
    if not item.get("masterable"):
        continue
    lines = lines_for(item["uniqueName"]) or BY_HAND.get(item["name"], [])
    if item["uniqueName"] in carried:
        lines = [carried[item["uniqueName"]], *lines]
    # The guide shows drops by itself, and one that lasts beats a shop that has closed.
    if any(c.get("drops") for c in item.get("components", []) if c["name"] == "Blueprint"):
        lines = [line for line in lines if line != EVENT_SHOP]
    if lines:
        table[item["uniqueName"]] = lines
    elif not item.get("drops") and not any(c.get("drops") for c in item.get("components", [])):
        bare.append(item["name"])
    for part in item.get("components", []):
        path = part["uniqueName"]
        # A resource says where it is found itself, and an item used as an ingredient has its own entry.
        if part["name"] != "Blueprint" and "/Recipes/" in path and path not in own_records:
            # Parts are researched in the same room as the item, and nothing in the tree links them.
            # An item placed by hand gets its parts from the same place.
            if found := lines_for(path, item_lab(item["uniqueName"])) or BY_HAND.get(item["name"], []):
                table[path] = found

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(json.dumps(table, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
print(f"{len(table)} sourced; no source and no drops: {len(bare)}: {', '.join(sorted(bare))}")
