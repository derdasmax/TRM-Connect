import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx'
import { initI18n } from './i18n'
import { useSettingsStore } from './store/useSettingsStore'
import { isSeamlessUpdateRelaunch, revealWindowAfterFirstPaint, shouldStartHiddenToTray } from './lib/windowChrome'
import { applyIncomingHandoverIfAny } from './lib/updaterV2'

// i18next must be initialized before the first render, or components using
// useTranslation() would briefly show raw translation keys instead of text.
// The splash-skipping checks are resolved in parallel alongside it (each is
// one quick IPC round-trip) - all are needed before the first real render,
// so App never mounts with the splash showing and then has to immediately
// hide it again. `applyIncomingHandoverIfAny` also restores the window's
// exact position/size before anything is ever shown, so a seamless-update
// relaunch (see updaterV2.ts) never visibly jumps to a different spot.
void Promise.all([
  initI18n(useSettingsStore.getState().language),
  shouldStartHiddenToTray(),
  isSeamlessUpdateRelaunch(),
  applyIncomingHandoverIfAny(),
]).then(([, hiddenToTray, seamlessRelaunch, handover]) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App skipSplashAnimation={hiddenToTray || seamlessRelaunch || handover.isHandoverLaunch} />
      </ErrorBoundary>
    </StrictMode>,
  )
  // The window starts invisible (tauri.conf.json's `visible: false`) so
  // there's never a blank flash before this first render has anything to
  // show - reveal it now that it does, unless this is a silent
  // autostart-to-tray launch that should never show a window at all.
  revealWindowAfterFirstPaint(hiddenToTray)
  // Lets the old process (still waiting on the pipe) hide itself and exit -
  // only now, after this window has actually rendered, never before.
  handover.reportReady()
})
