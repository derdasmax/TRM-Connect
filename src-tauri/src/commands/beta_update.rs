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
    pending: tokio::sync::Mutex<HashMap<String, Update>>,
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
    state.pending.lock().await.insert(id, update);
    Ok(Some(info))
}

/// Downloads and installs a beta update previously returned by
/// `check_beta_update`. Progress is reported via `beta-update://progress`
/// events (`{ chunk, total }`), mirroring how the stable channel's JS
/// `downloadAndInstall` callback already reports it.
#[tauri::command]
pub async fn download_and_install_beta_update(
    app: AppHandle,
    state: State<'_, BetaUpdateState>,
    id: String,
) -> Result<(), String> {
    let update = state
        .pending
        .lock()
        .await
        .remove(&id)
        .ok_or_else(|| "this beta update is no longer pending - check again".to_string())?;

    update
        .download_and_install(
            move |chunk_len, content_length| {
                let _ = app.emit(
                    "beta-update://progress",
                    serde_json::json!({ "chunk": chunk_len, "total": content_length }),
                );
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())
}
