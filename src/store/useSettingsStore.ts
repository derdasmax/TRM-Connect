import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, isTauri } from "../lib/api";
import { setI18nLanguage, type AppLanguage } from "../i18n";
import { defaultQuickAccessPins, type QuickAccessPin, type QuickAccessPosition } from "../lib/types";
import { defaultCommandSnippets, type CommandSnippet } from "../lib/snippets";

export type ThemeMode = "dark" | "light" | "system";
export type AccentColor = "violet" | "blue" | "emerald" | "rose" | "amber" | "cyan";

interface SettingsState {
  theme: ThemeMode;
  /** "system" resolves to German when the Windows UI language is German,
   *  English otherwise - see `src/i18n/index.ts`. */
  language: AppLanguage;
  accentColor: AccentColor;
  reduceMotion: boolean;
  /** The branded startup animation (Settings -> Appearance). Off shows a
   *  brief static logo fade instead - same as `reduceMotion`, but a
   *  separate switch since someone may want full motion elsewhere in the
   *  app while skipping the one animation they'll see every single launch. */
  splashAnimationEnabled: boolean;
  transferQueueCollapsed: boolean;
  /** Bandwidth cap shared by every active transfer, in bytes/sec; 0 = unlimited. */
  globalBandwidthLimitBps: number;
  /** How many queued transfers run at once - lets many small files move
   *  in parallel instead of strictly one at a time. */
  maxConcurrentTransfers: number;
  /** Default for new transfers' "verify checksum after transfer" option. */
  verifyChecksumsDefault: boolean;
  /** Whether to ask for confirmation before deleting files. Off once the user checks "don't ask again". */
  confirmBeforeDelete: boolean;
  /** When true, a remote delete moves the item into a `.trm-trash` folder
   *  next to it (see `usePane.removeSelected`) instead of removing it
   *  outright - restorable until auto-emptied or deleted again from there. */
  useRemoteTrash: boolean;
  /** Days a trashed item is kept before the next connect's auto-empty pass
   *  removes it for good; 0 disables auto-empty entirely. */
  trashRetentionDays: number;
  /** User-editable reusable shell commands, run in the active SSH terminal
   *  from the Command Palette or Settings -> Snippets - see `src/lib/snippets.ts`. */
  commandSnippets: CommandSnippet[];
  /** Closing the window hides it to the tray instead of quitting - only
   *  the tray menu's own "Quit" (or this being off) actually exits. */
  keepRunningInTray: boolean;
  /** Mirrors the OS autostart entry (tauri-plugin-autostart) - kept here
   *  too so Settings can show its state without an async round-trip on
   *  every render; `initTrayEffects` is what actually calls enable/disable. */
  startWithWindows: boolean;
  /** Toggles the main window's visibility from anywhere - see `src/lib/tray.ts`. */
  trayGlobalHotkey: string;
  /** Shown once, the first time closing the window actually hides it to
   *  the tray rather than quitting, so the user isn't left wondering where
   *  the app went. */
  trayFirstUseNoticeShown: boolean;
  /** Silently check GitHub Releases for a newer build right after the splash screen closes. */
  autoCheckForUpdates: boolean;
  /** Editor binary path for "Open in external editor" on a remote file;
   *  empty string means "use the OS default program" for that file type. */
  externalEditorPath: string;
  /** Set by "Skip this version" in Settings -> Updates; suppresses that
   *  exact version from ever showing as available again, until a newer
   *  one is published. */
  skippedUpdateVersion: string | null;
  /** "beta" also checks GitHub pre-releases (via a separate latest-beta.json
   *  feed), not just stable releases. */
  updateChannel: "stable" | "beta";
  /** How often the silent background check runs, in hours. */
  updateCheckIntervalHours: number;
  /** When a silently pre-downloaded update actually gets installed:
   *  "immediately" prompts right after the download finishes, "whenIdle"
   *  waits until no transfer is running, "onClose" installs as the app is
   *  about to quit, "nightly" waits for `nightlyUpdateTime` the next time
   *  it occurs. All four still show the countdown dialog first. */
  updateInstallTiming: "immediately" | "whenIdle" | "onClose" | "nightly";
  /** 24h "HH:mm" local time used when `updateInstallTiming === "nightly"`. */
  nightlyUpdateTime: string;
  /** Whether the app restarts itself right after a silent install finishes,
   *  vs. just applying it the next time the user quits and reopens. */
  autoRestartAfterUpdate: boolean;
  /** The version this install last confirmed it booted into successfully -
   *  used only to detect a bad update (see `pendingUpdateBootAttempts`). */
  lastKnownGoodVersion: string | null;
  /** Set right before relaunching into a freshly installed update, cleared
   *  once that version finishes starting up cleanly. If it is still set
   *  the *next* time this same version starts, that means the previous
   *  attempt crashed before confirming - see `confirmBootSuccess`. */
  pendingUpdateVersion: string | null;
  pendingUpdateBootAttempts: number;
  /** Set once a version has failed to confirm a clean boot twice in a row;
   *  shown in Settings -> Updates with a link to reinstall an older,
   *  known-good release from GitHub. */
  badUpdateVersion: string | null;

