//! Backs the Windows tray icon (see `lib.rs`'s `setup`): a one-shot flag
//! the tray menu's "Quit" item sets before asking the main window to
//! close, so the JS-side close-requested handler (which owns the
//! "keep running in tray" / "confirm if transfers are running" decision,
//! since that setting lives in the frontend's store) can tell a real quit
//! apart from the user just clicking the window's own close button.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{State, Wry};

pub struct TrayState {
    quit_requested: AtomicBool,
}

impl TrayState {
    pub fn new() -> Self {
        Self { quit_requested: AtomicBool::new(false) }
    }

    pub fn request_quit(&self) {
        self.quit_requested.store(true, Ordering::SeqCst);
    }
}

/// Reads and clears the flag in one step, so a stale `true` from a previous
/// close attempt (that the user ended up cancelling) never lingers.
#[tauri::command]
pub fn take_quit_requested(state: State<'_, TrayState>) -> bool {
    state.quit_requested.swap(false, Ordering::SeqCst)
}

/// Lets the frontend reflect live state (active transfers, update ready)
/// in the tray icon's hover text, without this crate needing to know
/// anything about transfers or updates itself.
#[tauri::command]
pub fn set_tray_tooltip(app: tauri::AppHandle<Wry>, text: String) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_tooltip(Some(text.as_str())).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_quit_is_read_exactly_once() {
        let state = TrayState::new();
        assert!(!state.quit_requested.load(Ordering::SeqCst));
        state.request_quit();
        assert!(state.quit_requested.swap(false, Ordering::SeqCst));
        // A second read sees it already cleared - mirrors what
        // `take_quit_requested` guarantees to the JS close handler.
        assert!(!state.quit_requested.load(Ordering::SeqCst));
    }
}
