// "Watch a train" on a computer: shows a pairing code, listens for the phone, keeps the latest position.
import { create } from 'zustand'
import { deriveKeys, deviceId, newCode, publish, subscribe, type Keys, type LinkState, type Msg } from '../core/share'
import type { Snap } from '../core/tracker'

type Watch = {
  code: string
  link: LinkState | 'idle'
  snap: Snap | null
  /** when the latest position was fixed, on this computer's clock */
  fixAt: number
  /** last message of any kind from the phone (this computer's clock) */
  heardAt: number
  stopped: boolean
  set: (p: Partial<Watch>) => void
}

function savedCode() {
  try {
    const c = sessionStorage.getItem('sl-watch-code')
    if (c) return c
    const n = newCode()
    sessionStorage.setItem('sl-watch-code', n)
    return n
  } catch {
    return newCode()
  }
}

export const useWatch = create<Watch>((set) => ({
  code: savedCode(),
  link: 'idle',
  snap: null,
  fixAt: 0,
  heardAt: 0,
  stopped: false,
  set: (p) => set(p),
}))

let unsub: (() => void) | null = null
let hello: ReturnType<typeof setInterval> | undefined
let keys: Keys | null = null
let active = ''

export async function startWatching() {
  const code = useWatch.getState().code
  if (active === code) return
  stopWatching()
  active = code
  useWatch.getState().set({ link: 'connecting' })
  keys = await deriveKeys(code)
  if (active !== code) return
  const k = keys
  unsub = subscribe(k, (m: Msg) => {
    if (m.from === deviceId) return
    if (m.type === 'state') {
      const now = Date.now()
      // age of the fix when the phone sent it (phone clock), applied to our receive time: robust to clock differences
      const age = Math.max(0, m.sent - m.snap.t)
      const prev = useWatch.getState()
      // ignore anything older than what we already have (catch-up replays)
      if (prev.snap && prev.snap.run === m.snap.run && now - age < prev.fixAt - 1000) return
      useWatch.getState().set({ snap: m.snap, fixAt: now - age, heardAt: now, stopped: false })
    } else if (m.type === 'bye') {
      useWatch.getState().set({ stopped: true, heardAt: Date.now() })
    }
  }, (s) => {
    useWatch.getState().set({ link: s })
    if (s === 'open') publish(k, { type: 'hello', from: deviceId, at: Date.now() })
  })
  // remind the phone every few minutes that someone is watching (it then sends more often)
  hello = setInterval(() => { if (document.visibilityState === 'visible') publish(k, { type: 'hello', from: deviceId, at: Date.now() }) }, 4 * 60_000)
}

export function stopWatching() {
  unsub?.()
  unsub = null
  clearInterval(hello)
  active = ''
  keys = null
  useWatch.getState().set({ link: 'idle' })
}

export function renewCode() {
  stopWatching()
  const c = newCode()
  try { sessionStorage.setItem('sl-watch-code', c) } catch { /* ignore */ }
  useWatch.getState().set({ code: c, snap: null, fixAt: 0, heardAt: 0, stopped: false })
  startWatching()
}
