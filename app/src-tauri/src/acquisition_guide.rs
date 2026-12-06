//! The Mastery page's "how to get it" guides, read from the stored item catalog on demand.
//!
//! Parsing the catalog for guides takes most of a second, so the result is kept until the stored
//! generation changes on disk: an inventory refresh that downloads a new catalog replaces the file,
//! and the next guide asked for reloads it.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::SystemTime,
};

use warframe_acquisition::{AcquisitionGuide, AcquisitionGuides, CatalogCache};

const GENERATION_FILE: &str = "catalog-generation.json";
const NO_CATALOG: &str =
    "The item catalog has not been downloaded yet. Refresh the inventory once to fetch it.";

/// Which stored generation a loaded set of guides came from.
type Stamp = (SystemTime, u64);

#[derive(Default)]
pub(crate) struct GuideCache {
    loaded: Mutex<Option<(Stamp, Arc<AcquisitionGuides>)>>,
}

impl GuideCache {
    /// The guide for a collection id, from the catalog stored under `catalog_dir`. `Ok(None)` is
    /// an item the catalog has no guide for.
    pub(crate) fn guide(
        &self,
        catalog_dir: &Path,
        id: &str,
    ) -> Result<Option<AcquisitionGuide>, String> {
        let guides = self.guides(catalog_dir)?;
        Ok(guides.get(id).cloned())
    }

    fn guides(&self, catalog_dir: &Path) -> Result<Arc<AcquisitionGuides>, String> {
        let stamp = stamp(&catalog_dir.join(GENERATION_FILE)).ok_or(NO_CATALOG)?;
        let mut loaded = self
            .loaded
            .lock()
            .map_err(|_| "guide cache is unavailable".to_owned())?;
        if let Some((seen, guides)) = loaded.as_ref()
            && *seen == stamp
        {
            return Ok(Arc::clone(guides));
        }
        let guides = Arc::new(
            CatalogCache::new(PathBuf::from(catalog_dir))
                .load_guides()
                .map_err(|_| NO_CATALOG.to_owned())?,
        );
        *loaded = Some((stamp, Arc::clone(&guides)));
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
    use std::time::Duration;
    use warframe_acquisition::{CatalogFetch, CatalogSource};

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
            .guide(dir.path(), "/Lotus/Weapons/Test/Gun")
            .unwrap_err();
        assert!(error.contains("Refresh the inventory"), "{error}");
    }

    #[test]
    fn guides_are_kept_until_the_stored_catalog_changes() {
        let dir = tempfile::tempdir().unwrap();
        let catalog = CatalogCache::new(dir.path());
        catalog.load(&Fixed(FIRST), 100).unwrap();
        let cache = GuideCache::default();

        let guide = cache
            .guide(dir.path(), "/Lotus/Weapons/Test/Gun#5")
            .unwrap();
        assert_eq!(guide.map(|guide| guide.mastery_rank), Some(3));
        assert_eq!(cache.guide(dir.path(), "/Lotus/Nothing").unwrap(), None);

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

        let guide = cache.guide(dir.path(), "/Lotus/Weapons/Test/Gun").unwrap();
        assert_eq!(guide.map(|guide| guide.mastery_rank), Some(7));
    }
}
