import { open as openFileDialog, save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import { Check, Download, Eye, EyeOff, FolderOpen, Loader2, Upload, X as XIcon } from "lucide-react";
import { useState } from "react";
import { Button, IconButton } from "../ui/Button";
import { FieldRow, Input, Select } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { api, isTauri } from "../../lib/api";
import { friendlyMessage } from "../../lib/friendlyError";
import { extractSyncableSettings, applySyncableSettings, mergeSites } from "../../lib/syncableSettings";
import { useToastStore } from "../../store/useToastStore";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

function Row({ title, description, action }: { title: string; description: string; action: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-zinc-100">{title}</div>
        <div className="mt-0.5 text-[12px] text-zinc-500">{description}</div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

/** A passphrase field that can be toggled visible - the same pattern
 *  `SiteForm`'s `SecretInput` uses, kept local here since it's a one-field
 *  need and not worth sharing across unrelated dialogs. */
function PassphraseInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input type={visible ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} className="pr-9" />
      <IconButton
        type="button"
        title={visible ? "Hide" : "Show"}
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1 top-1/2 -translate-y-1/2"
      >
        {visible ? <EyeOff size={14} /> : <Eye size={14} />}
      </IconButton>
    </div>
  );
}

const IMPORT_SOURCES: { value: "winscp" | "filezilla" | "putty"; label: string }[] = [
  { value: "winscp", label: "WinSCP (exported .ini)" },
  { value: "filezilla", label: "FileZilla (sitemanager.xml)" },
  { value: "putty", label: "PuTTY sessions (regedit /e export)" },
];

export function ImportExportSection() {
  const [importSource, setImportSource] = useState<"winscp" | "filezilla" | "putty">("winscp");
  const [importingSites, setImportingSites] = useState(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [exporting, setExporting] = useState(false);

  const [importConfigOpen, setImportConfigOpen] = useState(false);
  const [importConfigPassphrase, setImportConfigPassphrase] = useState("");
  const [importConfigSource, setImportConfigSource] = useState<string | null>(null);
  const [importingConfig, setImportingConfig] = useState(false);

  async function importFromOtherClient() {
    if (!isTauri() || importingSites) return;
    const picked = await openFileDialog({ multiple: false, title: "Select the exported file" });
    if (typeof picked !== "string") return;
    setImportingSites(true);
    try {
      const result = await api.importSitesFromFile(picked, importSource);
      await mergeSites(result.sites);
      useToastStore.getState().push({
        kind: result.sites.length > 0 ? "success" : "error",
        title: result.sites.length > 0 ? "Sites imported" : "Nothing to import",
        message:
          result.sites.length > 0
            ? `${result.sites.length} site${result.sites.length === 1 ? "" : "s"} imported` +
              (result.skipped > 0 ? `, ${result.skipped} skipped` : "") +
              " - passwords weren't carried over; each site will ask for one on first connect."
            : "No usable sites were found in that file.",
      });
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't import", message: friendlyMessage(String(e)) });
    } finally {
      setImportingSites(false);
    }
  }

  async function exportConfig() {
    if (exporting || !exportPassphrase) return;
    const destination = await saveFileDialog({
      defaultPath: "trm-connect-export.json",
      filters: [{ name: "TRM-Connect export", extensions: ["json"] }],
    });
    if (!destination) return;
    setExporting(true);
    try {
      await api.exportConfig(destination, exportPassphrase, JSON.stringify(extractSyncableSettings()));
      useToastStore.getState().push({ kind: "success", title: "Exported", message: destination });
      setExportOpen(false);
      setExportPassphrase("");
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't export", message: friendlyMessage(String(e)) });
    } finally {
      setExporting(false);
    }
  }

  async function pickConfigToImport() {
    if (!isTauri()) return;
    const picked = await openFileDialog({
      multiple: false,
      title: "Select a TRM-Connect export file",
      filters: [{ name: "TRM-Connect export", extensions: ["json"] }],
    });
    if (typeof picked === "string") {
      setImportConfigSource(picked);
      setImportConfigOpen(true);
    }
  }

  async function importConfig() {
    if (!importConfigSource || !importConfigPassphrase || importingConfig) return;
    setImportingConfig(true);
    try {
      const result = await api.importConfig(importConfigSource, importConfigPassphrase);
      await mergeSites(result.sites);
      applySyncableSettings(result.settings_json);
      useToastStore.getState().push({
        kind: "success",
        title: "Imported",
        message: `${result.sites.length} site${result.sites.length === 1 ? "" : "s"} merged in`,
      });
      setImportConfigOpen(false);
      setImportConfigPassphrase("");
      setImportConfigSource(null);
    } catch (e) {
      useToastStore.getState().push({ kind: "error", title: "Couldn't import", message: friendlyMessage(String(e)) });
    } finally {
      setImportingConfig(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>Import &amp; export</SectionHeading>

      <div className="flex flex-col gap-2.5">
        <Row
          title="Import sites from another app"
          description="Point at a file that app exported - WinSCP's “Export configuration”, FileZilla's “Export entries”, or a regedit /e dump of PuTTY's sessions. None of them hand over a usable password, so every imported site asks for one on first connect."
          action={
            <div className="flex gap-2">
              <Select value={importSource} options={IMPORT_SOURCES} onChange={setImportSource} className="w-56" />
              <Button variant="secondary" onClick={() => void importFromOtherClient()} disabled={importingSites}>
                {importingSites ? <Loader2 size={14} className="animate-spin" /> : <FolderOpen size={14} />}
                Choose file…
              </Button>
            </div>
          }
        />

        <Row
          title="Export sites & settings"
          description="Saves every saved site (passwords included) and a few settings to a password-encrypted file - for another machine, a backup, or a USB stick."
          action={
            <Button variant="secondary" onClick={() => setExportOpen(true)}>
              <Download size={14} /> Export…
            </Button>
          }
        />

        <Row
          title="Import sites & settings"
          description="Reads a file this app exported and merges its sites and settings in here."
          action={
            <Button variant="secondary" onClick={() => void pickConfigToImport()}>
              <Upload size={14} /> Import…
            </Button>
          }
        />
      </div>

      <Modal open={exportOpen} onClose={() => (exporting ? null : setExportOpen(false))} title="Export sites & settings" width={400}>
        <FieldRow label="Passphrase">
          <PassphraseInput value={exportPassphrase} onChange={setExportPassphrase} />
        </FieldRow>
        <p className="mb-3 text-[11px] text-zinc-500">
          Not saved anywhere - forgetting it means the exported file can never be read again.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setExportOpen(false)} disabled={exporting}>
            <XIcon size={14} /> Cancel
          </Button>
          <Button variant="primary" disabled={!exportPassphrase || exporting} onClick={() => void exportConfig()}>
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Export
          </Button>
        </div>
      </Modal>

      <Modal
        open={importConfigOpen}
        onClose={() => (importingConfig ? null : setImportConfigOpen(false))}
        title="Import sites & settings"
        width={400}
      >
        <FieldRow label="Passphrase">
          <PassphraseInput value={importConfigPassphrase} onChange={setImportConfigPassphrase} />
        </FieldRow>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setImportConfigOpen(false)} disabled={importingConfig}>
            <XIcon size={14} /> Cancel
          </Button>
          <Button variant="primary" disabled={!importConfigPassphrase || importingConfig} onClick={() => void importConfig()}>
            {importingConfig ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Import
          </Button>
        </div>
      </Modal>
    </div>
  );
}
