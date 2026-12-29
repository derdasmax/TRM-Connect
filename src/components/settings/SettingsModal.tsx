import { motion } from "framer-motion";
import { open as openFileDialog, save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowLeftRight,
  Bug,
  Check,
  Clipboard,
  Compass,
  Download,
  ExternalLink,
  FolderCog,
  FolderOpen,
  Gauge,
  Import,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Minimize2,
  Monitor,
  Palette,
  Pin,
  Rocket,
  Scale,
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  Wand2,
  TerminalSquare,
  Trash2,
  X as XIcon,
} from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button, IconButton } from "../ui/Button";
import { FieldRow, ToggleSwitch, Input } from "../ui/Field";
import { useSettingsStore, type AccentColor, type ThemeMode } from "../../store/useSettingsStore";
import { useOnboardingStore } from "../../store/useOnboardingStore";
import { useUiStore } from "../../store/useUiStore";
import { api, isTauri } from "../../lib/api";
import { getAppVersion } from "../../lib/updater";
import { useToastStore } from "../../store/useToastStore";
import { friendlyMessage } from "../../lib/friendlyError";
import { cn } from "../../lib/cn";
import type { DiagnosticsInfo } from "../../lib/types";
import { UpdatesSection } from "./UpdatesSection";
import { QuickAccessSection } from "./QuickAccessSection";
import { SshKeysSection } from "./SshKeysSection";
import { SnippetsSection } from "./SnippetsSection";
import { ImportExportSection } from "./ImportExportSection";
import { LegalSection } from "./LegalSection";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const ACCENT_SWATCHES: { id: AccentColor; label: string; hex: string }[] = [
  { id: "blue", label: "Windows Blue", hex: "#0078d4" },
  { id: "violet", label: "Violet", hex: "#7c3aed" },
  { id: "emerald", label: "Emerald", hex: "#059669" },
  { id: "rose", label: "Rose", hex: "#e11d48" },
  { id: "amber", label: "Amber", hex: "#d97706" },
  { id: "cyan", label: "Cyan", hex: "#0891b2" },
];

const THEME_OPTIONS: ThemeMode[] = ["light", "dark", "system"];
const THEME_MODE_ICONS: Record<ThemeMode, typeof Monitor> = { light: Sun, dark: Moon, system: Monitor };

type SectionId = import("../../store/useUiStore").SettingsSection;

const NAV_ITEMS: { id: SectionId; Icon: ComponentType<{ size?: number; className?: string }> }[] = [
  { id: "appearance", Icon: Palette },
  { id: "transfers", Icon: ArrowLeftRight },
  { id: "quickAccess", Icon: Pin },
  { id: "sshKeys", Icon: KeyRound },
  { id: "snippets", Icon: TerminalSquare },
  { id: "importExport", Icon: Import },
  { id: "updates", Icon: Download },
  { id: "storage", Icon: FolderCog },
  { id: "legal", Icon: Scale },
  { id: "about", Icon: Info },
];

/** A Win11-Settings-style card row: label/description on the left, a single
 *  control on the right - the layout every row in the native app uses. */
