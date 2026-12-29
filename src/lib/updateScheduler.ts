import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { api, isTauri } from "./api";
import { useUpdateStore } from "../store/useUpdateStore";
import { useSettingsStore } from "../store/useSettingsStore";
import { useTransferStore } from "../store/useTransferStore";
import { useToastStore } from "../store/useToastStore";
import { i18next } from "../i18n";

/** Best-effort toast in the Windows notification center once an update has
 *  silently finished downloading - there is no other visible sign of it
 *  until its configured install moment, so this is the only thing that
 *  tells an inattentive user it happened at all. Clicking it just focuses
 *  the window (via the OS); it carries no action buttons - a fuller,
 *  action-button notification is handled by the tray integration instead
 *  of being half-built here, see Teil 7. */
async function notifyUpdateDownloaded(version: string) {
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === "granted";
    if (!granted) return;
    sendNotification({
      title: i18next.t("updateCountdown.notificationTitle"),
      body: i18next.t("updateCountdown.notificationBody", { version }),
    });
  } catch {
    // Notifications are a courtesy, never a requirement for the update
    // flow itself - a denied permission or unsupported platform is silently fine.
  }
}

/**
 * Drives the whole "no visible installer window" update flow once a version
 * is found: silently pre-download it (`useUpdateStore.predownload`), then
 * decide *when* to actually install it based on Settings -> Updates'
 * "Install updates" timing, surfacing the countdown dialog (see
 * `CountdownDialog.tsx`) right before it does. There's deliberately only
 * ever one scheduler running (`startUpdateScheduler` is idempotent) - it's
 * started once from `App.tsx` for the lifetime of the window.
 */

let started = false;
let checkIntervalId: number | null = null;
let idleWatcherId: number | null = null;
let nightlyTimeoutId: number | null = null;
/** Set by "Wait" / "Cancel" in the countdown dialog so the next idle/nightly
 *  tick doesn't immediately reopen it. */
let snoozeUntil = 0;

function noActiveTransfers(): boolean {
  const { tasks, queueOrder } = useTransferStore.getState();
  const running = Object.values(tasks).some((t) => t.status === "running");
  return !running && queueOrder.length === 0;
}

function msUntilNextNightlyTime(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, m || 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

function clearIdleWatcher() {
  if (idleWatcherId != null) {
    window.clearInterval(idleWatcherId);
    idleWatcherId = null;
  }
}

function clearNightlyTimer() {
  if (nightlyTimeoutId != null) {
    window.clearTimeout(nightlyTimeoutId);
    nightlyTimeoutId = null;
  }
}

function openCountdownWhenReady() {
  if (Date.now() < snoozeUntil) return;
  const timing = useSettingsStore.getState().updateInstallTiming;

  if (timing === "immediately") {
    useUpdateStore.getState().setCountdownOpen(true);
    return;
  }

  if (timing === "whenIdle") {
    if (noActiveTransfers()) {
      useUpdateStore.getState().setCountdownOpen(true);
      return;
    }
    if (idleWatcherId != null) return;
    idleWatcherId = window.setInterval(() => {
      if (Date.now() < snoozeUntil) return;
      if (noActiveTransfers()) {
        clearIdleWatcher();
        useUpdateStore.getState().setCountdownOpen(true);
      }
    }, 30_000);
    return;
  }

  if (timing === "nightly") {
    if (nightlyTimeoutId != null) return;
    const delay = msUntilNextNightlyTime(useSettingsStore.getState().nightlyUpdateTime);
    nightlyTimeoutId = window.setTimeout(() => {
      nightlyTimeoutId = null;
      if (Date.now() >= snoozeUntil) useUpdateStore.getState().setCountdownOpen(true);
    }, delay);
    return;
  }

  // "onClose": nothing to schedule now - the window's close-requested
  // listener registered in `startUpdateScheduler` handles it.
}

/** Called by the countdown dialog's "Wait" / "Cancel" buttons. */
export function snoozeUpdateInstall(minutes: number) {
  snoozeUntil = Date.now() + minutes * 60_000;
  clearIdleWatcher();
  clearNightlyTimer();
}

export function startUpdateScheduler(): () => void {
  if (started || !isTauri()) return () => {};
  started = true;

  const unsubscribe = useUpdateStore.subscribe((state, prev) => {
    if (state.status === "available" && prev.status !== "available") {
      void useUpdateStore.getState().predownload();
    }
    if (state.status === "downloaded" && prev.status !== "downloaded") {
      if (state.version) void notifyUpdateDownloaded(state.version);
      openCountdownWhenReady();
    }
  });

  const runCheck = () => void useUpdateStore.getState().check({ silent: true });
  const hours = useSettingsStore.getState().updateCheckIntervalHours;
  checkIntervalId = window.setInterval(runCheck, Math.max(1, hours) * 60 * 60 * 1000);

  let closeUnlisten: (() => void) | null = null;
  void getCurrentWindow()
    .onCloseRequested(async (event) => {
      // Closing the window (the titlebar's own close button, Alt+F4, ...)
      // just hides it to the tray by default - only the tray menu's own
      // "Quit" (which sets this flag before asking the window to close,
      // see commands/tray.rs) or turning the setting off actually exits.
      const quitRequested = await api.takeQuitRequested().catch(() => false);
      if (!quitRequested && useSettingsStore.getState().keepRunningInTray) {
        event.preventDefault();
        await getCurrentWindow()
          .hide()
          .catch(() => {});
        if (!useSettingsStore.getState().trayFirstUseNoticeShown) {
          useSettingsStore.getState().setTrayFirstUseNoticeShown(true);
          useToastStore.getState().push({
            kind: "info",
            title: i18next.t("tray.firstUseTitle"),
            message: i18next.t("tray.firstUseMessage"),
          });
        }
        return;
      }

      const { status, install } = useUpdateStore.getState();
      const timing = useSettingsStore.getState().updateInstallTiming;
      if (status === "downloaded" && timing === "onClose") {
        event.preventDefault();
        await useTransferStore
          .getState()
          .pauseAll()
          .catch(() => {});
        await install();
        // On a platform/mode where `install()` doesn't exit the process on
        // its own (non-Windows, or if auto-restart is off), the window's
        // close is otherwise silently swallowed by `preventDefault` above -
        // finish what the user asked for by actually closing it.
        await getCurrentWindow()
          .destroy()
          .catch(() => {});
        return;
      }

      if (!noActiveTransfers()) {
        event.preventDefault();
        const confirmed = await ask(i18next.t("tray.confirmQuitWithTransfers"), {
          title: "TRM-Connect",
          kind: "warning",
        }).catch(() => false);
        if (confirmed) {
          await getCurrentWindow()
            .destroy()
            .catch(() => {});
        }
      }
    })
    .then((fn) => {
      closeUnlisten = fn;
    });

  return () => {
    started = false;
    unsubscribe();
    if (checkIntervalId != null) window.clearInterval(checkIntervalId);
    clearIdleWatcher();
    clearNightlyTimer();
    closeUnlisten?.();
  };
}
