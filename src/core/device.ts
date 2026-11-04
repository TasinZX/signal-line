// Device helpers: native app detection, keeping the screen on, the install prompt, online status.
import { create } from 'zustand'
import { useApp } from '../state/store'

export const isNative = (): boolean => !!(window as any).Capacitor?.isNativePlatform?.()

export const isStandalone = () =>
  isNative() || window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true

// ---------------------------------------------------------------- keep the screen on during a trip
let lock: any = null
let wanted = false
async function acquire() {
  if (!wanted || document.visibilityState !== 'visible') return
  try {
    if (isNative()) {
      const { KeepAwake } = await import('@capacitor-community/keep-awake')
      await KeepAwake.keepAwake()
      return
    }
    if ('wakeLock' in navigator && !lock) {
      lock = await (navigator as any).wakeLock.request('screen')
      lock.addEventListener?.('release', () => { lock = null })
    }
  } catch { /* not allowed (battery saver) or unsupported: the hint on screen covers it */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') acquire() })

export function keepScreenOn(on: boolean) {
  wanted = on
  if (on) { acquire(); return }
  try {
    if (isNative()) import('@capacitor-community/keep-awake').then(({ KeepAwake }) => KeepAwake.allowSleep()).catch(() => {})
    lock?.release?.()
  } catch { /* ignore */ }
  lock = null
}

// ---------------------------------------------------------------- install prompt (PWA)
type InstallState = { canInstall: boolean; installed: boolean; prompt: () => Promise<void> }
let deferred: any = null
export const useInstall = create<InstallState>(() => ({
  canInstall: false,
  installed: false,
  prompt: async () => {
    if (!deferred) return
    deferred.prompt()
    const { outcome } = await deferred.userChoice
    deferred = null
    useInstall.setState({ canInstall: false, installed: outcome === 'accepted' })
  },
}))
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e
  useInstall.setState({ canInstall: true })
})
window.addEventListener('appinstalled', () => { deferred = null; useInstall.setState({ canInstall: false, installed: true }) })

// ---------------------------------------------------------------- online / offline
window.addEventListener('online', () => useApp.getState().set({ online: true }))
window.addEventListener('offline', () => useApp.getState().set({ online: false }))
