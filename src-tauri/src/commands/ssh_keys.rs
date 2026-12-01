//! Thin Tauri command wrappers around `trm_core::ssh_keys` - all the real
//! logic (generation, import, metadata parsing) lives there so it can be
//! unit-tested without a Tauri runtime.

use std::path::PathBuf;
use trm_core::ssh_keys::{self, SshKeyInfo};

#[tauri::command]
pub fn list_ssh_keys() -> Result<Vec<SshKeyInfo>, String> {
    ssh_keys::list_keys().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn generate_ssh_key(name: String, passphrase: Option<String>, comment: String) -> Result<SshKeyInfo, String> {
    ssh_keys::generate_key(&name, passphrase.as_deref(), &comment).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn import_ssh_key(name: String, source_path: String) -> Result<SshKeyInfo, String> {
    ssh_keys::import_key(&name, &PathBuf::from(source_path)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn rename_ssh_key(old_name: String, new_name: String) -> Result<SshKeyInfo, String> {
    ssh_keys::rename_key(&old_name, &new_name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_ssh_key(name: String) -> Result<(), String> {
    ssh_keys::delete_key(&name).map_err(|e| e.to_string())
}
