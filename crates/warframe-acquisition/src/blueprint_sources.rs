//! Where a blueprint comes from besides drops: the in-game Market, a Clan Dojo lab, a quest, a
//! vendor or a syndicate. WFCD's catalogue publishes none of that, so the table is bundled;
//! `scripts/blueprint-sources.py` writes it from the MIT-licensed warframe-public-export-plus.
//! An item newer than the table has no entry, and its guide falls back to what WFCD says.

use std::{collections::HashMap, sync::LazyLock};

static SOURCES: LazyLock<HashMap<String, Vec<String>>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../data/blueprint-sources.json")).unwrap_or_default()
});

/// One line per way to get the blueprint of the item or part at this catalogue path, easiest to
/// act on first. Empty when nothing is known.
pub(crate) fn of(path: &str) -> &'static [String] {
    SOURCES.get(path).map_or(&[], Vec::as_slice)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_table_reads_and_names_the_lab() {
        assert!(SOURCES.len() > 500, "{} entries", SOURCES.len());
        assert_eq!(
            of("/Lotus/Weapons/ClanTech/Chemical/FlameThrower"),
            ["Clan Dojo: Chem Lab research; each copy costs 15,000 credits"]
        );
        assert!(of("/Lotus/Nothing").is_empty());
    }
}
