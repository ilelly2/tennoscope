//! Prints one item's acquisition guide from a stored catalog generation, to check the parser
//! against the real WFCD aggregate and DE's export:
//! `cargo run --example guide_probe -- <catalog dir> <name>…`. Part recipes are fetched into, or
//! read from, the same directory.
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use warframe_acquisition::{CatalogCache, DeRecipesHttp, RecipeCatalogCache};

fn main() {
    let mut args = std::env::args().skip(1);
    let dir = args.next().expect("catalog directory");
    let wanted: Vec<String> = args.collect();
    let started = Instant::now();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs());
    let recipes = RecipeCatalogCache::new(&dir)
        .load_current(&DeRecipesHttp::new().expect("http client"), now)
        .unwrap_or_default();
    eprintln!("{} part recipes in {:?}", recipes.len(), started.elapsed());
    let guides = CatalogCache::new(dir)
        .load_guides_with_recipes(&recipes)
        .expect("guides load");
    eprintln!("{} guides in {:?}", guides.len(), started.elapsed());
    for name in wanted {
        match guides.find_by_name(&name) {
            Some(guide) => println!("{}", serde_json::to_string_pretty(guide).unwrap()),
            None => eprintln!("no guide named {name}"),
        }
    }
}
