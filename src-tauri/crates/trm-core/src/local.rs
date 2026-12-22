//! Local filesystem helpers for the left-hand pane of the dual-pane browser
//! and for the transfer engine's local side of an upload/download.

use crate::model::DirEntry;
use chrono::{DateTime, Utc};
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum LocalFsError {
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

pub async fn list_dir(path: &Path) -> Result<Vec<DirEntry>, LocalFsError> {
    let mut entries = Vec::new();
    let mut rd = tokio::fs::read_dir(path).await?;
    while let Some(entry) = rd.next_entry().await? {
        let meta = entry.metadata().await?;
        let name = entry.file_name().to_string_lossy().to_string();
        let full = entry.path();
        let mut dir_entry = to_dir_entry(name, full.clone(), &meta);
        fix_symlink_is_dir(&mut dir_entry, &full).await;
        entries.push(dir_entry);
    }
    Ok(entries)
}

pub async fn stat(path: &Path) -> Result<DirEntry, LocalFsError> {
    let meta = tokio::fs::symlink_metadata(path).await?;
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let mut dir_entry = to_dir_entry(name, path.to_path_buf(), &meta);
    fix_symlink_is_dir(&mut dir_entry, path).await;
    Ok(dir_entry)
}

/// `symlink_metadata`/`DirEntry::metadata` never follow a link, so a symlink
/// to a directory otherwise reports `is_dir: false` and can't be opened like
/// a normal folder. One extra, link-following `metadata()` call fixes that;
/// a broken link just fails it and is left as a (correctly) unopenable file.
async fn fix_symlink_is_dir(entry: &mut DirEntry, path: &Path) {
    if entry.is_symlink {
        if let Ok(target_meta) = tokio::fs::metadata(path).await {
            entry.is_dir = target_meta.is_dir();
        }
    }
}

fn to_dir_entry(name: String, path: PathBuf, meta: &std::fs::Metadata) -> DirEntry {
    #[cfg(unix)]
    let permissions = {
        use std::os::unix::fs::PermissionsExt;
        Some(meta.permissions().mode() & 0o7777)
    };
    #[cfg(not(unix))]
    let permissions: Option<u32> = None;

    let is_symlink = meta.file_type().is_symlink();
    let symlink_target = if is_symlink {
        std::fs::read_link(&path).ok().map(|p| p.to_string_lossy().to_string())
    } else {
        None
    };

    DirEntry {
        name,
        path: path.to_string_lossy().to_string(),
        is_dir: meta.is_dir(),
        is_symlink,
        symlink_target,
        size: meta.len(),
        modified: meta.modified().ok().map(DateTime::<Utc>::from),
        permissions,
        owner: None,
        group: None,
    }
}

pub async fn mkdir(path: &Path) -> Result<(), LocalFsError> {
    tokio::fs::create_dir_all(path).await?;
    Ok(())
}

pub async fn remove_file(path: &Path) -> Result<(), LocalFsError> {
    tokio::fs::remove_file(path).await?;
    Ok(())
}

pub async fn remove_dir(path: &Path) -> Result<(), LocalFsError> {
    tokio::fs::remove_dir_all(path).await?;
    Ok(())
}

/// Removes a directory only if it's empty - unlike [`remove_dir`], this
/// never touches anything inside it. Used to undo a `mkdir`, where silently
/// recursing would risk deleting files the user added since creating it.
pub async fn remove_empty_dir(path: &Path) -> Result<(), LocalFsError> {
    tokio::fs::remove_dir(path).await?;
    Ok(())
}

pub async fn rename(from: &Path, to: &Path) -> Result<(), LocalFsError> {
    tokio::fs::rename(from, to).await?;
    Ok(())
}

pub fn home_dir() -> PathBuf {
    dirs::home_dir().unwrap_or_else(std::env::temp_dir)
}

/// Streams the file through SHA-256 without loading it into memory at once,
/// so checksum verification stays cheap even for large transfers.
pub async fn sha256_file(path: &Path) -> Result<String, LocalFsError> {
    use sha2::{Digest, Sha256};
    let mut file = tokio::fs::File::open(path).await?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 256 * 1024];
    loop {
        use tokio::io::AsyncReadExt;
        let n = file.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn lists_created_files() {
        let dir = tempfile::tempdir().unwrap();
        tokio::fs::write(dir.path().join("a.txt"), b"hi").await.unwrap();
        tokio::fs::create_dir(dir.path().join("sub")).await.unwrap();

        let entries = list_dir(dir.path()).await.unwrap();
        assert_eq!(entries.len(), 2);
        assert!(entries.iter().any(|e| e.name == "a.txt" && !e.is_dir && e.size == 2));
        assert!(entries.iter().any(|e| e.name == "sub" && e.is_dir));
    }

    /// Names with spaces and non-ASCII characters are exactly the kind of
    /// thing a naive path-join or shell-escape breaks on; list_dir/stat
    /// should treat them like any other byte-for-byte filename.
    #[tokio::test]
    async fn handles_filenames_with_spaces_and_umlauts() {
        let dir = tempfile::tempdir().unwrap();
        let name = "Prüfungsübersicht äöü ß 日本語.txt";
        tokio::fs::write(dir.path().join(name), b"hello").await.unwrap();

        let entries = list_dir(dir.path()).await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].name, name);
        assert_eq!(entries[0].size, 5);

        let stat_result = stat(&dir.path().join(name)).await.unwrap();
        assert_eq!(stat_result.name, name);
    }

    // Symlink creation needs elevated privileges on Windows (pre-Developer
    // Mode) but not on Unix, so these run only where they're guaranteed not
    // to be flaky; the Windows-specific `DirEntry` population is identical
    // code (`fix_symlink_is_dir`), just reached via `std::os::windows::fs`
    // instead of `std::os::unix::fs` here.
    #[cfg(unix)]
    #[tokio::test]
    async fn symlink_to_file_reports_target_and_is_not_a_dir() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("real.txt");
        tokio::fs::write(&target, b"hi").await.unwrap();
        let link = dir.path().join("link.txt");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        let entry = stat(&link).await.unwrap();
        assert!(entry.is_symlink);
        assert!(!entry.is_dir);
        assert_eq!(entry.symlink_target.as_deref(), Some(target.to_string_lossy().as_ref()));
    }

    /// The bug this guards against: `symlink_metadata` (what `is_symlink`
    /// comes from) never follows the link, so a folder symlink's own
    /// `is_dir` would read false - unopenable as a folder - unless the
    /// extra link-following `metadata()` call in `fix_symlink_is_dir`
    /// corrects it.
    #[cfg(unix)]
    #[tokio::test]
    async fn symlink_to_directory_is_still_openable_as_a_folder() {
        let dir = tempfile::tempdir().unwrap();
        let target_dir = dir.path().join("real_dir");
        tokio::fs::create_dir(&target_dir).await.unwrap();
        let link = dir.path().join("link_dir");
        std::os::unix::fs::symlink(&target_dir, &link).unwrap();

        let entries = list_dir(dir.path()).await.unwrap();
        let link_entry = entries.iter().find(|e| e.name == "link_dir").unwrap();
        assert!(link_entry.is_symlink);
        assert!(link_entry.is_dir, "a directory symlink must report is_dir=true so it can be opened");
    }

    /// A broken link (target deleted/moved) must not be treated as openable
    /// - the extra `metadata()` follow just fails and `is_dir` stays false.
    #[cfg(unix)]
    #[tokio::test]
    async fn broken_symlink_is_not_treated_as_a_directory() {
        let dir = tempfile::tempdir().unwrap();
        let link = dir.path().join("dangling");
        std::os::unix::fs::symlink(dir.path().join("does-not-exist"), &link).unwrap();

        let entry = stat(&link).await.unwrap();
        assert!(entry.is_symlink);
        assert!(!entry.is_dir);
    }
}
