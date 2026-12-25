use std::fs;

use tempfile::tempdir;
use warframe_acquisition::{
    AcquisitionGuides, CatalogCache, CatalogCacheError, CatalogFetch, CatalogSource, GuideDrop,
    GuidePartKind, ItemClass,
};

/// A trimmed WFCD aggregate: a Market frame with dropped parts, a Prime frame with relic parts,
/// a Clan Tech weapon whose resources are crafted, a weapon built from another weapon, and the
/// top-level resource records that say where a resource comes from.
const CATALOG: &str = r#"[
  {"uniqueName":"/Lotus/Powersuits/Necro/Necro","name":"Nekros","type":"Warframe","category":"Warframes",
   "masterable":true,"masteryReq":0,"bpCost":100000,"marketCost":375,"buildPrice":25000,"buildTime":259200,
   "buildQuantity":1,"wikiaUrl":"https://wiki.warframe.com/w/Nekros",
   "description":"Nekros wields the power of death.",
   "components":[
     {"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/NecroBlueprint","name":"Blueprint","itemCount":1,"drops":[]},
     {"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/NecroChassisComponent","name":"Chassis","itemCount":1,
      "drops":[
        {"chance":12.5,"location":"Orokin Derelict Assassinate, Rotation C","rarity":"Common","type":"Nekros Chassis Blueprint"},
        {"chance":33.33,"location":"Deimos/Magnacidium (Assassination)","rarity":"Common","type":"Nekros Chassis Blueprint"}
      ]},
     {"uniqueName":"/Lotus/Types/Items/MiscItems/OrokinCell","name":"Orokin Cell","itemCount":1,
      "description":"Ancient energy cell from the Orokin era.\n\nLocation: Ceres, Saturn, and Deimos","drops":[]},
     {"uniqueName":"/Lotus/Types/Items/MiscItems/OrokinCell","name":"Orokin Cell","itemCount":2,"drops":[]}
   ]},
  {"uniqueName":"/Lotus/Powersuits/Necro/NekrosPrime","name":"Nekros Prime","type":"Warframe","category":"Warframes",
   "masterable":true,"masteryReq":0,"vaulted":true,"buildPrice":25000,"buildTime":259200,"buildQuantity":1,
   "components":[
     {"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/NekrosPrimeChassisComponent","name":"Chassis","itemCount":1,
      "drops":[
        {"chance":16.67,"location":"Axi N4 Relic (Radiant)","rarity":"Uncommon","type":"Nekros Prime Chassis"},
        {"chance":11,"location":"Axi N4 Relic","rarity":"Uncommon","type":"Nekros Prime Chassis"},
        {"chance":13,"location":"Axi N4 Relic (Exceptional)","rarity":"Uncommon","type":"Nekros Prime Chassis"},
        {"chance":2,"location":"Lith G1 Relic","rarity":"Rare","type":"Nekros Prime Chassis"},
        {"chance":25.33,"location":"Vanguard P1 Relic (Flawless)","rarity":"Uncommon","type":"Nekros Prime Chassis"},
        {"chance":11,"location":"Vanguard P1 Relic","rarity":"Uncommon","type":"Nekros Prime Chassis"}
      ]}
   ]},
  {"uniqueName":"/Lotus/Weapons/Corpus/LongGuns/CrpBFG/Lanka","name":"Lanka","type":"Rifle","category":"Primary",
   "masterable":true,"masteryReq":10,"bpCost":15000,"buildPrice":30000,"buildTime":86400,"buildQuantity":1,
   "components":[
     {"uniqueName":"/Lotus/Types/Items/Research/EnergyComponent","name":"Fieldron","itemCount":5,"drops":[],
      "components":[
        {"uniqueName":"/Lotus/Types/Items/Research/EnergyComponentBlueprint","itemCount":1},
        {"uniqueName":"/Lotus/Types/Items/Research/EnergyFragment","itemCount":10},
  {"uniqueName":"/Lotus/Types/Items/MiscItems/Plastids","itemCount":250}
      ],"buildPrice":15000,"buildTime":43200,"buildQuantity":1},
     {"uniqueName":"/Lotus/Types/Items/MiscItems/Nullstones","name":"Nullstones","itemCount":5,
      "drops":[
        {"chance":0,"location":"Apex Membroid (Level 76 - 100)","rarity":"Legendary","type":"Nullstones"},
        {"chance":1,"location":"A","rarity":"Rare","type":"Nullstones"},
        {"chance":2,"location":"B","rarity":"Rare","type":"Nullstones"},
        {"chance":3,"location":"C","rarity":"Rare","type":"Nullstones"},
        {"chance":4,"location":"D","rarity":"Rare","type":"Nullstones"},
        {"chance":5,"location":"E","rarity":"Rare","type":"Nullstones"},
        {"chance":6,"location":"F","rarity":"Rare","type":"Nullstones"},
        {"chance":7,"location":"G","rarity":"Rare","type":"Nullstones"},
        {"chance":8,"location":"H","rarity":"Rare","type":"Nullstones"},
        {"chance":8,"location":"H","rarity":"Rare","type":"Nullstones"}
      ]},
     {"uniqueName":"/Lotus/Types/Items/MiscItems/Nistlepod","name":"Nistlepod","itemCount":20,"drops":[]}
   ]},
  {"uniqueName":"/Lotus/Weapons/Tenno/Pistol/AkBroncoPrime","name":"Akbronco Prime","type":"Pistol","category":"Secondary",
   "masterable":true,"masteryReq":4,"buildPrice":15000,"buildTime":43200,"buildQuantity":1,
   "components":[
     {"uniqueName":"/Lotus/Weapons/Tenno/Pistol/BroncoPrime","name":"Bronco Prime","itemCount":1,"drops":[]},
     {"uniqueName":"/Lotus/Weapons/Tenno/Pistol/BroncoPrime","name":"Bronco Prime","itemCount":1,"drops":[]}
   ]},
  {"uniqueName":"/Lotus/Weapons/Tenno/Pistol/BroncoPrime","name":"Bronco Prime","type":"Pistol","category":"Secondary",
   "masterable":true,"masteryReq":0},
  {"uniqueName":"/Lotus/Types/Items/MiscItems/OrokinCell","name":"Orokin Cell","type":"Resource","category":"Misc",
   "description":"Ancient energy cell from the Orokin era.\n\nLocation: Ceres, Saturn, and Deimos"},
  {"uniqueName":"/Lotus/Types/Items/Research/EnergyComponent","name":"Fieldron","type":"Resource","category":"Resources",
   "description":"ClanTech weaponized containment field.\n\nLocation: Clan Research (Energy Lab in the Dojo) and Corpus Invasion Rewards"},
  {"uniqueName":"/Lotus/Types/Items/Research/EnergyFragment","name":"Fieldron Sample","type":"Resource","category":"Resources",
   "description":"A sample.\n\nLocation: Corpus missions"},
  {"uniqueName":"/Lotus/Types/Items/MiscItems/Nullstones","name":"Nullstones","type":"Resource","category":"Misc"},
  {"uniqueName":"/Lotus/Types/Items/MiscItems/Plastids","name":"Plastids","type":"Resource","category":"Misc"},
  {"uniqueName":"/Lotus/Types/Items/MiscItems/Nistlepod","name":"Nistlepod","type":"Resource","category":"Resources",
   "description":"Used by the Nistlebrush to trap prey.\n\nLocation: Plains of Eidolon on Earth",
   "drops":[{"chance":15.18,"location":"Earth/Cetus (Level 5 - 15 Cetus Bounty), Rotation C","rarity":"Uncommon","type":"15X Nistlepod"}]},
  {"uniqueName":"/Lotus/Types/Game/Node","name":"Some Node","category":"Node"}
]"#;

