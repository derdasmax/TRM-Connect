import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { enable as enableAutostart, disable as disableAutostart, isEnabled as isAutostartEnabled } from "@tauri-apps/plugin-autostart";
import { isTauri, api } from "./api";
import { useSettingsStore } from "../store/useSettingsStore";
import { useTransferStore } from "../store/useTransferStore";
import { useUpdateStore } from "../store/useUpdateStore";

/** Shows (unminimizing and focusing) or hides the main window - the same
 *  action as left-clicking the tray icon, triggered here by the
 *  configurable global hotkey (default Ctrl+Alt+T). There is no separate
 *  flyout window to toggle instead (see Teil 7's scope notes) - this is
 *  the substitute: a fast way to bring the app forward, or out of the way,
 *  from anywhere. */
async function toggleMainWindow() {
  const window = getCurrentWindow();
  const visible = await window.isVisible().catch(() => true);
  if (visible) {
    await window.hide().catch(() => {});
  } else {
    await window.show().catch(() => {});
    await window.unminimize().catch(() => {});
    await window.setFocus().catch(() => {});
  }
}

async function registerHotkey(shortcut: string) {
  await unregisterAll().catch(() => {});
  if (!shortcut) return;
  await register(shortcut, (event) => {
    if (event.state === "Pressed") void toggleMainWindow();
  }).catch(() => {
    // Already taken by another app, or an invalid combination the user
    // typed - left silently unregistered rather than crashing the whole
    // tray setup over one bad shortcut string.
  });
}

async function syncAutostart(enabled: boolean) {
  try {
    const currentlyEnabled = await isAutostartEnabled();
    if (enabled && !currentlyEnabled) await enableAutostart();
    if (!enabled && currentlyEnabled) await disableAutostart();
  } catch {
    // Not fatal - the Settings toggle just won't reflect reality until
    // the next successful sync, same as a denied OS permission would.
  }
}

function updateTooltip() {
  const { tasks, queueOrder } = useTransferStore.getState();
  const active = Object.values(tasks).filter((t) => t.status === "running").length + queueOrder.length;
  const updateStatus = useUpdateStore.getState().status;
  const parts = ["TRM-Connect"];
  if (active > 0) parts.push(`${active} transfer${active === 1 ? "" : "s"}`);
  if (updateStatus === "downloaded") parts.push("Update ready");
  void api.setTrayTooltip(parts.join(" - ")).catch(() => {});
}

let started = false;

/** Wires up everything the tray icon (built in Rust, see `lib.rs`) needs
 *  from the frontend: the configurable global hotkey, the menu's
 *  "Check for updates" / "Pause all" / "Resume all" actions (the icon
 *  itself has no idea what a transfer or an update is), a live tooltip,
 *  and keeping the OS autostart entry in sync with its Settings toggle. */
export function initTray(): () => void {
  if (started || !isTauri()) return () => {};
  started = true;

  void registerHotkey(useSettingsStore.getState().trayGlobalHotkey);
  void syncAutostart(useSettingsStore.getState().startWithWindows);
  updateTooltip();

  const unsubSettings = useSettingsStore.subscribe((state, prev) => {
    if (state.trayGlobalHotkey !== prev.trayGlobalHotkey) void registerHotkey(state.trayGlobalHotkey);
    if (state.startWithWindows !== prev.startWithWindows) void syncAutostart(state.startWithWindows);
  });
  const unsubTransfers = useTransferStore.subscribe(updateTooltip);
  const unsubUpdate = useUpdateStore.subscribe(updateTooltip);

  const unlistens: Array<() => void> = [];
  void listen("tray://check-updates", () => void useUpdateStore.getState().check()).then((fn) => unlistens.push(fn));
  void listen("tray://pause-all-transfers", () => void useTransferStore.getState().pauseAll()).then((fn) =>
    unlistens.push(fn),
  );
  void listen("tray://resume-all-transfers", () => void useTransferStore.getState().resumeAll()).then((fn) =>
    unlistens.push(fn),
  );

  return () => {
    started = false;
    unsubSettings();
    unsubTransfers();
    unsubUpdate();
    void unregisterAll().catch(() => {});
    unlistens.forEach((fn) => fn());
  };
}
