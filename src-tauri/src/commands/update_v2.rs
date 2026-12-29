//! Tauri command surface for the "seamless switch" update system
//! (`updater_v2`). Unlike `beta_update.rs`'s channel, this never goes
//! through `tauri-plugin-updater` at all - checking, downloading and
//! applying an update-v2.json release is entirely this module + the pure
//! logic in `updater_v2::{manifest, swap, journal, guardian, handover}`.
//!
//! See `updater_v2::mod`'s top-level note: the actual file swap and
//! named-pipe handover this module drives are `#[cfg(windows)]` and have
//! never run on a real Windows machine.

use crate::updater_v2::{guardian, handover, journal, manifest, migrate, swap};
use serde::Serialize;
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter};

const APP_IDENTIFIER: &str = "com.trmconnect.app";
const STABLE_MANIFEST_URL: &str = "https://github.com/derdasmax/TRM-Connect/releases/latest/download/update-v2.json";
const BETA_MANIFEST_URL: &str = "https://github.com/derdasmax/TRM-Connect/releases/download/latest-beta/update-v2-beta.json";

/// Reads `plugins.updater.pubkey` straight out of the bundled
/// `tauri.conf.json` instead of duplicating the literal here, so this
/// module can never drift out of sync with the config the stable channel
/// already trusts.
fn embedded_pubkey() -> &'static str {
    static PUBKEY: OnceLock<String> = OnceLock::new();
    PUBKEY.get_or_init(|| {
        let raw: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).expect("tauri.conf.json must be valid JSON");
        raw["plugins"]["updater"]["pubkey"]
            .as_str()
            .expect("tauri.conf.json must have plugins.updater.pubkey")
            .to_string()
    })
}

#[derive(Debug, Serialize, Clone)]
pub struct UpdateV2Info {
    pub version: String,
    pub notes_en: String,
    pub notes_de: String,
    pub pub_date: String,
    pub size: u64,
}

fn manifest_url(beta_channel: bool) -> &'static str {
    if beta_channel {
        BETA_MANIFEST_URL
    } else {
        STABLE_MANIFEST_URL
    }
}

async fn fetch_text(client: &reqwest::Client, url: &str) -> Result<String, String> {
    client.get(url).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?.text().await.map_err(|e| e.to_string())
}

/// Fetches and verifies `update-v2.json` (+ its detached `.sig`), and
/// returns it only if it's actually newer than the running version - the
/// manifest itself is never handed to the frontend unparsed/unverified.
#[tauri::command]
pub async fn check_for_update_v2(beta_channel: bool) -> Result<Option<UpdateV2Info>, String> {
    let client = reqwest::Client::new();
    let base = manifest_url(beta_channel);
    let manifest_bytes = fetch_text(&client, base).await?;
    let sig = fetch_text(&client, &format!("{base}.sig")).await?;

    let parsed = manifest::verify_and_parse(manifest_bytes.as_bytes(), &sig, embedded_pubkey()).map_err(|e| format!("{e:?}"))?;
    if !manifest::is_newer(&parsed, env!("CARGO_PKG_VERSION")) {
        return Ok(None);
    }
    let package = manifest::select_package(&parsed).map_err(|e| format!("{e:?}"))?;
    Ok(Some(UpdateV2Info {
        version: parsed.version.clone(),
        notes_en: parsed.notes_en.clone(),
        notes_de: parsed.notes_de.clone(),
        pub_date: parsed.pub_date.clone(),
        size: package.size,
    }))
}