  quickAccessPins: QuickAccessPin[];
  quickAccessVisible: boolean;
  quickAccessPosition: QuickAccessPosition;
  quickAccessShowLabels: boolean;
  /** Sidebar width in px, only meaningful when `quickAccessPosition === "sidebar"`; dragged between 180-320. */
  quickAccessSidebarWidth: number;
  quickAccessSidebarCollapsed: boolean;

  /** Win11-redesign navigation sidebar: expanded shows icon + label
   *  (220px), collapsed shows icons only (60px). Distinct from the older
   *  Quick Access sidebar above - kept separate rather than merged, to
   *  avoid touching that feature's own positioning logic. */
  navSidebarExpanded: boolean;

  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: AppLanguage) => void;
  setAccentColor: (color: AccentColor) => void;
  setReduceMotion: (v: boolean) => void;
  setSplashAnimationEnabled: (v: boolean) => void;
  setTransferQueueCollapsed: (v: boolean) => void;
  setGlobalBandwidthLimitBps: (v: number) => void;
  setMaxConcurrentTransfers: (v: number) => void;
  setVerifyChecksumsDefault: (v: boolean) => void;
  setConfirmBeforeDelete: (v: boolean) => void;
  setUseRemoteTrash: (v: boolean) => void;
  setTrashRetentionDays: (v: number) => void;
  setCommandSnippets: (v: CommandSnippet[]) => void;
  addCommandSnippet: (v: CommandSnippet) => void;
  removeCommandSnippet: (id: string) => void;
  updateCommandSnippet: (id: string, patch: Partial<CommandSnippet>) => void;
  setKeepRunningInTray: (v: boolean) => void;
  setStartWithWindows: (v: boolean) => void;
  setTrayGlobalHotkey: (v: string) => void;
  setTrayFirstUseNoticeShown: (v: boolean) => void;
  setAutoCheckForUpdates: (v: boolean) => void;
  setExternalEditorPath: (v: string) => void;
  setSkippedUpdateVersion: (v: string | null) => void;
  setUpdateChannel: (v: "stable" | "beta") => void;
  setNavSidebarExpanded: (v: boolean) => void;
  setUpdateCheckIntervalHours: (v: number) => void;
  setUpdateInstallTiming: (v: SettingsState["updateInstallTiming"]) => void;
  setNightlyUpdateTime: (v: string) => void;
  setAutoRestartAfterUpdate: (v: boolean) => void;
  setPendingUpdateVersion: (v: string | null) => void;
  /** Called once this run of the app has confirmed it started up cleanly -
   *  records this version as known-good and resets the crash counter. */
  confirmBootSuccess: (version: string) => void;
  /** Called at startup when `pendingUpdateVersion` is already this run's
   *  version, i.e. the *previous* run never confirmed success. Returns
   *  true once that has happened twice, marking the version bad. */
  registerBootAttempt: (version: string) => boolean;
  clearBadUpdateVersion: () => void;

  setQuickAccessPins: (pins: QuickAccessPin[]) => void;
  addQuickAccessPin: (pin: QuickAccessPin) => void;
  removeQuickAccessPin: (id: string) => void;
  updateQuickAccessPin: (id: string, patch: Partial<QuickAccessPin>) => void;
  reorderQuickAccessPins: (fromId: string, toIndex: number) => void;
  setQuickAccessVisible: (v: boolean) => void;
  setQuickAccessPosition: (p: QuickAccessPosition) => void;
  setQuickAccessShowLabels: (v: boolean) => void;
  setQuickAccessSidebarWidth: (v: number) => void;
  setQuickAccessSidebarCollapsed: (v: boolean) => void;
  resetQuickAccessToDefault: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: "dark",
      language: "system",
      accentColor: "blue",
      reduceMotion: false,
      splashAnimationEnabled: true,
      transferQueueCollapsed: false,
      globalBandwidthLimitBps: 0,
      maxConcurrentTransfers: 3,
      verifyChecksumsDefault: false,
      confirmBeforeDelete: true,
      useRemoteTrash: true,
      trashRetentionDays: 30,
      commandSnippets: defaultCommandSnippets(),
      keepRunningInTray: true,
      startWithWindows: false,
      trayGlobalHotkey: "CommandOrControl+Alt+T",
      trayFirstUseNoticeShown: false,
      autoCheckForUpdates: true,
      externalEditorPath: "",
      skippedUpdateVersion: null,
      updateChannel: "stable",
      updateCheckIntervalHours: 4,
      updateInstallTiming: "whenIdle",
      nightlyUpdateTime: "03:00",
      autoRestartAfterUpdate: true,
      lastKnownGoodVersion: null,
      pendingUpdateVersion: null,
      pendingUpdateBootAttempts: 0,
      badUpdateVersion: null,

      quickAccessPins: defaultQuickAccessPins(),
      quickAccessVisible: true,
      quickAccessPosition: "top",
      quickAccessShowLabels: true,
      quickAccessSidebarWidth: 220,
      quickAccessSidebarCollapsed: false,
      navSidebarExpanded: true,

      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setAccentColor: (accentColor) => set({ accentColor }),
      setReduceMotion: (reduceMotion) => set({ reduceMotion }),
      setSplashAnimationEnabled: (splashAnimationEnabled) => set({ splashAnimationEnabled }),
      setTransferQueueCollapsed: (transferQueueCollapsed) => set({ transferQueueCollapsed }),
      setGlobalBandwidthLimitBps: (globalBandwidthLimitBps) => set({ globalBandwidthLimitBps }),
      setMaxConcurrentTransfers: (v) => set({ maxConcurrentTransfers: Math.max(1, Math.min(10, v)) }),
      setVerifyChecksumsDefault: (verifyChecksumsDefault) => set({ verifyChecksumsDefault }),
      setConfirmBeforeDelete: (confirmBeforeDelete) => set({ confirmBeforeDelete }),
      setUseRemoteTrash: (useRemoteTrash) => set({ useRemoteTrash }),
      setTrashRetentionDays: (v) => set({ trashRetentionDays: Math.max(0, Math.min(365, v)) }),
      setCommandSnippets: (commandSnippets) => set({ commandSnippets }),
      addCommandSnippet: (snippet) => set((s) => ({ commandSnippets: [...s.commandSnippets, snippet] })),
      removeCommandSnippet: (id) => set((s) => ({ commandSnippets: s.commandSnippets.filter((sn) => sn.id !== id) })),
      updateCommandSnippet: (id, patch) =>
        set((s) => ({ commandSnippets: s.commandSnippets.map((sn) => (sn.id === id ? { ...sn, ...patch } : sn)) })),
      setKeepRunningInTray: (keepRunningInTray) => set({ keepRunningInTray }),
      setStartWithWindows: (startWithWindows) => set({ startWithWindows }),
      setTrayGlobalHotkey: (trayGlobalHotkey) => set({ trayGlobalHotkey }),
      setTrayFirstUseNoticeShown: (trayFirstUseNoticeShown) => set({ trayFirstUseNoticeShown }),
      setAutoCheckForUpdates: (autoCheckForUpdates) => set({ autoCheckForUpdates }),
      setExternalEditorPath: (externalEditorPath) => set({ externalEditorPath }),
      setSkippedUpdateVersion: (skippedUpdateVersion) => set({ skippedUpdateVersion }),
      setUpdateChannel: (updateChannel) => set({ updateChannel }),
      setNavSidebarExpanded: (navSidebarExpanded) => set({ navSidebarExpanded }),
      setUpdateCheckIntervalHours: (v) => set({ updateCheckIntervalHours: Math.max(1, Math.min(24, v)) }),
      setUpdateInstallTiming: (updateInstallTiming) => set({ updateInstallTiming }),
      setNightlyUpdateTime: (nightlyUpdateTime) => set({ nightlyUpdateTime }),
      setAutoRestartAfterUpdate: (autoRestartAfterUpdate) => set({ autoRestartAfterUpdate }),
      setPendingUpdateVersion: (pendingUpdateVersion) => set({ pendingUpdateVersion, pendingUpdateBootAttempts: 0 }),
      confirmBootSuccess: (version) =>
        set({ lastKnownGoodVersion: version, pendingUpdateVersion: null, pendingUpdateBootAttempts: 0 }),
      registerBootAttempt: (version) => {
        let becameBad = false;
        set((s) => {
          if (s.pendingUpdateVersion !== version) return {};
          const attempts = s.pendingUpdateBootAttempts + 1;
          if (attempts >= 2) {
            becameBad = true;
            return { pendingUpdateBootAttempts: attempts, badUpdateVersion: version, pendingUpdateVersion: null };
          }
          return { pendingUpdateBootAttempts: attempts };
        });
        return becameBad;
      },
      clearBadUpdateVersion: () => set({ badUpdateVersion: null }),

      setQuickAccessPins: (quickAccessPins) => set({ quickAccessPins }),
      addQuickAccessPin: (pin) => set((s) => ({ quickAccessPins: [...s.quickAccessPins, pin] })),
      removeQuickAccessPin: (id) => set((s) => ({ quickAccessPins: s.quickAccessPins.filter((p) => p.id !== id) })),
      updateQuickAccessPin: (id, patch) =>
        set((s) => ({ quickAccessPins: s.quickAccessPins.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      reorderQuickAccessPins: (fromId, toIndex) =>
        set((s) => {
          const pins = [...s.quickAccessPins];
          const fromIndex = pins.findIndex((p) => p.id === fromId);
          if (fromIndex === -1) return {};
          const [moved] = pins.splice(fromIndex, 1);
          pins.splice(Math.max(0, Math.min(toIndex, pins.length)), 0, moved);
          return { quickAccessPins: pins };
        }),
      setQuickAccessVisible: (quickAccessVisible) => set({ quickAccessVisible }),
      setQuickAccessPosition: (quickAccessPosition) => set({ quickAccessPosition }),
      setQuickAccessShowLabels: (quickAccessShowLabels) => set({ quickAccessShowLabels }),
      setQuickAccessSidebarWidth: (v) => set({ quickAccessSidebarWidth: Math.max(180, Math.min(320, v)) }),
      setQuickAccessSidebarCollapsed: (quickAccessSidebarCollapsed) => set({ quickAccessSidebarCollapsed }),
      resetQuickAccessToDefault: () => set({ quickAccessPins: defaultQuickAccessPins() }),
    }),
    {
      name: "trm-connect.settings",
      version: 12,
      migrate: migrateSettings,
    },
  ),
);

