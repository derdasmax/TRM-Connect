//! Crash-loop protection, running before anything else - `lib.rs::run()`
//! calls `on_process_start` as its very first statement, before
//! `tauri::Builder::default()` is even constructed, so it catches a crash
//! that happens so early the webview/frontend never loads at all (the
//! existing JS-level detection in `useSettingsStore`'s
//! `registerBootAttempt`/`confirmBootSuccess` could never see that case -
//! this replaces it, per the spec this was built against).
//!
//! Because this runs before Tauri initializes, it can't use Tauri's own
//! path resolver yet - `default_app_data_dir` rebuilds the same path by
//! hand from the `dirs` crate + the app's own identifier
//! (`tauri.conf.json`'s `identifier`). This needs to be checked against
//! what Tauri's resolver actually returns on a real Windows run (should
//! be the same directory by construction, but "should be" is exactly the
//! kind of claim this whole module tree's doc comments keep flagging as
//! unverified without real Windows - see `mod.rs`).

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct BootState {
    /// Set right before relaunching into a freshly swapped-in version,
    /// cleared once that version confirms a clean boot. Mirrors the old
    /// JS-level `pendingUpdateVersion` field, now the one source of truth.
    pub pending_version: Option<String>,
    pub pending_attempts: u32,
    /// Once a version fails to confirm twice in a row, it's locked here
    /// until a *newer* version is swapped in - `is_locked` below is what
    /// actually enforces that, not just presence in this list.
    pub bad_versions: Vec<String>,
    /// Most recent first, capped at 2 - what the Time Machine offers to
    /// switch back to. Only versions that themselves confirmed a clean
    /// boot ever land here.
    pub good_versions: Vec<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum StartupDecision {
    /// Nothing unusual - proceed normally. `confirm_boot_success` should
    /// be called after a short delay of staying up.
    Proceed,
    /// This exact version already failed to confirm once; this attempt is
    /// still allowed to run (it might just be slow, not actually crashing
    /// again), but if it also fails to confirm, the *next* start will be
    /// `JustLocked` instead.
    ProceedOnSecondChance,
    /// This start just pushed this version's failure count to 2 in a row -
    /// it's now in `bad_versions`. The caller must not actually launch
    /// this version's UI; instead it should swap back to the newest
    /// `good_versions` entry (via `swap.rs`) and start *that* instead.
    JustLocked { locked_version: String },
    /// This version was already locked by an earlier run (and no newer
    /// version has swapped in since) - refuse to even attempt starting it;
    /// go straight to the newest good version.
    AlreadyLocked,
}

/// Rebuilds the app data directory Tauri's own resolver would give
/// (`<platform data dir>/<identifier>`) without needing Tauri initialized
/// yet. `identifier` should be the exact string from `tauri.conf.json`.
pub fn default_app_data_dir(identifier: &str) -> Option<PathBuf> {
    dirs::data_dir().map(|base| base.join(identifier))
}

fn state_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("update").join("boot-state.json")
}

