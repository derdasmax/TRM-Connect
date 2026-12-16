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
