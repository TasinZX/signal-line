// Plain-words view of a train's position: place, next station, ETA, delay, progress.
// Shared by the phone ("I'm on this train") and the PC ("Watch a train").
import { network, type Run } from '../lib/network'
import type { Stop } from '../lib/timetable'
import type { Snap } from './tracker'
import { serviceMin } from './trains'

export const STALE_MS = 60_000

export type Place = { en: string; bn: string }

export type View = {
  /** what the big headline says */
  kind: 'waiting-fix' | 'before' | 'moving' | 'at' | 'arrived' | 'away'
  place: Place | null
  next: { id: string; en: string; bn: string; km: number; arr: number } | null
  /** minutes until the next station, null when unknown/unreliable */
  etaMin: number | null
  /** expected arrival clock time at the next station (minutes, timetable clock) */
  etaClock: number | null
  delayMin: number | null
  progress: number
  km: number
  /** the numbers are rough (low accuracy or old data): show them dimmed or not at all */
  rough: boolean
  stale: boolean
  ageSec: number
}

function stationOf(s: Stop) { return network.stations.get(s.stationId)! }

/** All stations along the run (including ones it passes without stopping), with km on the run's path. */
const passingCache = new Map<string, { id: string; km: number }[]>()
export function passing(run: Run) {
  let p = passingCache.get(run.id)
  if (!p) {
    p = run.stationIds.map((id) => ({ id, km: run.path.locate(network.stations.get(id)!).km })).sort((a, b) => a.km - b.km)
    passingCache.set(run.id, p)
  }
  return p
}

export function describePlace(run: Run, km: number, standing: boolean): Place {
  const ps = passing(run)
  let nearest = ps[0]
  for (const p of ps) if (Math.abs(p.km - km) < Math.abs(nearest.km - km)) nearest = p
  const s = network.stations.get(nearest.id)!
  const d = Math.abs(nearest.km - km)
  if (d <= 0.5 && standing) return { en: `At ${s.nameEn}`, bn: `${s.nameBn} স্টেশনে` }
  if (d <= 2) return { en: `Near ${s.nameEn}`, bn: `${s.nameBn} এর কাছে` }
  const before = [...ps].reverse().find((p) => p.km <= km) ?? ps[0]
  const after = ps.find((p) => p.km > km) ?? ps[ps.length - 1]
  const a = network.stations.get(before.id)!, b = network.stations.get(after.id)!
  return { en: `Between ${a.nameEn} and ${b.nameEn}`, bn: `${a.nameBn} ও ${b.nameBn}-এর মাঝে` }
}

/**
 * @param snap latest state (phone: from its tracker; PC: as received)
 * @param ageMs how old the snap's fix is now
 * @param estKm optional dead-reckoned km (PC between updates)
 */
export function view(run: Run, snap: Snap | null, now = Date.now(), ageMs?: number, estKm?: number): View {
  const stops = run.stops
  const total = run.path.length
  const age = ageMs ?? (snap ? now - snap.t : Infinity)
  const stale = !!snap && snap.q !== 'waiting' && age > STALE_MS
  const svc = serviceMin(run, now)
  const base: View = {
    kind: 'waiting-fix', place: null, next: null, etaMin: null, etaClock: null, delayMin: null,
    progress: 0, km: 0, rough: true, stale, ageSec: Number.isFinite(age) ? Math.round(age / 1000) : 0,
  }
  if (!snap || snap.q === 'waiting') return base
  if (snap.q === 'away') return { ...base, kind: 'away', km: snap.km, progress: snap.km / total }

  const km = Math.min(estKm ?? snap.km, total)
  const standing = snap.kmh < 4
  const rough = snap.q === 'low' || stale
  const nextStop = stops.find((s) => s.km > km + 0.3) ?? null
  // a delay of many hours means the timetable doesn't fit this trip (wrong day or train): don't show it
  const delay = snap.delay != null && Math.abs(snap.delay) <= 300 ? snap.delay : null
  const progress = Math.min(1, Math.max(0, km / total))

  if (km >= total - 0.4) {
    const s = stationOf(stops[stops.length - 1])
    return { ...base, kind: 'arrived', place: { en: `Arrived at ${s.nameEn}`, bn: `${s.nameBn} পৌঁছেছে` }, progress: 1, km, delayMin: delay, rough, stale }
  }
  if (km < 0.4 && svc < stops[0].dep && standing) {
    const s = stationOf(stops[0])
    const n = nextStop ? stationOf(nextStop) : null
    return {
      ...base, kind: 'before', place: { en: `At ${s.nameEn}`, bn: `${s.nameBn} স্টেশনে` },
      next: n && nextStop ? { id: n.id, en: n.nameEn, bn: n.nameBn, km: nextStop.km, arr: nextStop.arr } : null,
      etaMin: Math.max(0, Math.round(stops[0].dep - svc)), etaClock: stops[0].dep, delayMin: 0, progress: 0, km, rough, stale,
    }
  }
  const place = describePlace(run, km, standing)
  let next: View['next'] = null, etaMin: number | null = null, etaClock: number | null = null
  if (nextStop) {
    const n = stationOf(nextStop)
    next = { id: n.id, en: n.nameEn, bn: n.nameBn, km: nextStop.km, arr: nextStop.arr }
    if (delay != null) {
      etaClock = nextStop.arr + Math.max(delay, 0)
      etaMin = Math.max(0, Math.round(etaClock - svc))
    }
  }
  const atStop = stops.some((s) => Math.abs(s.km - km) <= 0.5) && standing
  return {
    ...base, kind: atStop ? 'at' : 'moving', place, next, etaMin: rough ? null : etaMin, etaClock: rough ? null : etaClock,
    delayMin: delay, progress, km, rough, stale,
  }
}

/** Where a PC should draw the train between updates: last km + speed × time, never past the next stop, at most +5 km. */
export function deadReckon(run: Run, snap: Snap, ageMs: number): number {
  if (snap.q !== 'ok' && snap.q !== 'low') return snap.km
  if (snap.kmh < 5 || ageMs <= 0) return snap.km
  const next = run.stops.find((s) => s.km > snap.km + 0.3)
  const est = snap.km + Math.min((snap.kmh * Math.min(ageMs, 10 * 60_000)) / 3_600_000, 5)
  return Math.max(snap.km, next ? Math.min(est, next.km - 0.2) : Math.min(est, run.path.length))
}
