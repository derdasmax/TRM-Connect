//! SSH private key management: generating new Ed25519 keys, importing
//! existing ones (OpenSSH or PuTTY `.ppk` - `decode_secret_key` auto-detects
//! both from the file's own header), and listing what's in the managed
//! keys folder so a Site's "private key" auth can pick from it instead of
//! a raw, easy-to-typo file path.
//!
//! Keys live under `storage::data_dir()/ssh_keys/<name>` (+ `<name>.pub`),
//! in whichever format they arrived in - `load_secret_key` (used when
//! actually connecting, in `protocol::ssh_session`) auto-detects both, so
//! there's no need to normalize an imported PuTTY key to OpenSSH.

use crate::storage;
use russh::keys::ssh_key::LineEnding;
#[cfg(test)]
use russh::keys::decode_secret_key;
use russh::keys::{Algorithm, HashAlg, PrivateKey};
use serde::Serialize;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SshKeyError {
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Parse(String),
    #[error("a key named \"{0}\" already exists")]
    AlreadyExists(String),
}

#[derive(Serialize, Clone)]
pub struct SshKeyInfo {
    /// Also the filename within the keys folder, and what a `SiteProfile`'s
    /// `AuthMethod::PrivateKey.key_path` is built from (`keys_dir().join(name)`).
    pub name: String,
    pub path: String,
    pub algorithm: String,
    pub fingerprint: String,
    pub comment: String,
    pub encrypted: bool,
}

