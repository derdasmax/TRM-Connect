import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, PhysicalPosition, PhysicalSize } from "@tauri-apps/api/window";
import { isTauri } from "./api";
import { useTabsStore } from "../store/useTabsStore";
import { useHandoverSnapshotStore } from "../store/useHandoverSnapshotStore";
import { useSessionStore } from "../store/useSessionStore";

// Thin, typed wrappers around the `updater_v2` Tauri commands
// (src-tauri/src/commands/update_v2.rs) - the "seamless switch" update
// system that replaces tauri-plugin-updater's installer-driven flow from
// 1.2.0 on. See that file's module doc comment and
// src-tauri/src/updater_v2/mod.rs for what's genuinely verified here vs.
// real-but-untested-on-Windows.

export interface UpdateV2Info {
  version: string;
  notesEn: string;
  notesDe: string;
  pubDate: string;
  size: number;
}

export async function checkForUpdateV2(betaChannel: boolean): Promise<UpdateV2Info | null> {
  if (!isTauri()) return null;
  const raw = await invoke<{ version: string; notes_en: string; notes_de: string; pub_date: string; size: number } | null>(
    "check_for_update_v2",
    { betaChannel },
  );
  if (!raw) return null;
  return { version: raw.version, notesEn: raw.notes_en, notesDe: raw.notes_de, pubDate: raw.pub_date, size: raw.size };
}

/** Downloads and hash-verifies the package into the install directory's
 *  `update/staged.exe`; resolves with the version actually staged. Listen
 *  for `update-v2://download-progress` ({ downloaded, total }) for a
 *  progress bar. */
export function downloadAndStageUpdateV2(betaChannel: boolean): Promise<string> {
  return invoke<string>("download_and_stage_update_v2", { betaChannel });
}

interface HandoverWindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  monitor_id: string;
  maximized: boolean;
  minimized: boolean;
  in_tray: boolean;
}

interface HandoverTabState {
  tab_id: string;
  site_id: string | null;
  local_path: string;
  remote_path: string | null;
  selection: string[];
  scroll_offset_local: number;
  scroll_offset_remote: number;
  active_view: string;
}

interface HandoverPayloadWire {
  from_version: string;
  window: HandoverWindowState;
  tabs: HandoverTabState[];
  active_tab_id: string | null;
  queued_transfers: { task_id: string; status: string }[];
  blocking_tab_ids: string[];
}

/** Gathers the current window geometry + every open tab's own snapshot
 *  (see useHandoverSnapshotStore) into the wire format `apply_update_v2`
 *  forwards over the named pipe. A tab with its terminal open is listed
 *  in `blocking_tab_ids` - an open SSH shell session can't be hand off to
 *  a different process, so the new process shows it as "needs manual
 *  reconnect" rather than silently losing or faking continuity. */
async function captureHandoverPayload(): Promise<HandoverPayloadWire> {
  const win = getCurrentWindow();
  const [position, size, maximized, minimized] = await Promise.all([
    win.outerPosition(),
    win.outerSize(),
    win.isMaximized(),
    win.isMinimized(),
  ]);
  const snapshots = useHandoverSnapshotStore.getState().captureAll();
  const { activeTabId } = useTabsStore.getState();

  return {
    from_version: "", // overwritten by the Rust side with the actual running version
    window: {
      x: position.x,
      y: position.y,
      width: size.width,
      height: size.height,
      monitor_id: "",
      maximized,
      minimized,
      in_tray: false,
    },
    tabs: snapshots.map((s) => ({
      tab_id: s.tabId,
      site_id: s.siteId,
      local_path: s.localPath,
      remote_path: s.remotePath,
      selection: s.selection,
      scroll_offset_local: 0,
      scroll_offset_remote: 0,
      active_view: s.activeView,
    })),
    active_tab_id: activeTabId,
    queued_transfers: [],
    blocking_tab_ids: snapshots.filter((s) => s.terminalOpen).map((s) => s.tabId),
  };
}

/** The actual switch: swaps the staged exe into place, launches it with a
 *  one-time handover token, hands off the current window/tab state over a
 *  named pipe, and waits for the new process to report ready before this
 *  one exits. Rejects (without having exited) if the new process never
 *  reports ready in time - the caller's catch block is the UI's only
 *  signal that the update didn't go through. */
export async function applyUpdateV2(toVersion: string): Promise<void> {
  const payload = await captureHandoverPayload();
  await invoke<void>("apply_update_v2", { toVersion, statePayloadJson: JSON.stringify(payload) });
}

/** `null` unless this process is the *new* side of a handover - see
 *  `--handover-token` in updater_v2's doc comments. Call once, at startup,
 *  before deciding whether to show the splash screen (never show it here
 *  - see SplashScreen.tsx's own reduceMotion/isSeamlessUpdateRelaunch gate). */
export function handoverLaunchToken(): Promise<string | null> {
  if (!isTauri()) return Promise.resolve(null);
  return invoke<string | null>("handover_launch_token");
}

