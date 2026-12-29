import { useState } from "react";
import { CloudDownload, CloudUpload, Eye, EyeOff, Loader2 } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input, FieldRow } from "../ui/Field";
import { ErrorNotice } from "../common/ErrorNotice";
import { api } from "../../lib/api";
import { extractSyncableSettings, applySyncableSettings, mergeSites } from "../../lib/syncableSettings";
import { useToastStore } from "../../store/useToastStore";

interface CloudSyncDialogProps {
  open: boolean;
  onClose: () => void;
  connectionId: string | null;
  /** Suggested remote path for the sync file, e.g. the remote pane's
   *  current directory joined with a fixed filename. */
  suggestedPath: string;
}

/** Syncs saved connections and a handful of settings between machines by
 *  encrypting them with a user-chosen passphrase and stashing the result on
 *  whatever server they're already connected to - no separate cloud account
 *  or backend needed, and the server itself never sees anything it could
 *  read without that passphrase. */
export function CloudSyncDialog({ open, onClose, connectionId, suggestedPath }: CloudSyncDialogProps) {
  const [remotePath, setRemotePath] = useState(suggestedPath);
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busy, setBusy] = useState<"push" | "pull" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = connectionId != null && remotePath.trim() !== "" && passphrase !== "";

  async function handlePush() {
    if (!connectionId) return;
    setBusy("push");
    setError(null);
    try {
      await api.cloudSyncPush(connectionId, remotePath, passphrase, JSON.stringify(extractSyncableSettings()));
      useToastStore.getState().push({ kind: "success", title: "Pushed to cloud", message: remotePath });
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  async function handlePull() {
    if (!connectionId) return;
    setBusy("pull");
    setError(null);
    try {
      const result = await api.cloudSyncPull(connectionId, remotePath, passphrase);
      await mergeSites(result.sites);
      applySyncableSettings(result.settings_json);
      useToastStore.getState().push({
        kind: "success",
        title: "Pulled from cloud",
        message: `${result.sites.length} connection${result.sites.length === 1 ? "" : "s"} merged in`,
      });
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Cloud sync" width={440}>
      <p className="mb-3 text-[12px] text-zinc-500">
        Stashes your saved connections and a few settings, encrypted with the passphrase below, as a
        single file on this server - pull it on another machine with the same path and passphrase to bring
        them over. The server only ever sees ciphertext.
      </p>

      <FieldRow label="Remote file path">
        <Input value={remotePath} onChange={(e) => setRemotePath(e.target.value)} placeholder="/home/you/.trm-connect-sync.json" />
      </FieldRow>

      <FieldRow label="Passphrase">
        <div className="relative">
          <Input
            type={showPassphrase ? "text" : "password"}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Only you need to know this"
            className="pr-8"
          />
          <button
            type="button"
            onClick={() => setShowPassphrase((v) => !v)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
          >
            {showPassphrase ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
        <p className="mt-1 text-[11px] text-zinc-500">
          Not saved anywhere - forgetting it means the pushed file can never be read again.
        </p>
      </FieldRow>

      {error && (
        <div className="mb-3 rounded-card border border-red-900/40 bg-red-950/40 px-3 py-2 text-[12px] text-red-300">
          <ErrorNotice raw={error} />
        </div>
      )}

      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy != null}>
          Cancel
        </Button>
        <Button variant="secondary" onClick={() => void handlePull()} disabled={!ready || busy != null}>
          {busy === "pull" ? <Loader2 size={14} className="animate-spin" /> : <CloudDownload size={14} />}
          Pull
        </Button>
        <Button variant="primary" onClick={() => void handlePush()} disabled={!ready || busy != null}>
          {busy === "push" ? <Loader2 size={14} className="animate-spin" /> : <CloudUpload size={14} />}
          Push
        </Button>
      </div>
    </Modal>
  );
}
