use serde::Serialize;

/// Standard per-OS folders, resolved via the `dirs` crate rather than
/// hardcoded paths - on Windows this correctly follows OneDrive's redirect
/// of Desktop/Documents/Pictures (and similar) instead of pointing at a
/// folder that no longer holds anything. Any entry can be `None` if the OS
/// doesn't define it or the user has removed it from their profile.
#[derive(Serialize, Clone)]
pub struct KnownFolders {
    pub desktop: Option<String>,
    pub downloads: Option<String>,
    pub documents: Option<String>,
    pub pictures: Option<String>,
    pub videos: Option<String>,
    pub music: Option<String>,
    pub home: Option<String>,
}

#[tauri::command]
pub fn known_folders() -> KnownFolders {
    fn path_string(p: Option<std::path::PathBuf>) -> Option<String> {
        p.map(|p| p.to_string_lossy().into_owned())
    }
    KnownFolders {
        desktop: path_string(dirs::desktop_dir()),
        downloads: path_string(dirs::download_dir()),
        documents: path_string(dirs::document_dir()),
        pictures: path_string(dirs::picture_dir()),
        videos: path_string(dirs::video_dir()),
        music: path_string(dirs::audio_dir()),
        home: path_string(dirs::home_dir()),
    }
}

#[derive(Serialize, Clone)]
pub struct DriveInfo {
    /// e.g. `"C:\\"` - already in the form a root path can be joined onto.
    pub path: String,
    /// The volume label, or empty if the drive has none (common for a
    /// freshly-formatted or removable drive).
    pub name: String,
    pub free_bytes: u64,
    pub total_bytes: u64,
}

/// "This PC": every mounted drive A-Z with its label and free/total space,
/// backing the drives view in the Local pane. Windows-only - every other
/// platform mounts filesystems into the regular directory tree, so there's
/// no equivalent concept and this just returns an empty list there.
#[cfg(target_os = "windows")]
#[tauri::command]
pub fn list_drives() -> Vec<DriveInfo> {
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetLogicalDrives, GetVolumeInformationW};

    let mut drives = Vec::new();
    let mask = unsafe { GetLogicalDrives() };

    for i in 0..26u32 {
        if mask & (1 << i) == 0 {
            continue;
        }
        let letter = (b'A' + i as u8) as char;
        let root = format!("{letter}:\\");
        let root_wide: Vec<u16> = root.encode_utf16().chain(std::iter::once(0)).collect();
        let root_ptr = PCWSTR(root_wide.as_ptr());

        let mut name_buf = [0u16; 128];
        // `GetVolumeInformationW` fails for a drive with no media (an empty
        // optical/card reader) - that's not an error for our purposes, it
        // just means no label and we fall back to free/total space below.
        let _ = unsafe { GetVolumeInformationW(root_ptr, Some(&mut name_buf), None, None, None, None) };
        let name = String::from_utf16_lossy(&name_buf).trim_end_matches('\0').to_string();

        let mut free_available: u64 = 0;
        let mut total: u64 = 0;
        let mut total_free: u64 = 0;
        let got_space = unsafe {
            GetDiskFreeSpaceExW(root_ptr, Some(&mut free_available), Some(&mut total), Some(&mut total_free))
        };
        if got_space.is_err() {
            continue;
        }

        drives.push(DriveInfo { path: root, name, free_bytes: total_free, total_bytes: total });
    }

    drives
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn list_drives() -> Vec<DriveInfo> {
    Vec::new()
}