fn guides() -> AcquisitionGuides {
    AcquisitionGuides::from_wfcd_json(CATALOG.as_bytes()).expect("fixture parses")
}

fn drop(location: &str, chance: Option<f64>, rarity: &str) -> GuideDrop {
    GuideDrop {
        location: location.to_owned(),
        chance,
        rarity: Some(rarity.to_owned()),
    }
}

#[test]
fn a_market_frame_guide_carries_its_costs_build_and_dropped_parts() {
    let guides = guides();
    let nekros = guides
        .get("/Lotus/Powersuits/Necro/Necro")
        .expect("Nekros has a guide");

    assert_eq!(nekros.name, "Nekros");
    assert_eq!(nekros.mastery_rank, 0);
    // The bundled table names the shop, so WFCD's bare price is not repeated beside it.
    assert_eq!(
        nekros.sources,
        ["In-game Market: blueprint for 100,000 credits"]
    );
    assert_eq!(nekros.blueprint_credits, None);
    assert_eq!(nekros.platinum, Some(375));
    let build = nekros.build.expect("Nekros is built in the foundry");
    assert_eq!(
        (build.credits, build.seconds, build.quantity),
        (25_000, 259_200, 1)
    );
    assert_eq!(
        nekros.wiki_url.as_deref(),
        Some("https://wiki.warframe.com/w/Nekros")
    );
    assert!(!nekros.vaulted);

    // One line per component: Orokin Cell is listed twice by WFCD and summed, never shown twice.
    let names: Vec<(&str, u32, GuidePartKind)> = nekros
        .components
        .iter()
        .map(|part| (part.name.as_str(), part.count, part.kind))
        .collect();
    assert_eq!(
        names,
        [
            ("Blueprint", 1, GuidePartKind::Blueprint),
            ("Chassis", 1, GuidePartKind::Part),
            ("Orokin Cell", 3, GuidePartKind::Resource),
        ]
    );

    // Best chance first, so the first line is where to farm.
    let chassis = &nekros.components[1];
    assert_eq!(
        chassis.drops.top,
        [
            drop("Deimos/Magnacidium (Assassination)", Some(33.33), "Common"),
            drop(
                "Orokin Derelict Assassinate, Rotation C",
                Some(12.5),
                "Common"
            ),
        ]
    );
    assert_eq!(chassis.drops.total, 2);
}

