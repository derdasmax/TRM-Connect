//! The actual "no installer" trick: Windows allows renaming (not deleting)
//! a file that a running process still has open, and the running process
//! keeps working fine on the renamed file - this is the same mechanism
//! Chrome and several other self-updating Windows apps rely on. So the
//! whole swap is just two renames within the same folder/volume, with
//! `journal.rs` bracketing them so a crash or power loss mid-swap is
//! repairable at the next startup (see `journal::decide_repair`).
//!
//! The rename calls themselves (`perform_swap`, `repair_at_startup`) are
//! `#[cfg(windows)]` and have never run on real Windows - see `mod.rs`'s
//! top-level warning. Everything else here (path layout, free-space check,
//! the non-Windows stub) is plain, portable logic and is unit-tested.

use super::journal::{self, Journal, JournalState, RepairAction};
use std::path::{Path, PathBuf};

#[derive(Debug, PartialEq, Eq)]
pub enum SwapError {
    InsufficientDiskSpace { needed: u64, available: u64 },
    Io(String),
    /// A step failed partway through and the automatic rollback (moving
    /// `backup_path` back to `original_path`) itself also failed - the
    /// worst case this module can reach. Surfaced as loudly as possible;
    /// never silently left for the next launch to maybe notice.
    RollbackFailed(String),
}

/// Where the swap's working files live, all derived from the app's own
/// install directory - nothing here is taken from the manifest (see
/// `manifest.rs`'s doc comment on never trusting a path from the network).
pub struct SwapPaths {
    /// The app's current executable - what Explorer/the taskbar/Start menu
    /// shortcuts point at, and must keep pointing at.
    pub original_path: PathBuf,
    /// The newly downloaded, hash-and-signature-verified exe, sitting
    /// ready to swap in.
    pub staged_path: PathBuf,
    /// Where the *current* exe moves to during the swap - lives under
    /// `versions/<old-version>.exe` so the Time Machine (`guardian.rs`)
    /// can offer it, rather than being deleted outright.
    pub backup_path: PathBuf,
}

pub fn compute_paths(install_dir: &Path, app_name: &str, from_version: &str) -> SwapPaths {
    SwapPaths {
        original_path: install_dir.join(app_name),
        staged_path: install_dir.join("update").join("staged.exe"),
        backup_path: install_dir.join("versions").join(format!("{from_version}.exe")),
    }
}

/// `true` if at least `needed_bytes` plus a fixed safety margin (covering
/// the journal file itself and filesystem overhead - deliberately not
/// cutting it exactly to the byte) are free on the volume holding `dir`.
pub fn has_enough_disk_space(available_bytes: u64, needed_bytes: u64) -> bool {
    const SAFETY_MARGIN_BYTES: u64 = 8 * 1024 * 1024;
    available_bytes >= needed_bytes.saturating_add(SAFETY_MARGIN_BYTES)
}

#[cfg(windows)]
pub fn perform_swap(
    app_data_dir: &Path,
    paths: &SwapPaths,
    from_version: &str,
    to_version: &str,
) -> Result<(), SwapError> {
    use std::fs;

    if let Some(parent) = paths.backup_path.parent() {
        fs::create_dir_all(parent).map_err(|e| SwapError::Io(e.to_string()))?;
    }

    let journal = Journal {
        state: JournalState::Prepared,
        from_version: from_version.to_string(),
        to_version: to_version.to_string(),
        original_path: paths.original_path.clone(),
        staged_path: paths.staged_path.clone(),
        backup_path: paths.backup_path.clone(),
    };
    journal::write(app_data_dir, &journal).map_err(|e| SwapError::Io(e.to_string()))?;

    // Step 1: move the running exe aside. The process running it keeps
    // working fine - Windows doesn't invalidate an open handle just
    // because the file's directory entry moved.
    fs::rename(&paths.original_path, &paths.backup_path).map_err(|e| SwapError::Io(e.to_string()))?;
    journal::write(app_data_dir, &Journal { state: JournalState::Swapping, ..journal.clone() })
        .map_err(|e| SwapError::Io(e.to_string()))?;

    // Step 2: put the new exe in the now-empty original spot. If this
    // fails, the app currently has NO file at `original_path` - roll back
    // immediately rather than leaving that for the next launch to find.
    if let Err(e) = fs::rename(&paths.staged_path, &paths.original_path) {
        return match fs::rename(&paths.backup_path, &paths.original_path) {
            Ok(()) => {
                let _ = journal::clear(app_data_dir);
                Err(SwapError::Io(e.to_string()))
            }
            Err(rollback_err) => Err(SwapError::RollbackFailed(rollback_err.to_string())),
        };
    }

    journal::write(app_data_dir, &Journal { state: JournalState::Swapped, ..journal }).map_err(|e| SwapError::Io(e.to_string()))?;
    Ok(())
}

