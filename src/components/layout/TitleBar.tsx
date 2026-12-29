import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Copy, Download, Minus, Search, Square, X } from "lucide-react";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { isTauri } from "../../lib/api";
import { getAppVersion } from "../../lib/updater";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useTransferStore } from "../../store/useTransferStore";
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
 * blank part of the tab strip. Double-click on the same free space
 * maximizes/restores, like Windows.
 */
function onTitleBarMouseDown(e: MouseEvent) {
  if (e.button !== 0 || !appWindow) return;
  if ((e.target as Element).closest(INTERACTIVE)) return;
  e.preventDefault();
  if (e.detail === 2) void appWindow.toggleMaximize();
  else void appWindow.startDragging();
}

/** A tiny ring that fills in as `percent` rises - used for the update pill
 *  while a download is in progress, in place of a static icon. */
function ProgressRing({ percent, size = 14 }: { percent: number; size?: number }) {
  const deg = Math.max(0, Math.min(360, (percent / 100) * 360));
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        background: `conic-gradient(currentColor ${deg}deg, color-mix(in srgb, currentColor 25%, transparent) ${deg}deg)`,
      }}
    />
  );
}

/** Update status pill: hidden unless an update is available/downloading/
 *  ready, in which case it shows a progress ring while downloading. Click
 *  opens Settings -> Updates. */
function UpdatePill() {
  const { t } = useTranslation();
  const status = useUpdateStore((s) => s.status);
  const version = useUpdateStore((s) => s.version);
  const downloadProgress = useUpdateStore((s) => s.downloadProgress);
  if (status !== "available" && status !== "downloading" && status !== "downloaded" && status !== "installing") return null;
  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
      onClick={() => useUiStore.getState().openSettingsModal("updates")}
      className="flex shrink-0 items-center gap-1.5 rounded-pill bg-accent-600/20 px-2.5 py-1 text-[11px] font-medium text-accent-300 transition-colors duration-150 ease-out hover:bg-accent-600/30"
    >
      {status === "downloading" ? <ProgressRing percent={downloadProgress} /> : <Download size={11} />}
      {status === "downloaded" || status === "installing"
        ? t("titleBar.updateReady")
        : t("titleBar.updateAvailable", { version: version ?? "" })}
    </motion.button>
  );
}

/** Running-transfer count, click expands the docked transfer queue panel -
 *  the closest equivalent to a "mini popover" without a second floating
 *  window to manage. */
function ActivityButton() {
  const tasks = useTransferStore((s) => s.tasks);
  const queueOrder = useTransferStore((s) => s.queueOrder);
  const active = useMemo(
    () => Object.values(tasks).filter((t) => t.status === "running").length + queueOrder.length,
    [tasks, queueOrder],
  );
  if (active === 0) return null;
  return (
    <button
      title={`${active} active transfer${active === 1 ? "" : "s"}`}
      onClick={() => useSettingsStore.getState().setTransferQueueCollapsed(false)}
      className="flex shrink-0 items-center gap-1 rounded-pill bg-surface-2 px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-surface-3"
    >
      <motion.span
        className="h-1.5 w-1.5 rounded-full bg-accent-400"
        animate={{ opacity: [1, 0.4, 1] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
      />
      {active}
    </button>
  );
}

/** Back/forward for whichever pane last had focus - no-ops (and renders
 *  disabled) when there's no active workspace to navigate. */
function NavArrows() {
  const actions = useUiStore((s) => s.activeWorkspaceActions);
  const btn =
    "no-drag flex h-6 w-6 items-center justify-center rounded-control text-zinc-500 transition-colors hover:bg-surface-2 hover:text-zinc-200 disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button className={btn} disabled={!actions?.canGoBack} onClick={() => actions?.goBack()} title="Back">
        <ArrowLeft size={13} />
      </button>
      <button className={btn} disabled={!actions?.canGoForward} onClick={() => actions?.goForward()} title="Forward">
        <ArrowRight size={13} />
      </button>
    </div>
  );
}

/** Centered search field that opens the Command Palette (Ctrl+K already
 *  triggers it globally; clicking here is the discoverable equivalent). */
function CenterSearch() {
  const { t } = useTranslation();
  return (
    <button
      onClick={() => useUiStore.getState().openCommandPalette()}
      className="no-drag mx-auto flex h-6 w-full max-w-[360px] items-center gap-2 rounded-pill bg-surface-2/70 px-3 text-[12px] text-zinc-500 transition-colors hover:bg-surface-2 hover:text-zinc-300"
    >
      <Search size={12} className="shrink-0" />
      <span className="truncate">{t("titleBar.search")}</span>
      <span className="ml-auto shrink-0 rounded-control bg-surface-3 px-1 py-px text-[10px] text-zinc-500">
        {t("titleBar.searchShortcut")}
      </span>
    </button>
  );
}

/**
 * Replaces the native Windows titlebar (`decorations: false` in
 * tauri.conf.json) with a slim, Discord-style one: logo + name + version
 * badge, pane back/forward, a centered search field, then the update pill,
 * activity indicator and Win11-style window buttons. The connection tabs
 * live in their own row directly underneath.
 */
export function TitleBar() {
  const { t } = useTranslation();
  const [maximized, setMaximized] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const betaChannel = useSettingsStore((s) => s.updateChannel === "beta");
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

  useEffect(() => {
    void getAppVersion().then(setAppVersion);
  }, []);

  return (
    <div className="flex shrink-0 flex-col">
      <div onMouseDown={onTitleBarMouseDown} className="flex h-8 shrink-0 select-none items-center gap-2 pl-2">
        <motion.div layoutId="brand-logo" className="mx-1 flex h-4 w-4 shrink-0 items-center justify-center">
          <Logo size={16} />
        </motion.div>
        <span className="shrink-0 text-[12px] font-semibold text-zinc-200">TRM-Connect</span>
        <button
          onClick={() => useUiStore.getState().openSettingsModal("updates")}
          title={t("titleBar.openUpdates")}
          className="no-drag shrink-0 rounded-pill bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 transition-colors hover:bg-surface-3 hover:text-zinc-300"
        >
          v{appVersion ?? "…"}
          {betaChannel && <span className="ml-1 text-accent-400">{t("titleBar.betaBadge")}</span>}
        </button>

        <NavArrows />

        <div className="flex-1" />
        <div className="flex min-w-0 flex-[2] items-center">
          <CenterSearch />
        </div>
        <div className="flex-1" />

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
            className="mr-1 max-w-[30%] shrink"
          />
        )}

        <AnimatePresence>
          <UpdatePill key="update-pill" />
        </AnimatePresence>
        <ActivityButton />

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

      <div onMouseDown={onTitleBarMouseDown} className="min-w-0 border-b border-surface-border/60">
        <TabBar />
      </div>
    </div>
  );
}
