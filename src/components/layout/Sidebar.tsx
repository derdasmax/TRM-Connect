import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  ArrowDownUp,
  Compass,
  Download,
  KeyRound,
  RefreshCw,
  Server,
  Settings,
  TerminalSquare,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../../lib/cn";
import { formatSpeed } from "../../lib/format";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useTabsStore } from "../../store/useTabsStore";
import { useTransferStore } from "../../store/useTransferStore";
import { useUiStore } from "../../store/useUiStore";
import { useUpdateStore } from "../../store/useUpdateStore";

const SPARKLINE_SAMPLES = 24;
/** Below this window width the sidebar collapses on its own, regardless of
 *  the user's last manual choice (restored once the window widens again). */
const AUTO_COLLAPSE_WIDTH = 880;

type NavId = "explorer" | "sites" | "transfers" | "sync" | "terminal" | "sshKeys" | "updates" | "settings";

interface NavItem {
  id: NavId;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  badge?: "accent" | "danger" | null;
}

/** Combined current transfer speed, with a short rolling sparkline - the
 *  sidebar's "live" footer card. */
function LiveCard({ expanded }: { expanded: boolean }) {
  const { t } = useTranslation();
  const progressExtra = useTransferStore((s) => s.progressExtra);
  const tasks = useTransferStore((s) => s.tasks);
  const tabs = useTabsStore((s) => s.tabs);
  const [history, setHistory] = useState<number[]>([]);

  const totalSpeed = useMemo(
    () =>
      Object.entries(progressExtra).reduce(
        (sum, [id, extra]) => (tasks[id]?.status === "running" ? sum + extra.speedBps : sum),
        0,
      ),
    [progressExtra, tasks],
  );
  const activeConnections = useMemo(
    () => tabs.filter((t) => t.status === "connected" || t.status === "syncing").length,
    [tabs],
  );

  useEffect(() => {
    setHistory((h) => [...h, totalSpeed].slice(-SPARKLINE_SAMPLES));
  }, [totalSpeed]);

  if (!expanded) {
    return (
      <div className="mx-auto mb-1 flex flex-col items-center gap-1 px-1" title={`${activeConnections} · ${formatSpeed(totalSpeed)}`}>
        <Activity size={14} className={cn(totalSpeed > 0 ? "text-accent-400" : "text-zinc-600")} />
      </div>
    );
  }

  const max = Math.max(1, ...history);
  const points = history.map((v, i) => `${(i / (SPARKLINE_SAMPLES - 1)) * 100},${100 - (v / max) * 100}`).join(" ");

  return (
    <div className="mx-2 mb-1 rounded-card border border-surface-border bg-surface-2/60 p-2.5 text-[11px]">
      <div className="mb-1.5 flex items-center gap-1.5 text-zinc-500">
        <Activity size={11} />
        {t("sidebar.live")}
      </div>
      <div className="flex items-center justify-between text-zinc-300">
        <span>{t("sidebar.connections", { count: activeConnections })}</span>
        <span className="font-mono tabular-nums text-accent-300">{formatSpeed(totalSpeed)}</span>
      </div>
      {history.length >= 2 && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-1.5 h-6 w-full text-accent-400">
          <polyline points={points} fill="none" stroke="currentColor" strokeWidth="6" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>
  );
}

function NavButton({ item, label, expanded, active }: { item: NavItem; label: string; expanded: boolean; active: boolean }) {
  const Icon = item.icon;
  return (
    <button
      onClick={item.onClick}
      disabled={item.disabled}
      title={label}
      className={cn(
        "group relative flex h-9 shrink-0 items-center gap-3 rounded-control px-3 text-[13px] transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40",
        expanded ? "w-full" : "w-9 justify-center px-0",
        active ? "bg-accent-600/15 text-accent-300" : "text-zinc-400 hover:bg-surface-2 hover:text-zinc-100",
      )}
    >
      <Icon size={17} className="shrink-0" />
      {expanded && <span className="truncate">{label}</span>}
      {item.badge && (
        <span
          className={cn(
            "absolute h-1.5 w-1.5 rounded-full",
            expanded ? "right-2.5 top-2.5" : "right-1 top-1",
            item.badge === "danger" ? "bg-red-500" : "bg-accent-400",
          )}
        />
      )}
    </button>
  );
}

/**
 * Left navigation sidebar (Win11-redesign part 3 of 7): collapsible 60/220px
 * icon rail, mirroring TRM-Craft's own Sidebar.tsx in spirit. Most entries
 * trigger an existing action/dialog rather than route to a brand-new page -
 * Settings and Updates stay modals for now (converting them to standalone
 * routed pages is a much larger, separately-scoped change than this pass
 * covers) - but the navigation surface itself, the live stats card, the
 * collapse behavior and the keyboard shortcuts are all real and working.
 */
export function Sidebar() {
  const { t } = useTranslation();
  const manuallyExpanded = useSettingsStore((s) => s.navSidebarExpanded);
  const setManuallyExpanded = useSettingsStore((s) => s.setNavSidebarExpanded);
  const actions = useUiStore((s) => s.activeWorkspaceActions);
  const updateStatus = useUpdateStore((s) => s.status);
  const tasks = useTransferStore((s) => s.tasks);
  const [windowNarrow, setWindowNarrow] = useState(() => window.innerWidth < AUTO_COLLAPSE_WIDTH);

  useEffect(() => {
    function onResize() {
      setWindowNarrow(window.innerWidth < AUTO_COLLAPSE_WIDTH);
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const expanded = manuallyExpanded && !windowNarrow;
  const hasUpdateReady =
    updateStatus === "available" || updateStatus === "downloading" || updateStatus === "downloaded" || updateStatus === "installing";
  const hasFailedTransfer = useMemo(() => Object.values(tasks).some((t) => t.status === "failed"), [tasks]);

  const items: NavItem[] = useMemo(
    () => [
      { id: "explorer", icon: Compass, onClick: () => {} },
      { id: "sites", icon: Server, onClick: () => actions?.openSiteManager() },
      {
        id: "transfers",
        icon: ArrowDownUp,
        onClick: () => useSettingsStore.getState().setTransferQueueCollapsed(false),
        badge: hasFailedTransfer ? "danger" : null,
      },
      { id: "sync", icon: RefreshCw, onClick: () => actions?.openSyncDirectories(), disabled: !actions?.connected },
      {
        id: "terminal",
        icon: TerminalSquare,
        onClick: () => actions?.toggleTerminal?.(),
        disabled: !actions?.toggleTerminal,
      },
      { id: "sshKeys", icon: KeyRound, onClick: () => useUiStore.getState().openSettingsModal("sshKeys") },
      {
        id: "updates",
        icon: Download,
        onClick: () => useUiStore.getState().openSettingsModal("updates"),
        badge: hasUpdateReady ? "accent" : null,
      },
      { id: "settings", icon: Settings, onClick: () => useUiStore.getState().openSettingsModal("appearance") },
    ],
    [actions, hasFailedTransfer, hasUpdateReady],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > items.length) return;
      e.preventDefault();
      items[n - 1].onClick();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items]);

  return (
    <nav
      className={cn(
        "flex h-full shrink-0 flex-col overflow-hidden border-r border-surface-border bg-surface-1/60 py-2 transition-[width] duration-200 ease-out",
        expanded ? "w-[220px] items-stretch px-2" : "w-[60px] items-center",
      )}
      aria-label="Navigation"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden">
        {items
          .filter((i) => i.id !== "settings")
          .map((item) => (
            <NavButton
              key={item.id}
              item={item}
              label={t(`sidebar.nav.${item.id}`)}
              expanded={expanded}
              active={item.id === "explorer" || (item.id === "terminal" && !!actions?.terminalOpen)}
            />
          ))}
      </div>

      <LiveCard expanded={expanded} />

      <div className={cn("flex shrink-0 flex-col gap-0.5", !expanded && "items-center")}>
        <NavButton
          item={items[items.length - 1]}
          label={t("sidebar.nav.settings")}
          expanded={expanded}
          active={false}
        />
        <button
          onClick={() => setManuallyExpanded(!manuallyExpanded)}
          title={expanded ? t("sidebar.collapse") : t("sidebar.expand")}
          className={cn(
            "flex h-8 shrink-0 items-center justify-center rounded-control text-zinc-500 transition-colors hover:bg-surface-2 hover:text-zinc-200",
            expanded ? "w-full" : "w-9",
          )}
        >
          {expanded ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
        </button>
      </div>
    </nav>
  );
}
