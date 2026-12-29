use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{mpsc::UnboundedSender, Mutex as AsyncMutex};
use trm_core::crypto::{load_default_cipher, FileKeyCipher, SecretCipher};
use trm_core::model::SiteProfile;
use trm_core::protocol::{FileTransferClient, TerminalInput};
use trm_core::storage::{self, SiteStore};
use trm_core::transfer::TransferEngine;

/// One live browsing connection: the protocol client plus the (already
/// decrypted) profile it was opened with, so the transfer engine can open
/// its own independent connection to the same site without re-touching the
/// vault.
pub struct ActiveConnection {
    pub client: AsyncMutex<Box<dyn FileTransferClient>>,
    pub profile: SiteProfile,
}

pub struct AppState {
    pub site_store: SiteStore,
    pub connections: AsyncMutex<HashMap<String, Arc<ActiveConnection>>>,
    pub transfer_engine: TransferEngine,
    /// Open SSH terminal sessions, keyed by a fresh id handed back from
    /// `open_terminal`. Dropping an entry's sender (on `close_terminal`, or
    /// when the whole app state goes away) ends that shell - see
    /// `ssh_session::open_terminal`'s doc comment.
    pub terminals: AsyncMutex<HashMap<String, UnboundedSender<TerminalInput>>>,
    /// Site names whose saved password/passphrase couldn't be decrypted at
    /// this startup and were cleared - see `commands::sites::take_healed_sites`.
    /// Taken (and emptied) by the frontend once, so the one-time notice
    /// never shows twice for the same run.
    pub healed_sites: std::sync::Mutex<Vec<String>>,
}

impl AppState {
    pub fn new() -> Result<Self, String> {
        // Portable mode trades OS-backed key protection for a key file that
        // travels with the data folder - see `FileKeyCipher`'s doc comment.
        let cipher: Arc<dyn SecretCipher> = if storage::is_portable() {
            let key_path = storage::portable_data_dir().join("vault.key");
            Arc::new(FileKeyCipher::load_or_init(&key_path).map_err(|e| e.to_string())?)
        } else {
            let fallback_path = storage::app_config_dir().join("vault-fallback.key");
            load_default_cipher(&fallback_path).map_err(|e| e.to_string())?
        };
        let site_store = SiteStore::open(cipher).map_err(|e| e.to_string())?;
        let healed_sites = site_store.heal_undecryptable_secrets().unwrap_or_default();
        Ok(Self {
            site_store,
            connections: AsyncMutex::new(HashMap::new()),
            transfer_engine: TransferEngine::new(),
            terminals: AsyncMutex::new(HashMap::new()),
            healed_sites: std::sync::Mutex::new(healed_sites),
        })
    }
}
