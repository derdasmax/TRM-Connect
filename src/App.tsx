import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { SplashScreen } from "./components/layout/SplashScreen";
import { OnboardingTour } from "./components/onboarding/OnboardingTour";
import { TitleBar } from "./components/layout/TitleBar";
import { Sidebar } from "./components/layout/Sidebar";
import { CommandPalette } from "./components/layout/CommandPalette";
import { ConnectionWorkspace } from "./components/workspace/ConnectionWorkspace";
import { TransferQueuePanel } from "./components/transfers/TransferQueuePanel";
import { SettingsModal } from "./components/settings/SettingsModal";
import { TransferHistoryModal } from "./components/transfers/TransferHistoryModal";
import { ToastContainer } from "./components/layout/ToastContainer";
import { useToastStore } from "./store/useToastStore";
import { i18next } from "./i18n";
import { WhatsNewModal } from "./components/layout/WhatsNewModal";
import { api } from "./lib/api";
import { cn } from "./lib/cn";
import { getAppVersion } from "./lib/updater";
import { initSettingsEffects, useSettingsStore } from "./store/useSettingsStore";
import { initWindowChrome } from "./lib/windowChrome";
import { useOnboardingStore } from "./store/useOnboardingStore";
import { useSitesStore } from "./store/useSitesStore";
import { useTabsStore } from "./store/useTabsStore";
import { useTransferStore } from "./store/useTransferStore";
import { useUiStore } from "./store/useUiStore";
import { useUpdateStore } from "./store/useUpdateStore";
import { useWhatsNewStore } from "./store/useWhatsNewStore";
import { startUpdateScheduler } from "./lib/updateScheduler";
import { initTray } from "./lib/tray";
import { UpdateCountdownDialog } from "./components/layout/UpdateCountdownDialog";

interface AppProps {
  /** Skip the splash animation entirely - set for a silent autostart-to-
   *  tray launch (nobody's watching) and for a relaunch right after a
   *  silent background update (the "seamless switch" case - no cut, no
   *  re-introducing the brand to someone who was using the app a second
   *  ago). The window itself still shows normally in the latter case. */
  skipSplashAnimation?: boolean;
}