/// The page's list has room for one source, and a blueprint that only drops has one too.
#[test]
fn a_listed_item_names_its_blueprint_drop_when_no_shop_or_lab_is_known() {
    let first_source = |drops: &str| {
        let catalog = format!(
            r#"[{{"uniqueName":"/Lotus/Weapons/Test/Gun","name":"Test Gun","category":"Primary","masterable":true,
                "components":[{{"uniqueName":"/Lotus/Types/Recipes/Weapons/TestGunBlueprint","name":"Blueprint","itemCount":1,"drops":[{drops}]}}]}}]"#
        );
        AcquisitionGuides::from_wfcd_json(catalog.as_bytes())
            .unwrap()
            .mastery_entries()
            .remove(0)
            .source
    };
    assert_eq!(
        first_source(
            r#"{"chance":4,"location":"Mars/Olympus, Rotation C","rarity":"Rare","type":"Test Gun Blueprint"},
               {"chance":9,"location":"Venus/Fossa (Assassination)","rarity":"Rare","type":"Test Gun Blueprint"}"#
        )
        .as_deref(),
        Some("Drops: Venus/Fossa (Assassination)")
    );
    assert_eq!(
        first_source(
            r#"{"chance":100,"location":"Vox Solaris, Hand","rarity":"Common","type":"Test Gun Blueprint"}"#
        )
        .as_deref(),
        Some("Sold by Vox Solaris, Hand")
    );
    assert_eq!(
        first_source(
            r#"{"chance":2,"location":"Lith G1 Relic","rarity":"Rare","type":"Test Gun Blueprint"}"#
        )
        .as_deref(),
        Some("Void Relics")
    );
    assert_eq!(first_source(""), None);
}

