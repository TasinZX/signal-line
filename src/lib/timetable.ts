// Timetable math. Times are minutes since 00:00 of the service day (may exceed 1440 for overnight runs).

export type Stop = { stationId: string; km: number; arr: number; dep: number }

export function parseHHMM(s: string): number {
  const [h, m] = s.split(':').map(Number)
  return h * 60 + m
}

export function fmtHHMM(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/**
 * Build a schedule along a path.
 * points: ordered stations with km along the path and whether the train dwells there.
 */
export function buildSchedule(
  points: { stationId: string; km: number; dwellMin: number }[],
  depMin: number,
  avgKmh: number,
): Stop[] {
  const stops: Stop[] = []
  let t = depMin
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (i > 0) t += ((p.km - points[i - 1].km) / avgKmh) * 60
    const arr = t
    const dwell = i === 0 || i === points.length - 1 ? 0 : p.dwellMin
    t += dwell
    stops.push({ stationId: p.stationId, km: p.km, arr: i === 0 ? depMin : arr, dep: i === points.length - 1 ? arr : t })
  }
  return stops
}

/** Scheduled time (minutes) the train should be at path-km `km`. */
export function expectedTimeAtKm(stops: Stop[], km: number): number {
  if (km <= stops[0].km) return stops[0].dep
  const last = stops[stops.length - 1]
  if (km >= last.km) return last.arr
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1]
    if (km >= a.km && km <= b.km) {
      if (b.km - a.km < 1e-6) return a.dep
      const f = (km - a.km) / (b.km - a.km)
      return a.dep + (b.arr - a.dep) * f
    }
  }
  return last.arr
}

/** Scheduled path-km at time t (minutes). Returns null outside the run. */
export function kmAtTime(stops: Stop[], t: number): number | null {
  if (t < stops[0].dep || t > stops[stops.length - 1].arr) return null
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]
    if (t >= s.arr && t <= s.dep) return s.km
    const n = stops[i + 1]
    if (n && t > s.dep && t < n.arr) return s.km + ((t - s.dep) / (n.arr - s.dep)) * (n.km - s.km)
  }
  return stops[stops.length - 1].km
}

/** Next stop at or after path-km. */
export function nextStop(stops: Stop[], km: number): Stop | null {
  for (const s of stops) if (s.km > km + 0.05) return s
  return null
}

/**
 * Overwrite a generated schedule with exact published times where given (from scripts/import-timetable.mjs).
 * Stops without a published time are interpolated by km between the nearest published ones.
 */
export function applyExactTimes(stops: Stop[], exact: { stationId: string; arr: string; dep: string }[]): Stop[] {
  const out = stops.map((s) => ({ ...s }))
  const anchors: number[] = []
  let dayOffset = 0, prev = -1
  for (const e of exact) {
    const i = out.findIndex((s) => s.stationId === e.stationId)
    if (i < 0) continue
    let arr = parseHHMM(e.arr) + dayOffset, dep = parseHHMM(e.dep) + dayOffset
    if (arr < prev) { dayOffset += 1440; arr += 1440; dep += 1440 }
    if (dep < arr) dep += 1440
    out[i].arr = arr
    out[i].dep = dep
    prev = dep
    anchors.push(i)
  }
  for (let k = 0; k < anchors.length - 1; k++) {
    const a = out[anchors[k]], b = out[anchors[k + 1]]
    for (let i = anchors[k] + 1; i < anchors[k + 1]; i++) {
      const f = (out[i].km - a.km) / Math.max(b.km - a.km, 1e-6)
      out[i].arr = out[i].dep = a.dep + (b.arr - a.dep) * f
    }
  }
  return out
}
