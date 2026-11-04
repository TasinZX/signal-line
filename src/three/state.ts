// 3D view state. The scene (World/Train/Camera, reused from the website demo) reads `demo` every frame.
// Here it is driven by the real position of the chosen train instead of a simulation:
// `drive()` eases the 3D train toward the live km, so the view never jumps and never runs backwards.
import { create } from 'zustand'
import type { Run } from '../lib/network'
import { network } from '../lib/network'

export type CamMode = 'follow' | 'side' | 'top' | 'cinematic'

/** Stops of the train being shown (km along its route). Mutated in place by setRide(). */
export const STOPS: { id: string; km: number; nameEn: string; nameBn: string }[] = []

/** Coaches drawn behind the locomotive. */
export const CFG = { coaches: [{}, {}, {}, {}, {}, {}] }

export const demo = {
  /** distance along the 3D loop (m) */
  s: 0,
  /** distance along the real route (km) shown in 3D (eases toward the live value) */
  km: 0,
  /** speed (m/s) */
  v: 0,
  /** index of the next stop */
  next: 1,
  /** > 0 while standing at a platform */
  dwell: 0,
  /** total distance travelled (m), drives wheel rotation */
  travelled: 0,
  lastStopKm: 0,
  lastStopS: -1e9,
  ready: false,
}

type DemoUI = { cam: CamMode; dayNight: number; set: (p: Partial<DemoUI>) => void }
export const useDemo = create<DemoUI>((set) => ({ cam: 'follow', dayNight: 1, set: (p) => set(p) }))

let currentRun = ''

/** Show this train. Resets the 3D position to `km` without animating. */
export function setRide(run: Run, km: number) {
  if (currentRun !== run.id) {
    currentRun = run.id
    STOPS.length = 0
    for (const st of run.stops) {
      const s = network.stations.get(st.stationId)!
      STOPS.push({ id: st.stationId, km: st.km, nameEn: s.nameEn, nameBn: s.nameBn })
    }
    demo.ready = false
  }
  if (!demo.ready) {
    demo.km = km
    demo.s = 0
    demo.v = 0
    demo.travelled = 0
    demo.next = nextIndex(km)
    demo.lastStopKm = STOPS[Math.max(demo.next - 1, 0)].km
    demo.lastStopS = -1e9
    demo.dwell = 0
    demo.ready = true
  }
}

function nextIndex(km: number) {
  const i = STOPS.findIndex((s) => s.km > km + 0.05)
  return i < 0 ? STOPS.length - 1 : i
}

/**
 * Advance the 3D train by dt seconds toward the live position.
 * @param targetKm live km along the route
 * @param kmh live speed (used for the cruise pace)
 * @param standing true when the train is stopped (at a station or held)
 */
export function drive(dt: number, targetKm: number, kmh: number, standing: boolean) {
  if (!demo.ready || STOPS.length < 2) return
  const h = Math.min(dt, 0.1)
  const gapM = (targetKm - demo.km) * 1000
  // a big jump (first fix, or a long gap): snap instead of racing along
  if (gapM < -50) { demo.v = 0; return } // live position fell back slightly: hold (never run backward in 3D)
  if (gapM > 3000) {
    demo.km = targetKm
    demo.v = Math.max(kmh, 0) / 3.6
    demo.next = nextIndex(demo.km)
    demo.lastStopKm = STOPS[Math.max(demo.next - 1, 0)].km
    demo.lastStopS = -1e9
    return
  }
  // pace: live speed, plus a gentle catch-up so the 3D train converges on the live position
  const live = Math.max(kmh, 0) / 3.6
  const want = standing && gapM < 5 ? 0 : Math.max(live + gapM * 0.05, gapM > 5 ? 1.5 : 0)
  const a = want > demo.v ? 0.6 : 1.2
  demo.v += Math.max(-a * h, Math.min(a * h, want - demo.v))
  demo.v = Math.max(0, Math.min(demo.v, 40))
  const ds = Math.max(0, Math.min(demo.v * h, Math.max(gapM, 0)))
  demo.s += ds
  demo.km += ds / 1000
  demo.travelled += ds
  // passed a stop?
  while (demo.next < STOPS.length - 1 && demo.km >= STOPS[demo.next].km - 0.02) {
    demo.lastStopKm = STOPS[demo.next].km
    demo.lastStopS = demo.s - (demo.km - demo.lastStopKm) * 1000
    demo.next++
  }
  const atStop = STOPS.some((st) => Math.abs(st.km - demo.km) < 0.15)
  demo.dwell = standing && atStop ? 1 : 0
}