#[test]
fn a_resource_says_where_it_is_found_from_its_own_catalog_record() {
    let guides = guides();
    let nekros = guides.get("/Lotus/Powersuits/Necro/Necro").unwrap();
    let cell = &nekros.components[2];
    assert_eq!(
        cell.source.as_deref(),
        Some("Location: Ceres, Saturn, and Deimos")
    );
    // A part's description is lore, not a source.
    assert_eq!(nekros.components[1].source, None);
}

#[test]
fn a_resource_with_no_drops_on_the_recipe_borrows_its_own_drop_table() {
    let guides = guides();
    let lanka = guides
        .get("/Lotus/Weapons/Corpus/LongGuns/CrpBFG/Lanka")
        .unwrap();
    let nistlepod = lanka
        .components
        .iter()
        .find(|part| part.name == "Nistlepod")
        .unwrap();
    assert_eq!(nistlepod.count, 20);
    assert_eq!(
        nistlepod.source.as_deref(),
        Some("Location: Plains of Eidolon on Earth")
    );
    assert_eq!(nistlepod.drops.total, 1);
    assert_eq!(
        nistlepod.drops.top[0].location,
        "Earth/Cetus (Level 5 - 15 Cetus Bounty), Rotation C"
    );
}

#[test]
fn a_crafted_resource_lists_its_own_recipe_with_names_and_sources() {
    let guides = guides();
    let lanka = guides
        .get("/Lotus/Weapons/Corpus/LongGuns/CrpBFG/Lanka")
        .unwrap();
    assert_eq!(lanka.mastery_rank, 10);
    assert_eq!(lanka.platinum, None);
    let fieldron = &lanka.components[0];
    assert_eq!(fieldron.name, "Fieldron");
    assert_eq!(fieldron.count, 5);
    assert_eq!(
        fieldron.source.as_deref(),
        Some("Location: Clan Research (Energy Lab in the Dojo) and Corpus Invasion Rewards")
    );
    let build = fieldron.build.expect("Fieldron is crafted");
    assert_eq!((build.credits, build.seconds), (15_000, 43_200));
    let recipe: Vec<(&str, u32, Option<&str>)> = fieldron
        .recipe
        .iter()
        .map(|line| (line.name.as_str(), line.count, line.source.as_deref()))
        .collect();
    // The recipe's own blueprint is not a material to farm.
    assert_eq!(
        recipe,
        [
            ("Fieldron Sample", 10, Some("Location: Corpus missions")),
            ("Plastids", 250, None),
        ]
    );
}

#[test]
fn drop_lists_keep_the_best_eight_dedupe_places_and_put_unknown_chances_last() {
    let guides = guides();
    let lanka = guides
        .get("/Lotus/Weapons/Corpus/LongGuns/CrpBFG/Lanka")
        .unwrap();
    let nullstones = lanka
        .components
        .iter()
        .find(|part| part.name == "Nullstones")
        .unwrap();
    // H appears twice; the zero-chance enemy drop has no published chance.
    assert_eq!(nullstones.drops.total, 9);
    assert_eq!(nullstones.drops.top.len(), 8);
    let order: Vec<&str> = nullstones
        .drops
        .top
        .iter()
        .map(|place| place.location.as_str())
        .collect();
    assert_eq!(order, ["H", "G", "F", "E", "D", "C", "B", "A"]);

    let all_known = AcquisitionGuides::from_wfcd_json(
        br#"[{"uniqueName":"/Lotus/Weapons/X/Y","name":"Y","category":"Primary","masterable":true,
              "components":[{"uniqueName":"/Lotus/Types/Items/MiscItems/Z","name":"Z","itemCount":1,
                "drops":[{"chance":0,"location":"Enemy","rarity":"Legendary","type":"Z"},
                         {"chance":5,"location":"Cache","rarity":"Rare","type":"Z"}]}]}]"#,
    )
    .unwrap();
    let z = &all_known.get("/Lotus/Weapons/X/Y").unwrap().components[0];
    assert_eq!(
        z.drops.top,
        [
            drop("Cache", Some(5.0), "Rare"),
            drop("Enemy", None, "Legendary")
        ]
    );
}

