import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx'
import { initI18n } from './i18n'
import { useSettingsStore } from './store/useSettingsStore'
import { isSeamlessUpdateRelaunch, revealWindowAfterFirstPaint, shouldStartHiddenToTray } from './lib/windowChrome'

// i18next must be initialized before the first render, or components using
// useTranslation() would briefly show raw translation keys instead of text.
// The two splash-skipping checks are resolved in parallel alongside it
// (each is one quick IPC round-trip) - all three are needed before the
// first real render, so App never mounts with the splash showing and then
// has to immediately hide it again.
void Promise.all([
  initI18n(useSettingsStore.getState().language),
  shouldStartHiddenToTray(),
  isSeamlessUpdateRelaunch(),
]).then(([, hiddenToTray, seamlessRelaunch]) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App skipSplashAnimation={hiddenToTray || seamlessRelaunch} />
      </ErrorBoundary>
    </StrictMode>,
  )
  // The window starts invisible (tauri.conf.json's `visible: false`) so
  // there's never a blank flash before this first render has anything to
  // show - reveal it now that it does, unless this is a silent
  // autostart-to-tray launch that should never show a window at all.
  revealWindowAfterFirstPaint(hiddenToTray)
})
