use crate::state::AppState;
use tauri::State;
use trm_core::model::SiteProfile;

#[tauri::command]
pub async fn list_sites(state: State<'_, AppState>) -> Result<Vec<SiteProfile>, String> {
    Ok(state.site_store.list())
}

#[tauri::command]
pub async fn save_site(state: State<'_, AppState>, profile: SiteProfile) -> Result<SiteProfile, String> {
    state.site_store.upsert(profile).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_site(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.site_store.delete(&id).map_err(|e| e.to_string())
}

/// Returns, then clears, the names of sites whose saved password/passphrase
/// was found undecryptable (and cleared) at this startup - so the frontend
/// can show a one-time "please re-enter" notice without it reappearing on
/// every poll or app restart within the same run.
#[tauri::command]
pub async fn take_healed_sites(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let mut healed = state.healed_sites.lock().unwrap();
    Ok(std::mem::take(&mut *healed))
}