#[test]
fn relic_refinements_collapse_to_one_relic_line() {
    let guides = guides();
    let prime = guides.get("/Lotus/Powersuits/Necro/NekrosPrime").unwrap();
    assert!(prime.vaulted);
    let chassis = &prime.components[0];
    // Intact, Exceptional and Radiant are one relic to farm; the chance depends on the
    // refinement, so the line carries the rarity instead of one of the three numbers.
    assert_eq!(
        chassis.drops.top,
        [
            drop("Axi N4 Relic", None, "Uncommon"),
            // Prime Resurgence's Vanguard relics are relics like any other.
            drop("Vanguard P1 Relic", None, "Uncommon"),
            drop("Lith G1 Relic", None, "Rare"),
        ]
    );
    assert_eq!(chassis.drops.total, 3);
    assert!(chassis.relics);
}

#[test]
fn a_weapon_built_from_another_names_it_as_an_item() {
    let guides = guides();
    let akbronco = guides
        .get("/Lotus/Weapons/Tenno/Pistol/AkBroncoPrime")
        .unwrap();
    assert_eq!(akbronco.components.len(), 1);
    assert_eq!(akbronco.components[0].name, "Bronco Prime");
    assert_eq!(akbronco.components[0].count, 2);
    assert_eq!(akbronco.components[0].kind, GuidePartKind::Ingredient);
}

/// What the Mastery page sorts, filters and draws by, for every item in one call.
#[test]
fn mastery_entries_carry_class_points_icons_and_what_a_build_takes() {
    let guides = AcquisitionGuides::from_wfcd_json(
        br#"[
          {"uniqueName":"/Lotus/Powersuits/A/A","name":"Ay","type":"Warframe","category":"Warframes","productCategory":"Suits","masterable":true,"imageName":"ay.png",
           "components":[
             {"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/AyBlueprint","name":"Blueprint","itemCount":1,"imageName":"blueprint.png"},
             {"uniqueName":"/Lotus/Types/Items/MiscItems/Forma","name":"Forma","itemCount":2}]},
          {"uniqueName":"/Lotus/Powersuits/A/APrime","name":"Ay Prime","type":"Warframe","category":"Warframes","productCategory":"Suits","masterable":true},
          {"uniqueName":"/Lotus/Powersuits/M/Mech","name":"Voidrig","type":"Necramech","category":"Warframes","productCategory":"MechSuits","masterable":true},
          {"uniqueName":"/Lotus/Weapons/S/Beam","name":"Artax","type":"Companion Weapon","category":"Primary","productCategory":"SentinelWeapons","masterable":true},
          {"uniqueName":"/Lotus/Weapons/K/Gun","name":"Dual Coda Torxica","type":"Pistol","category":"Secondary","productCategory":"Pistols","masterable":true,"maxLevelCap":40},
          {"uniqueName":"/Lotus/Weapons/K/Chamber","name":"Gaze","type":"Kitgun Component","category":"Misc","productCategory":"Pistols","masterable":true},
          {"uniqueName":"/Lotus/Types/V/Board","name":"Runway","type":"K-Drive Component","category":"Misc","productCategory":"Pistols","masterable":true},
          {"uniqueName":"/Lotus/Types/Items/MiscItems/Forma","name":"Forma","type":"Misc","category":"Misc","imageName":"forma.png"}
        ]"#,
    )
    .unwrap();
    let entries = guides.mastery_entries();
    let of = |name: &str| entries.iter().find(|entry| entry.name == name).unwrap();
    let kind = |name: &str| {
        let entry = of(name);
        (entry.class, entry.rank_points, entry.max_rank, entry.prime)
    };
    assert_eq!(kind("Ay"), (ItemClass::Frame, 200, 30, false));
    assert_eq!(kind("Ay Prime"), (ItemClass::Frame, 200, 30, true));
    assert_eq!(kind("Voidrig"), (ItemClass::Vehicle, 200, 40, false));
    assert_eq!(kind("Artax"), (ItemClass::Companion, 100, 30, false));
    assert_eq!(
        kind("Dual Coda Torxica"),
        (ItemClass::Secondary, 100, 40, false)
    );
    assert_eq!(kind("Gaze"), (ItemClass::Secondary, 100, 30, false));
    assert_eq!(kind("Runway"), (ItemClass::Vehicle, 200, 30, false));

    let icon = |name: &str| {
        Some(format!(
            "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/img/{name}"
        ))
    };
    let ay = of("Ay");
    assert_eq!(ay.image_url, icon("ay.png"));
    assert_eq!(ay.components[0].image_url, icon("blueprint.png"));
    // The recipe names no picture for Forma, so its own record's is used.
    assert_eq!(ay.components[1].image_url, icon("forma.png"));
    assert_eq!(ay.components[1].count, 2);
}

