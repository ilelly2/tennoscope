//! Foundry recipes from Digital Extreme's public export, read for what WFCD leaves out: what a
//! Warframe part's own blueprint takes (Ash Chassis: Morphics, Ferrite, Rubedo).
//!
//! The export is published as an LZMA-compressed index of hashed file names; the recipe file it
//! names is plain JSON. Nothing here reads the game.

use std::{collections::HashMap, io::Cursor};

use serde::{Deserialize, Serialize};

use crate::CatalogError;

pub const DE_EXPORT_INDEX_URL: &str = "https://origin.warframe.com/PublicExport/index_en.txt.lzma";
pub const DE_EXPORT_MANIFEST_URL: &str = "https://content.warframe.com/PublicExport/Manifest/";

/// The export index is a few hundred bytes; anything larger than this is not it.
const MAX_INDEX_BYTES: u64 = 64 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PartRecipe {
    /// The path of what the recipe builds, as WFCD names the component.
    pub result: String,
    /// The path of the blueprint itself, as an inventory holds it. Absent from recipes stored
    /// before it was kept.
    #[serde(default)]
    pub blueprint: Option<String>,
    pub credits: u32,
    pub seconds: u32,
    pub quantity: u32,
    pub ingredients: Vec<PartIngredient>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PartIngredient {
    pub path: String,
    pub count: u32,
}

/// Recipes keyed by what they build.
#[derive(Clone, Debug, Default)]
pub struct PartRecipes {
    by_result: HashMap<String, PartRecipe>,
}

impl PartRecipes {
    /// Reads `ExportRecipes_en.json`. The export puts raw line breaks inside some strings, which
    /// strict JSON refuses, so every control byte is read as a space first: outside a string that
    /// is whitespace anyway, and inside one it only touches descriptions this does not keep.
    pub fn from_export_json(bytes: &[u8]) -> Result<Self, CatalogError> {
        let cleaned: Vec<u8> = bytes
            .iter()
            .map(|&byte| if byte < 0x20 { b' ' } else { byte })
            .collect();
        let export: RawExport =
            serde_json::from_slice(&cleaned).map_err(|_| CatalogError::InvalidJson)?;
        Ok(Self::from_recipes(export.recipes.into_iter().map(|raw| {
            PartRecipe {
                result: raw.result_type,
                blueprint: raw.unique_name,
                credits: raw.build_price,
                seconds: raw.build_time,
                quantity: raw.num.max(1),
                ingredients: raw
                    .ingredients
                    .into_iter()
                    .map(|line| PartIngredient {
                        path: line.item_type,
                        count: line.item_count.max(1),
                    })
                    .collect(),
            }
        })))
    }

    /// The first recipe for each result wins, as the export lists the ordinary one first.
    pub fn from_recipes(recipes: impl IntoIterator<Item = PartRecipe>) -> Self {
        let mut by_result = HashMap::new();
        for recipe in recipes {
            by_result.entry(recipe.result.clone()).or_insert(recipe);
        }
        Self { by_result }
    }

    pub fn get(&self, result: &str) -> Option<&PartRecipe> {
        self.by_result.get(result)
    }

    pub fn recipes(&self) -> impl Iterator<Item = &PartRecipe> {
        self.by_result.values()
    }

    pub fn len(&self) -> usize {
        self.by_result.len()
    }

    pub fn is_empty(&self) -> bool {
        self.by_result.is_empty()
    }
}

/// The export index as text. DE writes LZMA "alone" files with a declared size, so decoding stops
/// at that size rather than looking for an end marker.
pub fn decode_export_index(bytes: &[u8]) -> Option<String> {
    let mut text = Vec::new();
    let options = lzma_rs::decompress::Options {
        unpacked_size: lzma_rs::decompress::UnpackedSize::ReadFromHeader,
        memlimit: Some(16 * 1024 * 1024 + MAX_INDEX_BYTES as usize),
        allow_incomplete: false,
    };
    lzma_rs::lzma_decompress_with_options(&mut Cursor::new(bytes), &mut text, &options).ok()?;
    if text.len() as u64 > MAX_INDEX_BYTES {
        return None;
    }
    String::from_utf8(text).ok()
}

/// The hashed name of the recipe file, "ExportRecipes_en.json!00_…", from the index.
pub fn recipes_manifest_entry(index: &str) -> Option<&str> {
    index
        .lines()
        .map(str::trim)
        .find(|line| line.starts_with("ExportRecipes_en.json!"))
}

#[derive(Deserialize)]
struct RawExport {
    #[serde(rename = "ExportRecipes")]
    recipes: Vec<RawRecipe>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawRecipe {
    #[serde(default)]
    unique_name: Option<String>,
    result_type: String,
    #[serde(default)]
    build_price: u32,
    #[serde(default)]
    build_time: u32,
    #[serde(default)]
    num: u32,
    #[serde(default)]
    ingredients: Vec<RawIngredient>,
}

#[derive(Deserialize)]
struct RawIngredient {
    #[serde(rename = "ItemType")]
    item_type: String,
    #[serde(rename = "ItemCount", default)]
    item_count: u32,
}
