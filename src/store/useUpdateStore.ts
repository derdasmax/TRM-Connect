import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { checkForUpdate, relaunch, type Update } from "../lib/updater";
import { api } from "../lib/api";
import { useSettingsStore } from "./useSettingsStore";
import { useWhatsNewStore } from "./useWhatsNewStore";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  /** Available, but the user chose "Skip this version" - never shown as
   *  an alert (titlebar pill, silent-check prompt) unless they open
   *  Settings > Updates themselves. */
  | "skipped"
  | "downloading"
  | "ready"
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
  /** The live `Update` handle from the last successful stable-channel
   *  check - kept around only so `downloadAndInstall` can be called on it
   *  later; never read by the UI directly. */
  _update: Update | null;
  /** Set instead of `_update` when the pending update came from the beta
   *  channel's own check (see commands/beta_update.rs) - there is no
   *  `Update` resource on the JS side for that path, only this id. */
  _betaUpdateId: string | null;
  /** `silent`: background check on startup - a failure leaves the state
   *  idle instead of showing an error nobody asked for. */
  check: (opts?: { silent?: boolean }) => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  relaunch: () => Promise<void>;
  reset: () => void;
  /** "Skip this version" - persists so it stays skipped across restarts,
   *  until a newer version is published. */
  skipVersion: () => void;
  /** "Install anyway" on a version that was previously skipped. */
  installSkipped: () => void;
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
  _update: null,
  _betaUpdateId: null,

  check: async (opts) => {
    set({ status: "checking", errorMessage: null, errorDetail: null });
    const channel = useSettingsStore.getState().updateChannel;
    try {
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
          });
        } else {
          set({ status: "up-to-date", _update: null, _betaUpdateId: null });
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
        });
      } else {
        set({ status: "up-to-date", _update: null, _betaUpdateId: null });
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

  downloadAndInstall: async () => {
    const { _update: update, _betaUpdateId: betaUpdateId, version, releaseNotes } = get();
    if (!update && !betaUpdateId) return;
    set({ status: "downloading", downloadProgress: 0 });
    let contentLength = 0;
    let downloaded = 0;
    try {
      if (betaUpdateId) {
        const unlisten = await listen<{ chunk: number; total: number | null }>("beta-update://progress", (event) => {
          contentLength = event.payload.total ?? contentLength;
          downloaded += event.payload.chunk;
          if (contentLength > 0) {
            set({ downloadSizeBytes: contentLength, downloadProgress: Math.min(100, Math.round((downloaded / contentLength) * 100)) });
          }
        });
        try {
          await api.downloadAndInstallBetaUpdate(betaUpdateId);
        } finally {
          unlisten();
        }
      } else if (update) {
        await update.downloadAndInstall((event) => {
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
      // Carried across the relaunch so the new version's first start can
      // show "What's new" with these exact notes - see useWhatsNewStore.
      if (version) useWhatsNewStore.getState().setPending(version, releaseNotes);
      // On Windows the passive NSIS installer usually closes the app before
      // this line runs; if it doesn't, a restart finishes the install.
      set({ status: "ready" });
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
      _update: null,
      _betaUpdateId: null,
    }),
}));
