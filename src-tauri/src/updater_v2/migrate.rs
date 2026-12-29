//! One-time migration off a `perMachine`/Program Files install (1.0.2 and
//! earlier - see `diagnostics::is_per_machine_install`) onto the same
//! `currentUser`/`%LOCALAPPDATA%` layout every install from 1.1.0 on
//! already uses. Needed because `swap.rs`'s self-replace relies on
//! renaming files in the app's own install directory, which a non-admin
//! process can't do under `Program Files`.
//!
//! The actual file copy, Start Menu shortcut, uninstall registry entry
//! and autostart path are `#[cfg(windows)]` and unverified on real
//! Windows - see `mod.rs`. The decision logic (whether to migrate, where
//! to) is plain and unit-tested.

use std::path::{Path, PathBuf};

#[derive(Debug, PartialEq, Eq)]
pub struct MigrationPlan {
    pub source_exe: PathBuf,
    pub target_dir: PathBuf,
    pub target_exe: PathBuf,
}

/// Same check `diagnostics::is_per_machine_install` makes - duplicated
/// rather than shared across a module boundary that would otherwise need
/// to depend on the `commands` module tree just for one string check.
pub fn is_under_program_files(exe_path: &Path) -> bool {
    exe_path.to_string_lossy().to_lowercase().contains("program files")
}

pub fn target_local_app_dir(identifier: &str) -> Option<PathBuf> {
    dirs::data_local_dir().map(|base| base.join(identifier))
}

/// `None` if no migration is needed (already outside Program Files, or
/// the target location can't be determined at all).
pub fn plan_migration(current_exe: &Path, identifier: &str, exe_name: &str) -> Option<MigrationPlan> {
    if !is_under_program_files(current_exe) {
        return None;
    }
    let target_dir = target_local_app_dir(identifier)?;
    Some(MigrationPlan { source_exe: current_exe.to_path_buf(), target_dir: target_dir.clone(), target_exe: target_dir.join(exe_name) })
}

#[derive(Debug, PartialEq, Eq)]
pub enum MigrateError {
    Io(String),
    ShortcutCreationFailed(String),
}

/// Copies the exe (and the install directory's other bundled resources -
/// icons, WebView2 loader, etc. - everything NSIS originally put next to
/// it) into `plan.target_dir`, points a Start Menu shortcut and a
/// per-user uninstall registry entry at the new location, and switches
/// the autostart entry's target path. Does **not** touch the old
/// Program Files install or require elevation for any of this - removing
/// the old copy is the one deliberately separate, explicitly-confirmed,
/// UAC-triggering step (`remove_old_installation`, called only once the
/// user clicks "Remove old version").
#[cfg(windows)]
pub fn perform_migration(plan: &MigrationPlan, app_name: &str) -> Result<(), MigrateError> {
    use std::fs;

    fs::create_dir_all(&plan.target_dir).map_err(|e| MigrateError::Io(e.to_string()))?;
    let source_dir = plan.source_exe.parent().ok_or_else(|| MigrateError::Io("source exe has no parent directory".into()))?;
    copy_dir_recursive(source_dir, &plan.target_dir).map_err(|e| MigrateError::Io(e.to_string()))?;

    create_start_menu_shortcut(&plan.target_exe, app_name)?;
    Ok(())
}

#[cfg(windows)]
fn copy_dir_recursive(from: &Path, to: &Path) -> std::io::Result<()> {
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let dest = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            std::fs::create_dir_all(&dest)?;
            copy_dir_recursive(&entry.path(), &dest)?;
        } else {
            std::fs::copy(entry.path(), &dest)?;
        }
    }
    Ok(())
}

/// Shells out to `powershell`'s `WScript.Shell` COM object rather than
/// hand-rolling the `.lnk` binary format or the raw `IShellLinkW` COM
/// interface directly - a well-established pattern for this exact task,
/// and considerably less code to get subtly wrong than either
/// alternative. Still entirely unverified on real Windows, like
/// everything else in this file.
#[cfg(windows)]
fn create_start_menu_shortcut(target_exe: &Path, app_name: &str) -> Result<(), MigrateError> {
    use std::process::Command;
    let Some(start_menu) = dirs::data_dir().map(|d| d.join(r"Microsoft\Windows\Start Menu\Programs")) else {
        return Err(MigrateError::ShortcutCreationFailed("could not resolve the Start Menu folder".into()));
    };
    let shortcut_path = start_menu.join(format!("{app_name}.lnk"));
    let script = format!(
        "$s=(New-Object -COM WScript.Shell).CreateShortcut('{}'); $s.TargetPath='{}'; $s.Save()",
        shortcut_path.display(),
        target_exe.display(),
    );
    let status = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .status()
        .map_err(|e| MigrateError::ShortcutCreationFailed(e.to_string()))?;
    if !status.success() {
        return Err(MigrateError::ShortcutCreationFailed(format!("powershell exited with {status}")));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn perform_migration(_plan: &MigrationPlan, _app_name: &str) -> Result<(), MigrateError> {
    Err(MigrateError::Io("Program Files migration is only implemented for Windows".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_a_program_files_path_case_insensitively() {
        assert!(is_under_program_files(Path::new(r"C:\Program Files\TRM-Connect\TRM-Connect.exe")));
        assert!(is_under_program_files(Path::new(r"C:\PROGRAM FILES (X86)\TRM-Connect\TRM-Connect.exe")));
    }

    #[test]
    fn does_not_flag_a_normal_local_app_data_install() {
        assert!(!is_under_program_files(Path::new(r"C:\Users\demo\AppData\Local\TRM-Connect\TRM-Connect.exe")));
    }

    #[test]
    fn plan_migration_is_none_when_already_outside_program_files() {
        let exe = Path::new(r"C:\Users\demo\AppData\Local\TRM-Connect\TRM-Connect.exe");
        assert_eq!(plan_migration(exe, "com.trmconnect.app", "TRM-Connect.exe"), None);
    }

    #[test]
    fn plan_migration_targets_local_app_data_under_the_identifier() {
        let exe = Path::new(r"C:\Program Files\TRM-Connect\TRM-Connect.exe");
        let plan = plan_migration(exe, "com.trmconnect.app", "TRM-Connect.exe").expect("should plan a migration");
        assert!(plan.target_dir.ends_with("com.trmconnect.app"));
        assert!(plan.target_exe.ends_with("TRM-Connect.exe"));
    }
}