// v1 -> v2: the default accent moved from a generic violet to Windows Blue
// (#0078d4) for the Fluent/Win11 redesign. Only installs that never touched
// the setting (still sitting on the old "violet" default) get carried
// forward - a deliberate pick of violet is just a regular accent choice
// and stays untouched by a version bump.
// v2 -> v3: introduces the Quick Access bar - every existing install gets
// seeded with the same default pin set a first-run install would get.
// v3 -> v4: introduces the configurable external-editor path.
// v4 -> v5: introduces the language setting - every existing install
// defaults to "system" (same first-run behavior, just now explicit).
// v5 -> v6: introduces skip-this-version and the update channel setting.
// v6 -> v7: introduces the configurable parallel-transfer count.
// v7 -> v8: introduces silent-update scheduling (check interval, install
// timing, nightly time, auto-restart) and update-crash / session-restore
// bookkeeping.
// v8 -> v9: introduces the remote trash (on by default) and its retention.
// v9 -> v10: introduces command snippets, seeded with a few examples.
// v10 -> v11: introduces the tray icon's own settings (keep running in
// tray, start with Windows, global hotkey, first-use notice).
// Exported (rather than inlined in the `persist` config above) so it can
// be unit-tested directly against a fake pre-migration state, without
// spinning up the whole store.
export function migrateSettings(persisted: unknown): SettingsState {
  const state = persisted as SettingsState;
  if (state.accentColor === "violet") state.accentColor = "blue";
  if (!state.quickAccessPins) state.quickAccessPins = defaultQuickAccessPins();
  if (state.quickAccessVisible === undefined) state.quickAccessVisible = true;
  if (!state.quickAccessPosition) state.quickAccessPosition = "top";
  if (state.quickAccessShowLabels === undefined) state.quickAccessShowLabels = true;
  if (!state.quickAccessSidebarWidth) state.quickAccessSidebarWidth = 220;
  if (state.quickAccessSidebarCollapsed === undefined) state.quickAccessSidebarCollapsed = false;
  if (state.externalEditorPath === undefined) state.externalEditorPath = "";
  if (!state.language) state.language = "system";
  if (state.skippedUpdateVersion === undefined) state.skippedUpdateVersion = null;
  if (!state.updateChannel) state.updateChannel = "stable";
  if (!state.maxConcurrentTransfers) state.maxConcurrentTransfers = 3;
  if (state.navSidebarExpanded === undefined) state.navSidebarExpanded = true;
  if (!state.updateCheckIntervalHours) state.updateCheckIntervalHours = 4;
  if (!state.updateInstallTiming) state.updateInstallTiming = "whenIdle";
  if (!state.nightlyUpdateTime) state.nightlyUpdateTime = "03:00";
  if (state.autoRestartAfterUpdate === undefined) state.autoRestartAfterUpdate = true;
  if (state.lastKnownGoodVersion === undefined) state.lastKnownGoodVersion = null;
  if (state.pendingUpdateVersion === undefined) state.pendingUpdateVersion = null;
  if (state.pendingUpdateBootAttempts === undefined) state.pendingUpdateBootAttempts = 0;
  if (state.badUpdateVersion === undefined) state.badUpdateVersion = null;
  if (state.useRemoteTrash === undefined) state.useRemoteTrash = true;
  if (!state.trashRetentionDays) state.trashRetentionDays = 30;
  if (!state.commandSnippets) state.commandSnippets = defaultCommandSnippets();
  if (state.keepRunningInTray === undefined) state.keepRunningInTray = true;
  if (state.startWithWindows === undefined) state.startWithWindows = false;
  if (!state.trayGlobalHotkey) state.trayGlobalHotkey = "CommandOrControl+Alt+T";
  if (state.trayFirstUseNoticeShown === undefined) state.trayFirstUseNoticeShown = false;
  // v11 -> v12: new SplashScreen (Teil B) + autostart-to-tray option.
  if (state.splashAnimationEnabled === undefined) state.splashAnimationEnabled = true;
  return state;
}

