import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx'
import { initI18n } from './i18n'
import { useSettingsStore } from './store/useSettingsStore'

// i18next must be initialized before the first render, or components using
// useTranslation() would briefly show raw translation keys instead of text.
void initI18n(useSettingsStore.getState().language).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
})
