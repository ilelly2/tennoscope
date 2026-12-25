//! How to get each masterable item, read from the WFCD aggregate the catalog already caches:
//! where the blueprint comes from, what the foundry takes, and where each part and resource drops
//! or is found. Nothing here reads the game; it is the catalogue's published data, reshaped.

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};

use crate::{
    CatalogError, PartRecipes, blueprint_sources,
    catalog::{equipment_max_rank, item_image_url},
};

/// The most drop locations a line lists. The full count still travels as [`GuideDrops::total`].
pub const GUIDE_DROP_LIMIT: usize = 8;

/// Every masterable item's guide, keyed by catalog path.
#[derive(Clone, Debug, Default)]
pub struct AcquisitionGuides {
    items: BTreeMap<String, AcquisitionGuide>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AcquisitionGuide {
    pub path: String,
    pub name: String,
    pub image_url: Option<String>,
    pub class: ItemClass,
    pub prime: bool,
    /// The catalogue's one-line description of the item.
    pub about: Option<String>,
    pub mastery_rank: u32,
    /// The rank its mastery stops at: 30, or 40 for a Kuva, Tenet or Coda weapon.
    pub max_rank: u32,
    /// Mastery points each of its ranks earns.
    pub rank_points: u32,
    /// Where the blueprint, or the item itself, comes from besides drops: the Market, a Dojo lab,
    /// a quest, a vendor. Empty when the table has nothing on it.
    pub sources: Vec<String>,
    /// Credits the in-game Market asks for the blueprint, when `sources` does not already say.
    /// WFCD publishes this for Clan research too, where it is what a copy costs in the Dojo.
    pub blueprint_credits: Option<u32>,
    /// Platinum the in-game Market asks for the built item, when it sells one.
    pub platinum: Option<u32>,
    pub build: Option<GuideBuild>,
    /// Places the whole item drops, for the few that drop built.
    pub drops: GuideDrops,
    pub components: Vec<GuidePart>,
    /// A Prime whose relics have left the drop tables.
    pub vaulted: bool,
    pub wiki_url: Option<String>,
}

/// How the Mastery page groups equipment.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ItemClass {
    Frame,
    Primary,
    Secondary,
    Melee,
    /// Sentinels, pets and the weapons they carry.
    Companion,
    /// Archwings with their weapons, Necramechs, K-Drives and Amps.
    Vehicle,
}

