// Mirrors src-tauri/crates/trm-core/src/model/mod.rs. Keep in sync by hand;
// the Rust side is the source of truth (serde `rename_all` conventions
// below match what serde_json actually produces).

export type Protocol = "sftp" | "ftp" | "ftps" | "scp";

export type FtpsMode = "explicit" | "implicit";

export interface SecretField {
  value: string;
  is_encrypted: boolean;
}

export type AuthMethod =
  | { kind: "password"; password: SecretField }
  | { kind: "private_key"; key_path: string; passphrase: SecretField }
  | { kind: "agent" };

export interface SiteProfile {
  id: string;
  name: string;
  folder: string[];
  protocol: Protocol;
  host: string;
  port: number;
  username: string;
  auth: AuthMethod;
  ftps_mode: FtpsMode;
  remote_dir: string | null;
  local_dir: string | null;
  color: string | null;
  notes: string | null;
  verify_host_key: boolean;
  pinned_host_key_fingerprint: string | null;
  passive_ftp: boolean;
  connect_timeout_secs: number;
  created_at: string;
  updated_at: string;
}

export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
  is_symlink: boolean;
  symlink_target: string | null;
  size: number;
  modified: string | null;
  permissions: number | null;
  owner: string | null;
  group: string | null;
}

export type SyncStatus = "local_only" | "remote_only" | "differs";

export interface SyncEntry {
  relative_path: string;
  is_dir: boolean;
  status: SyncStatus;
  local_size: number | null;
  local_modified: string | null;
  remote_size: number | null;
  remote_modified: string | null;
}

export interface SyncDiffResult {
  entries: SyncEntry[];
  same_count: number;
}

export interface CloudSyncPullResult {
  sites: SiteProfile[];
  settings_json: string;
}

/** Returned by `import_sites_from_file` (WinSCP/FileZilla/PuTTY import). */
export interface ImportedSites {
  sites: SiteProfile[];
  skipped: number;
}

export type TransferDirection = "upload" | "download";
export type TransferStatus = "queued" | "running" | "paused" | "completed" | "failed" | "cancelled";
export type TransferMode = "auto" | "binary" | "text";
export type ChecksumStatus = "verified" | "mismatch" | "unsupported" | "error";

export interface TransferTask {
  id: string;
  connection_id: string;
  direction: TransferDirection;
  local_path: string;
  remote_path: string;
  total_bytes: number;
  transferred_bytes: number;
  status: TransferStatus;
  error: string | null;
  mode: TransferMode;
  started_at: string | null;
  updated_at: string;
  speed_limit_bps: number;
  verify_checksum: boolean;
  checksum: ChecksumStatus | null;
}

export interface ConnectionInfo {
  connection_id: string;
  protocol: Protocol;
  host_key_fingerprint: string | null;
  host_key_matched_pinned: boolean | null;
}

export interface TransferProgressEvent {
  taskId: string;
  transferredBytes: number;
  totalBytes: number;
  speedBps: number;
  etaSecs: number | null;
}

export interface TransferStatusEvent {
  taskId: string;
  status: TransferStatus;
  error: string | null;
}

export interface TransferChecksumEvent {
  taskId: string;
  checksum: ChecksumStatus;
}

export function emptySecret(): SecretField {
  return { value: "", is_encrypted: false };
}

export function newSiteProfile(): SiteProfile {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: "",
    folder: [],
    protocol: "sftp",
    host: "",
    port: 22,
    username: "",
    auth: { kind: "password", password: emptySecret() },
    ftps_mode: "explicit",
    remote_dir: null,
    local_dir: null,
    color: null,
    notes: null,
    verify_host_key: true,
    pinned_host_key_fingerprint: null,
    passive_ftp: true,
    connect_timeout_secs: 15,
    created_at: now,
    updated_at: now,
  };
}

export function defaultPortFor(protocol: Protocol): number {
  switch (protocol) {
    case "sftp":
    case "scp":
      return 22;
    case "ftp":
    case "ftps":
      return 21;
  }
}

// -- Quick access pins --------------------------------------------------

export type PinIconKey =
  | "desktop"
  | "downloads"
  | "documents"
  | "pictures"
  | "videos"
  | "music"
  | "home"
  | "this_pc"
  | "drive"
  | "recycle"
  | "network"
  | "folder"
  | "remote";

export type PinType =
  /** A resolved via `known_folders` (or the special "this_pc" sentinel,
   *  which opens the drives view instead of a real path). */
  | "known"
  /** A single drive pinned individually from the drives view, e.g. "D:\\". */
  | "drive-root"
  /** Any other local folder, added via the folder picker or "Pin to quick access". */
  | "folder"
  /** A \\server\share path. */
  | "unc"
  /** A virtual shell location that opens in the OS file explorer rather than
   *  this app's own panes - Recycle Bin, Network. */
  | "shell"
  /** A remote directory on a saved site, shown only while connected to it. */
  | "remote";

export interface QuickAccessPin {
  id: string;
  type: PinType;
  /** Meaning depends on `type`: a known-folder key or "this_pc" (known),
   *  a drive letter like "D:\\" (drive-root), an absolute path (folder),
   *  a \\server\share path (unc), "recycle-bin" | "network" (shell), or a
   *  remote directory path (remote). */
  path: string;
  /** Only for `type: "remote"` - which saved site this pin belongs to. */
  siteId?: string;
  name: string;
  iconKey: PinIconKey;
  /** Only meaningful for user-added `folder` pins, which can pick their own
   *  tile color; every other type keeps its fixed icon color. */
  color?: string;
}

export type QuickAccessPosition = "top" | "titlebar" | "sidebar" | "pane";

export function newPinId(): string {
  return crypto.randomUUID();
}

export function defaultQuickAccessPins(): QuickAccessPin[] {
  return [
    { id: newPinId(), type: "known", path: "desktop", name: "Desktop", iconKey: "desktop" },
    { id: newPinId(), type: "known", path: "downloads", name: "Downloads", iconKey: "downloads" },
    { id: newPinId(), type: "known", path: "documents", name: "Documents", iconKey: "documents" },
    { id: newPinId(), type: "known", path: "pictures", name: "Pictures", iconKey: "pictures" },
    { id: newPinId(), type: "known", path: "videos", name: "Videos", iconKey: "videos" },
    { id: newPinId(), type: "known", path: "this_pc", name: "This PC", iconKey: "this_pc" },
  ];
}

export interface KnownFolders {
  desktop: string | null;
  downloads: string | null;
  documents: string | null;
  pictures: string | null;
  videos: string | null;
  music: string | null;
  home: string | null;
}

export interface DriveInfo {
  path: string;
  name: string;
  free_bytes: number;
  total_bytes: number;
}

// -- SSH keys -------------------------------------------------------------

export interface SshKeyInfo {
  /** Also the filename within the managed keys folder. */
  name: string;
  path: string;
  algorithm: string;
  fingerprint: string;
  comment: string;
  encrypted: boolean;
}

export interface DiagnosticsInfo {
  app_version: string;
  os: string;
  arch: string;
  webview_version: string | null;
  portable_mode: boolean;
  generated_at: string;
}
