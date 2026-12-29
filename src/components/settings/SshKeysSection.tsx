import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { Check, Fingerprint, KeyRound, Lock, Plus, Trash2, Upload, X as XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "../ui/Button";
import { FieldRow, Input } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { api, isTauri } from "../../lib/api";
import { friendlyMessage } from "../../lib/friendlyError";
import { useToastStore } from "../../store/useToastStore";
import type { SshKeyInfo } from "../../lib/types";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

function basename(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path;
}

export function SshKeysSection() {
  const [keys, setKeys] = useState<SshKeyInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [genName, setGenName] = useState("");
  const [genComment, setGenComment] = useState("");
  const [genPassphrase, setGenPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<{ name: string; draft: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SshKeyInfo | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      setKeys(await api.listSshKeys());
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't load SSH keys", message: friendlyMessage(String(e)) });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function generate() {
    if (!genName.trim() || busy) return;
    setBusy(true);
    try {
      await api.generateSshKey(genName.trim(), genPassphrase || undefined, genComment);
      setGenerateOpen(false);
      setGenName("");
      setGenComment("");
      setGenPassphrase("");
      await refresh();
      useToastStore.getState().push({ kind: "success", title: "Key generated" });
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't generate key", message: friendlyMessage(String(e)) });
    } finally {
      setBusy(false);
    }
  }

  async function importKey() {
    if (!isTauri()) return;
    const picked = await openFileDialog({ multiple: false, title: "Select a private key file" });
    if (typeof picked !== "string") return;
    const defaultName = basename(picked);
    try {
      await api.importSshKey(defaultName, picked);
      await refresh();
      useToastStore.getState().push({ kind: "success", title: "Key imported", message: defaultName });
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't import key", message: friendlyMessage(String(e)) });
    }
  }

  async function submitRename() {
    if (!renaming || !renaming.draft.trim() || renaming.draft === renaming.name) {
      setRenaming(null);
      return;
    }
    try {
      await api.renameSshKey(renaming.name, renaming.draft.trim());
      await refresh();
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't rename key", message: friendlyMessage(String(e)) });
    } finally {
      setRenaming(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await api.deleteSshKey(deleteTarget.name);
      await refresh();
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't delete key", message: friendlyMessage(String(e)) });
    } finally {
      setDeleteTarget(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>SSH keys</SectionHeading>
      <p className="text-[12px] text-zinc-500">
        Generated and imported keys live here and can be picked by name in a site's "Private key" auth, instead
        of typing a raw file path.
      </p>

      <div className="flex flex-col gap-1.5 rounded-card border border-surface-border bg-surface-1 p-2">
        {loading && <p className="px-2 py-3 text-center text-[12px] text-zinc-500">Loading…</p>}
        {!loading && keys.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-zinc-500">
            <KeyRound size={24} className="opacity-50" />
            <p className="text-[13px]">No SSH keys yet.</p>
          </div>
        )}
        {keys.map((key) => (
          <div key={key.name} className="flex items-center gap-2.5 rounded-control px-2.5 py-2 hover:bg-surface-2">
            <KeyRound size={16} className="shrink-0 text-accent-400" />
            <div className="min-w-0 flex-1">
              {renaming?.name === key.name ? (
                <Input
                  autoFocus
                  value={renaming.draft}
                  onChange={(e) => setRenaming({ name: key.name, draft: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void submitRename();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                  onBlur={() => void submitRename()}
                  className="!h-7 !py-1 text-[13px]"
                />
              ) : (
                <button
                  className="truncate text-left text-[13px] font-medium text-zinc-200 hover:underline"
                  onClick={() => setRenaming({ name: key.name, draft: key.name })}
                  title="Click to rename"
                >
                  {key.name}
                </button>
              )}
              <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                <span>{key.algorithm}</span>
                <span className="flex items-center gap-1 truncate font-mono">
                  <Fingerprint size={10} className="shrink-0" />
                  {key.fingerprint}
                </span>
                {key.encrypted && (
                  <span className="flex shrink-0 items-center gap-0.5 text-amber-400" title="Passphrase-protected">
                    <Lock size={10} />
                  </span>
                )}
              </div>
            </div>
            <IconButton title="Delete" onClick={() => setDeleteTarget(key)}>
              <Trash2 size={14} />
            </IconButton>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setGenerateOpen(true)}>
          <Plus size={14} /> Generate new key…
        </Button>
        <Button variant="secondary" onClick={() => void importKey()}>
          <Upload size={14} /> Import…
        </Button>
      </div>

      <Modal open={generateOpen} onClose={() => setGenerateOpen(false)} title="Generate SSH key" width={420}>
        <FieldRow label="Name">
          <Input autoFocus value={genName} onChange={(e) => setGenName(e.target.value)} placeholder="e.g. prod-server" />
        </FieldRow>
        <FieldRow label="Comment (optional)">
          <Input value={genComment} onChange={(e) => setGenComment(e.target.value)} placeholder="you@trm-connect" />
        </FieldRow>
        <FieldRow label="Passphrase (optional)">
          <Input
            type="password"
            value={genPassphrase}
            onChange={(e) => setGenPassphrase(e.target.value)}
            placeholder="Leave empty for no passphrase"
          />
        </FieldRow>
        <p className="mb-3 text-[11px] text-zinc-500">Generates a new Ed25519 keypair.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setGenerateOpen(false)}>
            <XIcon size={14} /> Cancel
          </Button>
          <Button variant="primary" disabled={!genName.trim() || busy} onClick={() => void generate()}>
            <Check size={14} /> Generate
          </Button>
        </div>
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete key?" width={360}>
        <p className="mb-4 text-sm text-zinc-300">
          Delete <strong className="text-zinc-100">{deleteTarget?.name}</strong>? Any site using it for
          authentication will fail to connect until a different key or password is set.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirmDelete()}>
            <Trash2 size={14} /> Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
