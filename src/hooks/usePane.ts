import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { joinPath, parentPath } from "../lib/format";
import { useSettingsStore } from "../store/useSettingsStore";
import { subscribeTransferCompletion } from "../lib/transferRefreshBus";
import type { UndoAction } from "../store/useUndoStore";
import type { DirEntry } from "../lib/types";

/** How long a burst of same-destination transfer completions (e.g. 500 small
 *  uploads finishing within milliseconds of each other) is coalesced into a
 *  single reload, instead of reloading the pane once per file. */
const TRANSFER_REFRESH_DEBOUNCE_MS = 400;
/** How long a just-arrived file stays flagged in `recentlyAddedPaths` so the
 *  pane can briefly highlight it. */
const RECENTLY_ADDED_HIGHLIGHT_MS = 2000;

/** Normalizes away a trailing separator so e.g. "/var/www" and "/var/www/"
 *  compare equal - both are valid spellings of the same pane path. */
function normalizePath(path: string, sep: "/" | "\\"): string {
  return path.length > 1 && path.endsWith(sep) ? path.slice(0, -1) : path;
}

/** Where a remote delete goes instead of being removed outright - see
 *  `useRemoteTrash` in Settings -> ... and `removeSelected` below. Kept
 *  right next to each deleted item's own parent directory (rather than
 *  one shared top-level folder) so trashing something deep in a tree
 *  never needs a cross-directory move on servers that don't support one. */
const TRASH_DIR_NAME = ".trm-trash";

export type SortKey = "name" | "size" | "modified";
export type PaneKind = "local" | "remote";

export interface PaneController {
  kind: PaneKind;
  /** Null for the local pane, or when the remote pane has no active connection yet. */
  connectionId: string | null;
  path: string;
  entries: DirEntry[];
  loading: boolean;
  error: string | null;
  selection: Set<string>;
  /** Paths a finished transfer just deposited in this pane, briefly, for a
   *  "just arrived" highlight - see `transferRefreshBus`. */
  recentlyAddedPaths: Set<string>;
  sortKey: SortKey;
  sortDir: 1 | -1;
  filter: string;
  sep: "/" | "\\";
  setFilter: (f: string) => void;
  setSort: (key: SortKey) => void;
  refresh: () => void;
  navigate: (path: string) => void;
  navigateInto: (entry: DirEntry) => void;
  navigateUp: () => void;
  /** Browser-style path history for the titlebar's back/forward arrows. */
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  toggleSelect: (path: string, additive: boolean) => void;
  selectRange: (from: string, to: string) => void;
  /** Replaces the selection outright (used by rubber-band/marquee selection). */
  replaceSelection: (paths: string[]) => void;
  clearSelection: () => void;
  mkdir: (name: string) => Promise<void>;
  /** Deletes every selected entry, continuing past individual failures.
   *  Resolves with one message per item that failed (empty = all succeeded). */
  removeSelected: () => Promise<string[]>;
  rename: (path: string, newName: string) => Promise<void>;
  chmod: ((path: string, mode: number, recursive?: boolean) => Promise<void>) | null;
}

/** Fire-and-forget: whenever a directory listing turns up its own
 *  `.trm-trash` subfolder, opportunistically deletes (for real) whatever's
 *  inside it older than the configured retention - see `useRemoteTrash`.
 *  There is deliberately no whole-tree sweep (that would mean recursively
 *  walking the entire remote filesystem on every connect, which is both
 *  slow and risky against a large or slow server); a trash folder is only
 *  ever emptied by revisiting the directory it lives next to. */
async function autoEmptyTrashIfPresent(connectionId: string, list: DirEntry[]): Promise<void> {
  const days = useSettingsStore.getState().trashRetentionDays;
  if (days <= 0) return;
  const trash = list.find((e) => e.is_dir && e.name === TRASH_DIR_NAME);
  if (!trash) return;
  try {
    const items = await api.listRemoteDir(connectionId, trash.path);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    await Promise.all(
      items.map(async (item) => {
        const match = /^(\d+)_/.exec(item.name);
        const trashedAt = match ? Number(match[1]) : NaN;
        if (!Number.isFinite(trashedAt) || trashedAt >= cutoff) return;
        await (item.is_dir ? api.remoteRemoveDir(connectionId, item.path) : api.remoteRemoveFile(connectionId, item.path)).catch(
          () => {},
        );
      }),
    );
  } catch {
    // Best-effort housekeeping - never surfaces an error for this.
  }
}

/** Detects a Windows-style path (`C:\...`) to pick the right separator. */
function sepFor(path: string): "/" | "\\" {
  return /^[a-zA-Z]:\\/.test(path) || path.includes("\\") ? "\\" : "/";
}

