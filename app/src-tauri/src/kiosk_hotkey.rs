//! The Ducat Kiosk price hotkey.
//!
//! The overlay already shows itself when the kiosk opens and re-reads the grid whenever it
//! settles, so the key exists for the moments that loop gets wrong: prices that faded and did
//! not come back, or prices the player wants out of the way. With no prices on screen a press
//! brings them up and asks the poller for a read right now, skipping the settle wait; with
//! prices on screen it hides them.
//! Hiding lasts for the visit: the next kiosk visit starts shown, as the overlay always has.
//!
//! Registered from Rust, not the webview, so the key works while the main window is closed and
//! no JS binding or capability is involved. The key is the player's to choose; there is no
//! default, because any key is one some player already has bound in the game.

use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcut, Shortcut, ShortcutState};

use crate::kiosk_view::KioskState;
use crate::overlay_window;

/// What one press of the key does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Press {
    /// No kiosk on screen: the key belongs to whatever the player is doing instead.
    Ignore,
    Hide,
    ShowAndRefresh,
}

/// The hotkey's half of a kiosk visit, shared by the monitor (which opens visits and draws the
/// prices) and the key handler. `refresh` is the poller's read-now request.
#[derive(Default)]
pub struct KioskToggle {
    visit: Mutex<Visit>,
    refresh: Arc<AtomicBool>,
}

#[derive(Default)]
struct Visit {
    /// The player put the prices away.
    hidden: bool,
    /// Prices are drawn and have not faded.
    drawn: bool,
    /// Looks in a row that could not follow the grid.
    lost_looks: u8,
}

/// How many lost looks fade the prices. Mirrors the overlay's `NULL_STREAK_TO_FADE`.
const LOST_LOOKS_TO_FADE: u8 = 3;

impl KioskToggle {
    /// A visit is opening: shown, with no leftover request. Returns the read-now flag to poll.
    pub fn begin_visit(&self) -> Arc<AtomicBool> {
        if let Ok(mut visit) = self.visit.lock() {
            *visit = Visit::default();
        }
        self.refresh.store(false, Ordering::Release);
        Arc::clone(&self.refresh)
    }

    /// The overlay was given a fresh read of the screen.
    pub fn published(&self, any_prices: bool) {
        if let Ok(mut visit) = self.visit.lock() {
            visit.drawn = any_prices;
            visit.lost_looks = 0;
        }
    }

    /// The poller looked at the grid, and could or could not follow it.
    pub fn looked(&self, followed: bool) {
        if let Ok(mut visit) = self.visit.lock() {
            if followed {
                visit.lost_looks = 0;
                return;
            }
            visit.lost_looks = visit.lost_looks.saturating_add(1);
            if visit.lost_looks >= LOST_LOOKS_TO_FADE {
                visit.drawn = false;
            }
        }
    }

    /// The player put the prices away; nothing else may bring them back this visit.
    pub fn hidden(&self) -> bool {
        self.visit.lock().is_ok_and(|visit| visit.hidden)
    }

    /// One press of the key: put away prices that are on screen, and otherwise bring them up and
    /// read the grid now. Going by what is on screen rather than by the last press is the point:
    /// prices that faded by themselves used to spend a press on hiding nothing.
    pub fn press(&self, visit_live: bool) -> Press {
        if !visit_live {
            return Press::Ignore;
        }
        let Ok(mut visit) = self.visit.lock() else {
            return Press::Ignore;
        };
        visit.hidden = visit.drawn && !visit.hidden;
        if visit.hidden {
            return Press::Hide;
        }
        self.refresh.store(true, Ordering::Release);
        Press::ShowAndRefresh
    }
}

/// A stored or typed accelerator, trimmed; blank means no hotkey.
pub fn normalize(accelerator: Option<&str>) -> Option<String> {
    accelerator
        .map(str::trim)
        .filter(|accelerator| !accelerator.is_empty())
        .map(str::to_owned)
}

/// Whether the key parses as something Windows can register, before anything is unregistered.
pub fn parse(accelerator: &str) -> Result<Shortcut, String> {
    Shortcut::from_str(accelerator).map_err(|_| format!("\"{accelerator}\" is not a usable key"))
}

