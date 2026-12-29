import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openFolderDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { ChevronLeft, ChevronRight, Loader2, Plug, RotateCcw, Server, ShieldCheck } from "lucide-react";
import { TopBar } from "../layout/TopBar";
import { Pane } from "../browser/Pane";
import { TerminalView } from "../terminal/TerminalView";
import { DragGhost, type DragGhostInfo } from "../browser/DragGhost";
import { useFileDragStore } from "../../store/useFileDragStore";
import { QuickAccessBar } from "../quickaccess/QuickAccessBar";
import { ConflictDialog } from "../transfers/ConflictDialog";
import { SyncDirectoriesDialog } from "../sync/SyncDirectoriesDialog";
import { CloudSyncDialog } from "../sync/CloudSyncDialog";
import { SiteManagerModal } from "../sitemanager/SiteManagerModal";
import { QuickConnectModal } from "../sitemanager/QuickConnectModal";
import { SecretRecoveryModal } from "../sitemanager/SecretRecoveryModal";
import { ErrorNotice } from "../common/ErrorNotice";
import { Button, IconButton } from "../ui/Button";
import { InfoBar } from "../ui/InfoBar";
import { usePane } from "../../hooks/usePane";
import { joinPath } from "../../lib/format";
import { cn } from "../../lib/cn";
import { useConflictAwareEnqueue } from "../../hooks/useConflictAwareEnqueue";
import { api, isTauri } from "../../lib/api";
import { isTypingTarget } from "../../lib/dom";
import { isSecretDecryptError } from "../../lib/friendlyError";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useSessionStore } from "../../store/useSessionStore";
import { useRecentPathsStore } from "../../store/useRecentPathsStore";
import { useSitesStore } from "../../store/useSitesStore";
import { useToastStore } from "../../store/useToastStore";
import { useTabsStore } from "../../store/useTabsStore";
import { useHandoverSnapshotStore, type TabHandoverSnapshot } from "../../store/useHandoverSnapshotStore";
import { useUiStore } from "../../store/useUiStore";
import { createUndoStore } from "../../store/useUndoStore";
import { newPinId } from "../../lib/types";
import type { AuthMethod, ConnectionInfo, DriveInfo, QuickAccessPin, SiteProfile } from "../../lib/types";

function basename(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path;
}

interface ConnectionWorkspaceProps {
  tabId: string;
  /** Whether this tab is the one currently shown - other tabs stay mounted
   *  (to keep their connection and pane state alive) but hidden, and must
   *  not react to global keyboard shortcuts meant for the visible tab. */
  active: boolean;
}

/** Everything for one connection tab: its own local/remote pane pair, its
 *  own connection lifecycle, its own undo history, and the dialogs that
 *  belong to making or managing that connection. Multiple instances of this
 *  run side by side (one per open tab), each fully independent. */