/// Downloads the verified package, hashes it, and puts the running exe's
/// own self-replace journal/swap in motion - but does **not** relaunch
/// into it. `begin_handover` (below) is the separate, explicit step that
/// actually launches the new process; callers always call both in
/// sequence, kept apart only so the UI can show "downloading" and
/// "switching" as distinct, individually-cancellable steps.
#[tauri::command]
pub async fn download_and_stage_update_v2(app: AppHandle, beta_channel: bool) -> Result<String, String> {
    let client = reqwest::Client::new();
    let base = manifest_url(beta_channel);
    let manifest_bytes = fetch_text(&client, base).await?;
    let sig = fetch_text(&client, &format!("{base}.sig")).await?;
    let parsed = manifest::verify_and_parse(manifest_bytes.as_bytes(), &sig, embedded_pubkey()).map_err(|e| format!("{e:?}"))?;
    let package = manifest::select_package(&parsed).map_err(|e| format!("{e:?}"))?.clone();

    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let install_dir = current_exe.parent().ok_or("exe has no parent directory")?;
    let staged_dir = install_dir.join("update");
    std::fs::create_dir_all(&staged_dir).map_err(|e| e.to_string())?;
    let staged_path = staged_dir.join("staged.exe");

    use futures::StreamExt;
    use sha2::{Digest, Sha256};
    let response = client.get(&package.url).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut file = tokio::fs::File::create(&staged_path).await.map_err(|e| e.to_string())?;
    let mut downloaded: u64 = 0;
    let mut stream = response.bytes_stream();
    use tokio::io::AsyncWriteExt;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        hasher.update(&chunk);
        file.write_all(&chunk).await.map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;
        let _ = app.emit("update-v2://download-progress", serde_json::json!({ "downloaded": downloaded, "total": package.size }));
    }
    file.flush().await.map_err(|e| e.to_string())?;

    let digest = format!("{:x}", hasher.finalize());
    if digest != package.sha256 {
        let _ = tokio::fs::remove_file(&staged_path).await;
        return Err("downloaded package's hash does not match the manifest - discarded".into());
    }

    Ok(parsed.version)
}

/// Performs the actual in-place swap (journaled, see `swap.rs`) and
/// relaunches into the new exe over a named-pipe handover, waiting for it
/// to report `Ready` before this process hides its own window and exits.
/// `state_payload_json` is the frontend's own snapshot (window geometry,
/// tabs, selection, queued transfers, blocked-tab list) - this command
/// never inspects or needs to understand its contents beyond forwarding
/// them, which is also why it can never leak a credential: the frontend
/// never puts one in there (see `handover::HandoverPayload`'s doc comment).
#[cfg(not(windows))]
#[tauri::command]
pub async fn apply_update_v2(_app: AppHandle, _to_version: String, _state_payload_json: String) -> Result<(), String> {
    Err("the seamless switch is only implemented for Windows".into())
}

#[cfg(windows)]
#[tauri::command]
pub async fn apply_update_v2(app: AppHandle, to_version: String, state_payload_json: String) -> Result<(), String> {
    let from_version = env!("CARGO_PKG_VERSION");
    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let install_dir = current_exe.parent().ok_or("exe has no parent directory")?;
    let app_name = current_exe.file_name().and_then(|n| n.to_str()).ok_or("exe has no file name")?;
    let Some(app_data_dir) = guardian::default_app_data_dir(APP_IDENTIFIER) else {
        return Err("could not resolve the app data directory".into());
    };

    let paths = swap::compute_paths(install_dir, app_name, from_version);
    swap::perform_swap(&app_data_dir, &paths, from_version, &to_version).map_err(|e| format!("{e:?}"))?;

    let token = handover::generate_token();
    let pipe_name = handover::pipe_name(&token);
    let mut new_payload: handover::HandoverPayload = serde_json::from_str(&state_payload_json).map_err(|e| e.to_string())?;
    new_payload.from_version = from_version.to_string();

    let child = std::process::Command::new(&paths.original_path).arg(format!("--handover-token={token}")).spawn().map_err(|e| e.to_string())?;

    let send_result = handover::transport::send_handover(&pipe_name, &handover::HandoverMessage::State(new_payload)).await;
    match send_result {
        Ok(handover::HandoverMessage::Ready) => {
            let _ = journal::clear(&app_data_dir);
            app.exit(0);
            Ok(())
        }
        Ok(handover::HandoverMessage::Failed { reason }) => {
            let _ = child.id(); // the new process already reported why it can't continue; nothing further to clean up on it
            Err(format!("new version failed to start: {reason}"))
        }
        Ok(handover::HandoverMessage::State(_)) => Err("unexpected message from new process".into()),
        Err(e) => Err(format!("handover did not complete: {e}")),
    }
}

/// `None` unless this process was launched as the *new* side of a
/// handover (`--handover-token=<token>` - see `apply_update_v2`).
#[tauri::command]
pub fn handover_launch_token() -> Option<String> {
    std::env::args().find_map(|a| a.strip_prefix("--handover-token=").map(str::to_string))
}

