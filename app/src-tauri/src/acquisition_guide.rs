//! The Mastery page's "how to get it" guides, read from the stored item catalog on demand.
//!
//! Parsing the catalog for guides takes most of a second, so the result is kept until the stored
//! generation changes on disk: an inventory refresh that downloads a new catalog replaces the file,
//! and the next guide asked for reloads it.
//!
//! What a Warframe part's own blueprint takes comes from DE's public export, fetched beside the
//! catalog the first time a guide is wanted and kept for a week. Without it the guides still
//! answer, just without those part recipes, and the export is not asked again for a while.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::SystemTime,
};

use warframe_acquisition::{
    AcquisitionGuide, AcquisitionGuides, CatalogCache, MasteryEntry, PartRecipes,
    RecipeCatalogCache, RecipeCatalogSource,
};

const GENERATION_FILE: &str = "catalog-generation.json";
const RECIPE_FILE: &str = "recipe-generation.json";
/// How long guides go without part recipes before the export is asked again.
const RECIPE_RETRY_SECS: u64 = 10 * 60;
const NO_CATALOG: &str =
    "The item catalog has not been downloaded yet. Refresh the inventory once to fetch it.";

/// Which stored generation a loaded set of guides came from.
type Stamp = (SystemTime, u64);

struct Loaded {
    catalog: Stamp,
    recipes: Option<Stamp>,
    /// When the export last failed to answer, for guides built without part recipes.
    recipes_failed_unix: Option<u64>,
    guides: Arc<AcquisitionGuides>,
}

#[derive(Default)]
pub(crate) struct GuideCache {
    loaded: Mutex<Option<Loaded>>,
}

impl GuideCache {
    /// The guide for a collection id, from the catalog stored under `catalog_dir`. `Ok(None)` is
    /// an item the catalog has no guide for.
    pub(crate) fn guide(
        &self,
        catalog_dir: &Path,
        id: &str,
        recipes: &dyn RecipeCatalogSource,
        now_unix: u64,
    ) -> Result<Option<AcquisitionGuide>, String> {
        let guides = self.guides(catalog_dir, recipes, now_unix)?;
        Ok(guides.get(id).cloned())
    }

    /// Every masterable item at once, trimmed to what the Mastery page lists and filters by.
    pub(crate) fn mastery_entries(
        &self,
        catalog_dir: &Path,
        recipes: &dyn RecipeCatalogSource,
        now_unix: u64,
    ) -> Result<Vec<MasteryEntry>, String> {
        Ok(self
            .guides(catalog_dir, recipes, now_unix)?
            .mastery_entries())
    }

    fn guides(
        &self,
        catalog_dir: &Path,
        source: &dyn RecipeCatalogSource,
        now_unix: u64,
    ) -> Result<Arc<AcquisitionGuides>, String> {
        let catalog = stamp(&catalog_dir.join(GENERATION_FILE)).ok_or(NO_CATALOG)?;
        let recipe_stamp = stamp(&catalog_dir.join(RECIPE_FILE));
        let mut loaded = self
            .loaded
            .lock()
            .map_err(|_| "guide cache is unavailable".to_owned())?;
        if let Some(seen) = loaded.as_ref()
            && seen.catalog == catalog
            && seen.recipes == recipe_stamp
            && (recipe_stamp.is_some()
                || seen
                    .recipes_failed_unix
                    .is_some_and(|failed| now_unix.saturating_sub(failed) < RECIPE_RETRY_SECS))
        {
            return Ok(Arc::clone(&seen.guides));
        }
        let recipes = RecipeCatalogCache::new(PathBuf::from(catalog_dir))
            .load_current(source, now_unix)
            .unwrap_or_else(|_| PartRecipes::default());
        let guides = Arc::new(
            CatalogCache::new(PathBuf::from(catalog_dir))
                .load_guides_with_recipes(&recipes)
                .map_err(|_| NO_CATALOG.to_owned())?,
        );
        *loaded = Some(Loaded {
            catalog,
            recipes: stamp(&catalog_dir.join(RECIPE_FILE)),
            recipes_failed_unix: recipes.is_empty().then_some(now_unix),
            guides: Arc::clone(&guides),
        });
        Ok(guides)
    }
}

