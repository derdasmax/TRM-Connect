//! The "Beta" update channel (Settings -> Updates): checks a separate,
//! fixed-tag `latest-beta.json` feed instead of the stable `latest.json`
//! GitHub always resolves `/releases/latest/...` to - which only ever
//! means the newest *non-prerelease*, so a pre-release channel needs its
//! own always-current URL. The release workflow keeps a floating
//! `latest-beta` release's asset up to date on every pre-release build.
//!
//! The JS `@tauri-apps/plugin-updater` API has no way to override its
//! configured endpoint per call, so the beta channel goes through this
//! dedicated pair of commands instead, built on the same Rust plugin via
//! `UpdaterExt::updater_builder().endpoints(...)` - the stable channel
//! keeps using the plugin's default JS `check()` untouched.

use serde::Serialize;
use std::collections::HashMap;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const BETA_ENDPOINT: &str = "https://github.com/derdasmax/TRM-Connect/releases/download/latest-beta/latest-beta.json";

pub struct BetaUpdateState {
    /// Each pending update, plus its downloaded installer bytes once
    /// `download_beta_update` has fetched and signature-verified them -
    /// kept separately from the stable channel's `Update.download()` /
    /// `.install()` split only because the beta path has no JS-side
    /// `Update` resource to call those on directly (see module docs).
    pending: tokio::sync::Mutex<HashMap<String, (Update, Option<Vec<u8>>)>>,
}

impl BetaUpdateState {
    pub fn new() -> Self {
        Self { pending: tokio::sync::Mutex::new(HashMap::new()) }
    }
}

#[derive(Serialize)]
pub struct ChannelUpdateInfo {
    pub id: String,
    pub version: String,
    pub body: Option<String>,
    pub date: Option<String>,
}

#[tauri::command]
pub async fn check_beta_update(
    app: AppHandle,
    state: State<'_, BetaUpdateState>,
) -> Result<Option<ChannelUpdateInfo>, String> {
    let endpoint: tauri::Url = BETA_ENDPOINT.parse().map_err(|e| format!("{e}"))?;
    let updater = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Ok(None);
    };

    let id = uuid::Uuid::new_v4().to_string();
    let info = ChannelUpdateInfo {
        id: id.clone(),
        version: update.version.clone(),
        body: update.body.clone(),
        date: update.date.map(|d| d.to_string()),
    };
    state.pending.lock().await.insert(id, (update, None));
    Ok(Some(info))
}

/// Downloads and signature-verifies a pending beta update's installer into
/// memory without installing it, so the app can fetch it silently in the
/// background and only install later (per the configured install-timing
/// setting). Progress is reported via `beta-update://progress` events
/// (`{ chunk, total }`), mirroring the stable channel's JS `download`
/// callback.
#[tauri::command]
pub async fn download_beta_update(
    app: AppHandle,
    state: State<'_, BetaUpdateState>,
    id: String,
) -> Result<(), String> {
    let update = {
        let pending = state.pending.lock().await;
        let (update, _) = pending
            .get(&id)
            .ok_or_else(|| "this beta update is no longer pending - check again".to_string())?;
        update.clone()
    };

    let bytes = update
        .download(
            move |chunk_len, content_length| {
                let _ = app.emit(
                    "beta-update://progress",
                    serde_json::json!({ "chunk": chunk_len, "total": content_length }),
                );
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;

    if let Some(entry) = state.pending.lock().await.get_mut(&id) {
        entry.1 = Some(bytes);
    }
    Ok(())
}

/// Installs a beta update previously fetched by `download_beta_update`.
/// `restart_after_install` mirrors the JS updater's `InstallOptions` -
/// `false` lets the caller show its own "restart now" prompt instead of
/// the installer silently relaunching the app immediately.
#[tauri::command]
pub async fn install_beta_update(
    state: State<'_, BetaUpdateState>,
    id: String,
    restart_after_install: bool,
) -> Result<(), String> {
    let (update, bytes) = state
        .pending
        .lock()
        .await
        .remove(&id)
        .ok_or_else(|| "this beta update is no longer pending - check again".to_string())?;
    let bytes = bytes.ok_or_else(|| "call download_beta_update before installing".to_string())?;

    update
        .restart_after_install(restart_after_install)
        .install(&bytes)
        .map_err(|e| e.to_string())
}
