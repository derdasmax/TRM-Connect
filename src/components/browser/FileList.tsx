import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatBytes, formatDate, permissionsToString } from "../../lib/format";
import { cn } from "../../lib/cn";
import { isTypingTarget } from "../../lib/dom";
import { iconForEntry } from "../../lib/fileIcons";
import type { DirEntry } from "../../lib/types";
import type { PaneController } from "../../hooks/usePane";
import { useFileDragStore } from "../../store/useFileDragStore";

const ROW_HEIGHT = 30;
/** Distance from the top/bottom edge, in px, at which auto-scroll kicks in during a drag. */
const AUTOSCROLL_EDGE = 36;
/** Fastest auto-scroll speed, in px per animation frame. */
const AUTOSCROLL_MAX_SPEED = 20;
/** Minimum pointer movement, in px, before a mousedown-on-empty-space becomes a marquee drag
 *  instead of a plain click-to-deselect. */
const DRAG_THRESHOLD = 4;

interface FileListProps {
  pane: PaneController;
  onOpen: (entry: DirEntry) => void;
  onContextMenu: (entry: DirEntry | null, x: number, y: number) => void;
  onQuickLook: (entry: DirEntry) => void;
  onDeleteRequest: () => void;
  showPermissions?: boolean;
  dropHighlight?: boolean;
}

interface MarqueeRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface DragState {
  /** Pointer-down position in content-space (scrollTop + pointer-Y-in-container), stable for the whole drag. */
  startContentY: number;
  startClientX: number;
  /** Raw, unadjusted client coordinates at mousedown - used only for the drag-threshold check. */
  startRawX: number;
  startRawY: number;
  /** Selection present before the drag started; unioned with the swept range when Ctrl/Cmd is held. */
  baseSelection: Set<string>;
  additive: boolean;
  entries: DirEntry[];
  lastClientX: number;
  lastClientY: number;
}