function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  const resolved =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
  // Keeps the Mica tint in sync with the *resolved app theme*, not the raw
  // OS theme - otherwise a user running the app in light mode on a
  // dark-mode desktop (or vice versa) would get a Mica tint that fights
  // the rest of the UI.
  if (isTauri()) void getCurrentWindow().setTheme(resolved).catch(() => {});
}

export function initSettingsEffects() {
  applyTheme(useSettingsStore.getState().theme);
  document.documentElement.dataset.accent = useSettingsStore.getState().accentColor;
  document.documentElement.dataset.reduceMotion = String(useSettingsStore.getState().reduceMotion);
  void api.setGlobalBandwidthLimit(useSettingsStore.getState().globalBandwidthLimitBps).catch(() => {});
  void api.setMaxConcurrentTransfers(useSettingsStore.getState().maxConcurrentTransfers).catch(() => {});

  useSettingsStore.subscribe((state, prev) => {
    if (state.theme !== prev.theme) applyTheme(state.theme);
    if (state.accentColor !== prev.accentColor) {
      document.documentElement.dataset.accent = state.accentColor;
    }
    if (state.reduceMotion !== prev.reduceMotion) {
      document.documentElement.dataset.reduceMotion = String(state.reduceMotion);
    }
    if (state.globalBandwidthLimitBps !== prev.globalBandwidthLimitBps) {
      void api.setGlobalBandwidthLimit(state.globalBandwidthLimitBps).catch(() => {});
    }
    if (state.maxConcurrentTransfers !== prev.maxConcurrentTransfers) {
      void api.setMaxConcurrentTransfers(state.maxConcurrentTransfers).catch(() => {});
    }
    if (state.language !== prev.language) setI18nLanguage(state.language);
  });

  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", () => {
    if (useSettingsStore.getState().theme === "system") applyTheme("system");
  });
}
