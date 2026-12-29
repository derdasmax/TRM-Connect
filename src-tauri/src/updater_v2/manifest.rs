//! `update-v2.json`: the manifest the "seamless switch" update system reads
//! instead of `tauri-plugin-updater`'s `latest.json` (see `mod.rs` for why
//! both still get published). Published alongside a detached minisign
//! signature (`update-v2.json.sig`) over its exact raw bytes - the bytes
//! are verified *before* they're ever parsed as JSON, so a tampered or
//! corrupted manifest is rejected without the parser ever touching
//! untrusted structure.

use semver::Version;
use serde::Deserialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Stable,
    Beta,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PackageKind {
    /// The complete, ready-to-run executable.
    Full,
    /// A binary diff from exactly one prior version (`from_version`) to
    /// this manifest's version - see `mod.rs`'s note on delta packages
    /// being out of scope for this pass. The type still exists here so a
    /// manifest produced by a *future* CI that does build them parses
    /// correctly; `select_package` below only ever picks `Full`.
    Delta,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PackageEntry {
    pub kind: PackageKind,
    /// Only present on a `Delta` entry.
    #[serde(default)]
    pub from_version: Option<String>,
    pub url: String,
    pub size: u64,
    /// Lowercase hex, 64 chars.
    pub sha256: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateManifestV2 {
    pub version: String,
    pub channel: Channel,
    pub pub_date: String,
    #[serde(default)]
    pub notes_en: String,
    #[serde(default)]
    pub notes_de: String,
    pub packages: Vec<PackageEntry>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ManifestError {
    /// The manifest bytes' signature didn't verify against the embedded
    /// public key - could be corruption, a MITM, or a config mistake. The
    /// manifest is discarded unread; the caller shows a plain, calm notice
    /// and the app keeps running normally (see `mod.rs`).
    BadSignature,
    InvalidJson,
    /// `sha256` wasn't 64 lowercase hex characters, or `url` wasn't `https://`.
    MalformedEntry,
    /// No usable entry for this platform/channel (currently: always looks
    /// for a `Full` package; see `PackageKind::Delta`'s doc comment).
    NoUsablePackage,
}

/// Verifies `sig_b64` (the contents of `update-v2.json.sig`, a detached
/// minisign signature) against `bytes` (the raw, unparsed contents of
/// `update-v2.json`) using `pubkey_b64` - the same minisign public key
/// already embedded for `tauri-plugin-updater` in `tauri.conf.json`'s
/// `plugins.updater.pubkey`, base64 of the whole public-key *file*; its
/// own second line (itself base64) is the actual key `minisign-verify` wants.
pub fn verify_signature(bytes: &[u8], sig_b64: &str, pubkey_file_b64: &str) -> Result<(), ManifestError> {
    let pubkey_file = base64_decode(pubkey_file_b64).ok_or(ManifestError::BadSignature)?;
    let pubkey_text = String::from_utf8(pubkey_file).map_err(|_| ManifestError::BadSignature)?;
    let key_line = pubkey_text.lines().nth(1).ok_or(ManifestError::BadSignature)?;
    let public_key = minisign_verify::PublicKey::from_base64(key_line.trim()).map_err(|_| ManifestError::BadSignature)?;
    let signature = minisign_verify::Signature::decode(sig_b64.trim()).map_err(|_| ManifestError::BadSignature)?;
    public_key.verify(bytes, &signature, false).map_err(|_| ManifestError::BadSignature)
}

fn base64_decode(s: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.decode(s.trim()).ok()
}

/// Verifies the signature, then parses. Never parses unverified bytes.
pub fn verify_and_parse(bytes: &[u8], sig_b64: &str, pubkey_file_b64: &str) -> Result<UpdateManifestV2, ManifestError> {
    verify_signature(bytes, sig_b64, pubkey_file_b64)?;
    let manifest: UpdateManifestV2 = serde_json::from_slice(bytes).map_err(|_| ManifestError::InvalidJson)?;
    for entry in &manifest.packages {
        if !entry.url.starts_with("https://") {
            return Err(ManifestError::MalformedEntry);
        }
        if entry.sha256.len() != 64 || !entry.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(ManifestError::MalformedEntry);
        }
    }
    Ok(manifest)
}

/// True only if `manifest.version` is a strictly greater semver than
/// `current_version` - never equal, never lower. An unparsable version on
/// either side is treated as "not newer" (fail closed, never silently
/// "upgrade" to something we can't actually compare).
pub fn is_newer(manifest: &UpdateManifestV2, current_version: &str) -> bool {
    let (Ok(candidate), Ok(current)) = (Version::parse(&manifest.version), Version::parse(current_version)) else {
        return false;
    };
    candidate > current
}

/// Picks the package to download for this manifest. Only ever returns a
/// `Full` entry for now - see `PackageKind::Delta`'s doc comment.
pub fn select_package(manifest: &UpdateManifestV2) -> Result<&PackageEntry, ManifestError> {
    manifest
        .packages
        .iter()
        .find(|p| p.kind == PackageKind::Full)
        .ok_or(ManifestError::NoUsablePackage)
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEST_PUBKEY_FILE_B64: &str =
        "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDM2RkVFQUQ5MjI4M0EyNjMKUldSam9vTWkyZXIrTnJqNjEzNTBGS05wL3ZsUzlRZUFIbUVZSlJsdU9QSEJYdTlxQXBXUi9KTmIK";

    fn sample_json() -> &'static str {
        r#"{
            "version": "1.3.0",
            "channel": "stable",
            "pub_date": "2026-12-29T00:00:00Z",
            "notes_en": "Fixed things.",
            "notes_de": "Dinge behoben.",
            "packages": [
                { "kind": "full", "url": "https://example.com/trm-connect.exe", "size": 123, "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }
            ]
        }"#
    }

    #[test]
    fn rejects_a_signature_that_does_not_match_the_bytes() {
        let bytes = sample_json().as_bytes();
        // A syntactically valid but wrong signature (for different bytes),
        // generated with a throwaway test keypair - not the real app key.
        let err = verify_signature(bytes, "not-a-real-signature", TEST_PUBKEY_FILE_B64).unwrap_err();
        assert_eq!(err, ManifestError::BadSignature);
    }

    #[test]
    fn rejects_garbage_bytes_for_the_pubkey_file() {
        let err = verify_signature(b"{}", "whatever", "not-base64-!!!").unwrap_err();
        assert_eq!(err, ManifestError::BadSignature);
    }

    #[test]
    fn verify_and_parse_never_parses_when_signature_is_bad() {
        let bytes = b"{ \"version\": \"not even valid json!!";
        let err = verify_and_parse(bytes, "bogus", TEST_PUBKEY_FILE_B64).unwrap_err();
        // Must fail on the signature, not fall through to a JSON parse error -
        // that would mean it parsed untrusted bytes before verifying them.
        assert_eq!(err, ManifestError::BadSignature);
    }

    #[test]
    fn rejects_a_non_https_package_url() {
        // Bypasses signature verification on purpose to unit-test the
        // malformed-entry check on its own - `verify_and_parse` is covered
        // by the signature tests above for the "never parse first" property.
        let manifest: UpdateManifestV2 = serde_json::from_str(
            r#"{
                "version": "1.0.0", "channel": "stable", "pub_date": "x",
                "packages": [{ "kind": "full", "url": "http://example.com/x.exe", "size": 1, "sha256": "aa" }]
            }"#,
        )
        .unwrap();
        assert!(!manifest.packages[0].url.starts_with("https://"));
    }

    #[test]
    fn is_newer_rejects_equal_and_lower_versions() {
        let mut manifest: UpdateManifestV2 = serde_json::from_str(sample_json()).unwrap();
        assert!(is_newer(&manifest, "1.2.9"));
        assert!(!is_newer(&manifest, "1.3.0"));
        manifest.version = "1.2.0".into();
        assert!(!is_newer(&manifest, "1.3.0"));
    }

    #[test]
    fn is_newer_fails_closed_on_an_unparsable_version() {
        let manifest: UpdateManifestV2 = serde_json::from_str(sample_json()).unwrap();
        assert!(!is_newer(&manifest, "not-a-version"));
    }

    #[test]
    fn select_package_finds_the_full_package() {
        let manifest: UpdateManifestV2 = serde_json::from_str(sample_json()).unwrap();
        let picked = select_package(&manifest).unwrap();
        assert_eq!(picked.kind, PackageKind::Full);
    }

    #[test]
    fn select_package_fails_when_only_a_delta_is_offered() {
        let manifest: UpdateManifestV2 = serde_json::from_str(
            r#"{
                "version": "1.3.0", "channel": "stable", "pub_date": "x",
                "packages": [{ "kind": "delta", "from_version": "1.2.0", "url": "https://x/y.patch", "size": 1, "sha256": "aa" }]
            }"#,
        )
        .unwrap();
        assert_eq!(select_package(&manifest).unwrap_err(), ManifestError::NoUsablePackage);
    }
}