#[cfg(not(windows))]
pub fn perform_swap(
    _app_data_dir: &Path,
    _paths: &SwapPaths,
    _from_version: &str,
    _to_version: &str,
) -> Result<(), SwapError> {
    // Renaming a file a process currently has open/mapped for execution
    // works the way this module relies on specifically on Windows - on
    // Linux/macOS it's unspecified/unsafe for a running binary, and this
    // whole mechanism only ever ships for the Windows build anyway (see
    // tauri.conf.json's `bundle.targets`). Never silently no-op in a
    // release build; this exists so the module tree compiles and its
    // portable logic is testable on every platform CI runs on.
    Err(SwapError::Io("self-swap is only implemented for Windows".into()))
}

/// Runs once at startup, before anything else touches `original_path` -
/// repairs a swap that was interrupted by a crash or power loss, per
/// `journal::decide_repair`. A clean startup (no journal file) is a no-op.
#[cfg(windows)]
pub fn repair_at_startup(app_data_dir: &Path, running_version: &str) -> Result<(), SwapError> {
    let Some(journal) = journal::read(app_data_dir) else {
        return Ok(());
    };
    match journal::decide_repair(&journal, running_version) {
        RepairAction::NoneNeeded => journal::clear(app_data_dir).map_err(|e| SwapError::Io(e.to_string())),
        RepairAction::FinishCleanup => journal::clear(app_data_dir).map_err(|e| SwapError::Io(e.to_string())),
        RepairAction::RestoreBackup => {
            std::fs::rename(&journal.backup_path, &journal.original_path).map_err(|e| SwapError::RollbackFailed(e.to_string()))?;
            journal::clear(app_data_dir).map_err(|e| SwapError::Io(e.to_string()))
        }
    }
}

#[cfg(not(windows))]
pub fn repair_at_startup(_app_data_dir: &Path, _running_version: &str) -> Result<(), SwapError> {
    Ok(())
}

/// The "Schutzengel" rollback path: `guardian::on_process_start` just
/// locked (or found already locked) `bad_version`, so this process must
/// never show its own UI - instead, swap `good_version`'s own backup exe
/// (from `versions/<good_version>.exe`, left there by that version's own
/// earlier `perform_swap`) back into `original_path`, and relaunch it.
/// This process then exits without ever constructing `tauri::Builder`.
#[cfg(windows)]
pub fn rollback_to_last_good(install_dir: &Path, app_name: &str, bad_version: &str, good_version: &str) -> Result<(), SwapError> {
    use std::fs;

    let original_path = install_dir.join(app_name);
    let bad_aside = install_dir.join("versions").join(format!("{bad_version}.bad.exe"));
    let good_backup = install_dir.join("versions").join(format!("{good_version}.exe"));

    if let Some(parent) = bad_aside.parent() {
        fs::create_dir_all(parent).map_err(|e| SwapError::Io(e.to_string()))?;
    }
    // Keep the bad exe around (renamed, not deleted) - rare but
    // reproducible crash-on-launch bugs are easier to diagnose with the
    // exact binary that failed still on disk.
    fs::rename(&original_path, &bad_aside).map_err(|e| SwapError::Io(e.to_string()))?;
    if let Err(e) = fs::copy(&good_backup, &original_path) {
        // Put the bad exe back rather than leaving the install with
        // nothing runnable at all - this is already the fallback path,
        // there's no third tier below it.
        let _ = fs::rename(&bad_aside, &original_path);
        return Err(SwapError::Io(e.to_string()));
    }

    std::process::Command::new(&original_path).spawn().map_err(|e| SwapError::Io(e.to_string()))?;
    Ok(())
}

#[cfg(not(windows))]
pub fn rollback_to_last_good(_install_dir: &Path, _app_name: &str, _bad_version: &str, _good_version: &str) -> Result<(), SwapError> {
    Err(SwapError::Io("rollback is only implemented for Windows".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_paths_keeps_the_original_exe_name_and_location() {
        let paths = compute_paths(Path::new("C:/Users/demo/AppData/Local/TRM-Connect"), "TRM-Connect.exe", "1.1.1");
        assert_eq!(
            paths.original_path,
            PathBuf::from("C:/Users/demo/AppData/Local/TRM-Connect/TRM-Connect.exe")
        );
        assert!(paths.backup_path.to_string_lossy().contains("1.1.1"));
        assert!(paths.backup_path.to_string_lossy().contains("versions"));
    }

    #[test]
    fn disk_space_check_requires_the_safety_margin_on_top_of_the_package_size() {
        let needed = 50 * 1024 * 1024;
        assert!(!has_enough_disk_space(needed, needed)); // exactly enough for the file, no margin
        assert!(has_enough_disk_space(needed + 16 * 1024 * 1024, needed));
    }

    #[test]
    fn non_windows_swap_fails_loudly_instead_of_pretending_to_succeed() {
        let paths = compute_paths(Path::new("/tmp/app"), "TRM-Connect", "1.1.1");
        let result = perform_swap(Path::new("/tmp/data"), &paths, "1.1.1", "1.2.0");
        assert!(result.is_err());
    }
}
