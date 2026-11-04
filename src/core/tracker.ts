// "I'm on this train": turns location fixes into a position along the chosen train's route.
// Forward-only (a train can't reverse along its trip), noise-aware, with a smoothed delay against the timetable.
import { project } from '../lib/geo'
import type { Run } from '../lib/network'
import { expectedTimeAtKm } from '../lib/timetable'
import { serviceMin } from './trains'

export type Fix = { lat: number; lon: number; acc: number; speed: number | null; t: number }

/** What the screen (and a paired PC) needs. All numbers are along the run's route. */
export type Snap = {
  v: 1
  run: string
  km: number
  kmh: number
  /** accuracy of the last used fix, metres */
  acc: number
  /** smoothed delay, minutes (null before the first good fix) */
  delay: number | null
  /** 'ok' | 'low' (rough fix) | 'away' (far from this route) | 'waiting' (no fix yet) */
  q: 'ok' | 'low' | 'away' | 'waiting'
  /** time of the last used fix (epoch ms, phone clock) */
  t: number
}

export const LOW_ACC_M = 150
export const UNUSABLE_ACC_M = 2500
/** Route lines are approximate until surveyed: allow this far off the drawn line. */
export const AWAY_KM = 4

export class Tracker {
  readonly run: Run
  private km = 0
  private kmh = 0
  private acc = 0
  private delay: number | null = null
  private q: Snap['q'] = 'waiting'
  private t = 0
  private locked = false
  private behind = 0
  private lastKm = 0
  private lastT = 0

  constructor(run: Run, resume?: Snap) {
    this.run = run
    if (resume && resume.run === run.id && resume.q !== 'waiting') {
      this.km = resume.km
      this.kmh = 0
      this.delay = resume.delay
      this.q = resume.q
      this.t = resume.t
      this.locked = true
      this.lastKm = resume.km
      this.lastT = resume.t
    }
  }

  push(f: Fix): Snap {
    if (f.acc > UNUSABLE_ACC_M) return this.snap()
    const loc = this.run.path.locate(project(f.lon, f.lat))
    const accKm = f.acc / 1000
    if (loc.dist > Math.max(AWAY_KM, accKm * 2)) {
      this.q = 'away'
      this.t = f.t
      this.acc = f.acc
      return this.snap()
    }
    const k = Math.min(Math.max(loc.km, 0), this.run.path.length)
    if (!this.locked) {
      this.km = k
      this.locked = true
      this.lastKm = k
      this.lastT = f.t
    } else if (k < this.km - 0.3) {
      // behind us: GPS noise, or the train really is further back (wrong guess at the start). Accept after 4 in a row.
      if (++this.behind >= 4) { this.km = k; this.behind = 0; this.lastKm = k; this.lastT = f.t }
    } else {
      this.behind = 0
      const alpha = f.acc <= 50 ? 0.8 : f.acc <= LOW_ACC_M ? 0.5 : 0.25
      this.km = Math.max(this.km, this.km + alpha * (k - this.km))
    }
    // speed: the fix's own speed when present, else from movement
    const dtH = (f.t - this.lastT) / 3_600_000
    if (f.speed != null && Number.isFinite(f.speed) && f.speed >= 0) this.kmh = 0.6 * this.kmh + 0.4 * f.speed * 3.6
    else if (dtH > 1 / 3600) this.kmh = 0.6 * this.kmh + 0.4 * Math.max(0, (this.km - this.lastKm) / dtH)
    if (dtH > 1 / 3600) { this.lastKm = this.km; this.lastT = f.t }
    this.kmh = Math.min(this.kmh, 160)

    this.acc = f.acc
    this.t = f.t
    this.q = f.acc <= LOW_ACC_M ? 'ok' : 'low'
    this.updateDelay(f.t)
    return this.snap()
  }

  private updateDelay(t: number) {
    const stops = this.run.stops
    const now = serviceMin(this.run, t)
    // not left yet: no delay to report
    if (this.km < 0.3 && now <= stops[0].dep) { this.delay = 0; return }
    const raw = now - expectedTimeAtKm(stops, this.km)
    if (this.delay == null) { this.delay = raw; return }
    // smooth, and move at most 1.5 min per fix so the badge never jumps around
    const target = this.delay + 0.3 * (raw - this.delay)
    this.delay += Math.max(-1.5, Math.min(1.5, target - this.delay))
  }

  snap(): Snap {
    return { v: 1, run: this.run.id, km: this.km, kmh: this.kmh, acc: this.acc, delay: this.delay, q: this.q, t: this.t }
  }
}
