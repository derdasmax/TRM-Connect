//! Exporting/importing TRM-Connect's own sites + a handful of settings as a
//! single password-encrypted file - the "take my setup to another machine"
//! counterpart to Cloud Sync, just over the local filesystem (a USB stick,
//! a shared drive, an email attachment) instead of an SFTP/FTP connection.
//! Shares its envelope format and `MasterPasswordCipher` encryption with
//! `commands::cloud_sync`, which is the same idea over a remote connection.

use crate::state::AppState;
use serde::{Deserialize, Serialize};
use tauri::State;
use trm_core::crypto::{MasterPasswordCipher, SecretCipher};
use trm_core::model::SiteProfile;

#[derive(Serialize, Deserialize)]
struct ConfigEnvelope {
    version: u32,
    salt: String,
    ciphertext: String,
}

#[derive(Serialize, Deserialize)]
struct ConfigPayload {
    sites: Vec<SiteProfile>,
    settings_json: String,
}

#[derive(Serialize)]
pub struct ConfigImportResult {
    pub sites: Vec<SiteProfile>,
    pub settings_json: String,
}

/// Encrypts every saved site (secrets included, decrypted first) plus the
/// caller-supplied settings JSON under `passphrase` and writes it to
/// `destination`.
#[tauri::command]
pub async fn export_config(
    state: State<'_, AppState>,
    destination: String,
    passphrase: String,
    settings_json: String,
) -> Result<(), String> {
    let sites: Vec<SiteProfile> = state
        .site_store
        .list()
        .iter()
        .map(|p| state.site_store.decrypt_secrets(p))
        .collect::<Result<_, _>>()
        .map_err(|e| e.to_string())?;

    let plaintext = serde_json::to_string(&ConfigPayload { sites, settings_json }).map_err(|e| e.to_string())?;

    let salt = MasterPasswordCipher::new_salt().map_err(|e| e.to_string())?;
    let cipher = MasterPasswordCipher::derive(&passphrase, &salt).map_err(|e| e.to_string())?;
    let ciphertext = cipher.encrypt(&plaintext).map_err(|e| e.to_string())?;

    let envelope = serde_json::to_string_pretty(&ConfigEnvelope { version: 1, salt, ciphertext }).map_err(|e| e.to_string())?;
    tokio::fs::write(&destination, envelope).await.map_err(|e| e.to_string())
}

/// Reads and decrypts a file `export_config` wrote. Never touches the local
/// vault itself - the caller (same as Cloud Sync's pull) decides what to do
/// with each returned site and setting.
#[tauri::command]
pub async fn import_config(source: String, passphrase: String) -> Result<ConfigImportResult, String> {
    let envelope_str = tokio::fs::read_to_string(&source).await.map_err(|e| e.to_string())?;
    let envelope: ConfigEnvelope =
        serde_json::from_str(&envelope_str).map_err(|_| "Not a TRM-Connect export file.".to_string())?;
    let cipher = MasterPasswordCipher::derive(&passphrase, &envelope.salt).map_err(|e| e.to_string())?;
    let plaintext = cipher.decrypt(&envelope.ciphertext).map_err(|_| "Wrong passphrase, or the file is corrupt.".to_string())?;
    let payload: ConfigPayload = serde_json::from_str(&plaintext).map_err(|e| e.to_string())?;

    Ok(ConfigImportResult { sites: payload.sites, settings_json: payload.settings_json })
}
