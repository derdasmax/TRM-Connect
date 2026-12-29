import { CheckCircle2, Clock, Download, ExternalLink, Info, Loader2, RefreshCw, RotateCw, ShieldAlert, SkipForward, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "../ui/Button";
import { Input, Select, ToggleSwitch } from "../ui/Field";
import { useSettingsStore } from "../../store/useSettingsStore";
import { useUpdateStore } from "../../store/useUpdateStore";
import { api, isTauri } from "../../lib/api";
import { formatBytes, formatDate } from "../../lib/format";
import { renderMarkdownToHtml } from "../../lib/markdown";
import { listTimeMachineVersions, migrateOffProgramFiles, switchToPreviousVersion } from "../../lib/updaterV2";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

export function UpdatesSection({ appVersion }: { appVersion: string | null }) {
  const { t } = useTranslation();
  const {
    autoCheckForUpdates,
    setAutoCheckForUpdates,
    updateChannel,
    setUpdateChannel,
    updateCheckIntervalHours,
    setUpdateCheckIntervalHours,
    updateInstallTiming,
    setUpdateInstallTiming,
    nightlyUpdateTime,
    setNightlyUpdateTime,
    autoRestartAfterUpdate,
    setAutoRestartAfterUpdate,
    badUpdateVersion,
    clearBadUpdateVersion,
  } = useSettingsStore();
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
    setCountdownOpen,
    relaunch,
    skipVersion,
    installSkipped,
  } = useUpdateStore();
  const [perMachine, setPerMachine] = useState(false);
  const [timeMachineVersions, setTimeMachineVersions] = useState<string[]>([]);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [migrateError, setMigrateError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    void api.isPerMachineInstall().then(setPerMachine).catch(() => {});
    void listTimeMachineVersions().then(setTimeMachineVersions).catch(() => {});
  }, []);

  const handleSwitchToPreviousVersion = (previousVersion: string) => {
    setSwitchingTo(previousVersion);
    setSwitchError(null);
    switchToPreviousVersion(previousVersion).catch((e) => {
      setSwitchingTo(null);
      setSwitchError(String(e));
    });
    // No success path to handle here - a successful switch ends with the
    // Rust side calling app.exit(0) and relaunching the old exe; this
    // process never gets to run any more of its own code.
  };

  const handleMigrateOffProgramFiles = () => {
    setMigrating(true);
    setMigrateError(null);
    migrateOffProgramFiles().catch((e) => {
      setMigrating(false);
      setMigrateError(String(e));
    });
    // No success path here either - same reasoning as the Time Machine
    // switch above, see migrate_off_program_files's own doc comment.
  };

  const releaseNotesHtml = useMemo(() => (releaseNotes ? renderMarkdownToHtml(releaseNotes) : null), [releaseNotes]);

  const timingDescriptionKey: Record<"immediately" | "whenIdle" | "onClose" | "nightly", string> = {
    immediately: "settings.updates.timingDescriptionImmediately",
    whenIdle: "settings.updates.timingDescriptionWhenIdle",
    onClose: "settings.updates.timingDescriptionOnClose",
    nightly: "settings.updates.timingDescriptionNightly",
  };

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>{t("settings.updates.heading")}</SectionHeading>

      {badUpdateVersion && (
        <div className="flex flex-col gap-2 rounded-card border border-red-900/40 bg-red-950/20 px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] text-red-300">
            <ShieldAlert size={16} className="shrink-0" />
            {t("settings.updates.badVersionWarning", { version: badUpdateVersion })}
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => void openUrl("https://github.com/derdasmax/TRM-Connect/releases")}
            >
              <ExternalLink size={14} /> {t("settings.updates.badVersionAction")}
            </Button>
            <Button variant="ghost" onClick={clearBadUpdateVersion}>
              {t("settings.updates.badVersionDismiss")}
            </Button>
          </div>
        </div>
      )}

      {perMachine && (
        <div className="flex flex-col gap-2 rounded-card border border-amber-900/40 bg-amber-950/20 px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] text-amber-300">
            <Info size={16} className="shrink-0" />
            {t("settings.updates.perMachineNotice")}
          </div>
          {migrateError && (
            <div className="flex items-center gap-2 text-[12px] text-red-300">
              <TriangleAlert size={13} className="shrink-0" />
              {migrateError}
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="primary" className="self-start" disabled={migrating} onClick={handleMigrateOffProgramFiles}>
              {migrating ? <Loader2 size={14} className="animate-spin" /> : null}
              {t("settings.updates.perMachineMigrateAction")}
            </Button>
            <Button
              variant="secondary"
              className="self-start"
              onClick={() => void openUrl("https://github.com/derdasmax/TRM-Connect/releases/latest")}
            >
              <ExternalLink size={14} /> {t("settings.updates.perMachineAction")}
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">TRM-Connect {appVersion ?? "…"}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">
            {status === "idle" && t("settings.updates.notCheckedYet")}
            {status === "checking" && t("settings.updates.checking")}
            {status === "up-to-date" && t("settings.updates.upToDate")}
            {status === "available" && t("settings.updates.available", { version })}
            {status === "skipped" && t("settings.updates.skipped", { version })}
            {status === "downloading" && t("settings.updates.downloading", { version })}
            {status === "downloaded" &&
              t("settings.updates.downloaded", {
                version,
                timing: t(timingDescriptionKey[updateInstallTiming], { time: nightlyUpdateTime }),
              })}
            {status === "installing" && t("settings.updates.installing")}
            {status === "no-release" && (errorMessage ?? t("settings.updates.noRelease"))}
            {status === "error" && (errorMessage ?? t("settings.updates.checkError"))}
          </div>
        </div>
        <div className="shrink-0">
          {status === "checking" || status === "downloading" || status === "installing" ? (
            <Loader2 size={18} className="animate-spin text-accent-400" />
          ) : status === "up-to-date" ? (
            <CheckCircle2 size={18} className="text-emerald-400" />
          ) : status === "no-release" || status === "skipped" || status === "downloaded" ? (
            <Info size={18} className="text-zinc-400" />
          ) : status === "error" ? (
            <TriangleAlert size={18} className="text-red-400" />
          ) : null}
        </div>
      </div>

      {(status === "error" || status === "no-release") && errorDetail && (
        <details className="rounded-card border border-surface-border bg-surface-1 px-4 py-2 text-[12px] text-zinc-400">
          <summary className="cursor-pointer select-none text-zinc-300">{t("settings.updates.details")}</summary>
          <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[11px] select-text">{errorDetail}</pre>
        </details>
      )}

      {!isTauri() && <p className="text-[12px] text-zinc-500">{t("settings.updates.tauriOnly")}</p>}

      {isTauri() && status !== "downloading" && status !== "downloaded" && status !== "installing" && (
        <Button variant="secondary" onClick={() => void check()} disabled={status === "checking"} className="self-start">
          <RefreshCw size={14} /> {t("settings.updates.checkNow")}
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
            <Button variant="ghost" onClick={skipVersion}>
              <SkipForward size={14} /> {t("settings.updates.skipVersion")}
            </Button>
          </div>
        </div>
      )}

      {status === "skipped" && (
        <Button variant="secondary" onClick={installSkipped} className="self-start">
          <Download size={14} /> {t("settings.updates.installAnyway")}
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

      {status === "downloaded" && (
        <Button variant="primary" onClick={() => setCountdownOpen(true)} className="self-start">
          <RotateCw size={14} /> {t("settings.updates.installNow")}
        </Button>
      )}

      {status === "installing" && (
        <Button variant="secondary" onClick={() => void relaunch()} className="self-start">
          <RotateCw size={14} /> {t("titleBar.restartToUpdate")}
        </Button>
      )}

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">{t("settings.updates.autoCheck")}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">{t("settings.updates.autoCheckDescription")}</div>
        </div>
        <ToggleSwitch checked={autoCheckForUpdates} onChange={setAutoCheckForUpdates} />
      </div>

      {autoCheckForUpdates && (
        <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
          <div className="min-w-0 flex-1 text-[13px] font-medium text-zinc-100">{t("settings.updates.checkInterval")}</div>
          <Select
            value={String(updateCheckIntervalHours)}
            options={[1, 2, 4, 8, 12, 24].map((h) => ({
              value: String(h),
              label: t("settings.updates.checkIntervalHours", { count: h }),
            }))}
            onChange={(v) => setUpdateCheckIntervalHours(Number(v))}
            className="w-32"
          />
        </div>
      )}

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">{t("settings.updates.channel")}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">{t("settings.updates.channelDescription")}</div>
        </div>
        <Select
          value={updateChannel}
          options={[
            { value: "stable", label: t("settings.updates.stable") },
            { value: "beta", label: t("settings.updates.beta") },
          ]}
          onChange={setUpdateChannel}
          className="w-28"
        />
      </div>

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">{t("settings.updates.installTiming")}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">{t("settings.updates.installTimingDescription")}</div>
        </div>
        <Select
          value={updateInstallTiming}
          options={[
            { value: "immediately", label: t("settings.updates.timingImmediately") },
            { value: "whenIdle", label: t("settings.updates.timingWhenIdle") },
            { value: "onClose", label: t("settings.updates.timingOnClose") },
            { value: "nightly", label: t("settings.updates.timingNightly") },
          ]}
          onChange={setUpdateInstallTiming}
          className="w-44"
        />
      </div>

      {updateInstallTiming === "nightly" && (
        <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
          <div className="min-w-0 flex-1 text-[13px] font-medium text-zinc-100">{t("settings.updates.nightlyTime")}</div>
          <Input
            type="time"
            value={nightlyUpdateTime}
            onChange={(e) => setNightlyUpdateTime(e.target.value)}
            className="w-28"
          />
        </div>
      )}

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">{t("settings.updates.autoRestart")}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">{t("settings.updates.autoRestartDescription")}</div>
        </div>
        <ToggleSwitch checked={autoRestartAfterUpdate} onChange={setAutoRestartAfterUpdate} />
      </div>

      {timeMachineVersions.length > 0 && (
        <>
          <SectionHeading>{t("settings.updates.timeMachineHeading")}</SectionHeading>
          <div className="flex flex-col gap-2">
            {switchError && (
              <div className="flex items-center gap-2 rounded-card border border-red-900/40 bg-red-950/20 px-4 py-2 text-[13px] text-red-300">
                <TriangleAlert size={14} className="shrink-0" />
                {switchError}
              </div>
            )}
            {timeMachineVersions.map((v) => (
              <div key={v} className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
                <Clock size={16} className="shrink-0 text-zinc-500" />
                <div className="min-w-0 flex-1 text-[13px] font-medium text-zinc-100">{v}</div>
                <Button
                  variant="secondary"
                  disabled={switchingTo !== null}
                  onClick={() => handleSwitchToPreviousVersion(v)}
                >
                  {switchingTo === v ? <Loader2 size={14} className="animate-spin" /> : null}
                  {t("settings.updates.timeMachineSwitch")}
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
