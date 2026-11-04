// "I'm on this train": chosen train, live position, location status and sharing status.
// The chosen train and last position are saved on the phone so reopening the app resumes the trip.
import { create } from 'zustand'
import type { Snap } from '../core/tracker'

export type GeoStatus = 'idle' | 'asking' | 'ok' | 'denied' | 'unavailable' | 'timeout' | 'insecure' | 'unsupported'
export type ShareState = 'off' | 'connecting' | 'live' | 'offline' | 'busy' | 'retry'

type Saved = { choiceId: string | null; runId: string | null; snap: Snap | null; shareCode: string | null }

const KEY = 'sl-ride'
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (s && typeof s === 'object') return { choiceId: s.choiceId ?? null, runId: s.runId ?? null, snap: s.snap ?? null, shareCode: s.shareCode ?? null }
  } catch { /* ignore */ }
  return { choiceId: null, runId: null, snap: null, shareCode: null }
}

type Ride = Saved & {
  geo: GeoStatus
  share: ShareState
  /** last time a computer said hello (ms) */
  watcherAt: number
  lastSentAt: number
  view: 'map' | '3d'
  zoom: 'all' | 'near'
  /** pairing code waiting for a train to be picked (from a scanned link) */
  pendingCode: string | null
  set: (p: Partial<Ride>) => void
  choose: (choiceId: string, runId: string) => void
  clear: () => void
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
function save(s: Saved) {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* storage full or private */ }
  }, 400)
}

export const useRide = create<Ride>((set, get) => ({
  ...load(),
  geo: 'idle',
  share: 'off',
  watcherAt: 0,
  lastSentAt: 0,
  view: 'map',
  zoom: 'near',
  pendingCode: null,
  set: (p) => {
    set(p)
    if ('snap' in p || 'choiceId' in p || 'runId' in p || 'shareCode' in p) {
      const s = get()
      save({ choiceId: s.choiceId, runId: s.runId, snap: s.snap, shareCode: s.shareCode })
    }
  },
  choose: (choiceId, runId) => {
    const keep = get().runId === runId
    get().set({ choiceId, runId, snap: keep ? get().snap : null })
  },
  clear: () => get().set({ choiceId: null, runId: null, snap: null, shareCode: null, share: 'off' }),
}))
