import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, EyeOff, MoreHorizontal, Palette, PenLine, Pin, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { cn } from "../../lib/cn";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useQuickAccessPins, type ResolvedPin } from "../../hooks/useQuickAccessPins";
import { quickAccessPinLabel } from "../../lib/quickAccessLabels";
import { PinIcon, PinIconCustomColor, PIN_ICON_COLORS } from "../ui/PinIcon";
import { ContextMenu, type MenuItem } from "../ui/ContextMenu";
import { Modal } from "../ui/Modal";
import { Button, IconButton } from "../ui/Button";
import { Input } from "../ui/Field";
import type { QuickAccessPin } from "../../lib/types";

function pinIconComponent(rp: ResolvedPin): ComponentType<{ size?: number; className?: string }> {
  return ({ size, className }) =>
    rp.pin.type === "folder" && rp.pin.color ? (
      <PinIconCustomColor color={rp.pin.color} size={size} className={className} />
    ) : (
      <PinIcon icon={rp.pin.iconKey} size={size} className={className} />
    );
}

function tooltipFor(rp: ResolvedPin, t: TFunction): string {
  const label = quickAccessPinLabel(rp.pin, t);
  if (rp.isThisPc || rp.isShell) return label;
  if (rp.broken) return `${label} (not found: ${rp.pin.path})`;
  return rp.resolvedPath ? `${label} — ${rp.resolvedPath}` : label;
}

interface QuickAccessBarProps {
  orientation: "horizontal" | "vertical";
  variant: "full" | "icons";
  localPath: string;
  remotePath?: string | null;
  connectedSiteId?: string | null;
  onActivateLocal: (path: string) => void;
  onActivateThisPc?: () => void;
  onActivateShell?: (kind: "recycle-bin" | "network") => void;
  onActivateRemote?: (siteId: string, path: string) => void;
  onAddFolder?: () => void;
  onPinCurrentLocal?: () => void;
  onPinCurrentRemote?: () => void;
  onRelink?: (pin: QuickAccessPin) => void;
  className?: string;
}

/**
 * The one Quick Access bar component, reused unchanged at all four
 * positions (top/titlebar/sidebar/pane) - only `orientation` (layout axis)
 * and `variant` (icon-only vs icon+label) differ per call site. Pin
 * rendering, the per-pin context menu, drag-to-reorder and the horizontal
 * overflow menu all live here exactly once.
 */