function SettingsCard({
  icon,
  title,
  description,
  control,
}: {
  icon?: ComponentType<{ size?: number; className?: string }>;
  title: string;
  description?: string;
  control: React.ReactNode;
}) {
  const Icon = icon;
  return (
    <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
      {Icon && <Icon size={18} className="shrink-0 text-zinc-400" />}
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-zinc-100">{title}</div>
        {description && <div className="mt-0.5 text-[12px] text-zinc-500">{description}</div>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<SectionId>("appearance");
  const {
    theme,
    setTheme,
    language,
    setLanguage,
    accentColor,
    setAccentColor,
    reduceMotion,
    setReduceMotion,
    splashAnimationEnabled,
    setSplashAnimationEnabled,
    globalBandwidthLimitBps,
    setGlobalBandwidthLimitBps,
    maxConcurrentTransfers,
    setMaxConcurrentTransfers,
    verifyChecksumsDefault,
    setVerifyChecksumsDefault,
    confirmBeforeDelete,
    setConfirmBeforeDelete,
    useRemoteTrash,
    setUseRemoteTrash,
    trashRetentionDays,
    setTrashRetentionDays,
    keepRunningInTray,
    setKeepRunningInTray,
    startWithWindows,
    setStartWithWindows,
    trayGlobalHotkey,
    setTrayGlobalHotkey,
    externalEditorPath,
    setExternalEditorPath,
  } = useSettingsStore();

  const limitMBps = globalBandwidthLimitBps === 0 ? "" : (globalBandwidthLimitBps / (1024 * 1024)).toString();

  const [portable, setPortable] = useState<boolean | null>(null);
  const [switchingPortable, setSwitchingPortable] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);
  const [diagnosticsInfo, setDiagnosticsInfo] = useState<DiagnosticsInfo | null>(null);
  const [tauriVersion, setTauriVersion] = useState<string | null>(null);
  const [infoCopied, setInfoCopied] = useState(false);
  const updateChannel = useSettingsStore((s) => s.updateChannel);

  useEffect(() => {
    if (!open) return;
    setSection(useUiStore.getState().settingsInitialSection);
    if (isTauri()) {
      void api.isPortableMode().then(setPortable);
      void api.getDiagnosticsInfo().then(setDiagnosticsInfo).catch(() => {});
      void import("@tauri-apps/api/app").then(({ getTauriVersion }) => getTauriVersion().then(setTauriVersion));
    }
    void getAppVersion().then(setAppVersion);
  }, [open]);

  function copyAboutInfo() {
    const lines = [
      `TRM-Connect ${appVersion ?? "?"}`,
      `Channel: ${updateChannel}`,
      `Commit: ${__COMMIT_HASH__}`,
      `Build date: ${__BUILD_DATE__}`,
      `Tauri: ${tauriVersion ?? "?"}`,
      `WebView2: ${diagnosticsInfo?.webview_version ?? "?"}`,
      `OS: ${diagnosticsInfo?.os ?? "?"} (${diagnosticsInfo?.arch ?? "?"})`,
      `Portable mode: ${portable ? "on" : "off"}`,
    ];
    void navigator.clipboard.writeText(lines.join("\n")).then(() => {
      setInfoCopied(true);
      setTimeout(() => setInfoCopied(false), 1500);
    });
  }

  async function togglePortable() {
    if (portable === null || switchingPortable) return;
    setSwitchingPortable(true);
    try {
      // On success this never resolves - the backend restarts the process.
      await api.setPortableMode(!portable);
    } catch (e) {
      setSwitchingPortable(false);
      useToastStore.getState().push({
        kind: "error",
        title: "Couldn't switch storage mode",
        message: friendlyMessage(String(e)),
      });
    }
  }

  async function browseForEditor() {
    if (!isTauri()) return;
    const picked = await openFileDialog({ multiple: false, title: "Select an editor" });
    if (typeof picked === "string") setExternalEditorPath(picked);
  }

  async function exportDiagnostics() {
    if (exportingDiagnostics) return;
    const destination = await saveFileDialog({
      defaultPath: "trm-connect-diagnostics.zip",
      filters: [{ name: "Zip", extensions: ["zip"] }],
    });
    if (!destination) return;
    setExportingDiagnostics(true);
    try {
      await api.exportDiagnostics(destination);
      useToastStore.getState().push({ kind: "success", title: "Diagnostics exported", message: destination });
    } catch (e) {
      useToastStore.getState().push({
        kind: "error",
        title: "Couldn't export diagnostics",
        message: friendlyMessage(String(e)),
      });
    } finally {
      setExportingDiagnostics(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Settings" width={640}>
      <div className="-mx-4 -my-4 flex h-[500px]">
        <nav className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-surface-border p-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                "flex items-center gap-2.5 rounded-control px-3 py-2 text-left text-[13px] transition-colors duration-150 ease-out",
                section === item.id
                  ? "bg-accent-600/15 font-medium text-accent-300"
                  : "text-zinc-400 hover:bg-surface-2 hover:text-zinc-200",
              )}
            >
              <item.Icon size={15} />
              {t(`settings.nav.${item.id}`)}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-4">
          {section === "appearance" && (
            <div className="flex flex-col gap-4">
              <SectionHeading>{t("settings.appearance.heading")}</SectionHeading>

              <FieldRow label={t("settings.appearance.theme")}>
                <div className="flex gap-1.5">
                  {THEME_OPTIONS.map((mode) => {
                    const ModeIcon = THEME_MODE_ICONS[mode];
                    return (
                      <button
                        key={mode}
                        onClick={() => setTheme(mode)}
                        className={cn(
                          "flex items-center gap-1.5 rounded-control border px-3 py-1.5 text-[12px] transition-colors duration-150 ease-out",
                          theme === mode
                            ? "border-accent-600 bg-accent-600/15 text-accent-300"
                            : "border-surface-border bg-surface-2 text-zinc-300 hover:bg-surface-3",
                        )}
                      >
                        <ModeIcon size={13} /> {t(`settings.themeMode.${mode}`)}
                      </button>
                    );
                  })}
                </div>
              </FieldRow>

              <FieldRow label={t("settings.appearance.language")}>
                <div className="flex gap-1.5">
                  {(["system", "de", "en"] as const).map((lang) => (
                    <button
                      key={lang}
                      onClick={() => setLanguage(lang)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-control border px-3 py-1.5 text-[12px] transition-colors duration-150 ease-out",
                        language === lang
                          ? "border-accent-600 bg-accent-600/15 text-accent-300"
                          : "border-surface-border bg-surface-2 text-zinc-300 hover:bg-surface-3",
                      )}
                    >
                      {lang === "system" ? t("settings.appearance.languageSystem") : lang === "de" ? "Deutsch" : "English"}
                    </button>
                  ))}
                </div>
              </FieldRow>

              <FieldRow label={t("settings.appearance.accentColor")}>
                <div className="flex gap-2">
                  {ACCENT_SWATCHES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      title={s.label}
                      onClick={() => setAccentColor(s.id)}
                      className="relative flex h-8 w-8 items-center justify-center rounded-pill"
                    >
                      <motion.span
                        className="absolute inset-0 rounded-pill"
                        style={{ backgroundColor: s.hex }}
                        initial={false}
                        animate={{ scale: accentColor === s.id ? 1 : 0.78 }}
                        whileHover={{ scale: accentColor === s.id ? 1 : 0.9 }}
                        transition={{ type: "spring", stiffness: 500, damping: 25 }}
                      />
                      {accentColor === s.id && (
                        <motion.span
                          layoutId="accent-check"
                          initial={{ opacity: 0, scale: 0.5 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ type: "spring", stiffness: 500, damping: 25 }}
                          className="relative"
                        >
                          <Check size={14} className="text-white drop-shadow" />
                        </motion.span>
                      )}
                    </button>
                  ))}
                </div>
              </FieldRow>

              <SettingsCard
                icon={Sparkles}
                title="Reduce animations"
                description="Turns off decorative motion across the app."
                control={<ToggleSwitch checked={reduceMotion} onChange={setReduceMotion} />}
              />

              <SettingsCard
                icon={Wand2}
                title={t("settings.appearance.splashAnimation")}
                description={t("settings.appearance.splashAnimationDescription")}
                control={<ToggleSwitch checked={splashAnimationEnabled} onChange={setSplashAnimationEnabled} />}
              />
            </div>
          )}

          {section === "transfers" && (
            <div className="flex flex-col gap-3">
              <SectionHeading>{t("settings.nav.transfers")}</SectionHeading>

              <FieldRow label="Global bandwidth limit">
                <div className="flex items-center gap-2">
                  <Gauge size={14} className="shrink-0 text-zinc-500" />
                  <Input
                    type="number"
                    min={0}
                    step="0.1"
                    placeholder="Unlimited"
                    value={limitMBps}
                    onChange={(e) => {
                      const mb = parseFloat(e.target.value);
                      setGlobalBandwidthLimitBps(!e.target.value || Number.isNaN(mb) || mb <= 0 ? 0 : Math.round(mb * 1024 * 1024));
                    }}
                  />
                  <span className="shrink-0 text-xs text-zinc-500">MB/s</span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Shared across every active transfer. Leave empty for unlimited. Individual transfers can also be
                  throttled from the queue panel.
                </p>
              </FieldRow>

              <FieldRow label="Parallel transfers">
                <div className="flex items-center gap-2">
                  <Layers size={14} className="shrink-0 text-zinc-500" />
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    value={maxConcurrentTransfers}
                    onChange={(e) => setMaxConcurrentTransfers(parseInt(e.target.value, 10) || 1)}
                    className="w-20"
                  />
                </div>
                <p className="mt-1 text-[11px] text-zinc-500">
                  How many queued transfers run at once (1-10) - raise this to move many small files faster.
                </p>
              </FieldRow>

              <SettingsCard
                icon={ShieldCheck}
                title="Verify checksum after transfer"
                description="SHA-256, by default for new transfers. SFTP/SCP only - FTP/FTPS can't verify remotely."
                control={<ToggleSwitch checked={verifyChecksumsDefault} onChange={setVerifyChecksumsDefault} />}
              />

              <SettingsCard
                icon={ShieldCheck}
                title="Confirm before deleting"
                description="Ask before removing files or folders."
                control={<ToggleSwitch checked={confirmBeforeDelete} onChange={setConfirmBeforeDelete} />}
              />

              <SettingsCard
                icon={Trash2}
                title="Use a remote trash"
                description="Deleting a remote file or folder moves it into a .trm-trash folder next to it instead of removing it right away. Restore it by browsing into .trm-trash; deleting something already in .trm-trash removes it for real."
                control={<ToggleSwitch checked={useRemoteTrash} onChange={setUseRemoteTrash} />}
              />

              {useRemoteTrash && (
                <FieldRow label="Empty trash automatically after (days)">
                  <Input
                    type="number"
                    min={0}
                    max={365}
                    value={trashRetentionDays}
                    onChange={(e) => setTrashRetentionDays(Number(e.target.value) || 0)}
                    className="w-20"
                  />
                  <p className="mt-1 text-[11px] text-zinc-500">{t("settings.transfers.trashRetentionHint")}</p>
                </FieldRow>
              )}

              <h4 className="mb-1 mt-2 font-display text-[13px] font-semibold text-zinc-300">
                {t("settings.transfers.trayIconHeading")}
              </h4>

              <SettingsCard
                icon={Minimize2}
                title="Keep running in the tray when closed"
                description="Closing the window hides TRM-Connect to the Windows tray instead of quitting, so transfers keep going. Quit from the tray icon's own menu to actually exit."
                control={<ToggleSwitch checked={keepRunningInTray} onChange={setKeepRunningInTray} />}
              />

              <SettingsCard
                icon={Rocket}
                title="Start with Windows"
                description="Launches TRM-Connect (to the tray) when you sign in."
                control={<ToggleSwitch checked={startWithWindows} onChange={setStartWithWindows} />}
              />

              <FieldRow label="Global hotkey">
                <Input
                  value={trayGlobalHotkey}
                  onChange={(e) => setTrayGlobalHotkey(e.target.value)}
                  placeholder="CommandOrControl+Alt+T"
                  className="w-56 font-mono text-[12px]"
                />
                <p className="mt-1 text-[11px] text-zinc-500">{t("settings.transfers.globalHotkeyHint")}</p>
              </FieldRow>
            </div>
          )}

          {section === "quickAccess" && <QuickAccessSection />}

          {section === "sshKeys" && <SshKeysSection />}

          {section === "snippets" && <SnippetsSection />}

          {section === "importExport" && <ImportExportSection />}

          {section === "updates" && <UpdatesSection appVersion={appVersion} />}

          {section === "storage" && (
            <div className="flex flex-col gap-3">
              <SectionHeading>{t("settings.storage.heading")}</SectionHeading>
              {portable !== null ? (
                <SettingsCard
                  icon={FolderCog}
                  title={t("settings.storage.portableMode")}
                  description="Keeps connections and settings in a folder next to the app instead of your user profile, so it can run from a USB stick. Saved passwords are then only as safe as that folder. Switching restarts the app immediately."
                  control={
                    <div className="flex items-center gap-2">
                      {switchingPortable && <Loader2 size={13} className="animate-spin text-zinc-500" />}
                      <ToggleSwitch checked={portable} disabled={switchingPortable} onChange={() => void togglePortable()} />
                    </div>
                  }
                />
              ) : (
                <p className="text-[13px] text-zinc-500">{t("settings.storage.portableModeDesktopOnly")}</p>
              )}

              <SettingsCard
                icon={ExternalLink}
                title={t("settings.storage.externalEditor")}
                description="Used by “Open in external editor” on remote files - the app downloads a temp copy, opens it here, and re-uploads it on save. Leave empty to use the system default program for each file type."
                control={
                  <div className="flex w-[280px] gap-1.5">
                    <Input
                      value={externalEditorPath}
                      onChange={(e) => setExternalEditorPath(e.target.value)}
                      placeholder="System default"
                      className="flex-1"
                    />
                    <IconButton title="Browse…" onClick={() => void browseForEditor()}>
                      <FolderOpen size={14} />
                    </IconButton>
                    {externalEditorPath && (
                      <IconButton title="Clear" onClick={() => setExternalEditorPath("")}>
                        <XIcon size={14} />
                      </IconButton>
                    )}
                  </div>
                }
              />

              <SettingsCard
                icon={Bug}
                title={t("settings.storage.reportProblem")}
                description="Saves a .zip with the app's log files and basic system info (no hosts, usernames or passwords) to attach to a bug report."
                control={
                  <Button variant="secondary" onClick={() => void exportDiagnostics()} disabled={exportingDiagnostics}>
                    {exportingDiagnostics ? <Loader2 size={14} className="animate-spin" /> : <Bug size={14} />}
                    Export…
                  </Button>
                }
              />
            </div>
          )}

          {section === "legal" && <LegalSection />}

          {section === "about" && (
            <div className="flex flex-col gap-3">
              <SectionHeading>{t("settings.about.heading")}</SectionHeading>
              <SettingsCard
                title="TRM-Connect"
                description={appVersion ? `Version ${appVersion}` : "Version unavailable"}
                control={<span />}
              />
              <div className="rounded-card border border-surface-border bg-surface-2/50 p-3 text-[12px]">
                <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-zinc-400">
                  <span>{t("settings.about.channel")}</span>
                  <span className="text-zinc-200">{updateChannel === "beta" ? "Beta" : "Stable"}</span>
                  <span>{t("settings.about.commit")}</span>
                  <span className="font-mono text-zinc-200">{__COMMIT_HASH__}</span>
                  <span>{t("settings.about.buildDate")}</span>
                  <span className="text-zinc-200">{new Date(__BUILD_DATE__).toLocaleString()}</span>
                  <span>{t("settings.about.tauriVersion")}</span>
                  <span className="text-zinc-200">{tauriVersion ?? "…"}</span>
                  <span>{t("settings.about.webviewVersion")}</span>
                  <span className="text-zinc-200">{diagnosticsInfo?.webview_version ?? "…"}</span>
                </div>
                <Button variant="ghost" className="mt-3 w-full" onClick={copyAboutInfo}>
                  {infoCopied ? <Check size={14} /> : <Clipboard size={14} />}
                  {infoCopied ? t("settings.about.copied") : t("settings.about.copyInfo")}
                </Button>
              </div>
              <SettingsCard
                icon={Compass}
                title={t("settings.about.welcomeTour")}
                description="Replay the first-run introduction."
                control={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      onClose();
                      useOnboardingStore.getState().reset();
                    }}
                  >
                    {t("settings.about.replay")}
                  </Button>
                }
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