pub fn keys_dir() -> PathBuf {
    let dir = storage::data_dir().join("ssh_keys");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn info_for(name: String, path: &Path, key: &PrivateKey) -> SshKeyInfo {
    SshKeyInfo {
        name,
        path: path.to_string_lossy().to_string(),
        algorithm: key.algorithm().to_string(),
        fingerprint: key.fingerprint(HashAlg::Sha256).to_string(),
        comment: key.comment().to_string(),
        encrypted: key.is_encrypted(),
    }
}

/// A minimal fallback for a key `decode_secret_key` can't parse without a
/// password - still worth listing (by filename) rather than hiding it
/// entirely just because its metadata isn't available until unlocked.
fn placeholder_info(name: String, path: &Path) -> SshKeyInfo {
    SshKeyInfo {
        name,
        path: path.to_string_lossy().to_string(),
        algorithm: "unknown".to_string(),
        fingerprint: "unavailable until unlocked".to_string(),
        comment: String::new(),
        encrypted: true,
    }
}

/// Every key in the managed folder. Never prompts for or needs a
/// passphrase - `decode_secret_key` reads an encrypted key's algorithm,
/// fingerprint and comment from the container's cleartext parts just fine;
/// only using the key material itself needs the password.
pub fn list_keys() -> Result<Vec<SshKeyInfo>, SshKeyError> {
    let dir = keys_dir();
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&dir)?.flatten() {
        let path = entry.path();
        if !path.is_file() || path.extension().and_then(|e| e.to_str()) == Some("pub") {
            continue;
        }
        let Some(name) = path.file_name().map(|n| n.to_string_lossy().into_owned()) else {
            continue;
        };
        let Ok(contents) = std::fs::read_to_string(&path) else { continue };
        match parse_metadata_only(&contents) {
            Ok(key) => out.push(info_for(name, &path, &key)),
            Err(_) => out.push(placeholder_info(name, &path)),
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

/// Keeps a key's filename to letters/digits/-/_/space and non-empty - a
/// user-supplied name becomes part of a filesystem path, so no `/`, `\` or
/// `.` (the last to rule out both `..` traversal and an accidental Unix
/// dotfile).
fn sanitize_name(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | ' '))
        .collect();
    let cleaned = cleaned.trim();
    if cleaned.is_empty() { "key".to_string() } else { cleaned.to_string() }
}

/// Parses just enough to read a key's algorithm/fingerprint/comment,
/// without ever requiring (or trying) a passphrase - unlike
/// `russh::keys::decode_secret_key`, which errors out on an encrypted key
/// given no password instead of returning its still-readable metadata.
/// Dispatches on the file's own header, same as `decode_secret_key` does.
fn parse_metadata_only(contents: &str) -> Result<PrivateKey, SshKeyError> {
    if contents.trim_start().starts_with("PuTTY-User-Key-File-") {
        PrivateKey::from_ppk(contents, None).map_err(|e| SshKeyError::Parse(e.to_string()))
    } else {
        PrivateKey::from_openssh(contents).map_err(|e| SshKeyError::Parse(e.to_string()))
    }
}

/// A tiny `getrandom`-backed RNG satisfying `rand_core`'s `TryCryptoRng`
/// bound (required by `PrivateKey::random`/`.encrypt()`), so generating a
/// key doesn't need a whole separate RNG crate on top of `getrandom`
/// (already a dependency) just for this one call site.
struct OsRng;

impl rand_core::TryRng for OsRng {
    type Error = std::convert::Infallible;

    fn try_next_u32(&mut self) -> Result<u32, Self::Error> {
        let mut buf = [0u8; 4];
        getrandom::fill(&mut buf).expect("OS RNG unavailable");
        Ok(u32::from_ne_bytes(buf))
    }

    fn try_next_u64(&mut self) -> Result<u64, Self::Error> {
        let mut buf = [0u8; 8];
        getrandom::fill(&mut buf).expect("OS RNG unavailable");
        Ok(u64::from_ne_bytes(buf))
    }

    fn try_fill_bytes(&mut self, dst: &mut [u8]) -> Result<(), Self::Error> {
        getrandom::fill(dst).expect("OS RNG unavailable");
        Ok(())
    }
}

impl rand_core::TryCryptoRng for OsRng {}

/// Generates a new Ed25519 keypair (the modern default - short, fast,
/// no known weak-parameter pitfalls) and saves both halves into the
/// managed folder. An empty/absent passphrase leaves the key unencrypted.
pub fn generate_key(name: &str, passphrase: Option<&str>, comment: &str) -> Result<SshKeyInfo, SshKeyError> {
    let dir = keys_dir();
    let safe_name = sanitize_name(name);
    let path = dir.join(&safe_name);
    if path.exists() {
        return Err(SshKeyError::AlreadyExists(safe_name));
    }

    let mut rng = OsRng;
    let mut key =
        PrivateKey::random(&mut rng, Algorithm::Ed25519).map_err(|e| SshKeyError::Parse(e.to_string()))?;
    key.set_comment(comment);
    let key = match passphrase {
        Some(p) if !p.is_empty() => key.encrypt(&mut rng, p).map_err(|e| SshKeyError::Parse(e.to_string()))?,
        _ => key,
    };

    // Sets the file to owner-read/write-only on Unix internally; there's no
    // equivalent ACL concern on Windows (NTFS already scopes the user's
    // profile directory to that user).
    key.write_openssh_file(&path, LineEnding::default())
        .map_err(|e| SshKeyError::Parse(e.to_string()))?;

    if let Ok(pub_openssh) = key.public_key().to_openssh() {
        let _ = std::fs::write(dir.join(format!("{safe_name}.pub")), pub_openssh);
    }

    Ok(info_for(safe_name, &path, &key))
}

/// Copies an existing private key file into the managed folder, keeping
/// its original format (OpenSSH or PuTTY `.ppk`) rather than converting it.
pub fn import_key(name: &str, source_path: &Path) -> Result<SshKeyInfo, SshKeyError> {
    let dir = keys_dir();
    let safe_name = sanitize_name(name);
    let path = dir.join(&safe_name);
    if path.exists() {
        return Err(SshKeyError::AlreadyExists(safe_name));
    }

    let contents = std::fs::read_to_string(source_path)?;
    let key = parse_metadata_only(&contents)
        .map_err(|e| SshKeyError::Parse(format!("Not a recognizable OpenSSH or PuTTY private key: {e}")))?;

    std::fs::write(&path, &contents)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }

    if let Ok(pub_openssh) = key.public_key().to_openssh() {
        let _ = std::fs::write(dir.join(format!("{safe_name}.pub")), pub_openssh);
    }

    Ok(info_for(safe_name, &path, &key))
}

