import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Download, Minus, Square, X } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { isTauri } from "../../lib/api";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useUiStore } from "../../store/useUiStore";
import { useUpdateStore } from "../../store/useUpdateStore";
import { TabBar } from "./TabBar";
import { Logo } from "../ui/Logo";
import { QuickAccessBar } from "../quickaccess/QuickAccessBar";

const appWindow = isTauri() ? getCurrentWindow() : null;

/** Anything the user clicks on purpose - never starts a window drag. */
const INTERACTIVE = "button, a, input, select, textarea, [role='button'], [data-no-drag]";

/**
 * Window dragging for the custom titlebar. Bound once on the whole bar:
 * every mousedown that doesn't land on (or inside) an interactive element
 * moves the window - empty titlebar space, the gap around the tabs, the
 * blank part of the tab strip. The previous version only reacted when
 * `target === currentTarget`, but the tab strip filled its wrapper
 * completely, so that check never passed and the window couldn't be moved.
 * Double-click on the same free space maximizes/restores, like Windows.
 */
function onTitleBarMouseDown(e: MouseEvent) {
  if (e.button !== 0 || !appWindow) return;
  if ((e.target as Element).closest(INTERACTIVE)) return;
  e.preventDefault();
  if (e.detail === 2) void appWindow.toggleMaximize();
  else void appWindow.startDragging();
}

/**
 * Replaces the native Windows titlebar (`decorations: false` in
 * tauri.conf.json) with a Fluent-style one: app icon, the existing tab
 * strip, a draggable empty region, and Win11-style window buttons
 * (minimize/maximize-restore/close, the last with the signature red hover).
 * Sits directly on the Mica canvas - it has no background of its own.
 */
export function TitleBar() {
  const { t } = useTranslation();
  const [maximized, setMaximized] = useState(false);
  const updateStatus = useUpdateStore((s) => s.status);
  const updateVersion = useUpdateStore((s) => s.version);
  const quickAccessVisible = useSettingsStore((s) => s.quickAccessVisible);
  const quickAccessPosition = useSettingsStore((s) => s.quickAccessPosition);
  const workspaceActions = useUiStore((s) => s.activeWorkspaceActions);

  useEffect(() => {
    if (!appWindow) return;
    void appWindow.isMaximized().then(setMaximized);
    const unlisten = appWindow.onResized(() => {
      void appWindow!.isMaximized().then(setMaximized);
    });
    return () => void unlisten.then((u) => u());
  }, []);

  return (
    <div onMouseDown={onTitleBarMouseDown} className="flex h-9 shrink-0 select-none items-center gap-1 pl-2">
      <Logo size={18} className="mx-1 shrink-0" />

      <div className="min-w-0 shrink">
        <TabBar />
      </div>

      {/* Guaranteed free space to grab, however many tabs are open. */}
      <div className="h-full min-w-16 flex-1" aria-hidden />

      <AnimatePresence>
        {(updateStatus === "available" || updateStatus === "downloading" || updateStatus === "ready") && (
          <motion.button
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
            onClick={() => useUiStore.getState().openSettingsModal("updates")}
            className="mr-2 flex shrink-0 items-center gap-1.5 rounded-pill bg-accent-600/20 px-2.5 py-1 text-[11px] font-medium text-accent-300 transition-colors duration-150 ease-out hover:bg-accent-600/30"
          >
            <Download size={11} />
            {updateStatus === "ready" ? t("titleBar.restartToUpdate") : t("titleBar.updateAvailable", { version: updateVersion ?? "" })}
          </motion.button>
        )}
      </AnimatePresence>

      {quickAccessVisible && quickAccessPosition === "titlebar" && workspaceActions && (
        <QuickAccessBar
          orientation="horizontal"
          variant="icons"
          localPath={workspaceActions.localPath}
          remotePath={workspaceActions.remotePath}
          connectedSiteId={workspaceActions.connectedSiteId}
          onActivateLocal={workspaceActions.onActivateLocal}
          onActivateRemote={workspaceActions.onActivateRemote}
          onActivateThisPc={workspaceActions.onActivateThisPc}
          onActivateShell={workspaceActions.onActivateShell}
          onPinCurrentLocal={workspaceActions.onPinCurrentLocal}
          onPinCurrentRemote={workspaceActions.onPinCurrentRemote}
          onAddFolder={workspaceActions.onAddFolder}
          onRelink={workspaceActions.onRelink}
          className="mr-2 max-w-[40%] shrink"
        />
      )}

      <div className="flex h-full shrink-0 items-stretch">
        <button
          title={t("titleBar.minimize")}
          aria-label={t("titleBar.minimize")}
          onClick={() => void appWindow?.minimize()}
          className="window-control flex w-11 items-center justify-center text-zinc-400 transition-colors hover:text-zinc-100"
        >
          <Minus size={14} />
        </button>
        <button
          title={maximized ? t("titleBar.restore") : t("titleBar.maximize")}
          aria-label={maximized ? t("titleBar.restore") : t("titleBar.maximize")}
          onClick={() => void appWindow?.toggleMaximize()}
          className="window-control flex w-11 items-center justify-center text-zinc-400 transition-colors hover:text-zinc-100"
        >
          {maximized ? <Copy size={12} className="scale-x-[-1]" /> : <Square size={11} />}
        </button>
        <button
          title={t("titleBar.close")}
          aria-label={t("titleBar.close")}
          onClick={() => void appWindow?.close()}
          className="window-control window-control-close flex w-11 items-center justify-center text-zinc-400 transition-colors hover:text-zinc-100"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
