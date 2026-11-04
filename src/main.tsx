import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource/schibsted-grotesk/400.css'
import '@fontsource/schibsted-grotesk/600.css'
import '@fontsource/schibsted-grotesk/700.css'
import '@fontsource/noto-sans-bengali/400.css'
import '@fontsource/noto-sans-bengali/600.css'
import './styles.css'
import App from './App'
import { isNative } from './core/device'
import { useRide } from './state/ride'
import { ensureTracking } from './core/session'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// a trip in progress keeps going when the app is reopened
if (useRide.getState().runId && location.hash.startsWith('#/ride/live')) ensureTracking()

// offline cache for the installed web app (the Android app ships its files inside, so it doesn't need one)
if (!isNative() && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {})
  })
}