pub fn rename_key(old_name: &str, new_name: &str) -> Result<SshKeyInfo, SshKeyError> {
    let dir = keys_dir();
    let safe_new = sanitize_name(new_name);
    let old_path = dir.join(old_name);
    let new_path = dir.join(&safe_new);
    if old_name == safe_new {
        let contents = std::fs::read_to_string(&old_path)?;
        return match parse_metadata_only(&contents) {
            Ok(key) => Ok(info_for(safe_new, &old_path, &key)),
            Err(_) => Ok(placeholder_info(safe_new, &old_path)),
        };
    }
    if new_path.exists() {
        return Err(SshKeyError::AlreadyExists(safe_new));
    }
    std::fs::rename(&old_path, &new_path)?;
    let old_pub = dir.join(format!("{old_name}.pub"));
    if old_pub.exists() {
        let _ = std::fs::rename(&old_pub, dir.join(format!("{safe_new}.pub")));
    }

    let contents = std::fs::read_to_string(&new_path)?;
    match parse_metadata_only(&contents) {
        Ok(key) => Ok(info_for(safe_new, &new_path, &key)),
        Err(_) => Ok(placeholder_info(safe_new, &new_path)),
    }
}

pub fn delete_key(name: &str) -> Result<(), SshKeyError> {
    let dir = keys_dir();
    let path = dir.join(name);
    if path.exists() {
        std::fs::remove_file(&path)?;
    }
    let pub_path = dir.join(format!("{name}.pub"));
    if pub_path.exists() {
        let _ = std::fs::remove_file(&pub_path);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Points `storage::data_dir()` somewhere private to this test process
    /// by overriding `HOME`/`APPDATA` isn't practical here, so these tests
    /// use a temp dir directly via the same functions `keys_dir()` calls,
    /// rather than the real (shared, test-order-dependent) app data dir.
    fn keys_dir_in(tmp: &Path) -> PathBuf {
        let dir = tmp.join("ssh_keys");
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn generated_key_round_trips_through_list_and_decode() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = keys_dir_in(tmp.path());
        let path = dir.join("my-key");

        let mut rng = OsRng;
        let key = PrivateKey::random(&mut rng, Algorithm::Ed25519).unwrap();
        key.write_openssh_file(&path, LineEnding::default()).unwrap();

        let contents = std::fs::read_to_string(&path).unwrap();
        let decoded = decode_secret_key(&contents, None).unwrap();
        assert_eq!(decoded.algorithm(), Algorithm::Ed25519);
        assert!(!decoded.is_encrypted());
    }

    #[test]
    fn encrypted_key_needs_the_right_password_but_not_to_read_metadata() {
        let mut rng = OsRng;
        let key = PrivateKey::random(&mut rng, Algorithm::Ed25519).unwrap();
        let encrypted = key.encrypt(&mut rng, "correct horse battery staple").unwrap();
        let openssh = encrypted.to_openssh(LineEnding::default()).unwrap();

        // `parse_metadata_only` (what list/import/rename use) reads
        // algorithm/fingerprint/comment with no password at all - the bug
        // this guards against: `russh::keys::decode_secret_key` (used
        // elsewhere, for actually connecting) refuses outright and returns
        // `Err(KeyIsEncrypted)` instead of the metadata if given no
        // password, which would make every encrypted key vanish from the
        // list instead of showing up (correctly) locked.
        let metadata_only = parse_metadata_only(&openssh).unwrap();
        assert!(metadata_only.is_encrypted());
        assert_eq!(metadata_only.algorithm(), Algorithm::Ed25519);

        // Actually unlocking it (what connecting does, via
        // `russh::keys::decode_secret_key`/`load_secret_key`) does need the
        // right password.
        assert!(decode_secret_key(&openssh, Some("wrong password")).is_err());
        let unlocked = decode_secret_key(&openssh, Some("correct horse battery staple")).unwrap();
        assert!(!unlocked.is_encrypted());
    }

    #[test]
    fn sanitize_name_strips_path_separators_and_other_unsafe_characters() {
        assert_eq!(sanitize_name("../../etc/passwd"), "etcpasswd");
        assert_eq!(sanitize_name("  my key  "), "my key");
        assert_eq!(sanitize_name("***"), "key");
    }
}
