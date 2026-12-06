//! Warframe part recipes from Digital Extreme's public export, and the guides they complete.

use std::cell::Cell;

use warframe_acquisition::{
    AcquisitionGuides, CatalogFetch, GuidePartKind, PartRecipes, RecipeCatalogCache,
    RecipeCatalogSource, decode_export_index, recipes_manifest_entry,
};

/// The export's shape, trimmed. The description carries a raw line break inside a string, which
/// the real export does and strict JSON refuses.
const EXPORT: &str = "{\"ExportRecipes\":[
 {\"uniqueName\":\"/Lotus/Types/Recipes/WarframeRecipes/AshChassisBlueprint\",
  \"resultType\":\"/Lotus/Types/Recipes/WarframeRecipes/AshChassisComponent\",
  \"buildPrice\":15000,\"buildTime\":43200,\"num\":1,\"codexSecret\":false,
  \"description\":\"Line one\nline two\",
  \"ingredients\":[
   {\"ItemType\":\"/Lotus/Types/Items/MiscItems/Morphic\",\"ItemCount\":1,\"ProductCategory\":\"MiscItems\"},
   {\"ItemType\":\"/Lotus/Types/Items/MiscItems/Ferrite\",\"ItemCount\":1000,\"ProductCategory\":\"MiscItems\"},
   {\"ItemType\":\"/Lotus/Types/Items/MiscItems/Rubedo\",\"ItemCount\":300,\"ProductCategory\":\"MiscItems\"}],
  \"secretIngredients\":[]},
 {\"uniqueName\":\"/Lotus/Types/Recipes/Misc/Nothing\",\"resultType\":\"/Lotus/Types/Misc/Nothing\",
  \"buildPrice\":0,\"buildTime\":0,\"num\":2,\"ingredients\":[]}
]}";

const CATALOG: &str = r#"[
 {"uniqueName":"/Lotus/Powersuits/Ninja/Ninja","name":"Ash","category":"Warframes","masterable":true,
  "buildPrice":25000,"buildTime":259200,"buildQuantity":1,"bpCost":35000,
  "components":[
   {"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/AshBlueprint","name":"Blueprint","itemCount":1},
   {"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/AshChassisComponent","name":"Chassis","itemCount":1,
    "drops":[{"location":"Grineer Shipyard (Assassination)","chance":38.72,"rarity":"Common"}]},
   {"uniqueName":"/Lotus/Types/Items/MiscItems/OrokinCell","name":"Orokin Cell","itemCount":1}
  ]},
 {"uniqueName":"/Lotus/Types/Items/MiscItems/OrokinCell","name":"Orokin Cell","category":"Misc"},
 {"uniqueName":"/Lotus/Types/Items/MiscItems/Morphic","name":"Morphics","category":"Misc",
  "description":"A rare crystal.\n\nLocation: Mars, Phobos"},
 {"uniqueName":"/Lotus/Types/Items/MiscItems/Ferrite","name":"Ferrite","category":"Misc"}
]"#;

#[test]
fn reads_part_recipes_from_the_export_despite_raw_line_breaks() {
    let recipes = PartRecipes::from_export_json(EXPORT.as_bytes()).unwrap();
    assert_eq!(recipes.len(), 2);
    let chassis = recipes
        .get("/Lotus/Types/Recipes/WarframeRecipes/AshChassisComponent")
        .unwrap();
    assert_eq!(
        (chassis.credits, chassis.seconds, chassis.quantity),
        (15000, 43200, 1)
    );
    let ingredients: Vec<(&str, u32)> = chassis
        .ingredients
        .iter()
        .map(|line| (line.path.as_str(), line.count))
        .collect();
    assert_eq!(
        ingredients,
        [
            ("/Lotus/Types/Items/MiscItems/Morphic", 1),
            ("/Lotus/Types/Items/MiscItems/Ferrite", 1000),
            ("/Lotus/Types/Items/MiscItems/Rubedo", 300),
        ]
    );
    assert!(PartRecipes::from_export_json(b"{\"nope\":1}").is_err());
}

#[test]
fn a_warframe_part_lists_what_its_blueprint_takes() {
    let recipes = PartRecipes::from_export_json(EXPORT.as_bytes()).unwrap();
    let guides =
        AcquisitionGuides::from_wfcd_json_with_recipes(CATALOG.as_bytes(), &recipes).unwrap();
    let ash = guides.get("/Lotus/Powersuits/Ninja/Ninja").unwrap();
    let chassis = ash
        .components
        .iter()
        .find(|part| part.name == "Chassis")
        .unwrap();
    assert_eq!(chassis.kind, GuidePartKind::Part);
    let lines: Vec<(&str, u32, Option<&str>)> = chassis
        .recipe
        .iter()
        .map(|line| (line.name.as_str(), line.count, line.source.as_deref()))
        .collect();
    // Names come from the catalogue; a path it does not know reads as its last segment.
    assert_eq!(
        lines,
        [
            ("Morphics", 1, Some("Location: Mars, Phobos")),
            ("Ferrite", 1000, None),
            ("Rubedo", 300, None),
        ]
    );
    let build = chassis.build.unwrap();
    assert_eq!((build.credits, build.seconds), (15000, 43200));
    // The chassis still says where its blueprint drops.
    assert_eq!(chassis.drops.total, 1);

    // Without recipes the part reads as before.
    let plain = AcquisitionGuides::from_wfcd_json(CATALOG.as_bytes()).unwrap();
    let chassis = plain
        .get("/Lotus/Powersuits/Ninja/Ninja")
        .unwrap()
        .components[1]
        .clone();
    assert!(chassis.recipe.is_empty() && chassis.build.is_none());
}

#[test]
fn decodes_the_export_index_and_finds_the_recipe_manifest() {
    // DE's own index as served on 2026-12-06: LZMA "alone" with a declared size and no end marker.
    let index = decode_export_index(include_bytes!("fixtures/export-index_en.txt.lzma")).unwrap();
    assert_eq!(
        recipes_manifest_entry(&index),
        Some("ExportRecipes_en.json!00_oac+LCAtIyqDxZF8Qe1ZZA")
    );
    assert_eq!(recipes_manifest_entry("ExportWeapons_en.json!00_x\n"), None);
    assert!(decode_export_index(b"not lzma").is_none());
}

struct Source {
    body: Option<&'static str>,
    calls: Cell<u32>,
}
impl RecipeCatalogSource for Source {
    fn fetch(&self) -> Result<Vec<u8>, CatalogFetch> {
        self.calls.set(self.calls.get() + 1);
        self.body
            .map(|body| body.as_bytes().to_vec())
            .ok_or(CatalogFetch::Unavailable)
    }
}

#[test]
fn recipes_are_kept_for_a_week_and_outlive_a_failed_refetch() {
    let dir = tempfile::tempdir().unwrap();
    let cache = RecipeCatalogCache::new(dir.path());
    let online = Source {
        body: Some(EXPORT),
        calls: Cell::new(0),
    };
    let offline = Source {
        body: None,
        calls: Cell::new(0),
    };

    assert!(cache.load_current(&offline, 1_000).is_err());
    assert_eq!(cache.load_current(&online, 1_000).unwrap().len(), 2);
    assert_eq!(online.calls.get(), 1);

    // A day later the stored copy answers without a fetch.
    assert_eq!(
        cache.load_current(&online, 1_000 + 86_400).unwrap().len(),
        2
    );
    assert_eq!(online.calls.get(), 1);

    // After a week it refetches, and keeps the stored copy when that fails.
    let later = 1_000 + 8 * 86_400;
    assert_eq!(cache.load_current(&offline, later).unwrap().len(), 2);
    assert_eq!(offline.calls.get(), 2);

    // A tampered file is not trusted.
    let path = dir.path().join("recipe-generation.json");
    let text = std::fs::read_to_string(&path)
        .unwrap()
        .replace("15000", "1");
    std::fs::write(&path, text).unwrap();
    assert!(cache.load_current(&offline, later).is_err());
}
