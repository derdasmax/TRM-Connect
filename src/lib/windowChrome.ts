import { platform, version } from "@tauri-apps/plugin-os";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api, isTauri } from "./api";
import { getAppVersion } from "./updater";
import { useSettingsStore } from "../store/useSettingsStore";

/**
 * Mica is a Windows 11 (build >= 22000) DWM compositing effect configured
 * natively in `tauri.conf.json` (`windowEffects.effects: ["mica"]`) - Tauri
 * silently no-ops it on anything older. For the *page* to actually show
 * Mica through, though, its own background has to turn transparent (see
 * `body[data-mica-active]` in index.css); everywhere else (Windows 10,
 * Linux/macOS dev, the plain browser) needs to keep painting an opaque
 * fallback or the window would render as a transparent hole.
 */
export async function isWin11MicaSupported(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    if ((await platform()) !== "windows") return false;
    const v = await version();
    const build = Number.parseInt(v.split(".")[2] ?? "0", 10);
    return Number.isFinite(build) && build >= 22000;
  } catch {
    // os plugin unavailable or the call failed for any reason - fall back
    // to the safe, opaque rendering path rather than risk a transparent hole.
    return false;
  }
}

/** Sets `data-mica-active="true"|"false"` on `<body>` once, at startup. */
export async function initWindowChrome() {
  document.body.dataset.micaActive = String(await isWin11MicaSupported());
}

/**
 * True if this launch should open straight to the tray - no window, no
 * splash, nobody watching. The OS autostart entry is the only thing that
 * ever passes `--autostart` (see `lib.rs`'s `tauri_plugin_autostart::init`),
 * and "Start with Windows" is the only thing that registers that entry -
 * matches its own Settings description ("Launches TRM-Connect to the tray
 * when you sign in").
 */
export async function shouldStartHiddenToTray(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    if (!(await api.isAutostartLaunch())) return false;
    return useSettingsStore.getState().startWithWindows;
  } catch {
    return false;
  }
}

/**
 * True right as this process is the relaunch of a silent background
 * update applying itself (`pendingUpdateVersion` is set right before that
 * relaunch - see `useUpdateStore.install` - and cleared once this run
 * confirms a clean boot). The splash animation skips entirely in this
 * case - the "seamless switch" the update system promises means no cut,
 * but it also means no re-introducing the brand to someone who was using
 * the app a second ago. The window itself still shows normally.
 */
export async function isSeamlessUpdateRelaunch(): Promise<boolean> {
  try {
    const appVersion = await getAppVersion();
    if (!appVersion || appVersion === "dev") return false;
    return useSettingsStore.getState().pendingUpdateVersion === appVersion;
  } catch {
    return false;
  }
}

/**
 * Reveals the main window once the first real frame has painted - it
 * starts invisible (`tauri.conf.json`'s `visible: false`) specifically so
 * there's never a blank/white flash before React and its CSS have
 * anything to show. A safety timeout shows it regardless after a short
 * delay, so a slow or stuck first paint can never leave the window
 * permanently invisible. No-ops for a silent autostart-to-tray launch,
 * which should never show a window at all.
 */
export function revealWindowAfterFirstPaint(skipReveal: boolean) {
  if (skipReveal || !isTauri()) return;
  let shown = false;
  function show() {
    if (shown) return;
    shown = true;
    void getCurrentWindow()
      .show()
      .catch(() => {});
  }
  // Two rAFs: the first fires before the browser has necessarily painted
  // the frame queued by this render; the second is guaranteed to run only
  // after that paint has happened.
  requestAnimationFrame(() => requestAnimationFrame(show));
  window.setTimeout(show, 1200);
}