pub fn load(app_data_dir: &Path) -> BootState {
    std::fs::read(state_path(app_data_dir))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

pub fn save(app_data_dir: &Path, state: &BootState) -> std::io::Result<()> {
    let path = state_path(app_data_dir);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let bytes = serde_json::to_vec_pretty(state).map_err(std::io::Error::other)?;
    std::fs::write(path, bytes)
}

/// Called once, at the very start of the process. Reads, updates and
/// writes back the boot-state file itself - the caller only needs to act
/// on the returned decision (e.g. a `JustLocked`/`AlreadyLocked` means
/// "swap back and restart" rather than "proceed to Tauri::run").
pub fn on_process_start(app_data_dir: &Path, version: &str) -> StartupDecision {
    let mut state = load(app_data_dir);

    if state.bad_versions.iter().any(|v| v == version) {
        return StartupDecision::AlreadyLocked;
    }

    let is_retry_of_same_pending = state.pending_version.as_deref() == Some(version);
    if is_retry_of_same_pending {
        // `pending_attempts` counts unconfirmed starts including this one -
        // reaching 3 means two earlier starts already crashed without
        // confirming, so this would be the third chance; instead, lock now.
        state.pending_attempts += 1;
        if state.pending_attempts >= 3 {
            state.bad_versions.push(version.to_string());
            state.pending_version = None;
            state.pending_attempts = 0;
            let _ = save(app_data_dir, &state);
            return StartupDecision::JustLocked { locked_version: version.to_string() };
        }
        let _ = save(app_data_dir, &state);
        return StartupDecision::ProceedOnSecondChance;
    }

    state.pending_version = Some(version.to_string());
    state.pending_attempts = 1;
    let _ = save(app_data_dir, &state);
    StartupDecision::Proceed
}

/// Called after a short delay of staying up without crashing (mirrors the
/// old JS-level ~5s window). Clears the pending-crash tracking and records
/// this version as known-good, keeping only the 2 most recent for the
/// Time Machine.
pub fn confirm_boot_success(app_data_dir: &Path, version: &str) {
    let mut state = load(app_data_dir);
    if state.pending_version.as_deref() == Some(version) {
        state.pending_version = None;
        state.pending_attempts = 0;
    }
    state.good_versions.retain(|v| v != version);
    state.good_versions.insert(0, version.to_string());
    state.good_versions.truncate(2);
    let _ = save(app_data_dir, &state);
}

/// A newer version swapping in clears any previously locked version below
/// it - "Das ersetzt die bisherige Erkennung ... bis eine neuere
/// Version erscheint" - a version lock is only ever a hold against
/// *that exact* version being retried, not a permanent ban that could
/// orphan the install if left stale forever.
pub fn clear_locks_older_than(app_data_dir: &Path, new_version: &semver::Version) {
    let mut state = load(app_data_dir);
    let before = state.bad_versions.len();
    state.bad_versions.retain(|v| match semver::Version::parse(v) {
        Ok(parsed) => parsed >= *new_version,
        Err(_) => false, // an unparsable entry can't be meaningfully kept locked either
    });
    if state.bad_versions.len() != before {
        let _ = save(app_data_dir, &state);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn first_ever_start_of_a_version_just_proceeds() {
        let dir = tempdir().unwrap();
        assert_eq!(on_process_start(dir.path(), "1.2.0"), StartupDecision::Proceed);
    }

    #[test]
    fn one_crash_gets_a_second_chance_two_in_a_row_locks_it() {
        let dir = tempdir().unwrap();
        assert_eq!(on_process_start(dir.path(), "1.2.0"), StartupDecision::Proceed);
        // Simulates a crash: no confirm_boot_success call before the next start.
        assert_eq!(on_process_start(dir.path(), "1.2.0"), StartupDecision::ProceedOnSecondChance);
        assert_eq!(
            on_process_start(dir.path(), "1.2.0"),
            StartupDecision::JustLocked { locked_version: "1.2.0".into() }
        );
    }

    #[test]
    fn a_locked_version_refuses_to_even_attempt_again() {
        let dir = tempdir().unwrap();
        on_process_start(dir.path(), "1.2.0");
        on_process_start(dir.path(), "1.2.0");
        on_process_start(dir.path(), "1.2.0"); // locks it
        assert_eq!(on_process_start(dir.path(), "1.2.0"), StartupDecision::AlreadyLocked);
    }

    #[test]
    fn confirming_success_resets_the_crash_counter() {
        let dir = tempdir().unwrap();
        on_process_start(dir.path(), "1.2.0");
        confirm_boot_success(dir.path(), "1.2.0");
        // A later crash after a confirmed-good run starts the count fresh,
        // not picking up where a long-ago crash left off.
        assert_eq!(on_process_start(dir.path(), "1.2.0"), StartupDecision::Proceed);
    }

    #[test]
    fn good_versions_keeps_only_the_two_most_recent() {
        let dir = tempdir().unwrap();
        for v in ["1.0.0", "1.1.0", "1.2.0"] {
            on_process_start(dir.path(), v);
            confirm_boot_success(dir.path(), v);
        }
        let state = load(dir.path());
        assert_eq!(state.good_versions, vec!["1.2.0".to_string(), "1.1.0".to_string()]);
    }

    #[test]
    fn a_newer_version_clears_older_locks() {
        let dir = tempdir().unwrap();
        on_process_start(dir.path(), "1.2.0");
        on_process_start(dir.path(), "1.2.0");
        on_process_start(dir.path(), "1.2.0"); // locks 1.2.0
        assert!(load(dir.path()).bad_versions.contains(&"1.2.0".to_string()));

        clear_locks_older_than(dir.path(), &semver::Version::parse("1.3.0").unwrap());
        assert!(load(dir.path()).bad_versions.is_empty());
    }

    #[test]
    fn clearing_locks_keeps_a_lock_that_is_still_newer_or_equal() {
        let dir = tempdir().unwrap();
        on_process_start(dir.path(), "2.0.0");
        on_process_start(dir.path(), "2.0.0");
        on_process_start(dir.path(), "2.0.0"); // locks 2.0.0

        clear_locks_older_than(dir.path(), &semver::Version::parse("1.5.0").unwrap());
        assert!(load(dir.path()).bad_versions.contains(&"2.0.0".to_string()));
    }

    #[test]
    fn different_versions_never_share_a_crash_counter() {
        let dir = tempdir().unwrap();
        on_process_start(dir.path(), "1.2.0"); // pending = 1.2.0
        // A different version starting (e.g. a rollback already happened)
        // must not be treated as a retry of 1.2.0's failure.
        assert_eq!(on_process_start(dir.path(), "1.1.1"), StartupDecision::Proceed);
    }
}