export interface ReceivedHandoverState {
  windowState: HandoverWindowState;
  tabs: HandoverTabState[];
  activeTabId: string | null;
  blockingTabIds: string[];
}

export async function receiveHandoverState(token: string): Promise<ReceivedHandoverState> {
  const json = await invoke<string>("receive_handover_state", { token });
  const payload = JSON.parse(json) as HandoverPayloadWire;
  return { windowState: payload.window, tabs: payload.tabs, activeTabId: payload.active_tab_id, blockingTabIds: payload.blocking_tab_ids };
}

export function reportHandoverReady(token: string): Promise<void> {
  return invoke<void>("report_handover_ready", { token });
}

/** Called once, at startup, before the first real render. If this process
 *  was launched as a handover's new side, restores the window's exact
 *  position/size (before the window is ever revealed - see
 *  revealWindowAfterFirstPaint - so there's no visible jump) and seeds
 *  the session-restore store with the previously-active tab's site/path.
 *
 *  Deliberately scoped down from the full multi-tab restoration the
 *  payload is capable of carrying: this pass only restores window
 *  geometry and the *active* tab's site/path, through the exact same
 *  "Reconnect to X?" banner a normal restart already shows (see
 *  ConnectionWorkspace's session-restore code) rather than reconnecting
 *  silently - reattaching mid-transfer or mid-auth without the user ever
 *  seeing it happen is exactly the kind of invisible state change Apple's
 *  Agency principle warns against. Restoring every background tab's own
 *  site/path/selection is a real gap for a future pass, not something
 *  silently dropped - the payload already carries it (see `tabs` above).
 *
 *  Returns `true` if this was a handover launch (so callers skip the
 *  splash and the "what's new" dialog), along with a function to call
 *  once the app has actually rendered, to report readiness back to the
 *  waiting old process. */
export async function applyIncomingHandoverIfAny(): Promise<{ isHandoverLaunch: boolean; reportReady: () => void }> {
  const token = await handoverLaunchToken();
  if (!token) {
    return { isHandoverLaunch: false, reportReady: () => {} };
  }

  try {
    const state = await receiveHandoverState(token);
    if (isTauri()) {
      const win = getCurrentWindow();
      await win.setPosition(new PhysicalPosition(state.windowState.x, state.windowState.y));
      await win.setSize(new PhysicalSize(state.windowState.width, state.windowState.height));
      if (state.windowState.maximized) await win.maximize();
    }
    const activeTab = state.tabs.find((t) => t.tab_id === state.activeTabId) ?? state.tabs[0];
    if (activeTab) {
      useSessionStore.getState().setLastLocalPath(activeTab.local_path);
      if (activeTab.site_id) useSessionStore.getState().setLastSite(activeTab.site_id, activeTab.remote_path);
    }
  } catch {
    // The old process may have exited, timed out, or never actually sent
    // anything - fall through to a normal cold start rather than blocking
    // the app on a handover that isn't going to complete.
  }

  return { isHandoverLaunch: true, reportReady: () => void reportHandoverReady(token).catch(() => {}) };
}

/** The "Zeitmaschine": up to 2 previously-confirmed-good versions this
 *  install can switch back to - see guardian::confirm_boot_success and
 *  swap::rollback_to_last_good on the Rust side. */
export function listTimeMachineVersions(): Promise<string[]> {
  if (!isTauri()) return Promise.resolve([]);
  return invoke<string[]>("list_time_machine_versions");
}

/** Switches to a previous version right now, by the user's own choice -
 *  same underlying mechanism as the crash-loop guardian's automatic
 *  rollback, just not gated on an actual crash. Exits this process on
 *  success; the caller's promise only resolves on failure. */
export function switchToPreviousVersion(version: string): Promise<void> {
  return invoke<void>("switch_to_previous_version", { version });
}

/** `true` for a 1.0.2-or-earlier `perMachine` install still sitting under
 *  Program Files - it needs the one-time move `migrateOffProgramFiles`
 *  performs before the seamless switch can work at all (self-swapping a
 *  file under Program Files needs admin elevation every time, which is
 *  exactly what this whole system exists to avoid). */
export function needsProgramFilesMigration(): Promise<boolean> {
  if (!isTauri()) return Promise.resolve(false);
  return invoke<boolean>("needs_program_files_migration");
}

/** Copies the install to `%LOCALAPPDATA%`, points a new Start Menu
 *  shortcut at it, and relaunches from there - no admin prompt, and the
 *  old Program Files copy is left alone (removing it is a separate,
 *  explicitly-confirmed, UAC-triggering step - not part of this pass,
 *  see updater_v2::migrate's own doc comment). Exits this process on
 *  success; the caller's promise only resolves on failure. */
export function migrateOffProgramFiles(): Promise<void> {
  return invoke<void>("migrate_off_program_files");
}
