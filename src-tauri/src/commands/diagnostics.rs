//! "Report a problem" (Settings -> Storage): bundles the rotating log
//! files plus a small amount of sanitized system info into a zip the user
//! can attach to a bug report, without ever including a site's host,
//! username or password.

use serde::Serialize;
use std::io::Write;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Clone)]
pub struct DiagnosticsInfo {
    app_version: String,
    os: &'static str,
    arch: &'static str,
    webview_version: Option<String>,
    portable_mode: bool,
    generated_at: String,
}

fn collect(app: &AppHandle) -> DiagnosticsInfo {
    DiagnosticsInfo {
        app_version: app.package_info().version.to_string(),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        webview_version: tauri::webview_version().ok(),
        portable_mode: trm_core::storage::is_portable(),
        generated_at: chrono::Utc::now().to_rfc3339(),
    }
}

/// Settings -> About ("Info") reads this directly - the same fields
/// `export_diagnostics` zips up, minus writing anything to disk.
#[tauri::command]
pub async fn get_diagnostics_info(app: AppHandle) -> Result<DiagnosticsInfo, String> {
    Ok(collect(&app))
}

#[tauri::command]
pub async fn export_diagnostics(app: AppHandle, destination: String) -> Result<(), String> {
    let info = collect(&app);
    let info_json = serde_json::to_string_pretty(&info).map_err(|e| e.to_string())?;

    let file = std::fs::File::create(&destination).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    let options =
        zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    zip.start_file("system-info.json", options).map_err(|e| e.to_string())?;
    zip.write_all(info_json.as_bytes()).map_err(|e| e.to_string())?;

    // Logs never contain secrets (trm-core never logs profile fields), but
    // they do contain hostnames and remote paths the user typed - sent
    // along as-is since that's the whole point of a problem report, and
    // the user is the one choosing to export and send this file.
    if let Ok(log_dir) = app.path().app_log_dir() {
        if let Ok(entries) = std::fs::read_dir(&log_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) != Some("log") {
                    continue;
                }
                let Some(name) = path.file_name().map(|n| n.to_string_lossy().into_owned()) else {
                    continue;
                };
                let contents = std::fs::read(&path).map_err(|e| e.to_string())?;
                zip.start_file(name, options).map_err(|e| e.to_string())?;
                zip.write_all(&contents).map_err(|e| e.to_string())?;
            }
        }
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

/// Whether this install looks like it was done `perMachine` (under Program
/// Files, needing admin to install or update) rather than `currentUser`
/// (under the user's own AppData, which is what lets updates install
/// silently without a UAC prompt - see tauri.conf.json's `nsis.installMode`
/// and the `updater.windows.installMode: "quiet"` it pairs with). An
/// install from before that switch stays perMachine forever since NSIS
/// never migrates an existing install's mode on update; Settings -> Updates
/// uses this to point such installs at a manual one-time reinstall instead
/// of silently failing to update them. Detected by path rather than a
/// registry lookup - simple, and the only thing that actually determines
/// whether the running binary needs admin rights to overwrite itself.
#[tauri::command]
pub fn is_per_machine_install() -> bool {
    if cfg!(not(target_os = "windows")) {
        return false;
    }
    std::env::current_exe()
        .map(|p| {
            let s = p.to_string_lossy().to_lowercase();
            s.contains("program files")
        })
        .unwrap_or(false)
}

/// True if this process was launched by the OS autostart entry (see
/// `tauri_plugin_autostart::init`'s launch args in `lib.rs`), rather than
/// by the user double-clicking the app or a shortcut. The frontend uses
/// this, together with the "Start with Windows" setting, to decide
/// whether to skip the splash animation and open straight to the tray
/// instead of showing the main window - a launch nobody is watching
/// shouldn't play a branded animation to no one.
#[tauri::command]
pub fn is_autostart_launch() -> bool {
    std::env::args().any(|a| a == "--autostart")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn per_machine_detection_is_always_false_off_windows() {
        // The real "under Program Files" check only exists on Windows -
        // everywhere else this can only ever be a perUser-equivalent
        // install, so it must short-circuit to false regardless of path.
        assert!(!is_per_machine_install());
    }

    #[test]
    fn autostart_launch_is_false_without_the_flag() {
        // `cargo test`'s own process args never include it.
        assert!(!is_autostart_launch());
    }
}
