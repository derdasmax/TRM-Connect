import { create } from "zustand";
import { api, isTauri } from "../lib/api";
import { friendlyMessage } from "../lib/friendlyError";
import { useSettingsStore } from "./useSettingsStore";
import { useToastStore } from "./useToastStore";

const POLL_INTERVAL_MS = 1500;

interface WatchedFile {
  connectionId: string;
  remotePath: string;
  fileName: string;
  lastModified: string | null;
  lastSize: number;
  /** Set once a re-upload after a change fails, so the error toast and a
   *  skipped re-upload attempt don't repeat on every poll tick. */
  uploadFailed: boolean;
}

interface ExternalEditorState {
  watched: Map<string, WatchedFile>;
  /** Downloads `remotePath` the same way Quick Look does, opens it in the
   *  configured editor (or the OS default program), and starts watching the
   *  local temp copy for changes to re-upload. */
  openInExternalEditor: (connectionId: string, remotePath: string, size: number, fileName: string) => Promise<void>;
}

let pollHandle: ReturnType<typeof setInterval> | null = null;

function ensurePolling(get: () => ExternalEditorState) {
  if (pollHandle != null) return;
  pollHandle = setInterval(() => void pollOnce(get), POLL_INTERVAL_MS);
}

function stopPollingIfIdle(get: () => ExternalEditorState) {
  if (get().watched.size === 0 && pollHandle != null) {
    clearInterval(pollHandle);
    pollHandle = null;
  }
}

async function pollOnce(get: () => ExternalEditorState) {
  const entries = Array.from(useExternalEditorStore.getState().watched.entries());
  for (const [localPath, watch] of entries) {
    if (watch.uploadFailed) continue;
    let stat;
    try {
      stat = await api.localStat(localPath);
    } catch {
      continue;
    }
    if (!stat) continue; // temp file not written yet, or was removed - keep watching
    if (stat.modified === watch.lastModified && stat.size === watch.lastSize) continue;

    try {
      await api.quickLookSaveRemote(watch.connectionId, localPath, watch.remotePath);
      useExternalEditorStore.setState((s) => {
        const watched = new Map(s.watched);
        const current = watched.get(localPath);
        if (current) watched.set(localPath, { ...current, lastModified: stat!.modified, lastSize: stat!.size });
        return { watched };
      });
      useToastStore.getState().push({ kind: "success", title: "Uploaded", message: watch.fileName });
    } catch (e) {
      useExternalEditorStore.setState((s) => {
        const watched = new Map(s.watched);
        const current = watched.get(localPath);
        if (current) watched.set(localPath, { ...current, uploadFailed: true });
        return { watched };
      });
      useToastStore
        .getState()
        .push({ kind: "error", title: `Couldn't upload ${watch.fileName}`, message: friendlyMessage(String(e)) });
    }
  }
  stopPollingIfIdle(get);
}

export const useExternalEditorStore = create<ExternalEditorState>((set, get) => ({
  watched: new Map(),
  openInExternalEditor: async (connectionId, remotePath, size, fileName) => {
    if (!isTauri()) return;
    const editorPath = useSettingsStore.getState().externalEditorPath || undefined;
    const localPath = await api.openRemoteInExternalEditor(connectionId, remotePath, size, editorPath);
    const stat = await api.localStat(localPath).catch(() => null);
    set((s) => {
      const watched = new Map(s.watched);
      watched.set(localPath, {
        connectionId,
        remotePath,
        fileName,
        lastModified: stat?.modified ?? null,
        lastSize: stat?.size ?? 0,
        uploadFailed: false,
      });
      return { watched };
    });
    ensurePolling(get);
  },
}));
