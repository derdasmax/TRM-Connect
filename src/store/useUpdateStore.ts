import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { checkForUpdate, relaunch, type Update } from "../lib/updater";
import { api } from "../lib/api";
import { useSettingsStore } from "./useSettingsStore";
import { useWhatsNewStore } from "./useWhatsNewStore";
import { applyUpdateV2, checkForUpdateV2, downloadAndStageUpdateV2, type UpdateV2Info } from "../lib/updaterV2";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  /** Available, but the user chose "Skip this version" - never shown as
   *  an alert (titlebar pill, silent-check prompt) unless they open
   *  Settings > Updates themselves. */
  | "skipped"
  | "downloading"
  /** Downloaded and signature-verified, waiting for the configured
   *  install-timing moment (or the countdown dialog) before `install()`
   *  actually runs - there is deliberately no visible installer window at
   *  any point in this flow; see Settings -> Updates for the timing. */
  | "downloaded"
  /** `install()` is running. On Windows this normally ends the process
   *  before this state is ever seen for long. */
  | "installing"
  | "up-to-date"
  /** The update feed exists in config but GitHub has no published release yet. */
  | "no-release"
  | "error";

/**
 * The updater plugin only ever hands back raw Rust error strings. These are
 * the ones that actually occur against a GitHub Releases feed, mapped to
 * something the user can act on. The raw text is still kept (`errorDetail`)
 * and shown on demand in Settings > Updates.
 */
function describeUpdaterError(raw: string): { status: "no-release" | "error"; message: string } {
  const s = raw.toLowerCase();
  if (s.includes("valid release json") || s.includes("404") || s.includes("not found")) {
    return { status: "no-release", message: "No release has been published on GitHub yet." };
  }
  if (s.includes("signature") || s.includes("minisign") || s.includes("pubkey") || s.includes("public key")) {
    return {
      status: "error",
      message: "The update's signature doesn't match this app's key, so it was rejected for safety.",
    };
  }
  if (s.includes("platform") || s.includes("target")) {
    return { status: "error", message: "The latest release has no Windows build in its update file." };
  }
  if (s.includes("dns") || s.includes("connect") || s.includes("network") || s.includes("timed out") || s.includes("tls")) {
    return { status: "error", message: "Couldn't reach GitHub. Check your internet connection and try again." };
  }
  if (s.includes("permission") || s.includes("access is denied") || s.includes("elevation") || s.includes("cancel")) {
    return { status: "error", message: "The installer wasn't allowed to run. Confirm the Windows admin prompt to update." };
  }
  return { status: "error", message: "Couldn't complete the update." };
}

interface UpdateState {
  status: UpdateStatus;
  version: string | null;
  releaseNotes: string | null;
  /** RFC 3339 publish date from the update server, when it provided one. */
  releaseDate: string | null;
  /** 0-100, only meaningful while `status === "downloading"`. */
  downloadProgress: number;
  /** Total installer size in bytes, known only once a download has
   *  actually started (the update manifest itself carries no size field). */
  downloadSizeBytes: number | null;
  errorMessage: string | null;
  /** Raw error text from the updater plugin, for the "Details" disclosure. */
  errorDetail: string | null;
  /** Whether the countdown dialog should be shown right now - set by the
   *  update scheduler (see `src/lib/updateScheduler.ts`) once a silently
   *  downloaded update reaches its configured install moment. */
  countdownOpen: boolean;
  /** The live `Update` handle from the last successful stable-channel
   *  check - kept around only so `download`/`install` can be called on it
   *  later; never read by the UI directly. */
  _update: Update | null;
  /** Set instead of `_update` when the pending update came from the beta
   *  channel's own check (see commands/beta_update.rs) - there is no
   *  `Update` resource on the JS side for that path, only this id. */
  _betaUpdateId: string | null;
  /** Set instead of either of the above when the pending update came from
   *  the "seamless switch" system (updater_v2) - checked first, on every
   *  channel, since that's the mechanism every 1.2.0+ install actually
   *  uses; `_update`/`_betaUpdateId` only ever end up set for whatever a
   *  pre-1.2.0 install's old tauri-plugin-updater feed finds, as its one
   *  old-style catch-up update onto the version that first carries this
   *  mechanism. See updater_v2/mod.rs's doc comment. */
  _v2Info: UpdateV2Info | null;
  /** `silent`: background check on startup - a failure leaves the state
   *  idle instead of showing an error nobody asked for. */
  check: (opts?: { silent?: boolean }) => Promise<void>;
  /** Silently downloads and signature-verifies the pending update without
   *  installing it. Safe to call repeatedly; a no-op once already
   *  "downloaded" or "installing". */
  predownload: () => Promise<void>;
  /** Actually applies a downloaded update. `restartAfterInstall` defaults
   *  to the user's "auto-restart after update" setting. On Windows this
   *  normally exits the app immediately on success. */
  install: (opts?: { restartAfterInstall?: boolean }) => Promise<void>;
  relaunch: () => Promise<void>;
  reset: () => void;
  /** "Skip this version" - persists so it stays skipped across restarts,
   *  until a newer version is published. */
  skipVersion: () => void;
  /** "Install anyway" on a version that was previously skipped. */
  installSkipped: () => void;
  setCountdownOpen: (open: boolean) => void;
}

