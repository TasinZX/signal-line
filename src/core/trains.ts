// Train choices for the picker, and which scheduled run of a choice is the one running now.
import { network, type Run } from '../lib/network'
import { kmAtTime } from '../lib/timetable'
import { dhaka } from './sun'

export type Choice = {
  id: string
  kind: Run['kind']
  number?: number
  nameEn: string
  nameBn: string
  fromId: string
  toId: string
  runs: Run[]
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Intercity trains one by one; Metro and commuter services grouped by direction (the right departure is picked automatically). */
export const CHOICES: Choice[] = (() => {
  const out: Choice[] = []
  const groups = new Map<string, Choice>()
  for (const r of network.runs) {
    if (r.kind === 'rail') {
      out.push({ id: r.id, kind: r.kind, number: r.trainNo, nameEn: r.nameEn, nameBn: r.nameBn, fromId: r.fromId, toId: r.toId, runs: [r] })
      continue
    }
    const key = r.kind === 'metro' ? `M6-${r.fromId}` : `S-${r.nameEn}-${r.fromId}`
    let g = groups.get(key)
    if (!g) {
      g = { id: key, kind: r.kind, nameEn: r.nameEn, nameBn: r.nameBn, fromId: r.fromId, toId: r.toId, runs: [] }
      groups.set(key, g)
    }
    g.runs.push(r)
  }
  out.sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
  return [...out, ...groups.values()]
})()

export const choiceById = new Map(CHOICES.map((c) => [c.id, c]))
export const choiceOfRun = new Map<string, Choice>()
for (const c of CHOICES) for (const r of c.runs) choiceOfRun.set(r.id, c)

/**
 * Minutes on the run's own timetable clock for "now" (Bangladesh time).
 * Overnight trains: after midnight the clock keeps counting past 1440.
 */
export function serviceMin(run: Run, ms = Date.now()): number {
  const now = dhaka(ms).min
  const dep = run.stops[0].dep, arr = run.stops[run.stops.length - 1].arr
  if (arr > 1440 && now + 1440 <= arr + 180 && now < dep - 180) return now + 1440
  return now
}

export function runsToday(run: Run, ms = Date.now()) {
  if (!run.offDay) return true
  const d = dhaka(ms)
  // a run that left yesterday evening belongs to yesterday's service day
  const svc = serviceMin(run, ms)
  const day = svc >= 1440 ? (d.weekday + 6) % 7 : d.weekday
  return DAYS[day] !== run.offDay
}

/** The run of a choice that fits now best (running now, else the next to leave, else the first). */
export function runFor(choice: Choice, ms = Date.now()): Run {
  if (choice.runs.length === 1) return choice.runs[0]
  let best = choice.runs[0], bestScore = Infinity
  for (const r of choice.runs) {
    const t = serviceMin(r, ms)
    const dep = r.stops[0].dep, arr = r.stops[r.stops.length - 1].arr
    // running now → 0; waiting to leave → minutes until departure; already arrived → large
    const score = t >= dep && t <= arr ? 0 : t < dep ? dep - t : 10_000 + (t - arr)
    if (score < bestScore) { bestScore = score; best = r }
  }
  return best
}

export type Status = 'running' | 'soon' | 'later' | 'done' | 'off'

export function statusOf(run: Run, ms = Date.now()): Status {
  if (!runsToday(run, ms)) return 'off'
  const t = serviceMin(run, ms)
  const dep = run.stops[0].dep, arr = run.stops[run.stops.length - 1].arr
  if (t >= dep - 1 && t <= arr + 30) return 'running'
  if (t < dep && dep - t <= 90) return 'soon'
  if (t < dep) return 'later'
  return 'done'
}

/** Picker order: running now first, then leaving soon, then by number. Optionally boosted by a GPS fix near the route. */
export function ranked(ms = Date.now(), near?: { x: number; z: number }) {
  const order: Record<Status, number> = { running: 0, soon: 1, later: 2, done: 3, off: 4 }
  return CHOICES.map((c) => {
    const run = runFor(c, ms)
    const st = statusOf(run, ms)
    let nearKm = Infinity
    let fit = Infinity
    if (near && (st === 'running' || st === 'soon')) {
      const loc = run.path.locate(near)
      nearKm = loc.dist
      // how well "here, now" matches this train's timetable (km off its scheduled position)
      const sched = kmAtTime(run.stops, serviceMin(run, ms))
      fit = st === 'soon' ? loc.km : Math.abs((sched ?? 0) - loc.km)
    }
    return { choice: c, run, status: st, nearKm, fit }
  }).sort((a, b) => {
    const an = a.nearKm < 3 ? -1 : 0, bn = b.nearKm < 3 ? -1 : 0
    if (an !== bn) return an - bn
    if (an && bn && a.fit !== b.fit) return a.fit - b.fit
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status]
    if (a.choice.kind !== b.choice.kind) return a.choice.kind === 'rail' ? -1 : 1
    return (a.choice.number ?? 9999) - (b.choice.number ?? 9999)
  })
}

export const stationName = (id: string, bn: boolean) => {
  const s = network.stations.get(id)
  return s ? (bn ? s.nameBn : s.nameEn) : id
}