export function QuickAccessBar({
  orientation,
  variant,
  localPath,
  remotePath,
  connectedSiteId,
  onActivateLocal,
  onActivateThisPc,
  onActivateShell,
  onActivateRemote,
  onAddFolder,
  onPinCurrentLocal,
  onPinCurrentRemote,
  onRelink,
  className,
}: QuickAccessBarProps) {
  const { t } = useTranslation();
  const pins = useQuickAccessPins(connectedSiteId ?? null);
  const {
    reorderQuickAccessPins,
    updateQuickAccessPin,
    removeQuickAccessPin,
    quickAccessPosition,
    setQuickAccessPosition,
    quickAccessShowLabels,
    setQuickAccessShowLabels,
    setQuickAccessVisible,
  } = useSettingsStore();

  const [menuFor, setMenuFor] = useState<{ pin: ResolvedPin; x: number; y: number } | null>(null);
  const [colorPickerFor, setColorPickerFor] = useState<{ pin: QuickAccessPin; x: number; y: number } | null>(null);
  const [overflowMenu, setOverflowMenu] = useState<{ x: number; y: number } | null>(null);
  const [addMenu, setAddMenu] = useState<{ x: number; y: number } | null>(null);
  const [positionMenu, setPositionMenu] = useState<{ x: number; y: number } | null>(null);
  const [renameTarget, setRenameTarget] = useState<QuickAccessPin | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(pins.length);
  const horizontal = orientation === "horizontal";

  // Horizontal-only "how many pins fit" measurement: a hidden row renders
  // every pin at natural width so we can sum widths against the real
  // container's width (minus the add/overflow buttons) without ever
  // flashing an intermediate wrong layout in the visible row.
  useLayoutEffect(() => {
    if (!horizontal) return;
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    function recompute() {
      const available = container!.clientWidth - 72;
      const widths = Array.from(measure!.children).map((c) => (c as HTMLElement).offsetWidth + 4);
      let used = 0;
      let count = 0;
      for (const w of widths) {
        if (used + w > available) break;
        used += w;
        count++;
      }
      setVisibleCount(Math.max(count, Math.min(1, widths.length)));
    }

    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(container);
    return () => ro.disconnect();
  }, [horizontal, pins.length, variant]);

  function handleActivate(rp: ResolvedPin) {
    if (rp.broken) return;
    if (rp.isThisPc) {
      onActivateThisPc?.();
      return;
    }
    if (rp.isShell) {
      onActivateShell?.(rp.pin.path as "recycle-bin" | "network");
      return;
    }
    if (rp.pin.type === "remote") {
      if (rp.pin.siteId && rp.resolvedPath) onActivateRemote?.(rp.pin.siteId, rp.resolvedPath);
      return;
    }
    if (rp.resolvedPath) onActivateLocal(rp.resolvedPath);
  }

  function isActive(rp: ResolvedPin): boolean {
    if (rp.broken || rp.isShell) return false;
    if (rp.pin.type === "remote") return !!connectedSiteId && rp.pin.siteId === connectedSiteId && rp.resolvedPath === remotePath;
    return !rp.isThisPc && !!rp.resolvedPath && rp.resolvedPath === localPath;
  }

  function openMenu(rp: ResolvedPin, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setMenuFor({ pin: rp, x: e.clientX, y: e.clientY });
  }

  function openPositionMenu(e: React.MouseEvent) {
    e.preventDefault();
    setPositionMenu({ x: e.clientX, y: e.clientY });
  }

  const positionMenuItems: MenuItem[] = [
    { label: "Top", icon: quickAccessPosition === "top" ? Check : undefined, onClick: () => setQuickAccessPosition("top") },
    {
      label: "Titlebar",
      icon: quickAccessPosition === "titlebar" ? Check : undefined,
      onClick: () => setQuickAccessPosition("titlebar"),
    },
    {
      label: "Sidebar",
      icon: quickAccessPosition === "sidebar" ? Check : undefined,
      onClick: () => setQuickAccessPosition("sidebar"),
    },
    { label: "Pane", icon: quickAccessPosition === "pane" ? Check : undefined, onClick: () => setQuickAccessPosition("pane") },
    {
      label: quickAccessShowLabels ? "Hide names" : "Show names",
      separatorBefore: true,
      disabled: quickAccessPosition === "titlebar",
      onClick: () => setQuickAccessShowLabels(!quickAccessShowLabels),
    },
    { label: "Hide bar", icon: EyeOff, danger: true, onClick: () => setQuickAccessVisible(false) },
  ];

  function menuItemsFor(rp: ResolvedPin): MenuItem[] {
    if (rp.broken) {
      return [
        ...(onRelink ? [{ label: "Relink…", icon: RefreshCw, onClick: () => onRelink(rp.pin) }] : []),
        { label: "Remove", icon: Trash2, danger: true, onClick: () => removeQuickAccessPin(rp.pin.id) },
      ];
    }
    const index = pins.findIndex((p) => p.pin.id === rp.pin.id);
    const moveItems: MenuItem[] = horizontal
      ? [
          { label: "Move left", icon: ArrowLeft, disabled: index <= 0, onClick: () => reorderQuickAccessPins(rp.pin.id, index - 1) },
          {
            label: "Move right",
            icon: ArrowRight,
            disabled: index >= pins.length - 1,
            onClick: () => reorderQuickAccessPins(rp.pin.id, index + 1),
          },
        ]
      : [
          { label: "Move up", icon: ArrowUp, disabled: index <= 0, onClick: () => reorderQuickAccessPins(rp.pin.id, index - 1) },
          {
            label: "Move down",
            icon: ArrowDown,
            disabled: index >= pins.length - 1,
            onClick: () => reorderQuickAccessPins(rp.pin.id, index + 1),
          },
        ];
    return [
      {
        label: "Rename…",
        icon: PenLine,
        onClick: () => {
          setRenameTarget(rp.pin);
          setRenameDraft(rp.pin.name);
        },
      },
      ...(rp.pin.type === "folder"
        ? [
            {
              label: "Change color…",
              icon: Palette,
              onClick: () => setColorPickerFor({ pin: rp.pin, x: menuFor?.x ?? 0, y: menuFor?.y ?? 0 }),
            },
          ]
        : []),
      ...moveItems,
      { label: "Unpin", icon: Pin, danger: true, separatorBefore: true, onClick: () => removeQuickAccessPin(rp.pin.id) },
    ];
  }

  function onDrop(targetId: string) {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const toIndex = pins.findIndex((p) => p.pin.id === targetId);
    if (toIndex !== -1) reorderQuickAccessPins(draggingId, toIndex);
    setDraggingId(null);
  }

  function renderPin(rp: ResolvedPin, key?: string) {
    const Icon = pinIconComponent(rp);
    const active = isActive(rp);
    return (
      <button
        key={key ?? rp.pin.id}
        type="button"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          setDraggingId(rp.pin.id);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onDrop(rp.pin.id);
        }}
        onDragEnd={() => setDraggingId(null)}
        onClick={() => handleActivate(rp)}
        onContextMenu={(e) => openMenu(rp, e)}
        title={tooltipFor(rp, t)}
        className={cn(
          "group flex shrink-0 items-center gap-1.5 rounded-control px-2 py-1.5 text-[12px] font-medium outline-none transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500",
          !horizontal && "w-full",
          rp.broken && "cursor-not-allowed opacity-40",
          draggingId === rp.pin.id && "opacity-50",
          active ? "bg-surface-3 text-zinc-100" : "text-zinc-400 hover:bg-surface-2 hover:text-zinc-100",
        )}
      >
        <Icon size={18} className="shrink-0" />
        {variant === "full" && <span className="truncate">{quickAccessPinLabel(rp.pin, t)}</span>}
      </button>
    );
  }

  const visible = horizontal ? pins.slice(0, visibleCount) : pins;
  const overflowed = horizontal ? pins.slice(visibleCount) : [];
  const overflowMenuItems: MenuItem[] = overflowed.map((rp) => ({
    label: quickAccessPinLabel(rp.pin, t),
    icon: pinIconComponent(rp),
    disabled: rp.broken,
    onClick: () => handleActivate(rp),
  }));
  const addMenuItems: MenuItem[] = [
    ...(onAddFolder ? [{ label: "Add folder…", icon: Plus, onClick: onAddFolder }] : []),
    ...(onPinCurrentLocal ? [{ label: "Pin current local folder", icon: Pin, onClick: onPinCurrentLocal }] : []),
    ...(connectedSiteId && onPinCurrentRemote
      ? [{ label: "Pin current remote folder", icon: Pin, onClick: onPinCurrentRemote }]
      : []),
  ];

  return (
    <div
      ref={containerRef}
      onContextMenu={openPositionMenu}
      className={cn(
        "flex min-w-0 items-center gap-1",
        horizontal ? "overflow-hidden" : "flex-col items-stretch overflow-y-auto",
        className,
      )}
    >
      {visible.map((rp) => renderPin(rp))}

      {horizontal && overflowed.length > 0 && (
        <IconButton
          title={`${overflowed.length} more`}
          onClick={(e) => setOverflowMenu({ x: e.clientX, y: e.clientY })}
          className="shrink-0"
        >
          <MoreHorizontal size={15} />
        </IconButton>
      )}

      {addMenuItems.length > 0 && (
        <IconButton
          title="Add to Quick access"
          onClick={(e) => setAddMenu({ x: e.clientX, y: e.clientY })}
          className={cn("shrink-0", !horizontal && "w-full justify-start gap-1.5 px-2")}
        >
          <Plus size={15} />
        </IconButton>
      )}

      {/* Off-screen measurement row - never shown, kept in sync with the
          real pin list so the ResizeObserver effect above can read natural
          widths without affecting layout. */}
      {horizontal && (
        <div ref={measureRef} aria-hidden className="pointer-events-none absolute left-0 top-0 -z-10 flex gap-1 opacity-0">
          {pins.map((rp) => renderPin(rp, `measure-${rp.pin.id}`))}
        </div>
      )}

      <ContextMenu x={menuFor?.x ?? 0} y={menuFor?.y ?? 0} items={menuFor ? menuItemsFor(menuFor.pin) : null} onClose={() => setMenuFor(null)} />
      <ContextMenu x={overflowMenu?.x ?? 0} y={overflowMenu?.y ?? 0} items={overflowMenu ? overflowMenuItems : null} onClose={() => setOverflowMenu(null)} />
      <ContextMenu x={addMenu?.x ?? 0} y={addMenu?.y ?? 0} items={addMenu ? addMenuItems : null} onClose={() => setAddMenu(null)} />
      <ContextMenu x={positionMenu?.x ?? 0} y={positionMenu?.y ?? 0} items={positionMenu ? positionMenuItems : null} onClose={() => setPositionMenu(null)} />

      <AnimatePresence>
        {colorPickerFor && (
          <motion.div
            className="glass-flyout rounded-dialog fixed z-50 flex gap-1.5 p-2"
            style={{ left: colorPickerFor.x, top: colorPickerFor.y }}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.12, ease: [0.23, 1, 0.32, 1] }}
            onMouseLeave={() => setColorPickerFor(null)}
          >
            {PIN_ICON_COLORS.map((c) => (
              <button
                key={c.key}
                title={c.key}
                onClick={() => {
                  updateQuickAccessPin(colorPickerFor.pin.id, { color: c.from });
                  setColorPickerFor(null);
                }}
                className="h-6 w-6 shrink-0 rounded-pill ring-1 ring-inset ring-white/20 transition-transform hover:scale-110"
                style={{ background: c.from }}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <Modal open={!!renameTarget} onClose={() => setRenameTarget(null)} title="Rename" width={360}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (renameTarget && renameDraft.trim()) updateQuickAccessPin(renameTarget.id, { name: renameDraft.trim() });
            setRenameTarget(null);
          }}
        >
          <Input autoFocus value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} />
          <div className="mt-3 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Rename
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