/// Make `accelerator` the one kiosk hotkey, or remove it with `None`. The app holds only this
/// shortcut, so clearing all of them is clearing the previous key.
pub fn register(app: &AppHandle, accelerator: Option<&str>) -> Result<(), String> {
    let shortcut = accelerator.map(parse).transpose()?;
    let Some(shortcuts) = app.try_state::<GlobalShortcut<tauri::Wry>>() else {
        return match shortcut {
            None => Ok(()),
            Some(_) => Err("hotkeys are not available on this system".to_owned()),
        };
    };
    let _ = shortcuts.unregister_all();
    let Some(shortcut) = shortcut else {
        return Ok(());
    };
    shortcuts
        .on_shortcut(shortcut, |app, _, event| {
            if event.state == ShortcutState::Pressed {
                on_press(app);
            }
        })
        .map_err(|_| "that key is already taken by Windows or another program".to_owned())
}

fn on_press(app: &AppHandle) {
    // Off the event loop: hiding waits on the main thread, and this runs on it.
    let app = app.clone();
    std::thread::spawn(move || {
        let visit_live = app
            .try_state::<KioskState>()
            .is_some_and(|kiosk| kiosk.active_session().is_some());
        let Some(toggle) = app.try_state::<KioskToggle>() else {
            return;
        };
        let press = toggle.press(visit_live);
        log::debug!("[DEBUG-kiosk] hotkey {press:?}");
        match press {
            Press::Ignore => {}
            Press::Hide => overlay_window::hide_kiosk_overlay(&app),
            Press::ShowAndRefresh => {
                overlay_window::show_kiosk_overlay(&app);
                // The overlay says the key was heard, and says so if nothing comes of it.
                let _ = app.emit_to("kiosk-overlay", "kiosk-asked", ());
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_press_hides_prices_on_screen_and_otherwise_reads() {
        let toggle = KioskToggle::default();
        let refresh = toggle.begin_visit();
        let asked = || refresh.swap(false, Ordering::AcqRel);
        assert_eq!(toggle.press(true), Press::ShowAndRefresh, "nothing drawn");
        assert!(asked(), "the poller is asked to read now");
        assert_eq!(toggle.press(true), Press::ShowAndRefresh, "still nothing");
        assert!(asked());

        toggle.published(true);
        assert_eq!(toggle.press(true), Press::Hide);
        assert!(toggle.hidden());
        assert!(!asked(), "hiding asks for no read");
        assert_eq!(toggle.press(true), Press::ShowAndRefresh);
        assert!(!toggle.hidden());
        assert!(asked());
    }

    #[test]
    fn faded_prices_do_not_cost_a_press() {
        let toggle = KioskToggle::default();
        toggle.begin_visit();
        toggle.published(true);
        toggle.looked(false);
        toggle.looked(false);
        toggle.looked(true);
        toggle.looked(false);
        assert_eq!(
            toggle.press(true),
            Press::Hide,
            "a stray miss fades nothing"
        );
        toggle.press(true);
        for _ in 0..3 {
            toggle.looked(false);
        }
        assert_eq!(toggle.press(true), Press::ShowAndRefresh, "they had faded");
        toggle.published(false);
        assert_eq!(toggle.press(true), Press::ShowAndRefresh, "an empty page");
    }

    #[test]
    fn the_key_does_nothing_without_a_kiosk_on_screen() {
        let toggle = KioskToggle::default();
        let refresh = toggle.begin_visit();
        assert_eq!(toggle.press(false), Press::Ignore);
        assert!(!refresh.load(Ordering::Acquire));
    }

    #[test]
    fn a_new_visit_starts_shown_with_no_leftover_read_request() {
        let toggle = KioskToggle::default();
        let refresh = toggle.begin_visit();
        toggle.published(true);
        toggle.press(true);
        assert!(toggle.hidden());
        refresh.store(true, Ordering::Release);

        let next = toggle.begin_visit();
        assert!(!toggle.hidden(), "hiding lasts one visit");
        assert!(!next.load(Ordering::Acquire));
        assert_eq!(toggle.press(true), Press::ShowAndRefresh);
    }

    #[test]
    fn keys_parse_and_nonsense_is_refused_in_words() {
        for key in ["F8", "Ctrl+Shift+P", "Alt+KeyK", "Numpad5"] {
            assert!(parse(key).is_ok(), "{key} parses");
        }
        assert_eq!(
            parse("Ctrl+Banana").unwrap_err(),
            "\"Ctrl+Banana\" is not a usable key"
        );
        assert_eq!(normalize(Some("  F8 ")).as_deref(), Some("F8"));
        assert_eq!(normalize(Some("   ")), None);
        assert_eq!(normalize(None), None);
    }
}