export function ConnectionWorkspace({ tabId, active }: ConnectionWorkspaceProps) {
  const [homeDir, setHomeDir] = useState<string>("");
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [activeSiteId, setActiveSiteId] = useState<string | null>(null);
  const [siteManagerOpen, setSiteManagerOpen] = useState(false);
  const [quickConnectOpen, setQuickConnectOpen] = useState(false);
  const [hostKeyNotice, setHostKeyNotice] = useState<{ fingerprint: string; canPin: boolean } | null>(null);
  // Set instead of a plain connectError when a saved site's password/key
  // passphrase can't be decrypted - see SecretRecoveryModal.
  const [secretRecoverySite, setSecretRecoverySite] = useState<SiteProfile | null>(null);
  // Which pane the titlebar's back/forward arrows act on - whichever one
  // the pointer was last over, so it tracks attention without needing real
  // DOM focus (clicking a file list row already steals focus for other
  // reasons, e.g. keyboard shortcuts).
  const [focusedPane, setFocusedPane] = useState<"local" | "remote">("local");
  const [dragOverRemote, setDragOverRemote] = useState(false);
  const [dragGhost, setDragGhost] = useState<DragGhostInfo | null>(null);
  const [syncDialogOpen, setSyncDialogOpen] = useState(false);
  const [cloudSyncOpen, setCloudSyncOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sessionRestoreDismissed, setSessionRestoreDismissed] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [terminalOpen, setTerminalOpen] = useState(false);
  // Lazily mounted on first use - most connections never open a terminal,
  // and TerminalView opens a real SSH shell channel the moment it mounts.
  const [terminalEverOpened, setTerminalEverOpened] = useState(false);
  const [terminalInitialCwd, setTerminalInitialCwd] = useState<string | null>(null);
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(null);

  const localPaneRef = useRef<HTMLDivElement>(null);
  const remotePaneRef = useRef<HTMLDivElement>(null);
  const connectionRef = useRef<ConnectionInfo | null>(null);
  // What to reconnect with (and where to resume browsing) once the active
  // connection is found to be dead. Cleared on an intentional disconnect so
  // auto-reconnect never fires after the user chose to disconnect.
  const lastConnectRef = useRef<{ profile: SiteProfile; siteId: string | null } | null>(null);
  const remotePathRef = useRef<string>("/");
  // A directory to jump to once the *next* connection lands - either the
  // path being resumed after a reconnect, or a specific recent path picked
  // from the Command Palette. Needed because usePane resets its own path to
  // its initialPath ("/") the moment the connection id it's given changes,
  // which would otherwise clobber a plain navigate() call made right after
  // connecting.
  const pendingRemotePathRef = useRef<string | null>(null);
  const reconnectAbortRef = useRef(false);
  const reconnectingRef = useRef(false);
  const { save: saveSite } = useSitesStore();
  const conflictAware = useConflictAwareEnqueue();
  const [useTabUndoStore] = useState(() => createUndoStore());
  const canUndo = useTabUndoStore((s) => s.undoStack.length > 0);
  const canRedo = useTabUndoStore((s) => s.redoStack.length > 0);
  const lastSiteId = useSessionStore((s) => s.lastSiteId);
  const sites = useSitesStore((s) => s.sites);
  const { setTabTitle, setTabStatus } = useTabsStore();
  const currentSiteName = activeSiteId ? sites.find((s) => s.id === activeSiteId)?.name ?? null : null;

  const quickAccessVisible = useSettingsStore((s) => s.quickAccessVisible);
  const quickAccessPosition = useSettingsStore((s) => s.quickAccessPosition);
  const quickAccessShowLabels = useSettingsStore((s) => s.quickAccessShowLabels);
  const quickAccessSidebarWidth = useSettingsStore((s) => s.quickAccessSidebarWidth);
  const quickAccessSidebarCollapsed = useSettingsStore((s) => s.quickAccessSidebarCollapsed);
  const [showDrives, setShowDrives] = useState(false);
  const [drives, setDrives] = useState<DriveInfo[]>([]);

  useEffect(() => {
    void api.localHomeDir().then(setHomeDir);
  }, []);

  // Closing a tab unmounts this component; without this, the backend
  // connection it opened would never be told to disconnect and would leak
  // for the lifetime of the app.
  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);
  useEffect(
    () => () => {
      reconnectAbortRef.current = true;
      if (connectionRef.current) void api.disconnect(connectionRef.current.connection_id).catch(() => {});
    },
    [],
  );

  const localPane = usePane("local", null, homeDir || "/", (a) => useTabUndoStore.getState().push(a));
  const remotePane = usePane(
    "remote",
    connection?.connection_id ?? null,
    "/",
    (a) => useTabUndoStore.getState().push(a),
  );

  // Re-sync local pane's initial path once the real home directory resolves,
  // restoring the last session's local path when one was saved.
  useEffect(() => {
    if (homeDir) localPane.navigate(useSessionStore.getState().lastLocalPath || homeDir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeDir]);

  // Lets a seamless-update handover (see updaterV2.ts) ask this tab for a
  // "where are you right now" snapshot without lifting all of this state
  // into a shared store - a ref so the registered function always reads
  // the latest closure values without re-registering on every render.
  const handoverSnapshotRef = useRef<() => TabHandoverSnapshot>(null!);
  handoverSnapshotRef.current = () => ({
    tabId,
    siteId: activeSiteId,
    localPath: localPane.path,
    remotePath: connection ? remotePane.path : null,
    selection: [...localPane.selection, ...remotePane.selection],
    activeView: terminalOpen ? "terminal" : "explorer",
    terminalOpen,
  });
  useEffect(() => {
    const { register, unregister } = useHandoverSnapshotStore.getState();
    register(tabId, () => handoverSnapshotRef.current());
    return () => unregister(tabId);
  }, [tabId]);

  useEffect(() => {
    // Gated on `homeDir` too: before it resolves, `localPane.path` is still
    // sitting on usePane's own placeholder fallback ("/"), and persisting
    // that would permanently mask the real home directory once it arrives.
    if (homeDir && localPane.path) useSessionStore.getState().setLastLocalPath(localPane.path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localPane.path, homeDir]);

  useEffect(() => {
    if (connection && remotePane.path) useSessionStore.getState().setLastRemoteDir(remotePane.path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, remotePane.path]);

  // Feeds the Command Palette's global search: jumping straight to a
  // directory browsed before on this site, not just its root. Only saved
  // sites get a remembered history - a quick-connect session has no stable
  // id to key it against.
  useEffect(() => {
    if (connection && activeSiteId && remotePane.path) {
      useRecentPathsStore.getState().recordVisit(activeSiteId, remotePane.path);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, activeSiteId, remotePane.path]);

  // Tracks the remote pane's current path outside of React state so a
  // reconnect (triggered from a plain callback, not a render) can read it
  // without becoming a dependency that would re-run other effects.
  useEffect(() => {
    remotePathRef.current = remotePane.path;
  }, [remotePane.path]);

  // usePane resets its path back to its `initialPath` ("/") whenever the
  // connection id it's given changes - true for a normal first connect, but
  // wrong for a reconnect, where the user was mid-directory and expects to
  // land back where they were. Restore it once the new connection lands.
  useEffect(() => {
    if (connection && pendingRemotePathRef.current) {
      remotePane.navigate(pendingRemotePathRef.current);
      pendingRemotePathRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection]);

  // Tab title/status mirror this workspace's connection state so the tab
  // strip (rendered outside this component) stays in sync.
  useEffect(() => {
    setTabTitle(
      tabId,
      connection || reconnecting ? sites.find((s) => s.id === activeSiteId)?.name || "Connected" : "New Tab",
    );
    setTabStatus(
      tabId,
      connection
        ? "connected"
        : reconnecting
          ? "reconnecting"
          : connecting
            ? "connecting"
            : connectError
              ? "error"
              : "disconnected",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId, connection, connecting, reconnecting, connectError, activeSiteId, sites]);

  // Connection health-check / auto-reconnect: while connected, periodically
  // probe the session with a lightweight remote call. A real dropped
  // connection (network blip, server restart, idle timeout) surfaces as a
  // failure here well before the user notices - stat/list calls elsewhere
  // would eventually fail too, but only on the next thing they click.
  useEffect(() => {
    if (!connection) return;
    const connectionId = connection.connection_id;
    const interval = window.setInterval(() => {
      void api.remoteCanonicalize(connectionId, "/").catch(() => void attemptReconnect());
    }, 15000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection]);

  async function attemptReconnect() {
    const saved = lastConnectRef.current;
    if (!saved || reconnectingRef.current) return;
    reconnectingRef.current = true;
    reconnectAbortRef.current = false;
    pendingRemotePathRef.current = remotePathRef.current;
    setConnection(null);
    setReconnecting(true);

    const backoffMs = [1000, 2000, 4000, 8000, 16000];
    try {
      for (let attempt = 1; attempt <= backoffMs.length; attempt++) {
        if (reconnectAbortRef.current) return;
        setReconnectAttempt(attempt);
        try {
          const info = saved.siteId
            ? await api.connectSavedSite(saved.siteId)
            : await api.quickConnect(saved.profile);
          if (reconnectAbortRef.current) {
            pendingRemotePathRef.current = null;
            void api.disconnect(info.connection_id).catch(() => {});
            return;
          }
          setConnection(info);
          setConnectError(null);
          useToastStore.getState().push({
            kind: "success",
            title: "Reconnected",
            message: saved.profile.name || saved.profile.host,
          });
          return;
        } catch {
          if (attempt === backoffMs.length) {
            pendingRemotePathRef.current = null;
            setConnectError("Connection lost. Automatic reconnect failed after several attempts.");
            useToastStore.getState().push({
              kind: "error",
              title: "Disconnected",
              message: `Lost connection to ${saved.profile.name || saved.profile.host}`,
            });
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, backoffMs[attempt - 1]));
        }
      }
    } finally {
      setReconnecting(false);
      reconnectingRef.current = false;
    }
  }

  function cancelReconnect() {
    reconnectAbortRef.current = true;
    pendingRemotePathRef.current = null;
    setReconnecting(false);
  }

  // Exposes this tab's actions to the Command Palette (Ctrl+K), which lives
  // outside any single tab and needs a way to act "on whichever tab is
  // currently active" without owning that tab's state itself.
  useEffect(() => {
    if (!active) return;
    useUiStore.getState().setActiveWorkspaceActions({
      openQuickConnect: () => setQuickConnectOpen(true),
      openSiteManager: () => setSiteManagerOpen(true),
      disconnect: () => void handleDisconnect(),
      connectToSite: (site, path) => void handleConnect(site, site.id, path),
      undo: () => void handleUndo(),
      redo: () => void handleRedo(),
      canUndo,
      canRedo,
      connected: !!connection,
      localPath: localPane.path,
      remotePath: connection ? remotePane.path : null,
      connectedSiteId: activeSiteId,
      onActivateLocal: activateLocalPath,
      onActivateRemote: (siteId, path) => {
        if (connection && activeSiteId === siteId) remotePane.navigate(path);
      },
      onActivateThisPc: openDrivesView,
      onActivateShell: (kind) => void activateShell(kind),
      onPinCurrentLocal: pinCurrentLocal,
      onPinCurrentRemote: connection && activeSiteId ? pinCurrentRemote : undefined,
      onAddFolder: () => void addFolderPin(),
      onRelink: (pin) => void relinkPin(pin),
      canGoBack: focusedPane === "remote" && connection ? remotePane.canGoBack : localPane.canGoBack,
      canGoForward: focusedPane === "remote" && connection ? remotePane.canGoForward : localPane.canGoForward,
      goBack: focusedPane === "remote" && connection ? remotePane.goBack : localPane.goBack,
      goForward: focusedPane === "remote" && connection ? remotePane.goForward : localPane.goForward,
      openSyncDirectories: () => setSyncDialogOpen(true),
      openCloudSync: () => setCloudSyncOpen(true),
      toggleTerminal: supportsTerminal ? () => (terminalOpen ? setTerminalOpen(false) : openTerminalHere()) : undefined,
      terminalOpen,
      runSnippet: supportsTerminal ? runSnippet : undefined,
    });
    return () => {
      if (useUiStore.getState().activeWorkspaceActions) useUiStore.getState().setActiveWorkspaceActions(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    connection,
    canUndo,
    canRedo,
    localPane.path,
    remotePane.path,
    activeSiteId,
    focusedPane,
    localPane.canGoBack,
    localPane.canGoForward,
    remotePane.canGoBack,
    remotePane.canGoForward,
    terminalOpen,
    activeTerminalId,
  ]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!active || isTypingTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      void (e.shiftKey ? handleRedo() : handleUndo());
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  async function handleUndo() {
    try {
      const kind = await useTabUndoStore.getState().undo();
      if (kind === "local") localPane.refresh();
      else if (kind === "remote") remotePane.refresh();
    } catch (e) {
      setActionError(String(e));
    }
  }

  async function handleRedo() {
    try {
      const kind = await useTabUndoStore.getState().redo();
      if (kind === "local") localPane.refresh();
      else if (kind === "remote") remotePane.refresh();
    } catch (e) {
      setActionError(String(e));
    }
  }

  async function restoreLastSession() {
    const site = sites.find((s) => s.id === lastSiteId);
    setSessionRestoreDismissed(true);
    if (!site) return;
    await handleConnect(site, site.id, useSessionStore.getState().lastRemoteDir || undefined);
  }

  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    // Bumped on every enter/leave/drop so a stat lookup kicked off for one
    // drag can't land after that drag has already ended (fast re-drag, or a
    // drop that fires before sizes resolve).
    let dragToken = 0;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "leave") {
          dragToken++;
          setDragOverRemote(false);
          setDragGhost(null);
          return;
        }

        const rect = remotePaneRef.current?.getBoundingClientRect();
        const ratio = window.devicePixelRatio || 1;
        const x = payload.position.x / ratio;
        const y = payload.position.y / ratio;
        const over = !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

        if (payload.type === "enter") {
          const token = ++dragToken;
          const paths = payload.paths;
          setDragOverRemote(over);
          setDragGhost({
            x,
            y,
            name: paths.length === 1 ? basename(paths[0]) : `${paths.length} items`,
            count: paths.length,
            totalSize: null,
            armed: over,
          });
          void Promise.all(paths.map((p) => api.localStat(p).catch(() => null))).then((stats) => {
            if (token !== dragToken) return;
            const totalSize = stats.reduce((sum, s) => sum + (s?.size ?? 0), 0);
            setDragGhost((prev) => (prev ? { ...prev, totalSize } : prev));
          });
        } else if (payload.type === "over") {
          setDragOverRemote(over);
          setDragGhost((prev) => (prev ? { ...prev, x, y, armed: over } : prev));
        } else if (payload.type === "drop") {
          dragToken++;
          setDragOverRemote(false);
          setDragGhost(null);
          if (over && connection) {
            const targets = payload.paths.map((path) => ({
              sourcePath: path,
              destDir: remotePane.path,
              name: basename(path),
              sep: remotePane.sep,
              size: 0,
              modified: null,
            }));
            void conflictAware.start("upload", connection.connection_id, targets, {
              verifyChecksum: useSettingsStore.getState().verifyChecksumsDefault,
              siteName: currentSiteName,
            });
          }
        }
      })
      .then((fn) => (unlisten = fn));
    return () => unlisten?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, remotePane.path, remotePane.sep]);

  // In-app (pane-to-pane) drag, pointer-based rather than HTML5 draggable -
  // see useFileDragStore. This effect only tracks whether a drag is active;
  // it re-reads the store's latest value inside the handlers rather than
  // depending on it directly, so the window listeners aren't torn down and
  // re-added on every pointer move.
  const fileDrag = useFileDragStore((s) => s.drag);
  const fileDragActive = fileDrag != null;
  const fileDragLocalArmed = !!fileDrag && fileDrag.source === "remote" && fileDrag.armed;
  const fileDragRemoteArmed = !!fileDrag && fileDrag.source === "local" && fileDrag.armed;
  useEffect(() => {
    if (!fileDragActive) return;
    function targetRectFor(source: "local" | "remote") {
      return source === "local" ? remotePaneRef.current?.getBoundingClientRect() : localPaneRef.current?.getBoundingClientRect();
    }
    function isOver(rect: DOMRect | undefined, x: number, y: number) {
      return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }
    function onMouseMove(e: MouseEvent) {
      const drag = useFileDragStore.getState().drag;
      if (!drag) return;
      const armed = isOver(targetRectFor(drag.source), e.clientX, e.clientY);
      useFileDragStore.getState().move(e.clientX, e.clientY, armed);
    }
    function onMouseUp(e: MouseEvent) {
      const drag = useFileDragStore.getState().drag;
      useFileDragStore.getState().end();
      if (!drag || !connection) return;
      const armed = isOver(targetRectFor(drag.source), e.clientX, e.clientY);
      if (!armed) return;
      if (drag.source === "local") {
        const targets = drag.paths.map((p) => {
          const entry = localPane.entries.find((en) => en.path === p);
          return {
            sourcePath: p,
            destDir: remotePane.path,
            name: entry?.name ?? basename(p),
            sep: remotePane.sep,
            size: entry?.size ?? 0,
            modified: entry?.modified ?? null,
          };
        });
        void conflictAware.start("upload", connection.connection_id, targets, {
          verifyChecksum: useSettingsStore.getState().verifyChecksumsDefault,
          siteName: currentSiteName,
        });
      } else {
        const targets = drag.paths.map((p) => {
          const entry = remotePane.entries.find((en) => en.path === p);
          return {
            sourcePath: p,
            destDir: localPane.path,
            name: entry?.name ?? basename(p),
            sep: localPane.sep,
            size: entry?.size ?? 0,
            modified: entry?.modified ?? null,
          };
        });
        void conflictAware.start("download", connection.connection_id, targets, {
          verifyChecksum: useSettingsStore.getState().verifyChecksumsDefault,
          siteName: currentSiteName,
        });
      }
    }
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [fileDragActive, connection, localPane.path, localPane.sep, localPane.entries, remotePane.path, remotePane.sep, remotePane.entries, conflictAware, currentSiteName]);

  async function handleConnect(profile: SiteProfile, siteId: string | null, targetDir?: string) {
    reconnectAbortRef.current = true;
    // usePane's own connectionId-change effect resets to "/" the moment the
    // connection lands, which would otherwise win a race against a plain
    // navigate() called right after connecting - route the target directory
    // through the same pending-path mechanism the reconnect flow uses.
    pendingRemotePathRef.current = targetDir || profile.remote_dir || null;
    setReconnecting(false);
    setConnecting(true);
    setConnectError(null);
    setQuickConnectOpen(false);
    setSiteManagerOpen(false);
    try {
      const info = siteId ? await api.connectSavedSite(siteId) : await api.quickConnect(profile);
      setConnection(info);
      setActiveSiteId(siteId);
      lastConnectRef.current = { profile, siteId };
      if (siteId) useSessionStore.getState().setLastSite(siteId, profile.remote_dir || null);
      if (info.host_key_fingerprint && info.host_key_matched_pinned == null) {
        setHostKeyNotice({ fingerprint: info.host_key_fingerprint, canPin: !!siteId });
      }
    } catch (e) {
      const raw = String(e);
      const site = siteId ? sites.find((s) => s.id === siteId) : undefined;
      if (site && isSecretDecryptError(raw)) {
        setSecretRecoverySite(site);
      } else {
        setConnectError(raw);
      }
    } finally {
      setConnecting(false);
    }
  }

  /** Connects with a freshly typed secret (bypassing the stored, undecryptable
   *  one) and, on success, re-saves it so the site stops hitting the same
   *  failure. Rejects on a wrong password/passphrase, leaving the recovery
   *  modal open for another try. */
  async function recoverSecretAndConnect(site: SiteProfile, secret: string, remember: boolean) {
    const auth: AuthMethod =
      site.auth.kind === "private_key"
        ? { kind: "private_key", key_path: site.auth.key_path, passphrase: { value: secret, is_encrypted: false } }
        : { kind: "password", password: { value: secret, is_encrypted: false } };
    const plainProfile: SiteProfile = { ...site, auth };

    const info = await api.quickConnect(plainProfile);

    // Connected - heal the stored secret (unless the user unchecked "Save
    // password") so this site doesn't keep failing the same way.
    if (remember) await saveSite({ ...site, auth }).catch(() => {});

    setConnection(info);
    setActiveSiteId(site.id);
    lastConnectRef.current = { profile: plainProfile, siteId: site.id };
    useSessionStore.getState().setLastSite(site.id, site.remote_dir || null);
    if (info.host_key_fingerprint && info.host_key_matched_pinned == null) {
      setHostKeyNotice({ fingerprint: info.host_key_fingerprint, canPin: true });
    }
    setSecretRecoverySite(null);
  }

  async function handleDisconnect() {
    reconnectAbortRef.current = true;
    lastConnectRef.current = null;
    setReconnecting(false);
    if (connection) await api.disconnect(connection.connection_id).catch(() => {});
    setConnection(null);
    setActiveSiteId(null);
  }

  const supportsTerminal = connection?.protocol === "sftp" || connection?.protocol === "scp";

  // A new connection means the old one's SSH session (and any shell riding
  // it) is already gone server-side - drop the terminal view along with it
  // rather than leaving TerminalView pointed at a dead connection id.
  const prevConnectionIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = connection?.connection_id ?? null;
    if (prevConnectionIdRef.current === id) return;
    prevConnectionIdRef.current = id;
    setTerminalOpen(false);
    setTerminalEverOpened(false);
    setTerminalInitialCwd(null);
  }, [connection?.connection_id]);

  function openTerminalHere(cwd?: string) {
    if (!supportsTerminal) return;
    setTerminalInitialCwd(cwd ?? remotePane.path);
    setTerminalEverOpened(true);
    setTerminalOpen(true);
  }

  function runSnippet(command: string) {
    if (!activeTerminalId) {
      useToastStore.getState().push({
        kind: "info",
        title: "Open a terminal first",
        message: "Command snippets run in this connection's terminal - open one, then run the snippet again.",
      });
      return;
    }
    setTerminalOpen(true);
    void api.writeTerminal(activeTerminalId, new TextEncoder().encode(command + "\n"));
  }

  async function trustHostKey() {
    if (!hostKeyNotice || !activeSiteId) {
      setHostKeyNotice(null);
      return;
    }
    const site = useSitesStore.getState().sites.find((s) => s.id === activeSiteId);
    if (site) await saveSite({ ...site, pinned_host_key_fingerprint: hostKeyNotice.fingerprint });
    setHostKeyNotice(null);
  }

  function pinCurrentLocal() {
    useSettingsStore
      .getState()
      .addQuickAccessPin({
        id: newPinId(),
        type: "folder",
        path: localPane.path,
        name: basename(localPane.path),
        iconKey: "folder",
        color: "#FCD34D",
      });
  }

  function pinCurrentRemote() {
    if (!connection || !activeSiteId) return;
    useSettingsStore.getState().addQuickAccessPin({
      id: newPinId(),
      type: "remote",
      path: remotePane.path,
      siteId: activeSiteId,
      name: basename(remotePane.path),
      iconKey: "remote",
    });
  }

  async function addFolderPin() {
    if (!isTauri()) return;
    const dir = await openFolderDialog({ directory: true });
    if (typeof dir === "string") {
      useSettingsStore.getState().addQuickAccessPin({
        id: newPinId(),
        type: "folder",
        path: dir,
        name: basename(dir),
        iconKey: "folder",
        color: "#FCD34D",
      });
    }
  }

  async function relinkPin(pin: QuickAccessPin) {
    if (!isTauri()) return;
    const dir = await openFolderDialog({ directory: true });
    if (typeof dir === "string") {
      // A "known" pin (Desktop, Downloads, …) resolves through its fixed
      // OS-folder key, not an arbitrary path - relinking it to a folder the
      // user picked by hand only makes sense as a plain folder pin from
      // here on, otherwise the new path could never resolve.
      useSettingsStore.getState().updateQuickAccessPin(pin.id, {
        type: pin.type === "known" ? "folder" : pin.type,
        path: dir,
        name: basename(dir),
        color: pin.type === "known" ? "#FCD34D" : pin.color,
      });
    }
  }

  function activateLocalPath(path: string) {
    setShowDrives(false);
    localPane.navigate(path);
  }

  function openDrivesView() {
    setShowDrives(true);
    void api.listDrives().then(setDrives);
  }

  async function activateShell(kind: "recycle-bin" | "network") {
    if (!isTauri()) return;
    await openPath(kind === "recycle-bin" ? "shell:RecycleBinFolder" : "shell:NetworkPlacesFolder").catch(() => {});
  }

  function pinFolderEntryLocal(path: string, name: string) {
    useSettingsStore.getState().addQuickAccessPin({
      id: newPinId(),
      type: "folder",
      path,
      name,
      iconKey: "folder",
      color: "#FCD34D",
    });
  }

  function pinFolderEntryRemote(path: string, name: string) {
    if (!connection || !activeSiteId) return;
    useSettingsStore.getState().addQuickAccessPin({
      id: newPinId(),
      type: "remote",
      path,
      siteId: activeSiteId,
      name,
      iconKey: "remote",
    });
  }

  function startSidebarResize(e: React.MouseEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = useSettingsStore.getState().quickAccessSidebarWidth;
    function onMove(ev: MouseEvent) {
      useSettingsStore.getState().setQuickAccessSidebarWidth(startWidth + (ev.clientX - startX));
    }
    function onUp() {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  const quickAccessProps = {
    localPath: localPane.path,
    remotePath: connection ? remotePane.path : null,
    connectedSiteId: activeSiteId,
    onActivateLocal: activateLocalPath,
    onActivateRemote: (siteId: string, path: string) => {
      if (connection && activeSiteId === siteId) remotePane.navigate(path);
    },
    onActivateThisPc: openDrivesView,
    onActivateShell: (kind: "recycle-bin" | "network") => void activateShell(kind),
    onPinCurrentLocal: pinCurrentLocal,
    onPinCurrentRemote: connection && activeSiteId ? pinCurrentRemote : undefined,
    onAddFolder: () => void addFolderPin(),
    onRelink: (pin: QuickAccessPin) => void relinkPin(pin),
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TopBar
        connection={connection}
        connecting={connecting}
        reconnecting={reconnecting}
        hasError={!!connectError}
        onQuickConnect={() => setQuickConnectOpen(true)}
        onOpenSiteManager={() => setSiteManagerOpen(true)}
        onDisconnect={handleDisconnect}
        onOpenSettings={() => useUiStore.getState().openSettingsModal()}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={() => void handleUndo()}
        onRedo={() => void handleRedo()}
        onSyncDirectories={() => setSyncDialogOpen(true)}
        onCloudSync={() => setCloudSyncOpen(true)}
        onToggleTerminal={supportsTerminal ? () => (terminalOpen ? setTerminalOpen(false) : openTerminalHere()) : undefined}
        terminalActive={terminalOpen}
      />

      {quickAccessVisible && quickAccessPosition === "top" && (
        <QuickAccessBar
          orientation="horizontal"
          variant={quickAccessShowLabels ? "full" : "icons"}
          {...quickAccessProps}
          className="fluent-card rounded-card mx-2 mt-2 flex h-10 items-center px-2"
        />
      )}

      {connectError && (
        <InfoBar variant="error" onDismiss={() => setConnectError(null)}>
          <ErrorNotice raw={connectError} />
        </InfoBar>
      )}

      {actionError && (
        <InfoBar variant="error" onDismiss={() => setActionError(null)}>
          <ErrorNotice raw={actionError} />
        </InfoBar>
      )}

      {reconnecting && (
        <InfoBar
          variant="warning"
          icon={<Loader2 size={15} className="animate-spin" />}
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={cancelReconnect}
              className="bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
            >
              Cancel
            </Button>
          }
        >
          Connection lost. Reconnecting… (attempt {reconnectAttempt}/5)
        </InfoBar>
      )}

      {!connection &&
        !connecting &&
        !reconnecting &&
        !sessionRestoreDismissed &&
        lastSiteId &&
        sites.some((s) => s.id === lastSiteId) && (
        <InfoBar
          variant="info"
          icon={<RotateCcw size={15} />}
          onDismiss={() => setSessionRestoreDismissed(true)}
          actions={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void restoreLastSession()}
              className="bg-accent-500/20 text-accent-200 hover:bg-accent-500/30"
            >
              <Plug size={13} /> Reconnect
            </Button>
          }
        >
          Reconnect to {sites.find((s) => s.id === lastSiteId)?.name}?
        </InfoBar>
      )}

      {hostKeyNotice && (
        <InfoBar
          variant="warning"
          icon={<ShieldCheck size={15} />}
          onDismiss={() => setHostKeyNotice(null)}
          actions={
            hostKeyNotice.canPin ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={trustHostKey}
                className="bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
              >
                <ShieldCheck size={13} /> Trust &amp; remember
              </Button>
            ) : undefined
          }
        >
          First connection to this server. Host key fingerprint: <code className="font-mono">{hostKeyNotice.fingerprint}</code>
        </InfoBar>
      )}

      <div className="flex min-h-0 flex-1">
        {quickAccessVisible && quickAccessPosition === "sidebar" && (
          <>
            <div
              className="flex shrink-0 flex-col gap-0.5 overflow-hidden py-2 pl-2 pr-1"
              style={{ width: quickAccessSidebarCollapsed ? 44 : quickAccessSidebarWidth }}
            >
              <div className="mb-1 flex items-center justify-between px-1">
                {!quickAccessSidebarCollapsed && (
                  <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                    Quick access
                  </span>
                )}
                <IconButton
                  title={quickAccessSidebarCollapsed ? "Expand Quick access" : "Collapse Quick access"}
                  onClick={() => useSettingsStore.getState().setQuickAccessSidebarCollapsed(!quickAccessSidebarCollapsed)}
                  className="shrink-0"
                >
                  {quickAccessSidebarCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                </IconButton>
              </div>
              <QuickAccessBar
                orientation="vertical"
                variant={quickAccessSidebarCollapsed ? "icons" : "full"}
                {...quickAccessProps}
                className="flex-1"
              />
            </div>
            <div
              onMouseDown={startSidebarResize}
              className="w-1 shrink-0 cursor-col-resize rounded-pill hover:bg-accent-600/30"
            />
          </>
        )}
        {terminalEverOpened && connection && (
          <div className={cn("min-h-0 flex-1 p-2", terminalOpen ? "flex" : "hidden")}>
            <TerminalView connectionId={connection.connection_id} initialCwd={terminalInitialCwd} onReady={setActiveTerminalId} />
          </div>
        )}
        <div className={cn("flex min-h-0 flex-1 gap-2 p-2", terminalOpen && "hidden")}>
        <div
          ref={localPaneRef}
          className="flex min-w-0 flex-1 overflow-hidden rounded-card"
          onMouseEnter={() => setFocusedPane("local")}
        >
        <Pane
          title="Local"
          pane={localPane}
          transferLabel="Upload to remote"
          transferDisabled={!connection}
          quickAccess={
            quickAccessVisible && quickAccessPosition === "pane" ? (
              <QuickAccessBar orientation="horizontal" variant="icons" {...quickAccessProps} className="px-1" />
            ) : undefined
          }
          drivesView={showDrives ? drives : null}
          onSelectDrive={activateLocalPath}
          onPinFolder={(entry) => pinFolderEntryLocal(entry.path, entry.name)}
          dropHighlight={fileDragLocalArmed}
          onTransferSelection={() => {
            if (!connection) return;
            const targets = localPane.entries
              .filter((e) => localPane.selection.has(e.path) && !e.is_dir)
              .map((e) => ({
                sourcePath: e.path,
                destDir: remotePane.path,
                name: e.name,
                sep: remotePane.sep,
                size: e.size,
                modified: e.modified,
              }));
            void conflictAware.start("upload", connection.connection_id, targets, {
              verifyChecksum: useSettingsStore.getState().verifyChecksumsDefault,
              siteName: currentSiteName,
            });
          }}
        />
        </div>
        <div
          ref={remotePaneRef}
          className="flex min-w-0 flex-1 overflow-hidden rounded-card"
          onMouseEnter={() => setFocusedPane("remote")}
        >
          {connection ? (
            <Pane
              title="Remote"
              pane={remotePane}
              transferLabel="Download to local"
              onPinFolder={(entry) => pinFolderEntryRemote(entry.path, entry.name)}
              onOpenTerminalHere={supportsTerminal ? (path) => openTerminalHere(path) : undefined}
              onTransferSelection={() => {
                const targets = remotePane.entries
                  .filter((e) => remotePane.selection.has(e.path) && !e.is_dir)
                  .map((e) => ({
                    sourcePath: e.path,
                    destDir: localPane.path,
                    name: e.name,
                    sep: localPane.sep,
                    size: e.size,
                    modified: e.modified,
                  }));
                void conflictAware.start("download", connection.connection_id, targets, {
                  verifyChecksum: useSettingsStore.getState().verifyChecksumsDefault,
                  siteName: currentSiteName,
                });
              }}
              dropHighlight={dragOverRemote || fileDragRemoteArmed}
            />
          ) : reconnecting ? (
            <div className="fluent-card rounded-card flex flex-1 flex-col items-center justify-center gap-3 text-zinc-500">
              <Loader2 size={28} className="animate-spin text-amber-400" />
              <p className="text-sm">Reconnecting to {currentSiteName ?? "server"}…</p>
            </div>
          ) : (
            <div className="fluent-card rounded-card flex flex-1 flex-col items-center justify-center gap-3 text-zinc-500">
              <p className="text-sm">Not connected</p>
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => setQuickConnectOpen(true)}>
                  <Plug size={14} /> Quick Connect
                </Button>
                <Button variant="secondary" onClick={() => setSiteManagerOpen(true)}>
                  <Server size={14} /> Site Manager
                </Button>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>

      <SiteManagerModal
        open={siteManagerOpen}
        onClose={() => setSiteManagerOpen(false)}
        onConnect={(profile) => void handleConnect(profile, profile.id)}
      />
      <QuickConnectModal
        open={quickConnectOpen}
        onClose={() => setQuickConnectOpen(false)}
        onConnect={(profile) => void handleConnect(profile, null)}
      />
      <SecretRecoveryModal
        site={secretRecoverySite}
        onClose={() => setSecretRecoverySite(null)}
        onSubmit={(secret, remember) => recoverSecretAndConnect(secretRecoverySite as SiteProfile, secret, remember)}
      />
      <ConflictDialog
        conflict={conflictAware.current}
        remainingCount={conflictAware.remainingCount}
        onResolve={(resolution, applyToAll) => void conflictAware.resolve(resolution, applyToAll)}
      />
      {connection && (
        <SyncDirectoriesDialog
          open={syncDialogOpen}
          onClose={() => setSyncDialogOpen(false)}
          connectionId={connection.connection_id}
          localRoot={localPane.path}
          remoteRoot={remotePane.path}
          localSep={localPane.sep}
          remoteSep={remotePane.sep}
          siteName={currentSiteName}
          onSynced={() => {
            localPane.refresh();
            remotePane.refresh();
          }}
        />
      )}
      {connection && (
        <CloudSyncDialog
          open={cloudSyncOpen}
          onClose={() => setCloudSyncOpen(false)}
          connectionId={connection.connection_id}
          suggestedPath={joinPath(remotePane.path, ".trm-connect-sync.json", remotePane.sep)}
        />
      )}
      <DragGhost
        info={
          dragGhost ??
          (fileDrag
            ? {
                x: fileDrag.x,
                y: fileDrag.y,
                name: fileDrag.name,
                count: fileDrag.count,
                totalSize: fileDrag.totalSize,
                armed: fileDrag.armed,
              }
            : null)
        }
      />
    </div>
  );
}