#[test]
fn a_part_says_which_lab_or_quest_its_blueprint_comes_from() {
    let guides = AcquisitionGuides::from_wfcd_json(
        br#"[{"uniqueName":"/Lotus/Powersuits/Volt/Volt","name":"Volt","type":"Warframe","category":"Warframes","masterable":true,"bpCost":35000,
          "components":[{"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/VOLTChassisComponent","name":"Chassis","itemCount":1}]}]"#,
    )
    .unwrap();
    let volt = guides.get("/Lotus/Powersuits/Volt/Volt").unwrap();
    // WFCD's price for Clan research is what a copy costs in the Dojo, not a Market price.
    assert_eq!(volt.blueprint_credits, None);
    assert!(volt.sources[0].starts_with("Clan Dojo: Tenno Lab"));
    assert!(volt.components[0].sources[0].starts_with("Clan Dojo: Tenno Lab"));
    assert_eq!(
        volt.components[0].blueprint.as_deref(),
        Some("/Lotus/Types/Recipes/WarframeRecipes/VOLTChassisBlueprint")
    );
}

#[test]
fn only_masterable_items_have_guides_and_ranked_ids_find_theirs() {
    let guides = guides();
    assert!(
        guides
            .get("/Lotus/Types/Items/MiscItems/OrokinCell")
            .is_none()
    );
    assert!(guides.get("/Lotus/Unknown").is_none());
    // A ranked collection row is keyed `<path>#<rank>`.
    assert!(guides.get("/Lotus/Powersuits/Necro/Necro#30").is_some());
    // An item WFCD gives no recipe still has a guide, so the wiki link is always offered.
    let bronco = guides
        .get("/Lotus/Weapons/Tenno/Pistol/BroncoPrime")
        .unwrap();
    assert!(bronco.components.is_empty());
    assert!(bronco.build.is_none());
}

#[test]
fn invalid_json_is_an_error() {
    assert!(AcquisitionGuides::from_wfcd_json(b"not json").is_err());
}

struct Fixed(Vec<u8>);
impl CatalogSource for Fixed {
    fn fetch(&self) -> Result<Vec<u8>, CatalogFetch> {
        Ok(self.0.clone())
    }
}

#[test]
fn guides_load_from_the_cached_catalog_generation() {
    let dir = tempdir().unwrap();
    let cache = CatalogCache::new(dir.path().join("catalog"));
    assert!(matches!(
        cache.load_guides(),
        Err(CatalogCacheError::Unavailable)
    ));
    cache
        .load(&Fixed(CATALOG.as_bytes().to_vec()), 100)
        .unwrap();
    let loaded = cache.load_guides().unwrap();
    assert!(loaded.get("/Lotus/Powersuits/Necro/Necro").is_some());

    // A tampered generation is refused, as the index refuses it.
    let path = dir.path().join("catalog/catalog-generation.json");
    let text = fs::read_to_string(&path)
        .unwrap()
        .replace("Nekros", "Nekroz");
    fs::write(&path, text).unwrap();
    assert!(cache.load_guides().is_err());
}