/// The new process's side: connects to the old process's pipe named by
/// `token`, reads the handed-off state, and returns it to the frontend as
/// JSON - the frontend applies it (restoring tabs/window/selection) and
/// then calls `report_handover_ready`.
#[cfg(windows)]
#[tauri::command]
pub async fn receive_handover_state(token: String) -> Result<String, String> {
    let pipe_name = handover::pipe_name(&token);
    match handover::transport::receive_handover(&pipe_name).await.map_err(|e| e.to_string())? {
        handover::HandoverMessage::State(payload) => serde_json::to_string(&payload).map_err(|e| e.to_string()),
        other => Err(format!("expected a State message, got {other:?}")),
    }
}

#[cfg(not(windows))]
#[tauri::command]
pub async fn receive_handover_state(_token: String) -> Result<String, String> {
    Err("the seamless switch is only implemented for Windows".into())
}

#[cfg(windows)]
#[tauri::command]
pub async fn report_handover_ready(token: String) -> Result<(), String> {
    let pipe_name = handover::pipe_name(&token);
    handover::transport::report_ready(&pipe_name).await.map_err(|e| e.to_string())
}

#[cfg(not(windows))]
#[tauri::command]
pub async fn report_handover_ready(_token: String) -> Result<(), String> {
    Err("the seamless switch is only implemented for Windows".into())
}

/// The "Zeitmaschine": the up-to-2 most recently *confirmed-good* past
/// versions (see `guardian::confirm_boot_success`) - each one still has
/// its own exe sitting in `versions/<version>.exe`, left there by the
/// `perform_swap` that upgraded away from it, so switching back to one is
/// the same "swap a backup exe into place and relaunch" mechanism as the
/// crash-loop guardian's own automatic rollback, just user-initiated.
#[tauri::command]
pub fn list_time_machine_versions() -> Vec<String> {
    let Some(app_data_dir) = guardian::default_app_data_dir(APP_IDENTIFIER) else {
        return Vec::new();
    };
    let state = guardian::load(&app_data_dir);
    state.good_versions.into_iter().filter(|v| v != env!("CARGO_PKG_VERSION")).collect()
}

#[cfg(windows)]
#[tauri::command]
pub fn switch_to_previous_version(app: AppHandle, version: String) -> Result<(), String> {
    let current_version = env!("CARGO_PKG_VERSION");
    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let install_dir = current_exe.parent().ok_or("exe has no parent directory")?;
    let app_name = current_exe.file_name().and_then(|n| n.to_str()).ok_or("exe has no file name")?;
    swap::rollback_to_last_good(install_dir, app_name, current_version, &version).map_err(|e| format!("{e:?}"))?;
    app.exit(0);
    Ok(())
}

#[cfg(not(windows))]
#[tauri::command]
pub fn switch_to_previous_version(_app: AppHandle, _version: String) -> Result<(), String> {
    Err("the seamless switch is only implemented for Windows".into())
}

/// `true` if this install is still sitting under Program Files (a 1.0.2-
/// or-earlier `perMachine` install, see `diagnostics::is_per_machine_install`)
/// and therefore can't use the self-swap mechanism at all - it would need
/// admin elevation for every single update, defeating the point. The
/// Settings > Updates page offers the one-time move this unlocks.
#[tauri::command]
pub fn needs_program_files_migration() -> bool {
    let Ok(current_exe) = std::env::current_exe() else { return false };
    migrate::is_under_program_files(&current_exe)
}

#[cfg(windows)]
#[tauri::command]
pub fn migrate_off_program_files(app: AppHandle) -> Result<(), String> {
    let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_name = current_exe.file_name().and_then(|n| n.to_str()).ok_or("exe has no file name")?;
    let plan = migrate::plan_migration(&current_exe, APP_IDENTIFIER, exe_name).ok_or("this install is not under Program Files")?;
    migrate::perform_migration(&plan, "TRM-Connect").map_err(|e| format!("{e:?}"))?;
    std::process::Command::new(&plan.target_exe).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[cfg(not(windows))]
#[tauri::command]
pub fn migrate_off_program_files(_app: AppHandle) -> Result<(), String> {
    Err("the seamless switch is only implemented for Windows".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_pubkey_matches_the_updater_plugins_own_config() {
        // Guards against the two ever drifting - update-v2.json must be
        // trusted with exactly the same key the stable channel already is.
        assert!(embedded_pubkey().starts_with("dW50cnVzdGVk"));
    }

    #[test]
    fn manifest_url_picks_the_right_channel() {
        assert_ne!(manifest_url(true), manifest_url(false));
        assert!(manifest_url(true).contains("beta"));
    }
}
