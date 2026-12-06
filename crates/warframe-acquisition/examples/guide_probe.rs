//! Prints one item's acquisition guide from a stored catalog generation, to check the parser
//! against the real WFCD aggregate: `cargo run --example guide_probe -- <catalog dir> <name>`.
use std::time::Instant;

use warframe_acquisition::CatalogCache;

fn main() {
    let mut args = std::env::args().skip(1);
    let dir = args.next().expect("catalog directory");
    let wanted: Vec<String> = args.collect();
    let started = Instant::now();
    let guides = CatalogCache::new(dir).load_guides().expect("guides load");
    eprintln!("{} guides in {:?}", guides.len(), started.elapsed());
    for name in wanted {
        match guides.find_by_name(&name) {
            Some(guide) => println!("{}", serde_json::to_string_pretty(guide).unwrap()),
            None => eprintln!("no guide named {name}"),
        }
    }
}