export default function App({ skipSplashAnimation = false }: AppProps) {
  const [appReady, setAppReady] = useState(false);
  const [showSplash, setShowSplash] = useState(!skipSplashAnimation);
  // True for the ~0.4s the splash's logo is mid-flight to the titlebar -
  // lets the content underneath sharpen out of a light blur in sync with
  // it, instead of a hard cut once the splash fully unmounts.
  const [splashTransitioning, setSplashTransitioning] = useState(false);
  const [loadingStep, setLoadingStep] = useState(() => i18next.t("splash.loadingSites"));

  const { load: loadSites } = useSitesStore();
  const { init: initTransfers } = useTransferStore();
  const { tabs, activeTabId } = useTabsStore();
  const settingsModalOpen = useUiStore((s) => s.settingsModalOpen);
  const historyModalOpen = useUiStore((s) => s.historyModalOpen);
  const onboardingCompleted = useOnboardingStore((s) => s.completed);
  const [whatsNew, setWhatsNew] = useState<{ version: string; notes: string | null } | null>(null);

  useEffect(() => {
    initSettingsEffects();
    void initWindowChrome();
    // The splash overlay never gates this - real init starts immediately and
    // runs underneath it; `appReady` only tells the splash when it's allowed
    // to close. Per-tab state (home dir, connections) is resolved by each
    // ConnectionWorkspace itself, not here - only app-wide state lives here.
    Promise.allSettled([
      loadSites().then(() => setLoadingStep(i18next.t("splash.loadingTransfers"))),
      initTransfers().then(() => setLoadingStep(i18next.t("splash.resolvingHome"))),
      api.localHomeDir().then(() => setLoadingStep(i18next.t("splash.ready"))),
    ]).then(() => setAppReady(true));
    // One-time notice for any saved secret this startup's vault key couldn't
    // decrypt (keyring reset, vault moved to another machine, ...) - cleared
    // server-side the moment this is read, so it never shows twice.
    void api
      .takeHealedSites()
      .then((sites) => {
        if (sites.length === 0) return;
        useToastStore.getState().push({
          kind: "info",
          title: i18next.t("sites.secretsHealedTitle"),
          message: i18next.t("sites.secretsHealedMessage", { count: sites.length, sites: sites.join(", ") }),
        });
      })
      .catch(() => {});
  }, [loadSites, initTransfers]);

  useEffect(() => {
    // Fires once, right as the splash closes - a silent background check,
    // never blocking startup and never surfacing anything beyond the
    // titlebar pill unless the user opens Settings > Updates themselves.
    if (!showSplash && useSettingsStore.getState().autoCheckForUpdates) {
      void useUpdateStore.getState().check({ silent: true });
    }
  }, [showSplash]);

  useEffect(() => {
    // Also fires once right as the splash closes - this is the version
    // we're actually running right now, which only matches `pendingVersion`
    // when that pending update's relaunch is what just happened.
    if (showSplash) return;
    void getAppVersion().then((appVersion) => {
      if (!appVersion) return;
      const { pendingVersion, pendingNotes, lastSeenVersion } = useWhatsNewStore.getState();
      if (pendingVersion === appVersion && lastSeenVersion !== appVersion) {
        setWhatsNew({ version: appVersion, notes: pendingNotes });
      }
    });
  }, [showSplash]);

  useEffect(() => startUpdateScheduler(), []);
  useEffect(() => initTray(), []);

  useEffect(() => {
    // Rollback detection: `pendingUpdateVersion` is only ever set right
    // before a silent update install relaunches into this exact version
    // (see useUpdateStore.install). If it's still set the next time THIS
    // version starts, the previous attempt never got far enough to
    // confirm success - i.e. it crashed. Two such attempts in a row marks
    // the version "bad" (surfaced in Settings -> Updates) instead of
    // retrying forever.
    let timeoutId: number | undefined;
    let cancelled = false;
    void getAppVersion().then((appVersion) => {
      if (cancelled || !appVersion || appVersion === "dev") return;
      const { pendingUpdateVersion, registerBootAttempt, confirmBootSuccess } = useSettingsStore.getState();
      if (pendingUpdateVersion === appVersion && registerBootAttempt(appVersion)) return;
      // A few seconds of staying up counts as "booted cleanly" - long
      // enough to rule out an immediate startup crash, short enough to
      // still run on every normal launch without the user noticing.
      timeoutId = window.setTimeout(() => confirmBootSuccess(appVersion), 5000);
    });
    return () => {
      cancelled = true;
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, []);

  return (
    <>
      {/* A `filter` on an ancestor turns it into a containing block for
       *  `position: fixed` descendants in most browsers - the splash HAS
       *  to be a sibling of this blurred wrapper, not a child of it, or
       *  its own fixed overlay would get trapped and blurred along with
       *  everything else. */}
      <motion.div
        className="flex h-screen flex-col text-zinc-200"
        animate={{ filter: !showSplash || splashTransitioning ? "blur(0px)" : "blur(6px)" }}
        initial={false}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      >
        <AnimatePresence>
          {!showSplash && !onboardingCompleted && (
            <OnboardingTour onDone={() => useOnboardingStore.getState().complete()} />
          )}
        </AnimatePresence>

        <TitleBar />

        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <div className="flex min-h-0 flex-1 flex-col">
            {tabs.map((tab) => (
              <div key={tab.id} className={cn("flex min-h-0 flex-1 flex-col", tab.id !== activeTabId && "hidden")}>
                <ConnectionWorkspace tabId={tab.id} active={tab.id === activeTabId} />
              </div>
            ))}

            <TransferQueuePanel />
          </div>
        </div>

        <SettingsModal open={settingsModalOpen} onClose={() => useUiStore.getState().closeSettingsModal()} />
        <TransferHistoryModal open={historyModalOpen} onClose={() => useUiStore.getState().closeHistoryModal()} />
        <CommandPalette />
        <UpdateCountdownDialog />
        <ToastContainer />
        {whatsNew && (
          <WhatsNewModal version={whatsNew.version} notes={whatsNew.notes} onClose={() => setWhatsNew(null)} />
        )}
      </motion.div>

      {showSplash && (
        <SplashScreen
          appReady={appReady}
          loadingStep={loadingStep}
          onExitStart={() => setSplashTransitioning(true)}
          onExited={() => setShowSplash(false)}
        />
      )}
    </>
  );
}
