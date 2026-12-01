import { CheckCircle2, Download, Info, Loader2, RefreshCw, RotateCw, SkipForward, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { Button } from "../ui/Button";
import { Select, ToggleSwitch } from "../ui/Field";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useUpdateStore } from "../../store/useUpdateStore";
import { isTauri } from "../../lib/api";
import { formatBytes, formatDate } from "../../lib/format";
import { renderMarkdownToHtml } from "../../lib/markdown";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

export function UpdatesSection({ appVersion }: { appVersion: string | null }) {
  const { autoCheckForUpdates, setAutoCheckForUpdates, updateChannel, setUpdateChannel } = useSettingsStore();
  const {
    status,
    version,
    releaseNotes,
    releaseDate,
    downloadProgress,
    downloadSizeBytes,
    errorMessage,
    errorDetail,
    check,
    downloadAndInstall,
    relaunch,
    skipVersion,
    installSkipped,
  } = useUpdateStore();

  const releaseNotesHtml = useMemo(() => (releaseNotes ? renderMarkdownToHtml(releaseNotes) : null), [releaseNotes]);

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>Updates</SectionHeading>

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">TRM-Connect {appVersion ?? "…"}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">
            {status === "idle" && "Not checked yet this session."}
            {status === "checking" && "Checking for updates…"}
            {status === "up-to-date" && "You're on the latest version."}
            {status === "available" && `Version ${version} is available.`}
            {status === "skipped" && `Version ${version} is available, but you chose to skip it.`}
            {status === "downloading" && `Downloading version ${version}…`}
            {status === "ready" && "Update downloaded - restart to finish installing."}
            {status === "no-release" && (errorMessage ?? "No release has been published yet.")}
            {status === "error" && (errorMessage ?? "Couldn't check for updates.")}
          </div>
        </div>
        <div className="shrink-0">
          {status === "checking" || status === "downloading" ? (
            <Loader2 size={18} className="animate-spin text-accent-400" />
          ) : status === "up-to-date" ? (
            <CheckCircle2 size={18} className="text-emerald-400" />
          ) : status === "no-release" || status === "skipped" ? (
            <Info size={18} className="text-zinc-400" />
          ) : status === "error" ? (
            <TriangleAlert size={18} className="text-red-400" />
          ) : null}
        </div>
      </div>

      {(status === "error" || status === "no-release") && errorDetail && (
        <details className="rounded-card border border-surface-border bg-surface-1 px-4 py-2 text-[12px] text-zinc-400">
          <summary className="cursor-pointer select-none text-zinc-300">Details</summary>
          <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[11px] select-text">{errorDetail}</pre>
        </details>
      )}

      {!isTauri() && (
        <p className="text-[12px] text-zinc-500">Updates can only be checked from the installed desktop app.</p>
      )}

      {isTauri() && status !== "downloading" && status !== "ready" && (
        <Button variant="secondary" onClick={() => void check()} disabled={status === "checking"} className="self-start">
          <RefreshCw size={14} /> Check for updates
        </Button>
      )}

      {status === "available" && (
        <div className="flex flex-col gap-2 rounded-card border border-accent-900/40 bg-accent-950/20 px-4 py-3">
          {(releaseDate || downloadSizeBytes) && (
            <div className="flex gap-3 text-[11px] text-accent-300/80">
              {releaseDate && <span>{formatDate(releaseDate)}</span>}
              {downloadSizeBytes != null && <span>{formatBytes(downloadSizeBytes)}</span>}
            </div>
          )}
          {releaseNotesHtml && (
            <div
              className="release-notes max-h-40 overflow-y-auto text-[12px] text-accent-200"
              dangerouslySetInnerHTML={{ __html: releaseNotesHtml }}
            />
          )}
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => void downloadAndInstall()}>
              <Download size={14} /> Download &amp; install
            </Button>
            <Button variant="ghost" onClick={skipVersion}>
              <SkipForward size={14} /> Skip this version
            </Button>
          </div>
        </div>
      )}

      {status === "skipped" && (
        <Button variant="secondary" onClick={installSkipped} className="self-start">
          <Download size={14} /> Install anyway
        </Button>
      )}

      {status === "downloading" && (
        <div className="h-1.5 overflow-hidden rounded-pill bg-surface-3">
          <div
            className="h-full rounded-pill bg-accent-500 transition-[width] duration-200 ease-out"
            style={{ width: `${downloadProgress}%` }}
          />
        </div>
      )}

      {status === "ready" && (
        <Button variant="primary" onClick={() => void relaunch()} className="self-start">
          <RotateCw size={14} /> Restart &amp; install
        </Button>
      )}

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">Check for updates automatically</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">Checks silently right after startup.</div>
        </div>
        <ToggleSwitch checked={autoCheckForUpdates} onChange={setAutoCheckForUpdates} />
      </div>

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">Update channel</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">
            Beta also offers pre-releases, which may be less stable.
          </div>
        </div>
        <Select
          value={updateChannel}
          options={[
            { value: "stable", label: "Stable" },
            { value: "beta", label: "Beta" },
          ]}
          onChange={setUpdateChannel}
          className="w-28"
        />
      </div>
    </div>
  );
}
