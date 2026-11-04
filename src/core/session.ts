// The running trip on the phone: location → tracker → screen, plus optional sharing to a computer.
// Lives outside React so switching screens never interrupts the trip.
import { network } from '../lib/network'
import { useRide } from '../state/ride'
import { watchLocation, type GeoHandle } from './geo'
import { Tracker, type Snap } from './tracker'
import { choiceById, runFor } from './trains'
import { keepScreenOn } from './device'
import { deriveKeys, deviceId, publish, subscribe, type Keys, type Msg } from './share'

let tracker: Tracker | null = null
let geo: GeoHandle | null = null

export function startRide(choiceId: string) {
  const choice = choiceById.get(choiceId)
  if (!choice) return
  const run = runFor(choice)
  const st = useRide.getState()
  st.choose(choiceId, run.id)
  ensureTracking()
}

/** (Re)attach location tracking to the saved trip. Safe to call repeatedly. */
export function ensureTracking() {
  const st = useRide.getState()
  const run = st.runId ? network.runById.get(st.runId) : undefined
  if (!run) return
  if (!tracker || tracker.run.id !== run.id) tracker = new Tracker(run, st.snap ?? undefined)
  if (!geo) {
    geo = watchLocation(
      (f) => {
        if (!tracker) return
        const snap = tracker.push(f)
        useRide.getState().set({ snap })
        onSnap(snap)
      },
      (g) => useRide.getState().set({ geo: g }),
    )
  }
  keepScreenOn(true)
  if (st.shareCode && !share) startShare(st.shareCode)
  if (st.pendingCode) { const c = st.pendingCode; useRide.getState().set({ pendingCode: null }); startShare(c) }
}

export function retryLocation() { geo?.retry() }

export function stopRide() {
  stopShare()
  geo?.stop()
  geo = null
  tracker = null
  keepScreenOn(false)
  useRide.getState().clear()
  useRide.getState().set({ geo: 'idle' })
}

// ---------------------------------------------------------------- sharing (phone side)

type ShareCtx = { code: string; keys: Keys | null; unsub: () => void; timer?: ReturnType<typeof setTimeout>; backoff: number; lastKey: string; closed: boolean }
let share: ShareCtx | null = null

const MIN_GAP = 15_000
const WITH_WATCHER = 60_000
const NO_WATCHER = 180_000

export async function startShare(code: string) {
  if (share?.code === code) return
  stopShare(false)
  const ctx: ShareCtx = { code, keys: null, unsub: () => {}, backoff: 10_000, lastKey: '', closed: false }
  share = ctx
  useRide.getState().set({ shareCode: code, share: 'connecting', watcherAt: 0, lastSentAt: 0 })
  ctx.keys = await deriveKeys(code)
  if (ctx.closed) return
  ctx.unsub = subscribe(ctx.keys, (m: Msg) => {
    if (m.type === 'hello' && m.from !== deviceId) {
      const first = useRide.getState().watcherAt === 0
      useRide.getState().set({ watcherAt: Date.now() })
      if (first) send(true) // a computer just joined: send now
    }
  }, () => {})
  window.addEventListener('online', onOnline)
  send(true)
}

const onOnline = () => send(true)

export function stopShare(sayBye = true) {
  const ctx = share
  if (!ctx) return
  ctx.closed = true
  clearTimeout(ctx.timer)
  ctx.unsub()
  window.removeEventListener('online', onOnline)
  if (sayBye && ctx.keys) publish(ctx.keys, { type: 'bye', from: deviceId })
  share = null
  useRide.getState().set({ shareCode: null, share: 'off', watcherAt: 0 })
}

/** Called on every new position: send when something changed or the interval is due. */
function onSnap(snap: Snap) {
  if (!share) return
  const key = `${snap.q}|${nextStopId(snap)}`
  const changed = key !== share.lastKey
  const since = Date.now() - useRide.getState().lastSentAt
  if ((changed && since > MIN_GAP) || since >= interval()) send(false)
}

function interval() {
  return Date.now() - useRide.getState().watcherAt < 5 * 60_000 ? WITH_WATCHER : NO_WATCHER
}

function nextStopId(snap: Snap) {
  const run = network.runById.get(snap.run)
  return run?.stops.find((s) => s.km > snap.km + 0.3)?.stationId ?? 'end'
}

let sending = false
async function send(force: boolean) {
  const ctx = share
  if (!ctx || !ctx.keys || sending) return
  const st = useRide.getState()
  if (!force && Date.now() - st.lastSentAt < MIN_GAP) return
  const snap = st.snap ?? { v: 1 as const, run: st.runId ?? '', km: 0, kmh: 0, acc: 0, delay: null, q: 'waiting' as const, t: Date.now() }
  sending = true
  const res = await publish(ctx.keys, { type: 'state', from: deviceId, sent: Date.now(), snap })
  sending = false
  if (ctx.closed) return
  clearTimeout(ctx.timer)
  if (res === 'ok') {
    ctx.backoff = 10_000
    ctx.lastKey = `${snap.q}|${nextStopId(snap)}`
    useRide.getState().set({ share: 'live', lastSentAt: Date.now() })
    // heartbeat even when the position doesn't change (stopped, or no fix), so the computer knows we're here
    ctx.timer = setTimeout(() => send(true), interval())
  } else {
    useRide.getState().set({ share: res === 'busy' ? 'busy' : res === 'offline' ? 'offline' : 'retry' })
    ctx.timer = setTimeout(() => send(true), ctx.backoff)
    ctx.backoff = Math.min(ctx.backoff * 2, 120_000)
  }
}