export function FileList({
  pane,
  onOpen,
  onContextMenu,
  onQuickLook,
  onDeleteRequest,
  showPermissions,
  dropHighlight,
}: FileListProps) {
  const { t } = useTranslation();
  const parentRef = useRef<HTMLDivElement>(null);
  // Whether this pane is the one keyboard shortcuts (Delete, Space, arrow
  // navigation) should act on - true while the mouse hovers it *or* it holds
  // real DOM focus, so the exact same shortcuts work for a mouse user who
  // never clicks a row and a keyboard-only user tabbing between panes.
  const isActiveRef = useRef(false);
  const virtualizer = useVirtualizer({
    count: pane.entries.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  // Ref, not state: shift-click range-select must survive re-renders (which happen on
  // every selection change), so a plain `let` here would reset to null each render.
  const lastClickedRef = useRef<string | null>(null);

  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const rafRef = useRef<number | null>(null);
  const movedRef = useRef(false);

  // Pointer-based (not HTML5 draggable) drag of the current selection onto the
  // opposite pane, for a transfer - HTML5 drag events never fire while Tauri's
  // `dragDropEnabled` is on, since that setting disables the webview's native
  // HTML5 DnD API in favor of real OS file drops.
  const itemDragRef = useRef<{
    startRawX: number;
    startRawY: number;
    moved: boolean;
    paths: string[];
    name: string;
    count: number;
    totalSize: number;
  } | null>(null);

  const applyDragSelection = useCallback(
    (curContentY: number) => {
      const drag = dragRef.current;
      if (!drag) return;
      const rowFromY = (y: number) => Math.floor(y / ROW_HEIGHT);
      const lo = Math.max(0, Math.min(rowFromY(drag.startContentY), rowFromY(curContentY)));
      const hi = Math.min(drag.entries.length - 1, Math.max(rowFromY(drag.startContentY), rowFromY(curContentY)));
      const swept = hi >= lo ? drag.entries.slice(lo, hi + 1).map((e) => e.path) : [];
      pane.replaceSelection(drag.additive ? [...drag.baseSelection, ...swept] : swept);
    },
    [pane],
  );

  const stopDrag = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    dragRef.current = null;
    setMarqueeRect(null);
  }, []);

  // The auto-scroll + marquee-geometry loop runs on rAF (not just on mousemove) so the
  // view keeps scrolling smoothly even while the pointer sits still past the edge.
  const tick = useCallback(() => {
    const drag = dragRef.current;
    const container = parentRef.current;
    if (!drag || !container) return;

    const rect = container.getBoundingClientRect();
    const { lastClientY } = drag;

    if (lastClientY < rect.top + AUTOSCROLL_EDGE) {
      const depth = Math.min(1, (rect.top + AUTOSCROLL_EDGE - lastClientY) / AUTOSCROLL_EDGE);
      container.scrollTop = Math.max(0, container.scrollTop - depth * AUTOSCROLL_MAX_SPEED);
    } else if (lastClientY > rect.bottom - AUTOSCROLL_EDGE) {
      const depth = Math.min(1, (lastClientY - (rect.bottom - AUTOSCROLL_EDGE)) / AUTOSCROLL_EDGE);
      container.scrollTop += depth * AUTOSCROLL_MAX_SPEED;
    }

    const curContentY = container.scrollTop + (lastClientY - rect.top);
    const top = Math.min(drag.startContentY, curContentY);
    const height = Math.abs(curContentY - drag.startContentY);
    const left = Math.min(drag.startClientX, drag.lastClientX - rect.left);
    const width = Math.abs(drag.lastClientX - rect.left - drag.startClientX);
    setMarqueeRect({ top, left, width, height });
    applyDragSelection(curContentY);

    rafRef.current = requestAnimationFrame(tick);
  }, [applyDragSelection]);

  // Moves (or extends, for Shift+arrow/Home/End) the selection to the entry
  // at `targetIndex`, scrolling it into view - the keyboard equivalent of
  // clicking (or shift-clicking) a row, so the whole list is browsable
  // without a mouse.
  const moveSelectionTo = useCallback(
    (targetIndex: number, extend: boolean) => {
      const entries = pane.entries;
      if (entries.length === 0) return;
      const clamped = Math.max(0, Math.min(entries.length - 1, targetIndex));
      const path = entries[clamped].path;
      if (extend && lastClickedRef.current) pane.selectRange(lastClickedRef.current, path);
      else {
        pane.toggleSelect(path, false);
        lastClickedRef.current = path;
      }
      virtualizer.scrollToIndex(clamped, { align: "auto" });
    },
    [pane, virtualizer],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!isActiveRef.current || isTypingTarget(e.target)) return;

      if (e.code === "Space") {
        if (pane.selection.size !== 1) return;
        const entry = pane.entries.find((en) => pane.selection.has(en.path));
        if (!entry || entry.is_dir) return;
        e.preventDefault();
        onQuickLook(entry);
        return;
      }

      if (e.key === "Delete") {
        if (pane.selection.size === 0) return;
        e.preventDefault();
        onDeleteRequest();
        return;
      }

      const currentIndex = lastClickedRef.current
        ? pane.entries.findIndex((en) => en.path === lastClickedRef.current)
        : -1;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const start = currentIndex === -1 ? (delta > 0 ? 0 : pane.entries.length - 1) : currentIndex + delta;
        moveSelectionTo(start, e.shiftKey);
        return;
      }

      if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        moveSelectionTo(e.key === "Home" ? 0 : pane.entries.length - 1, e.shiftKey);
        return;
      }

      if (e.key === "Enter") {
        const entry = pane.entries.find((en) => pane.selection.has(en.path));
        if (!entry) return;
        e.preventDefault();
        if (entry.is_dir) onOpen(entry);
        else onQuickLook(entry);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pane, onOpen, onQuickLook, onDeleteRequest, moveSelectionTo]);

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      const drag = dragRef.current;
      if (drag) {
        if (!movedRef.current) {
          const dx = e.clientX - drag.startRawX;
          const dy = e.clientY - drag.startRawY;
          if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
          movedRef.current = true;
        }
        drag.lastClientX = e.clientX;
        drag.lastClientY = e.clientY;
        return;
      }

      const itemDrag = itemDragRef.current;
      if (!itemDrag) return;
      if (!itemDrag.moved) {
        const dx = e.clientX - itemDrag.startRawX;
        const dy = e.clientY - itemDrag.startRawY;
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
        itemDrag.moved = true;
        useFileDragStore.getState().begin({
          source: pane.kind,
          paths: itemDrag.paths,
          name: itemDrag.name,
          count: itemDrag.count,
          totalSize: itemDrag.totalSize,
          x: e.clientX,
          y: e.clientY,
        });
      } else {
        useFileDragStore.getState().move(e.clientX, e.clientY, useFileDragStore.getState().drag?.armed ?? false);
      }
    }
    function onMouseUp() {
      stopDrag();
      itemDragRef.current = null;
    }
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [stopDrag, pane.kind]);

  const beginItemDrag = useCallback(
    (e: ReactMouseEvent, entry: DirEntry) => {
      if (e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (!pane.selection.has(entry.path)) {
        pane.toggleSelect(entry.path, false);
        lastClickedRef.current = entry.path;
      }
      const selected = pane.selection.has(entry.path) ? pane.selection : new Set([entry.path]);
      const dragEntries = pane.entries.filter((en) => selected.has(en.path) && !en.is_dir);
      if (dragEntries.length === 0) return;
      itemDragRef.current = {
        startRawX: e.clientX,
        startRawY: e.clientY,
        moved: false,
        paths: dragEntries.map((en) => en.path),
        name: dragEntries.length === 1 ? dragEntries[0].name : t("fileList.filesCount", { count: dragEntries.length }),
        count: dragEntries.length,
        totalSize: dragEntries.reduce((sum, en) => sum + en.size, 0),
      };
    },
    [pane, t],
  );

  const beginDrag = useCallback(
    (e: ReactMouseEvent) => {
      if (e.button !== 0 || !parentRef.current) return;
      const rect = parentRef.current.getBoundingClientRect();
      const additive = e.metaKey || e.ctrlKey;
      movedRef.current = false;
      dragRef.current = {
        startContentY: parentRef.current.scrollTop + (e.clientY - rect.top),
        startClientX: e.clientX - rect.left,
        startRawX: e.clientX,
        startRawY: e.clientY,
        baseSelection: additive ? new Set(pane.selection) : new Set(),
        additive,
        entries: pane.entries,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
      };
      if (!additive) pane.clearSelection();
      rafRef.current = requestAnimationFrame(tick);
    },
    [pane, tick],
  );

  const selectionSize = pane.entries.reduce((sum, e) => (pane.selection.has(e.path) ? sum + e.size : sum), 0);

  return (
    <div
      ref={parentRef}
      tabIndex={0}
      role="listbox"
      aria-multiselectable="true"
      className={cn(
        "relative flex-1 overflow-y-auto overflow-x-hidden select-none outline-none",
        "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500",
        dropHighlight && "outline outline-2 -outline-offset-2 outline-accent-500",
      )}
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          onContextMenu(null, e.clientX, e.clientY);
        }
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) beginDrag(e);
      }}
      onMouseEnter={() => (isActiveRef.current = true)}
      onMouseLeave={() => (isActiveRef.current = false)}
      onFocus={() => (isActiveRef.current = true)}
      onBlur={() => (isActiveRef.current = false)}
    >
      {pane.loading && pane.entries.length === 0 && (
        <div className="space-y-1 p-2">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-[26px] animate-pulse rounded-control bg-surface-2/60" style={{ opacity: 1 - i * 0.06 }} />
          ))}
        </div>
      )}

      {!pane.loading && pane.entries.length === 0 && (
        <div className="flex h-full items-center justify-center text-sm text-zinc-500">
          {pane.filter ? "No matching files" : "This folder is empty"}
        </div>
      )}

      <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
        {virtualizer.getVirtualItems().map((row) => {
          const entry = pane.entries[row.index];
          const { Icon, colorClass } = iconForEntry(entry);
          const selected = pane.selection.has(entry.path);
          const justArrived = pane.recentlyAddedPaths.has(entry.path);
          return (
            <div
              key={entry.path}
              data-path={entry.path}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: row.size,
                transform: `translateY(${row.start}px)`,
              }}
              role="option"
              aria-selected={selected}
              className={cn(
                "group flex select-none items-center gap-2 rounded-control px-2 text-[13px] text-zinc-300 transition-colors duration-500",
                selected ? "bg-accent-600/25 text-zinc-100" : "hover:bg-surface-2",
                justArrived && !selected && "bg-emerald-500/15",
              )}
              onMouseDown={(e) => beginItemDrag(e, entry)}
              onClick={(e) => {
                if (e.shiftKey && lastClickedRef.current) pane.selectRange(lastClickedRef.current, entry.path);
                else pane.toggleSelect(entry.path, e.metaKey || e.ctrlKey);
                lastClickedRef.current = entry.path;
                parentRef.current?.focus();
              }}
              onDoubleClick={() => (entry.is_dir ? onOpen(entry) : onQuickLook(entry))}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!pane.selection.has(entry.path)) pane.toggleSelect(entry.path, false);
                onContextMenu(entry, e.clientX, e.clientY);
              }}
              title={entry.is_symlink && entry.symlink_target ? `${entry.name} → ${entry.symlink_target}` : undefined}
            >
              <Icon size={15} className={cn("shrink-0 transition-transform group-hover:scale-110", colorClass)} />
              <span className="min-w-0 flex-1 truncate">{entry.name}</span>
              {showPermissions && (
                <span className="w-20 shrink-0 font-mono text-[11px] text-zinc-500">
                  {permissionsToString(entry.permissions)}
                </span>
              )}
              <span className="w-16 shrink-0 text-right text-zinc-500">
                {entry.is_dir ? "" : formatBytes(entry.size)}
              </span>
              <span className="w-32 shrink-0 text-right text-zinc-500">{formatDate(entry.modified)}</span>
            </div>
          );
        })}

        {marqueeRect && movedRef.current && (
          <div
            className="pointer-events-none absolute z-10 rounded-control border border-accent-400 bg-accent-500/15 shadow-[0_0_0_1px_rgba(139,92,246,0.15)] transition-[opacity] duration-75"
            style={{
              top: marqueeRect.top,
              left: marqueeRect.left,
              width: marqueeRect.width,
              height: marqueeRect.height,
            }}
          />
        )}
      </div>

      {marqueeRect && movedRef.current && pane.selection.size > 0 && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 z-20 w-fit -translate-x-1/2 rounded-pill border border-surface-border bg-surface-2/95 px-3 py-1 text-[11px] font-medium text-zinc-200 shadow-lg backdrop-blur">
          {pane.selection.size} ausgewählt · {formatBytes(selectionSize)}
        </div>
      )}
    </div>
  );
}