export const useUpdateStore = create<UpdateState>()((set, get) => ({
  status: "idle",
  version: null,
  releaseNotes: null,
  releaseDate: null,
  downloadProgress: 0,
  downloadSizeBytes: null,
  errorMessage: null,
  errorDetail: null,
  countdownOpen: false,
  _update: null,
  _betaUpdateId: null,
  _v2Info: null,

  check: async (opts) => {
    set({ status: "checking", errorMessage: null, errorDetail: null });
    const channel = useSettingsStore.getState().updateChannel;
    try {
      const v2 = await checkForUpdateV2(channel === "beta");
      if (v2) {
        const skipped = useSettingsStore.getState().skippedUpdateVersion === v2.version;
        set({
          status: skipped ? "skipped" : "available",
          version: v2.version,
          releaseNotes: useSettingsStore.getState().language === "de" ? v2.notesDe : v2.notesEn,
          releaseDate: v2.pubDate,
          downloadSizeBytes: v2.size,
          _update: null,
          _betaUpdateId: null,
          _v2Info: v2,
        });
        return;
      }

      if (channel === "beta") {
        const update = await api.checkBetaUpdate();
        if (update) {
          const skipped = useSettingsStore.getState().skippedUpdateVersion === update.version;
          set({
            status: skipped ? "skipped" : "available",
            version: update.version,
            releaseNotes: update.body,
            releaseDate: update.date,
            downloadSizeBytes: null,
            _update: null,
            _betaUpdateId: update.id,
            _v2Info: null,
          });
        } else {
          set({ status: "up-to-date", _update: null, _betaUpdateId: null, _v2Info: null });
        }
        return;
      }

      const update = await checkForUpdate();
      if (update) {
        const skipped = useSettingsStore.getState().skippedUpdateVersion === update.version;
        set({
          status: skipped ? "skipped" : "available",
          version: update.version,
          releaseNotes: update.body ?? null,
          releaseDate: update.date ?? null,
          downloadSizeBytes: null,
          _update: update,
          _betaUpdateId: null,
          _v2Info: null,
        });
      } else {
        set({ status: "up-to-date", _update: null, _betaUpdateId: null, _v2Info: null });
      }
    } catch (e) {
      const raw = String(e);
      if (opts?.silent) {
        set({ status: "idle", errorDetail: raw });
        return;
      }
      const { status, message } = describeUpdaterError(raw);
      set({ status, errorMessage: message, errorDetail: raw });
    }
  },

  predownload: async () => {
    const { status, _update: update, _betaUpdateId: betaUpdateId, _v2Info: v2Info } = get();
    if (!update && !betaUpdateId && !v2Info) return;
    if (status === "downloaded" || status === "installing") return;
    set({ status: "downloading", downloadProgress: 0, errorMessage: null, errorDetail: null });
    let contentLength = 0;
    let downloaded = 0;
    try {
      if (v2Info) {
        const unlisten = await listen<{ downloaded: number; total: number }>("update-v2://download-progress", (event) => {
          set({ downloadSizeBytes: event.payload.total, downloadProgress: Math.min(100, Math.round((event.payload.downloaded / event.payload.total) * 100)) });
        });
        try {
          await downloadAndStageUpdateV2(useSettingsStore.getState().updateChannel === "beta");
        } finally {
          unlisten();
        }
      } else if (betaUpdateId) {
        const unlisten = await listen<{ chunk: number; total: number | null }>("beta-update://progress", (event) => {
          contentLength = event.payload.total ?? contentLength;
          downloaded += event.payload.chunk;
          if (contentLength > 0) {
            set({ downloadSizeBytes: contentLength, downloadProgress: Math.min(100, Math.round((downloaded / contentLength) * 100)) });
          }
        });
        try {
          await api.downloadBetaUpdate(betaUpdateId);
        } finally {
          unlisten();
        }
      } else if (update) {
        await update.download((event) => {
          switch (event.event) {
            case "Started":
              contentLength = event.data.contentLength ?? 0;
              if (contentLength > 0) set({ downloadSizeBytes: contentLength });
              break;
            case "Progress":
              downloaded += event.data.chunkLength;
              if (contentLength > 0) {
                set({ downloadProgress: Math.min(100, Math.round((downloaded / contentLength) * 100)) });
              }
              break;
            case "Finished":
              set({ downloadProgress: 100 });
              break;
          }
        });
      }
      set({ status: "downloaded" });
    } catch (e) {
      const raw = String(e);
      set({ status: "error", errorMessage: describeUpdaterError(raw).message, errorDetail: raw });
    }
  },

  install: async (opts) => {
    const { _update: update, _betaUpdateId: betaUpdateId, _v2Info: v2Info, version, releaseNotes, status } = get();
    if (status !== "downloaded") return;
    if (!update && !betaUpdateId && !v2Info) return;
    const restartAfterInstall = opts?.restartAfterInstall ?? useSettingsStore.getState().autoRestartAfterUpdate;
    set({ status: "installing", countdownOpen: false });
    try {
      // Carried across the relaunch so the new version's first start can
      // show "What's new" with these exact notes - see useWhatsNewStore.
      if (version) useWhatsNewStore.getState().setPending(version, releaseNotes);
      if (v2Info) {
        // The seamless switch always restarts, by its very nature - there
        // is no "install now, relaunch later" split on this path the way
        // the old installer-based flow has (restartAfterInstall is
        // meaningless here; the old window hides the moment the new one
        // reports ready, not on some separate later trigger).
        await applyUpdateV2(v2Info.version);
        return;
      }
      // Marks this version as "attempting to boot" so App.tsx's startup
      // effect can detect two back-to-back crashes after it - see
      // confirmBootSuccess / registerBootAttempt in useSettingsStore. Only
      // meaningful for the old installer-based path - the seamless switch
      // has its own, more thorough crash-loop guard (updater_v2::guardian)
      // that runs before this JS even starts.
      if (version) useSettingsStore.getState().setPendingUpdateVersion(version);
      if (betaUpdateId) {
        await api.installBetaUpdate(betaUpdateId, restartAfterInstall);
      } else if (update) {
        await update.install({ restartAfterInstall });
      }
      // On Windows the quiet NSIS installer usually closes the app before
      // this line runs; if it doesn't (restartAfterInstall: false, or a
      // non-Windows OS), the caller is responsible for calling relaunch().
    } catch (e) {
      const raw = String(e);
      set({ status: "error", errorMessage: describeUpdaterError(raw).message, errorDetail: raw });
    }
  },

  relaunch: async () => {
    await relaunch();
  },

  skipVersion: () => {
    const version = get().version;
    if (!version) return;
    useSettingsStore.getState().setSkippedUpdateVersion(version);
    set({ status: "skipped" });
  },

  installSkipped: () => set({ status: "available" }),

  setCountdownOpen: (countdownOpen) => set({ countdownOpen }),

  reset: () =>
    set({
      status: "idle",
      version: null,
      releaseNotes: null,
      releaseDate: null,
      downloadProgress: 0,
      downloadSizeBytes: null,
      errorMessage: null,
      errorDetail: null,
      countdownOpen: false,
      _update: null,
      _betaUpdateId: null,
      _v2Info: null,
    }),
}));
