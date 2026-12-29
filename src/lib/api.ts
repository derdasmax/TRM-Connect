import { invoke } from "@tauri-apps/api/core";
import type {
  CloudSyncPullResult,
  ConnectionInfo,
  DiagnosticsInfo,
  DirEntry,
  DriveInfo,
  ImportedSites,
  KnownFolders,
  SiteProfile,
  SshKeyInfo,
  SyncDiffResult,
  TransferTask,
} from "./types";

// Thin, typed wrappers around the Tauri commands in src-tauri/src/commands.
// Every function name matches its #[tauri::command] counterpart 1:1.

export const api = {
  // -- Site Manager --------------------------------------------------
  listSites: () => invoke<SiteProfile[]>("list_sites"),
  saveSite: (profile: SiteProfile) => invoke<SiteProfile>("save_site", { profile }),
  deleteSite: (id: string) => invoke<void>("delete_site", { id }),
  takeHealedSites: () => invoke<string[]>("take_healed_sites"),

  // -- Connections -----------------------------------------------------
  connectSavedSite: (siteId: string) => invoke<ConnectionInfo>("connect_saved_site", { siteId }),
  quickConnect: (profile: SiteProfile) => invoke<ConnectionInfo>("quick_connect", { profile }),
  disconnect: (connectionId: string) => invoke<void>("disconnect", { connectionId }),
  /** TCP-connect latency to host:port in ms; rejects if unreachable/timed out. */
  pingSite: (host: string, port: number) => invoke<number>("ping_site", { host, port }),

  // -- Portable mode -------------------------------------------------
  isPortableMode: () => invoke<boolean>("is_portable_mode"),
  /** Migrates the saved-site vault to/from the portable data folder and
   *  restarts the app; the returned promise only resolves on failure, since
   *  a successful call ends with the process restarting. */
  setPortableMode: (enabled: boolean) => invoke<void>("set_portable_mode", { enabled }),

  // -- SSH keys --------------------------------------------------------
  listSshKeys: () => invoke<SshKeyInfo[]>("list_ssh_keys"),
  generateSshKey: (name: string, passphrase: string | undefined, comment: string) =>
    invoke<SshKeyInfo>("generate_ssh_key", { name, passphrase, comment }),
  importSshKey: (name: string, sourcePath: string) =>
    invoke<SshKeyInfo>("import_ssh_key", { name, sourcePath }),
  renameSshKey: (oldName: string, newName: string) =>
    invoke<SshKeyInfo>("rename_ssh_key", { oldName, newName }),
  deleteSshKey: (name: string) => invoke<void>("delete_ssh_key", { name }),

  // -- Diagnostics -----------------------------------------------------
  /** Zips the rotating log files + sanitized system info (no hosts, users
   *  or passwords) to `destination` for the user to attach to a bug report. */
  exportDiagnostics: (destination: string) => invoke<void>("export_diagnostics", { destination }),
  getDiagnosticsInfo: () => invoke<DiagnosticsInfo>("get_diagnostics_info"),
  isPerMachineInstall: () => invoke<boolean>("is_per_machine_install"),
  isAutostartLaunch: () => invoke<boolean>("is_autostart_launch"),
  takeQuitRequested: () => invoke<boolean>("take_quit_requested"),
  setTrayTooltip: (text: string) => invoke<void>("set_tray_tooltip", { text }),

  // -- Quick access ----------------------------------------------------
  knownFolders: () => invoke<KnownFolders>("known_folders"),
  /** Windows-only; resolves to an empty list on every other platform. */
  listDrives: () => invoke<DriveInfo[]>("list_drives"),

  // -- Remote browsing ---------------------------------------------------
  listRemoteDir: (connectionId: string, path: string) =>
    invoke<DirEntry[]>("list_remote_dir", { connectionId, path }),
  remoteCanonicalize: (connectionId: string, path: string) =>
    invoke<string>("remote_canonicalize", { connectionId, path }),
  remoteMkdir: (connectionId: string, path: string) => invoke<void>("remote_mkdir", { connectionId, path }),
  remoteRemoveFile: (connectionId: string, path: string) =>
    invoke<void>("remote_remove_file", { connectionId, path }),
  remoteRemoveDir: (connectionId: string, path: string) =>
    invoke<void>("remote_remove_dir", { connectionId, path }),
  remoteRemoveEmptyDir: (connectionId: string, path: string) =>
    invoke<void>("remote_remove_empty_dir", { connectionId, path }),
  remoteRename: (connectionId: string, from: string, to: string) =>
    invoke<void>("remote_rename", { connectionId, from, to }),
  remoteChmod: (connectionId: string, path: string, mode: number) =>
    invoke<void>("remote_chmod", { connectionId, path, mode }),
  remoteChmodRecursive: (connectionId: string, path: string, mode: number) =>
    invoke<void>("remote_chmod_recursive", { connectionId, path, mode }),
  remoteStat: (connectionId: string, path: string) =>
    invoke<DirEntry | null>("remote_stat", { connectionId, path }),
  quickLookRemote: (connectionId: string, path: string, size: number) =>
    invoke<string>("quick_look_remote", { connectionId, path, size }),
  /** Downloads the remote file like Quick Look, then opens it in `editorPath`
   *  (a specific editor binary) or, when omitted, the OS default program for
   *  its type. Returns the local temp path to watch for a re-upload. */
  openRemoteInExternalEditor: (connectionId: string, path: string, size: number, editorPath?: string) =>
    invoke<string>("open_remote_in_external_editor", { connectionId, path, size, editorPath }),

  // -- SSH terminal ------------------------------------------------------
  /** Opens an interactive shell over the connection's existing SSH session
   *  (SFTP/SCP only). Output arrives as `terminal://data` events carrying
   *  `{ terminalId, data: number[] }`; `terminal://closed` fires once the
   *  shell ends. */
  // -- Beta update channel (separate from the stable JS updater flow) --
  checkBetaUpdate: () => invoke<{ id: string; version: string; body: string | null; date: string | null } | null>("check_beta_update"),
  downloadBetaUpdate: (id: string) => invoke<void>("download_beta_update", { id }),
  installBetaUpdate: (id: string, restartAfterInstall: boolean) =>
    invoke<void>("install_beta_update", { id, restartAfterInstall }),

  openTerminal: (connectionId: string, cols: number, rows: number) =>
    invoke<string>("open_terminal", { connectionId, cols, rows }),
  writeTerminal: (terminalId: string, data: Uint8Array) => invoke<void>("write_terminal", { terminalId, data: Array.from(data) }),
  resizeTerminal: (terminalId: string, cols: number, rows: number) =>
    invoke<void>("resize_terminal", { terminalId, cols, rows }),
  closeTerminal: (terminalId: string) => invoke<void>("close_terminal", { terminalId }),
  readTextPreview: (path: string, maxBytes: number) =>
    invoke<string>("read_text_preview", { path, maxBytes }),
  writeTextFile: (path: string, contents: string) => invoke<void>("write_text_file", { path, contents }),
  quickLookSaveRemote: (connectionId: string, localPath: string, remotePath: string) =>
    invoke<void>("quick_look_save_remote", { connectionId, localPath, remotePath }),

  // -- Directory sync --------------------------------------------------
  diffDirectories: (connectionId: string, localRoot: string, remoteRoot: string) =>
    invoke<SyncDiffResult>("diff_directories", { connectionId, localRoot, remoteRoot }),

  // -- Cloud sync (via a saved connection, not a bespoke backend) -----
  cloudSyncPush: (connectionId: string, remotePath: string, passphrase: string, settingsJson: string) =>
    invoke<void>("cloud_sync_push", { connectionId, remotePath, passphrase, settingsJson }),
  cloudSyncPull: (connectionId: string, remotePath: string, passphrase: string) =>
    invoke<CloudSyncPullResult>("cloud_sync_pull", { connectionId, remotePath, passphrase }),

  // -- Local encrypted export/import of sites + settings ---------------
  exportConfig: (destination: string, passphrase: string, settingsJson: string) =>
    invoke<void>("export_config", { destination, passphrase, settingsJson }),
  importConfig: (source: string, passphrase: string) => invoke<CloudSyncPullResult>("import_config", { source, passphrase }),

  // -- Importing sites from other clients -------------------------------
  importSitesFromFile: (path: string, source: "winscp" | "filezilla" | "putty") =>
    invoke<ImportedSites>("import_sites_from_file", { path, source }),

  // -- Local browsing ----------------------------------------------------
  listLocalDir: (path: string) => invoke<DirEntry[]>("list_local_dir", { path }),
  localMkdir: (path: string) => invoke<void>("local_mkdir", { path }),
  localRemoveFile: (path: string) => invoke<void>("local_remove_file", { path }),
  localRemoveDir: (path: string) => invoke<void>("local_remove_dir", { path }),
  localRemoveEmptyDir: (path: string) => invoke<void>("local_remove_empty_dir", { path }),
  localRename: (from: string, to: string) => invoke<void>("local_rename", { from, to }),
  localHomeDir: () => invoke<string>("local_home_dir"),
  localStat: (path: string) => invoke<DirEntry | null>("local_stat", { path }),

  // -- Transfers -----------------------------------------------------
  enqueueUpload: (
    connectionId: string,
    localPath: string,
    remotePath: string,
    speedLimitBps?: number,
    verifyChecksum?: boolean,
  ) => invoke<string>("enqueue_upload", { connectionId, localPath, remotePath, speedLimitBps, verifyChecksum }),
  enqueueDownload: (
    connectionId: string,
    remotePath: string,
    localPath: string,
    speedLimitBps?: number,
    verifyChecksum?: boolean,
  ) => invoke<string>("enqueue_download", { connectionId, remotePath, localPath, speedLimitBps, verifyChecksum }),
  listTransfers: () => invoke<TransferTask[]>("list_transfers"),
  pauseTransfer: (taskId: string) => invoke<void>("pause_transfer", { taskId }),
  resumeTransfer: (taskId: string) => invoke<void>("resume_transfer", { taskId }),
  cancelTransfer: (taskId: string) => invoke<void>("cancel_transfer", { taskId }),
  /** Re-queues a failed transfer; continues from where it left off when the
   *  destination still holds exactly that many bytes (SFTP/FTP), otherwise
   *  restarts it from scratch. */
  retryTransfer: (taskId: string) => invoke<void>("retry_transfer", { taskId }),
  pauseAllTransfers: () => invoke<void>("pause_all_transfers"),
  resumeAllTransfers: () => invoke<void>("resume_all_transfers"),
  cancelAllTransfers: () => invoke<void>("cancel_all_transfers"),
  reorderTransfer: (taskId: string, newIndex: number) => invoke<void>("reorder_transfer", { taskId, newIndex }),
  prioritizeTransfer: (taskId: string) => invoke<void>("prioritize_transfer", { taskId }),
  setMaxConcurrentTransfers: (count: number) => invoke<void>("set_max_concurrent_transfers", { count }),
  setGlobalBandwidthLimit: (bytesPerSec: number) =>
    invoke<void>("set_global_bandwidth_limit", { bytesPerSec }),
  setTransferBandwidthLimit: (taskId: string, bytesPerSec: number) =>
    invoke<void>("set_transfer_bandwidth_limit", { taskId, bytesPerSec }),
};

/** True when running inside the Tauri shell; false in a plain browser tab. */
export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