fn stamp(path: &Path) -> Option<Stamp> {
    let metadata = fs::metadata(path).ok()?;
    Some((metadata.modified().ok()?, metadata.len()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::Cell, time::Duration};
    use warframe_acquisition::{CatalogFetch, CatalogSource};

    /// A recipe export that is reachable or not, counting how often it is asked.
    struct Export {
        body: Option<&'static str>,
        asked: Cell<u32>,
    }
    impl Export {
        const fn new(body: Option<&'static str>) -> Self {
            Self {
                body,
                asked: Cell::new(0),
            }
        }
    }
    impl RecipeCatalogSource for Export {
        fn fetch(&self) -> Result<Vec<u8>, CatalogFetch> {
            self.asked.set(self.asked.get() + 1);
            self.body
                .map(|body| body.as_bytes().to_vec())
                .ok_or(CatalogFetch::Unavailable)
        }
    }

    struct Fixed(&'static str);
    impl CatalogSource for Fixed {
        fn fetch(&self) -> Result<Vec<u8>, CatalogFetch> {
            Ok(self.0.as_bytes().to_vec())
        }
    }

    const FIRST: &str = r#"[{"uniqueName":"/Lotus/Weapons/Test/Gun","name":"Test Gun","category":"Primary","masterable":true,"masteryReq":3}]"#;
    const SECOND: &str = r#"[{"uniqueName":"/Lotus/Weapons/Test/Gun","name":"Test Gun","category":"Primary","masterable":true,"masteryReq":7}]"#;

    #[test]
    fn a_missing_catalog_says_to_refresh_rather_than_failing_silently() {
        let dir = tempfile::tempdir().unwrap();
        let error = GuideCache::default()
            .guide(dir.path(), "/Lotus/Weapons/Test/Gun", &Export::new(None), 0)
            .unwrap_err();
        assert!(error.contains("Refresh the inventory"), "{error}");
    }

    #[test]
    fn guides_are_kept_until_the_stored_catalog_changes() {
        let dir = tempfile::tempdir().unwrap();
        let catalog = CatalogCache::new(dir.path());
        catalog.load(&Fixed(FIRST), 100).unwrap();
        let cache = GuideCache::default();

        let offline = Export::new(None);
        let guide = cache
            .guide(dir.path(), "/Lotus/Weapons/Test/Gun#5", &offline, 0)
            .unwrap();
        assert_eq!(guide.map(|guide| guide.mastery_rank), Some(3));
        assert_eq!(
            cache
                .guide(dir.path(), "/Lotus/Nothing", &offline, 0)
                .unwrap(),
            None
        );

        // A newer download replaces the file. Its timestamp is pushed forward so the test does not
        // depend on the filesystem's clock resolution.
        catalog.load(&Fixed(SECOND), 200).unwrap();
        let file = fs::File::options()
            .write(true)
            .open(dir.path().join(GENERATION_FILE))
            .unwrap();
        file.set_modified(SystemTime::now() + Duration::from_secs(60))
            .unwrap();
        drop(file);

        let guide = cache
            .guide(dir.path(), "/Lotus/Weapons/Test/Gun", &offline, 0)
            .unwrap();
        assert_eq!(guide.map(|guide| guide.mastery_rank), Some(7));
    }

    const FRAME: &str = r#"[{"uniqueName":"/Lotus/Powersuits/Test/Frame","name":"Test Frame","category":"Warframes","masterable":true,
        "components":[{"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/TestChassisComponent","name":"Chassis","itemCount":1}]},
        {"uniqueName":"/Lotus/Types/Items/MiscItems/Ferrite","name":"Ferrite","category":"Misc"}]"#;
    const EXPORT: &str = r#"{"ExportRecipes":[{"uniqueName":"/Lotus/Types/Recipes/WarframeRecipes/TestChassisBlueprint",
        "resultType":"/Lotus/Types/Recipes/WarframeRecipes/TestChassisComponent","buildPrice":15000,"buildTime":43200,"num":1,
        "ingredients":[{"ItemType":"/Lotus/Types/Items/MiscItems/Ferrite","ItemCount":1000}]}]}"#;

    fn chassis_recipe(guide: Option<AcquisitionGuide>) -> Vec<(String, u32)> {
        guide.unwrap().components[0]
            .recipe
            .iter()
            .map(|line| (line.name.clone(), line.count))
            .collect()
    }

    #[test]
    fn warframe_parts_gain_their_recipes_once_the_export_answers() {
        let dir = tempfile::tempdir().unwrap();
        CatalogCache::new(dir.path())
            .load(&Fixed(FRAME), 100)
            .unwrap();
        let cache = GuideCache::default();
        let id = "/Lotus/Powersuits/Test/Frame";

        // Offline: the guide still answers, and the export is not asked again on every hover.
        let offline = Export::new(None);
        assert!(chassis_recipe(cache.guide(dir.path(), id, &offline, 1_000).unwrap()).is_empty());
        assert!(chassis_recipe(cache.guide(dir.path(), id, &offline, 1_060).unwrap()).is_empty());
        assert_eq!(offline.asked.get(), 1);

        // Some minutes later it is asked again, and this time it answers.
        let online = Export::new(Some(EXPORT));
        assert_eq!(
            chassis_recipe(
                cache
                    .guide(dir.path(), id, &online, 1_000 + RECIPE_RETRY_SECS)
                    .unwrap()
            ),
            [("Ferrite".to_owned(), 1000)]
        );
        // The Mastery page's list carries the same recipe, and the blueprint the part is held as.
        let entries = cache
            .mastery_entries(dir.path(), &online, 1_000 + RECIPE_RETRY_SECS)
            .unwrap();
        assert_eq!(entries.len(), 1);
        let chassis = &entries[0].components[0];
        assert_eq!(chassis.recipe[0].count, 1000);
        assert_eq!(
            chassis.blueprint.as_deref(),
            Some("/Lotus/Types/Recipes/WarframeRecipes/TestChassisBlueprint")
        );
        // The stored recipes then answer without another fetch.
        let fresh = GuideCache::default();
        assert_eq!(
            chassis_recipe(
                fresh
                    .guide(dir.path(), id, &online, 2_000 + RECIPE_RETRY_SECS)
                    .unwrap()
            ),
            [("Ferrite".to_owned(), 1000)]
        );
        assert_eq!(online.asked.get(), 1);
    }
}
