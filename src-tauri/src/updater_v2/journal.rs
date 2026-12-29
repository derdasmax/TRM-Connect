//! Write-ahead journal for `swap.rs`'s file-swap: written *before* either
//! destructive step (moving the running exe aside, putting the new one in
//! its place) so a crash or power loss mid-swap is repairable at the next
//! startup instead of leaving an install half-upgraded or missing its exe
//! entirely. This module is pure state-machine + filesystem logic, with no
//! Windows-specific syscalls, so it's fully exercised by the unit tests
//! below on every platform CI runs on - only `swap.rs`'s *use* of it
//! (actually replacing a running executable) is Windows-only and
//! unverified here, see `mod.rs`.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum JournalState {
    /// Written before anything is touched: the new exe has been downloaded,
    /// verified, and sits at `staged_path`, ready to swap in.
    Prepared,
    /// Written after the running exe has been moved to `backup_path` but
    /// before the new one has been moved into `original_path` - the
    /// shortest-lived, highest-risk state: right now, there is no file at
    /// `original_path` at all.
    Swapping,
    /// Written after the new exe is in place at `original_path` - the
    /// upgrade itself succeeded. What's left is moving `backup_path` into
    /// the kept-versions history (or deleting it) and clearing the journal;
    /// if that's all that's left to do, nothing the user cares about failed.
    Swapped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Journal {
    pub state: JournalState,
    pub from_version: String,
    pub to_version: String,
    pub original_path: PathBuf,
    pub staged_path: PathBuf,
    pub backup_path: PathBuf,
}

#[derive(Debug, PartialEq, Eq)]
pub enum RepairAction {
    /// Nothing was touched yet (crashed in or before `Prepared`) - just
    /// clear the journal, there's nothing to undo.
    NoneNeeded,
    /// Crashed in `Swapping` (no file at `original_path`!) or `Swapped`
    /// but running as the *old* version somehow - put `backup_path` back
    /// at `original_path` immediately so the app has an exe to run at all.
    RestoreBackup,
    /// Crashed in `Swapped` and this run genuinely is `to_version` - the
    /// swap worked; finish the cleanup (move/delete `backup_path`) and
    /// clear the journal.
    FinishCleanup,
}

fn journal_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("update").join("journal.json")
}

/// Writes the journal to disk, replacing any previous one. `fsync`-like
/// durability (`File::sync_all`) matters here specifically - this file is
/// the only thing that survives a power-loss-mid-swap, so a write that's
/// still sitting in the OS page cache when the power goes is as good as
/// no journal at all.
pub fn write(app_data_dir: &Path, journal: &Journal) -> std::io::Result<()> {
    let path = journal_path(app_data_dir);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let bytes = serde_json::to_vec_pretty(journal).map_err(std::io::Error::other)?;
    let file = fs::File::create(&path)?;
    use std::io::Write;
    { &file }.write_all(&bytes)?;
    file.sync_all()?;
    Ok(())
}

pub fn read(app_data_dir: &Path) -> Option<Journal> {
    let bytes = fs::read(journal_path(app_data_dir)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn clear(app_data_dir: &Path) -> std::io::Result<()> {
    let path = journal_path(app_data_dir);
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}

/// Decides what `swap.rs` needs to do at startup, given a leftover journal
/// (if any) and the version this process actually is. Pure decision logic -
/// `swap.rs` is what actually performs the chosen `RepairAction`.
pub fn decide_repair(journal: &Journal, running_version: &str) -> RepairAction {
    match journal.state {
        JournalState::Prepared => RepairAction::NoneNeeded,
        JournalState::Swapping => RepairAction::RestoreBackup,
        JournalState::Swapped => {
            if running_version == journal.to_version {
                RepairAction::FinishCleanup
            } else {
                RepairAction::RestoreBackup
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn sample_journal(state: JournalState) -> Journal {
        Journal {
            state,
            from_version: "1.1.1".into(),
            to_version: "1.2.0".into(),
            original_path: PathBuf::from("C:/app/TRM-Connect.exe"),
            staged_path: PathBuf::from("C:/app/update/staged.exe"),
            backup_path: PathBuf::from("C:/app/versions/1.1.1.exe"),
        }
    }

    #[test]
    fn write_then_read_round_trips_exactly() {
        let dir = tempdir().unwrap();
        let journal = sample_journal(JournalState::Swapped);
        write(dir.path(), &journal).unwrap();
        let read_back = read(dir.path()).unwrap();
        assert_eq!(read_back.state, JournalState::Swapped);
        assert_eq!(read_back.to_version, "1.2.0");
        assert_eq!(read_back.original_path, journal.original_path);
    }

    #[test]
    fn read_returns_none_when_no_journal_exists() {
        let dir = tempdir().unwrap();
        assert!(read(dir.path()).is_none());
    }

    #[test]
    fn clear_is_idempotent() {
        let dir = tempdir().unwrap();
        let journal = sample_journal(JournalState::Prepared);
        write(dir.path(), &journal).unwrap();
        clear(dir.path()).unwrap();
        assert!(read(dir.path()).is_none());
        // Clearing again (nothing left to clear) must not error.
        clear(dir.path()).unwrap();
    }

    #[test]
    fn prepared_needs_no_repair() {
        let journal = sample_journal(JournalState::Prepared);
        assert_eq!(decide_repair(&journal, "1.1.1"), RepairAction::NoneNeeded);
    }

    #[test]
    fn swapping_always_restores_the_backup() {
        // There is no file at `original_path` at all in this state - the
        // only safe move is putting the old exe back immediately,
        // regardless of which version claims to be asking.
        let journal = sample_journal(JournalState::Swapping);
        assert_eq!(decide_repair(&journal, "1.1.1"), RepairAction::RestoreBackup);
        assert_eq!(decide_repair(&journal, "1.2.0"), RepairAction::RestoreBackup);
    }

    #[test]
    fn swapped_and_running_the_new_version_just_finishes_cleanup() {
        let journal = sample_journal(JournalState::Swapped);
        assert_eq!(decide_repair(&journal, "1.2.0"), RepairAction::FinishCleanup);
    }

    #[test]
    fn swapped_but_running_an_unexpected_version_restores_the_backup() {
        // The swap claims to have finished, but whatever is actually
        // running isn't `to_version` - something is inconsistent (the new
        // exe never actually got placed, got reverted externally, or this
        // is a stale journal from an unrelated attempt). The safe move is
        // the old, known-good exe, not trusting the journal's claim.
        let journal = sample_journal(JournalState::Swapped);
        assert_eq!(decide_repair(&journal, "1.1.1"), RepairAction::RestoreBackup);
        assert_eq!(decide_repair(&journal, "0.9.0"), RepairAction::RestoreBackup);
    }
}