/// What the Mastery page needs of every item at once: a guide without its drop tables.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct MasteryEntry {
    pub path: String,
    pub name: String,
    pub image_url: Option<String>,
    pub class: ItemClass,
    pub prime: bool,
    pub mastery_rank: u32,
    pub max_rank: u32,
    pub rank_points: u32,
    pub vaulted: bool,
    /// The first place to look for it, in a few words.
    pub source: Option<String>,
    pub build: Option<GuideBuild>,
    pub components: Vec<MasteryPart>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct MasteryPart {
    pub path: String,
    pub name: String,
    pub image_url: Option<String>,
    pub count: u32,
    pub kind: GuidePartKind,
    pub blueprint: Option<String>,
    pub recipe: Vec<GuideRecipeLine>,
    pub build: Option<GuideBuild>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
pub struct GuideBuild {
    pub credits: u32,
    pub seconds: u32,
    pub quantity: u32,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GuidePartKind {
    Blueprint,
    Part,
    Resource,
    /// A whole masterable item the build consumes: Akbronco Prime takes two Bronco Primes.
    Ingredient,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct GuidePart {
    pub path: String,
    pub name: String,
    pub image_url: Option<String>,
    pub count: u32,
    pub kind: GuidePartKind,
    /// The path a part's own blueprint is held under, for a part the foundry builds.
    pub blueprint: Option<String>,
    /// Where a part's blueprint comes from besides drops: a Dojo lab, a quest, a vendor.
    pub sources: Vec<String>,
    /// Where the catalogue says a resource is found: "Location: Mars and Uranus", "Blueprint sold
    /// by Old Man Suumbaat in Cetus on Earth.", "Source: Cut from Mortus Lungfish…".
    pub source: Option<String>,
    pub drops: GuideDrops,
    /// True when the drops are Void Relics, so the lines read as relics to crack.
    pub relics: bool,
    /// What a crafted resource is built from, one level down. Empty for anything not crafted.
    pub recipe: Vec<GuideRecipeLine>,
    pub build: Option<GuideBuild>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
pub struct GuideRecipeLine {
    pub path: String,
    pub name: String,
    pub image_url: Option<String>,
    pub count: u32,
    pub source: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct GuideDrops {
    /// Best chance first, at most [`GUIDE_DROP_LIMIT`].
    pub top: Vec<GuideDrop>,
    /// Distinct places in all.
    pub total: usize,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct GuideDrop {
    pub location: String,
    /// Percent. `None` where the table publishes no usable number: a relic, whose chance depends
    /// on its refinement, or an enemy drop WFCD lists at zero.
    pub chance: Option<f64>,
    pub rarity: Option<String>,
}

impl AcquisitionGuides {
    pub fn from_wfcd_json(bytes: &[u8]) -> Result<Self, CatalogError> {
        Self::read(bytes, None)
    }

    /// As [`Self::from_wfcd_json`], with what each Warframe part's own blueprint takes filled in
    /// from DE's export, which WFCD does not carry.
    pub fn from_wfcd_json_with_recipes(
        bytes: &[u8],
        recipes: &PartRecipes,
    ) -> Result<Self, CatalogError> {
        Self::read(bytes, Some(recipes))
    }

    fn read(bytes: &[u8], recipes: Option<&PartRecipes>) -> Result<Self, CatalogError> {
        let raw: Vec<RawItem> =
            serde_json::from_slice(bytes).map_err(|_| CatalogError::InvalidJson)?;
        let by_path: HashMap<&str, &RawItem> = raw
            .iter()
            .map(|item| (item.unique_name.as_str(), item))
            .collect();
        let items = raw
            .iter()
            .filter(|item| item.masterable && item.unique_name.starts_with("/Lotus/"))
            .map(|item| (item.unique_name.clone(), guide_for(item, &by_path, recipes)))
            .collect();
        Ok(Self { items })
    }

    /// The guide for a catalog path. A ranked collection row's id, `<path>#<rank>`, finds its
    /// item's guide.
    pub fn get(&self, id: &str) -> Option<&AcquisitionGuide> {
        self.items.get(id.split('#').next().unwrap_or(id))
    }

    /// Every item, trimmed to what the Mastery page lists and filters by.
    pub fn mastery_entries(&self) -> Vec<MasteryEntry> {
        self.items.values().map(MasteryEntry::from).collect()
    }

    /// The guide for an item by its display name, for tools that start from a name.
    pub fn find_by_name(&self, name: &str) -> Option<&AcquisitionGuide> {
        self.items.values().find(|guide| guide.name == name)
    }

    pub fn len(&self) -> usize {
        self.items.len()
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }
}

impl AcquisitionGuide {
    /// The likeliest place the blueprint drops, or the item itself where it drops built.
    fn first_drop(&self) -> Option<String> {
        let blueprint = self
            .components
            .iter()
            .find(|part| part.kind == GuidePartKind::Blueprint && !part.drops.top.is_empty());
        if blueprint.is_some_and(|part| part.relics) {
            return Some("Void Relics".to_owned());
        }
        let drop = blueprint
            .map_or(&self.drops, |part| &part.drops)
            .top
            .first()?;
        // The tables list a vendor's stock too, as a certain drop from "Vendor (Seller), Rank".
        let vendor = drop.chance.is_some_and(|chance| chance >= 100.0)
            && !drop.location.contains('/')
            && drop.location.contains(',');
        let how = if vendor { "Sold by" } else { "Drops:" };
        Some(format!("{how} {}", drop.location))
    }
}

impl From<&AcquisitionGuide> for MasteryEntry {
    fn from(guide: &AcquisitionGuide) -> Self {
        Self {
            path: guide.path.clone(),
            name: guide.name.clone(),
            image_url: guide.image_url.clone(),
            class: guide.class,
            prime: guide.prime,
            mastery_rank: guide.mastery_rank,
            max_rank: guide.max_rank,
            rank_points: guide.rank_points,
            vaulted: guide.vaulted,
            source: guide
                .sources
                .first()
                .cloned()
                .or_else(|| guide.blueprint_credits.map(|_| "In-game Market".to_owned()))
                .or_else(|| guide.first_drop()),
            build: guide.build,
            components: guide
                .components
                .iter()
                .map(|part| MasteryPart {
                    path: part.path.clone(),
                    name: part.name.clone(),
                    image_url: part.image_url.clone(),
                    count: part.count,
                    kind: part.kind,
                    blueprint: part.blueprint.clone(),
                    // The page counts what a part takes; what a resource can be crafted from is
                    // the item's own guide to show.
                    recipe: match part.kind {
                        GuidePartKind::Part => part
                            .recipe
                            .iter()
                            .map(|line| GuideRecipeLine {
                                source: None,
                                ..line.clone()
                            })
                            .collect(),
                        _ => Vec::new(),
                    },
                    build: part.build,
                })
                .collect(),
        }
    }
}

fn class_of(item: &RawItem) -> ItemClass {
    match (item.category.as_str(), item.product_category.as_str()) {
        (_, "SentinelWeapons") | ("Sentinels" | "Pets", _) => ItemClass::Companion,
        (_, "MechSuits" | "OperatorAmps") => ItemClass::Vehicle,
        ("Warframes", _) => ItemClass::Frame,
        ("Primary", _) => ItemClass::Primary,
        ("Secondary", _) => ItemClass::Secondary,
        ("Melee", _) => ItemClass::Melee,
        _ if item.item_type == "Kitgun Component" => ItemClass::Secondary,
        _ => ItemClass::Vehicle,
    }
}

/// Mastery points one rank earns: 200 for a Warframe, companion, Archwing, Necramech or K-Drive,
/// 100 for anything that is a weapon.
fn rank_points(item: &RawItem) -> u32 {
    let ridden_or_worn = matches!(
        item.category.as_str(),
        "Warframes" | "Archwing" | "Sentinels" | "Pets"
    ) || item.item_type == "K-Drive Component";
    if ridden_or_worn { 200 } else { 100 }
}

fn guide_for(
    item: &RawItem,
    by_path: &HashMap<&str, &RawItem>,
    recipes: Option<&PartRecipes>,
) -> AcquisitionGuide {
    // WFCD repeats a component rather than counting it (Akbronco lists Bronco Prime twice), so
    // components are grouped by path and their counts summed, keeping the first entry's data.
    let mut grouped: Vec<(&RawComponent, u32)> = Vec::new();
    for component in &item.components {
        let count = component.item_count.unwrap_or(1).max(1);
        match grouped
            .iter_mut()
            .find(|(seen, _)| seen.unique_name == component.unique_name)
        {
            Some((_, total)) => *total += count,
            None => grouped.push((component, count)),
        }
    }
    let mut components: Vec<GuidePart> = grouped
        .into_iter()
        .map(|(component, count)| part_for(component, count, by_path, recipes))
        .collect();
    components.sort_by_key(|part| kind_order(part.kind));

    let sources = blueprint_sources::of(&item.unique_name).to_vec();
    AcquisitionGuide {
        path: item.unique_name.clone(),
        name: item.name.clone(),
        image_url: item.image_name.as_deref().and_then(item_image_url),
        class: class_of(item),
        prime: item.name.ends_with(" Prime"),
        about: item
            .description
            .as_deref()
            .and_then(|text| paragraphs(text).next())
            .map(str::to_owned),
        mastery_rank: item.mastery_req.unwrap_or(0),
        max_rank: equipment_max_rank(&item.name, item.max_level_cap),
        rank_points: rank_points(item),
        blueprint_credits: item
            .bp_cost
            .filter(|&credits| credits > 0 && sources.is_empty()),
        sources,
        platinum: item.market_cost.filter(|&platinum| platinum > 0),
        build: build_of(item.build_price, item.build_time, item.build_quantity),
        drops: drops_of(&item.drops).0,
        components,
        vaulted: item.vaulted.unwrap_or(false),
        wiki_url: item.wikia_url.clone(),
    }
}

fn part_for(
    component: &RawComponent,
    count: u32,
    by_path: &HashMap<&str, &RawItem>,
    recipes: Option<&PartRecipes>,
) -> GuidePart {
    let own = by_path.get(component.unique_name.as_str()).copied();
    let kind = if component.name == "Blueprint" {
        GuidePartKind::Blueprint
    } else if own.is_some_and(|item| item.masterable) {
        GuidePartKind::Ingredient
    } else if own.is_some() {
        GuidePartKind::Resource
    } else {
        GuidePartKind::Part
    };
    // A recipe lists a resource's drops on some entries and not others; the resource's own record
    // is the fallback.
    let raw_drops = if component.drops.is_empty() {
        own.map(|item| item.drops.as_slice()).unwrap_or_default()
    } else {
        component.drops.as_slice()
    };
    let (drops, relics) = drops_of(raw_drops);
    let source = match kind {
        GuidePartKind::Resource => own
            .and_then(|item| item.description.as_deref())
            .or(component.description.as_deref())
            .and_then(source_text),
        _ => None,
    };
    let mut recipe = recipe_of(&component.components, by_path);
    let mut blueprint = (kind == GuidePartKind::Part)
        .then(|| component.unique_name.strip_suffix("Component"))
        .flatten()
        .map(|stem| format!("{stem}Blueprint"));
    let mut build = build_of(
        component.build_price,
        component.build_time,
        component.build_quantity,
    );
    // WFCD stops at a Warframe part; DE's export says what the part's blueprint takes.
    if kind == GuidePartKind::Part
        && let Some(found) = recipes.and_then(|recipes| recipes.get(&component.unique_name))
    {
        blueprint = Some(found.blueprint.clone().unwrap_or_else(|| {
            let stem = &component.unique_name;
            format!(
                "{}Blueprint",
                stem.strip_suffix("Component").unwrap_or(stem)
            )
        }));
    }
    if kind == GuidePartKind::Part
        && recipe.is_empty()
        && let Some(found) = recipes.and_then(|recipes| recipes.get(&component.unique_name))
    {
        recipe = found
            .ingredients
            .iter()
            .map(|line| recipe_line(&line.path, None, line.count, None, by_path))
            .collect();
        build = Some(GuideBuild {
            credits: found.credits,
            seconds: found.seconds,
            quantity: found.quantity,
        });
    }
    GuidePart {
        path: component.unique_name.clone(),
        name: component.name.clone(),
        image_url: component
            .image_name
            .as_deref()
            .or_else(|| own.and_then(|item| item.image_name.as_deref()))
            .and_then(item_image_url),
        count,
        kind,
        blueprint,
        sources: match kind {
            GuidePartKind::Part => blueprint_sources::of(&component.unique_name).to_vec(),
            _ => Vec::new(),
        },
        source,
        drops,
        relics,
        recipe,
        build,
    }
}

fn recipe_of(lines: &[RawSubComponent], by_path: &HashMap<&str, &RawItem>) -> Vec<GuideRecipeLine> {
    let mut recipe: Vec<GuideRecipeLine> = Vec::new();
    for line in lines {
        let count = line.item_count.unwrap_or(1).max(1);
        let read = recipe_line(
            &line.unique_name,
            line.name.as_deref(),
            count,
            line.description.as_deref(),
            by_path,
        );
        // The crafted resource's own blueprint is the thing being read, not a material.
        if read.name == "Blueprint" || line.unique_name.ends_with("Blueprint") {
            continue;
        }
        match recipe.iter_mut().find(|seen| seen.path == line.unique_name) {
            Some(seen) => seen.count += count,
            None => recipe.push(read),
        }
    }
    recipe
}

/// One material of a recipe, named and placed from its own catalogue record where there is one.
fn recipe_line(
    path: &str,
    name: Option<&str>,
    count: u32,
    description: Option<&str>,
    by_path: &HashMap<&str, &RawItem>,
) -> GuideRecipeLine {
    let own = by_path.get(path).copied();
    GuideRecipeLine {
        path: path.to_owned(),
        name: name
            .map(str::to_owned)
            .or_else(|| own.map(|item| item.name.clone()))
            .unwrap_or_else(|| path.rsplit('/').next().unwrap_or_default().to_owned()),
        image_url: own
            .and_then(|item| item.image_name.as_deref())
            .and_then(item_image_url),
        count,
        source: own
            .and_then(|item| item.description.as_deref())
            .or(description)
            .and_then(source_text),
    }
}

const fn kind_order(kind: GuidePartKind) -> u8 {
    match kind {
        GuidePartKind::Blueprint => 0,
        GuidePartKind::Part => 1,
        GuidePartKind::Resource => 2,
        GuidePartKind::Ingredient => 3,
    }
}

fn build_of(
    credits: Option<u32>,
    seconds: Option<u32>,
    quantity: Option<u32>,
) -> Option<GuideBuild> {
    Some(GuideBuild {
        credits: credits?,
        seconds: seconds.unwrap_or(0),
        quantity: quantity.unwrap_or(1).max(1),
    })
}

/// The description's paragraphs, trimmed, blank ones dropped.
fn paragraphs(text: &str) -> impl Iterator<Item = &str> {
    text.split("\n\n")
        .map(str::trim)
        .filter(|part| !part.is_empty())
}

/// Everything after the description's first paragraph: WFCD puts the lore first and where the
/// resource is found after a blank line.
fn source_text(text: &str) -> Option<String> {
    let rest: Vec<&str> = paragraphs(text).skip(1).collect();
    (!rest.is_empty()).then(|| rest.join(" "))
}

/// "Axi N4 Relic (Radiant)" → "Axi N4 Relic"; anything that is not a relic → `None`.
fn relic_name(location: &str) -> Option<&str> {
    let base = match location.rfind(" (") {
        Some(at) if location.ends_with(')') => &location[..at],
        _ => location,
    };
    let mut words = base.split(' ');
    let era = words.next()?;
    let _code = words.next()?;
    let relic = words.next()?;
    (matches!(
        era,
        "Lith" | "Meso" | "Neo" | "Axi" | "Requiem" | "Vanguard"
    ) && relic == "Relic"
        && words.next().is_none())
    .then_some(base)
}

fn rarity_order(rarity: Option<&str>) -> u8 {
    match rarity {
        Some("Common") => 0,
        Some("Uncommon") => 1,
        Some("Rare") => 2,
        Some("Legendary") => 3,
        _ => 4,
    }
}

/// Distinct places, best chance first, and whether they are relics.
fn drops_of(raw: &[RawDrop]) -> (GuideDrops, bool) {
    let mut places: Vec<GuideDrop> = Vec::new();
    let mut relics = false;
    for drop in raw {
        let Some(location) = drop.location.as_deref().map(str::trim) else {
            continue;
        };
        if location.is_empty() {
            continue;
        }
        let (location, chance) = match relic_name(location) {
            Some(relic) => {
                relics = true;
                (relic, None)
            }
            None => (location, drop.chance.filter(|chance| *chance > 0.0)),
        };
        match places.iter_mut().find(|seen| seen.location == location) {
            Some(seen) => {
                if chance > seen.chance {
                    seen.chance = chance;
                }
            }
            None => places.push(GuideDrop {
                location: location.to_owned(),
                chance,
                rarity: drop.rarity.clone(),
            }),
        }
    }
    places.sort_by(|a, b| {
        // `None` sorts below every `Some`, so reversing the comparison puts unknown chances last.
        b.chance
            .partial_cmp(&a.chance)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| rarity_order(a.rarity.as_deref()).cmp(&rarity_order(b.rarity.as_deref())))
            .then_with(|| a.location.cmp(&b.location))
    });
    let total = places.len();
    places.truncate(GUIDE_DROP_LIMIT);
    (GuideDrops { top: places, total }, relics)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawItem {
    unique_name: String,
    #[serde(default)]
    name: String,
    #[serde(rename = "type", default)]
    item_type: String,
    #[serde(default)]
    category: String,
    #[serde(default)]
    product_category: String,
    #[serde(default)]
    image_name: Option<String>,
    #[serde(default)]
    max_level_cap: Option<u32>,
    #[serde(default)]
    masterable: bool,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    mastery_req: Option<u32>,
    #[serde(default)]
    bp_cost: Option<u32>,
    #[serde(default)]
    market_cost: Option<u32>,
    #[serde(default)]
    build_price: Option<u32>,
    #[serde(default)]
    build_time: Option<u32>,
    #[serde(default)]
    build_quantity: Option<u32>,
    #[serde(default)]
    vaulted: Option<bool>,
    #[serde(default)]
    wikia_url: Option<String>,
    #[serde(default)]
    drops: Vec<RawDrop>,
    #[serde(default)]
    components: Vec<RawComponent>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawComponent {
    unique_name: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    image_name: Option<String>,
    #[serde(default)]
    item_count: Option<u32>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    drops: Vec<RawDrop>,
    #[serde(default)]
    components: Vec<RawSubComponent>,
    #[serde(default)]
    build_price: Option<u32>,
    #[serde(default)]
    build_time: Option<u32>,
    #[serde(default)]
    build_quantity: Option<u32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawSubComponent {
    unique_name: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    item_count: Option<u32>,
    #[serde(default)]
    description: Option<String>,
}

#[derive(Deserialize)]
struct RawDrop {
    #[serde(default)]
    location: Option<String>,
    #[serde(default)]
    chance: Option<f64>,
    #[serde(default)]
    rarity: Option<String>,
}
