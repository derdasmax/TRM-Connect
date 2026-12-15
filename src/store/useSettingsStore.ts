import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, isTauri } from "../lib/api";
import { setI18nLanguage, type AppLanguage } from "../i18n";
import { defaultQuickAccessPins, type QuickAccessPin, type QuickAccessPosition } from "../lib/types";

export type ThemeMode = "dark" | "light" | "system";
export type AccentColor = "violet" | "blue" | "emerald" | "rose" | "amber" | "cyan";

interface SettingsState {
  theme: ThemeMode;
  /** "system" resolves to German when the Windows UI language is German,
   *  English otherwise - see `src/i18n/index.ts`. */
  language: AppLanguage;
  accentColor: AccentColor;
  reduceMotion: boolean;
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
  setTransferQueueCollapsed: (v: boolean) => void;
  setGlobalBandwidthLimitBps: (v: number) => void;
  setMaxConcurrentTransfers: (v: number) => void;
  setVerifyChecksumsDefault: (v: boolean) => void;
  setConfirmBeforeDelete: (v: boolean) => void;
  setAutoCheckForUpdates: (v: boolean) => void;
  setExternalEditorPath: (v: string) => void;
  setSkippedUpdateVersion: (v: string | null) => void;
  setUpdateChannel: (v: "stable" | "beta") => void;
  setNavSidebarExpanded: (v: boolean) => void;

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
      transferQueueCollapsed: false,
      globalBandwidthLimitBps: 0,
      maxConcurrentTransfers: 3,
      verifyChecksumsDefault: false,
      confirmBeforeDelete: true,
      autoCheckForUpdates: true,
      externalEditorPath: "",
      skippedUpdateVersion: null,
      updateChannel: "stable",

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
      setTransferQueueCollapsed: (transferQueueCollapsed) => set({ transferQueueCollapsed }),
      setGlobalBandwidthLimitBps: (globalBandwidthLimitBps) => set({ globalBandwidthLimitBps }),
      setMaxConcurrentTransfers: (v) => set({ maxConcurrentTransfers: Math.max(1, Math.min(10, v)) }),
      setVerifyChecksumsDefault: (verifyChecksumsDefault) => set({ verifyChecksumsDefault }),
      setConfirmBeforeDelete: (confirmBeforeDelete) => set({ confirmBeforeDelete }),
      setAutoCheckForUpdates: (autoCheckForUpdates) => set({ autoCheckForUpdates }),
      setExternalEditorPath: (externalEditorPath) => set({ externalEditorPath }),
      setSkippedUpdateVersion: (skippedUpdateVersion) => set({ skippedUpdateVersion }),
      setUpdateChannel: (updateChannel) => set({ updateChannel }),
      setNavSidebarExpanded: (navSidebarExpanded) => set({ navSidebarExpanded }),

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
      version: 7,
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
