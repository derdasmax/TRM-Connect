import { create } from "zustand";
import { checkForUpdate, relaunch, type Update } from "../lib/updater";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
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
  /** 0-100, only meaningful while `status === "downloading"`. */
  downloadProgress: number;
  errorMessage: string | null;
  /** Raw error text from the updater plugin, for the "Details" disclosure. */
  errorDetail: string | null;
  /** The live `Update` handle from the last successful check - kept around
   *  only so `downloadAndInstall` can be called on it later; never read by
   *  the UI directly. */
  _update: Update | null;
  /** `silent`: background check on startup - a failure leaves the state
   *  idle instead of showing an error nobody asked for. */
  check: (opts?: { silent?: boolean }) => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  relaunch: () => Promise<void>;
  reset: () => void;
}

export const useUpdateStore = create<UpdateState>()((set, get) => ({
  status: "idle",
  version: null,
  releaseNotes: null,
  downloadProgress: 0,
  errorMessage: null,
  errorDetail: null,
  _update: null,

  check: async (opts) => {
    set({ status: "checking", errorMessage: null, errorDetail: null });
    try {
      const update = await checkForUpdate();
      if (update) {
        set({ status: "available", version: update.version, releaseNotes: update.body ?? null, _update: update });
      } else {
        set({ status: "up-to-date", _update: null });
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
    const update = get()._update;
    if (!update) return;
    set({ status: "downloading", downloadProgress: 0 });
    let contentLength = 0;
    let downloaded = 0;
    try {
      await update.downloadAndInstall((event) => {
        switch (event.event) {
          case "Started":
            contentLength = event.data.contentLength ?? 0;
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

  reset: () => set({ status: "idle", version: null, releaseNotes: null, downloadProgress: 0, errorMessage: null, errorDetail: null, _update: null }),
}));