export function usePane(
  kind: PaneKind,
  connectionId: string | null,
  initialPath: string,
  /** Reports invertible actions (rename/mkdir) to the owning tab's own undo
   *  stack - a plain callback rather than importing a store directly, so
   *  each connection tab can keep a fully independent undo history. */
  pushUndo: (action: UndoAction) => void = () => {},
): PaneController {
  const [path, setPathState] = useState(initialPath);
  const [entries, setEntries] = useState<DirEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [filter, setFilter] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [recentlyAddedPaths, setRecentlyAddedPaths] = useState<Set<string>>(new Set());

  const canBrowse = kind === "local" || connectionId != null;

  // A reload triggered only by `reloadToken` (manual "reload" click, a
  // finished transfer, mkdir/rename/delete) keeps whatever's still selected;
  // only an actual navigation to a different path should drop the selection.
  const lastListedPath = useRef<string | null>(null);

  useEffect(() => {
    if (!canBrowse) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const isNavigation = lastListedPath.current !== path;
    const task =
      kind === "local" ? api.listLocalDir(path) : api.listRemoteDir(connectionId as string, path);
    task
      .then((list) => {
        if (!cancelled) {
          setEntries(list);
          lastListedPath.current = path;
          if (isNavigation) {
            setSelection(new Set());
          } else {
            const stillPresent = new Set(list.map((e) => e.path));
            setSelection((prev) => new Set([...prev].filter((p) => stillPresent.has(p))));
          }
          if (kind === "remote" && connectionId) void autoEmptyTrashIfPresent(connectionId, list);
        }
      })
      .catch((e) => !cancelled && setError(String(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, connectionId, path, reloadToken, canBrowse]);

  const refresh = useCallback(() => setReloadToken((t) => t + 1), []);

  // Reload automatically once a transfer finishes into this exact pane -
  // its destination folder, and (for a remote pane) its destination
  // connection - instead of leaving the new file invisible until the user
  // manually clicks "reload". Debounced so a batch of many small transfers
  // landing within milliseconds of each other coalesces into one reload.
  const pendingHighlightRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!canBrowse) return;
    return subscribeTransferCompletion((event) => {
      if (event.kind !== kind) return;
      if (kind === "remote" && event.connectionId !== connectionId) return;
      if (normalizePath(event.folder, sepFor(event.folder)) !== normalizePath(path, sepFor(path))) return;

      pendingHighlightRef.current.add(joinPath(path, event.name, sepFor(path)));
      if (debounceTimerRef.current != null) window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        const justArrived = pendingHighlightRef.current;
        pendingHighlightRef.current = new Set();
        refresh();
        setRecentlyAddedPaths(justArrived);
        window.setTimeout(() => setRecentlyAddedPaths(new Set()), RECENTLY_ADDED_HIGHLIGHT_MS);
      }, TRANSFER_REFRESH_DEBOUNCE_MS);
    });
  }, [canBrowse, kind, connectionId, path, refresh]);

  useEffect(() => {
    setPathState(initialPath);
    setNav({ history: [initialPath], index: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId]);

  // Path history for the titlebar's back/forward arrows - pushes on every
  // real navigation, but not on the goBack/goForward moves below (those
  // just replay a spot already in history, which would otherwise erase the
  // "forward" entries or re-push the same path).
  const [nav, setNav] = useState<{ history: string[]; index: number }>({ history: [initialPath], index: 0 });
  const skipNextHistoryPush = useRef(false);

  useEffect(() => {
    if (skipNextHistoryPush.current) {
      skipNextHistoryPush.current = false;
      return;
    }
    setNav((prev) => {
      if (prev.history[prev.index] === path) return prev;
      const truncated = prev.history.slice(0, prev.index + 1);
      return { history: [...truncated, path], index: truncated.length };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const goBack = useCallback(() => {
    setNav((prev) => {
      if (prev.index <= 0) return prev;
      skipNextHistoryPush.current = true;
      setPathState(prev.history[prev.index - 1]);
      return { ...prev, index: prev.index - 1 };
    });
  }, []);

  const goForward = useCallback(() => {
    setNav((prev) => {
      if (prev.index >= prev.history.length - 1) return prev;
      skipNextHistoryPush.current = true;
      setPathState(prev.history[prev.index + 1]);
      return { ...prev, index: prev.index + 1 };
    });
  }, []);

  const sep = useMemo(() => sepFor(path), [path]);

  const sorted = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q ? entries.filter((e) => e.name.toLowerCase().includes(q)) : entries;
    const dirsFirst = [...filtered].sort((a, b) => {
      if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
      let cmp = 0;
      if (sortKey === "name") cmp = a.name.localeCompare(b.name, undefined, { numeric: true });
      else if (sortKey === "size") cmp = a.size - b.size;
      else cmp = (a.modified ?? "").localeCompare(b.modified ?? "");
      return cmp * sortDir;
    });
    return dirsFirst;
  }, [entries, filter, sortKey, sortDir]);

  const navigate = useCallback((p: string) => setPathState(p), []);

  const navigateInto = useCallback(
    (entry: DirEntry) => {
      if (entry.is_dir) setPathState(entry.path);
    },
    [],
  );

  const navigateUp = useCallback(() => setPathState((p) => parentPath(p, sepFor(p))), []);

  const toggleSelect = useCallback((p: string, additive: boolean) => {
    setSelection((prev) => {
      const next = additive ? new Set(prev) : new Set<string>();
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  }, []);

  const selectRange = useCallback(
    (from: string, to: string) => {
      const paths = sorted.map((e) => e.path);
      const a = paths.indexOf(from);
      const b = paths.indexOf(to);
      if (a === -1 || b === -1) return;
      const [lo, hi] = a < b ? [a, b] : [b, a];
      setSelection(new Set(paths.slice(lo, hi + 1)));
    },
    [sorted],
  );

  const clearSelection = useCallback(() => setSelection(new Set()), []);

  const replaceSelection = useCallback((paths: string[]) => setSelection(new Set(paths)), []);

  const mkdir = useCallback(
    async (name: string) => {
      const full = joinPath(path, name, sep);
      if (kind === "local") await api.localMkdir(full);
      else await api.remoteMkdir(connectionId as string, full);
      pushUndo({ type: "mkdir", kind, connectionId, path: full });
      refresh();
    },
    [kind, connectionId, path, sep, refresh, pushUndo],
  );

  const removeSelected = useCallback(async () => {
    const targets = sorted.filter((e) => selection.has(e.path));
    const failures: string[] = [];
    // Already browsing .trm-trash: deleting there always means "for real" -
    // otherwise nothing emptied would ever actually free space.
    const inTrashAlready = kind === "remote" && path.split(sep).filter(Boolean).pop() === TRASH_DIR_NAME;
    const useTrash = kind === "remote" && !inTrashAlready && useSettingsStore.getState().useRemoteTrash;
    // One failing item (permission denied, file in use, ...) must not abort
    // the rest of the batch, and the pane must always refresh afterward -
    // previously an unhandled rejection here silently stopped the loop and
    // skipped the refresh, making delete look like it did nothing at all.
    for (const t of targets) {
      try {
        if (kind === "local") {
          if (t.is_dir) await api.localRemoveDir(t.path);
          else await api.localRemoveFile(t.path);
        } else if (useTrash) {
          const trashDir = joinPath(parentPath(t.path, sep), TRASH_DIR_NAME, sep);
          // Already exists on every delete after the first - any mkdir
          // failure here is swallowed, since a *real* problem (permission
          // denied, read-only mount, ...) still surfaces loudly from the
          // rename right below, which is what actually matters.
          await api.remoteMkdir(connectionId as string, trashDir).catch(() => {});
          const trashPath = joinPath(trashDir, `${Date.now()}_${t.name}`, sep);
          await api.remoteRename(connectionId as string, t.path, trashPath);
          pushUndo({ type: "rename", kind, connectionId, from: t.path, to: trashPath });
        } else {
          if (t.is_dir) await api.remoteRemoveDir(connectionId as string, t.path);
          else await api.remoteRemoveFile(connectionId as string, t.path);
        }
      } catch (e) {
        failures.push(`${t.name}: ${String(e)}`);
      }
    }
    refresh();
    return failures;
  }, [kind, connectionId, sorted, selection, refresh, path, sep, pushUndo]);

  const rename = useCallback(
    async (p: string, newName: string) => {
      const to = joinPath(parentPath(p, sep), newName, sep);
      if (kind === "local") await api.localRename(p, to);
      else await api.remoteRename(connectionId as string, p, to);
      pushUndo({ type: "rename", kind, connectionId, from: p, to });
      refresh();
    },
    [kind, connectionId, sep, refresh, pushUndo],
  );

  const chmod =
    kind === "remote"
      ? async (p: string, mode: number, recursive?: boolean) => {
          if (recursive) await api.remoteChmodRecursive(connectionId as string, p, mode);
          else await api.remoteChmod(connectionId as string, p, mode);
          refresh();
        }
      : null;

  const setSort = useCallback((key: SortKey) => {
    setSortKey((prevKey) => {
      if (prevKey === key) {
        setSortDir((d) => (d === 1 ? -1 : 1));
        return prevKey;
      }
      setSortDir(1);
      return key;
    });
  }, []);

  return {
    kind,
    connectionId,
    path,
    entries: sorted,
    loading,
    error,
    selection,
    recentlyAddedPaths,
    sortKey,
    sortDir,
    filter,
    sep,
    setFilter,
    setSort,
    refresh,
    navigate,
    navigateInto,
    navigateUp,
    canGoBack: nav.index > 0,
    canGoForward: nav.index < nav.history.length - 1,
    goBack,
    goForward,
    toggleSelect,
    selectRange,
    replaceSelection,
    clearSelection,
    mkdir,
    removeSelected,
    rename,
    chmod,
  };
}
