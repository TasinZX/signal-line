// Builds the in-memory network (lines, stations, train runs) from the swappable JSON files.
import stationsData from '../data/stations.json'
import linesData from '../data/lines.json'
import trainsData from '../data/trains.json'
import metroData from '../data/metro.json'
import { Path, project, smoothPolyline, rng, hashString, haversineKm, type XZ } from './geo'
import { buildSchedule, parseHHMM, applyExactTimes, type Stop } from './timetable'

export type Station = {
  id: string; nameEn: string; nameBn: string; lat: number; lon: number
  kind: 'station' | 'halt' | 'metro'; x: number; z: number; lineIds: string[]
}
export type LineStatus = 'open' | 'under_construction' | 'planned'
export type Line = {
  id: string; nameEn: string; nameBn: string; gauge: 'BG' | 'MG' | 'DG' | 'SG'
  zone: string; status: LineStatus; kind: 'rail' | 'metro'
  stationIds: string[]; path: Path; stationKm: Record<string, number>
}
export type RunKind = 'rail' | 'metro' | 'suburban'
export type Run = {
  id: string; kind: RunKind; trainNo?: number; nameEn: string; nameBn: string
  fromId: string; toId: string; path: Path; stops: Stop[]; delayMin: number
  stationIds: string[]; lineIds: string[]; offDay?: string
}

const stations = new Map<string, Station>()
for (const s of stationsData.stations as any[]) {
  const p = project(s.lon, s.lat)
  stations.set(s.id, { ...s, x: p.x, z: p.z, lineIds: [] })
}

const lines: Line[] = (linesData.lines as any[]).map((l) => {
  const raw: XZ[] = l.stations.map((id: string) => {
    const s = stations.get(id)
    if (!s) throw new Error(`lines.json: unknown station ${id} on ${l.id}`)
    s.lineIds.push(l.id)
    return { x: s.x, z: s.z }
  })
  const path = new Path(smoothPolyline(raw, l.kind === 'metro' ? 6 : 10))
  const stationKm: Record<string, number> = {}
  for (const id of l.stations) stationKm[id] = path.locate(stations.get(id)!).km
  return { id: l.id, nameEn: l.nameEn, nameBn: l.nameBn, gauge: l.gauge, zone: l.zone, status: l.status, kind: l.kind, stationIds: l.stations, path, stationKm }
})
const lineById = new Map(lines.map((l) => [l.id, l]))

// ---------- graph + routing (open rail lines only) ----------
type Edge = { to: string; w: number; lineId: string }
const graph = new Map<string, Edge[]>()
for (const l of lines) {
  if (l.kind !== 'rail' || l.status !== 'open') continue
  for (let i = 0; i < l.stationIds.length - 1; i++) {
    const a = l.stationIds[i], b = l.stationIds[i + 1]
    const w = Math.abs(l.stationKm[b] - l.stationKm[a])
    if (!graph.has(a)) graph.set(a, [])
    if (!graph.has(b)) graph.set(b, [])
    graph.get(a)!.push({ to: b, w, lineId: l.id })
    graph.get(b)!.push({ to: a, w, lineId: l.id })
  }
}

function dijkstra(from: string, to: string): { ids: string[]; lineIds: string[] } {
  const dist = new Map<string, number>([[from, 0]])
  const prev = new Map<string, { id: string; lineId: string }>()
  const done = new Set<string>()
  while (true) {
    let u: string | null = null, best = Infinity
    for (const [k, d] of dist) if (!done.has(k) && d < best) { best = d; u = k }
    if (u === null) throw new Error(`no route ${from} → ${to}`)
    if (u === to) break
    done.add(u)
    for (const e of graph.get(u) ?? []) {
      const nd = best + e.w
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { id: u, lineId: e.lineId }) }
    }
  }
  const ids = [to], lineIds: string[] = []
  let c = to
  while (c !== from) { const p = prev.get(c)!; ids.unshift(p.id); lineIds.unshift(p.lineId); c = p.id }
  return { ids, lineIds }
}

export function route(from: string, to: string, via: string[] = []) {
  const wps = [from, ...via, to]
  const ids: string[] = [], lineIds: string[] = []
  for (let i = 0; i < wps.length - 1; i++) {
    const seg = dijkstra(wps[i], wps[i + 1])
    ids.push(...(i === 0 ? seg.ids : seg.ids.slice(1)))
    lineIds.push(...seg.lineIds)
  }
  return { ids, lineIds }
}

/** Concatenate line geometry between consecutive stations into one continuous Path. */
function buildRunPath(ids: string[], edgeLines: string[]): { path: Path; kms: number[] } {
  const pts: XZ[] = []
  const kms: number[] = [0]
  for (let i = 0; i < ids.length - 1; i++) {
    const l = lineById.get(edgeLines[i])!
    const ka = l.stationKm[ids[i]], kb = l.stationKm[ids[i + 1]]
    const seg: XZ[] = []
    const n = Math.max(2, Math.ceil(Math.abs(kb - ka) / 0.5))
    for (let s = 0; s <= n; s++) {
      const p = l.path.at(ka + ((kb - ka) * s) / n)
      seg.push({ x: p.x, z: p.z })
    }
    pts.push(...(i === 0 ? seg : seg.slice(1)))
    kms.push(kms[kms.length - 1] + Math.abs(kb - ka))
  }
  return { path: new Path(pts), kms }
}

// ---------- runs ----------
const runs: Run[] = []

for (const t of trainsData.trains as any[]) {
  const r = route(t.from, t.to, t.via ?? [])
  const { path, kms } = buildRunPath(r.ids, r.lineIds)
  const pts = r.ids.map((id, i) => ({ stationId: id, km: kms[i], dwellMin: stations.get(id)!.kind === 'station' ? 3 : 0 }))
  // imported timetables carry runMin (+ exact stop times); the mock data carries avgKmh
  const avgKmh = t.avgKmh ?? path.length / Math.max((t.runMin ?? 300) / 60, 0.1)
  let stops = buildSchedule(pts, parseHHMM(t.dep), avgKmh)
  if (t.stops) stops = applyExactTimes(stops, t.stops)
  runs.push({
    id: `T${t.trainNo}`, kind: 'rail', trainNo: t.trainNo, nameEn: t.nameEn, nameBn: t.nameBn,
    fromId: t.from, toId: t.to, path, stops,
    delayMin: t.mockDelayMin ?? 0, stationIds: r.ids, lineIds: [...new Set(r.lineIds)], offDay: t.offDay,
  })
}

for (const s of trainsData.suburban as any[]) {
  for (const dir of [0, 1]) {
    const from = dir ? s.to : s.from, to = dir ? s.from : s.to
    const r = route(from, to)
    const { path, kms } = buildRunPath(r.ids, r.lineIds)
    const pts = r.ids.map((id, i) => ({ stationId: id, km: kms[i], dwellMin: 1 }))
    const R = rng(hashString(s.id + dir))
    for (let dep = parseHHMM(s.first) + dir * 20; dep <= parseHHMM(s.last); dep += s.everyMin) {
      runs.push({
        id: `S-${s.id}-${dir}-${dep}`, kind: 'suburban', nameEn: s.nameEn, nameBn: s.nameBn, fromId: from, toId: to,
        path, stops: buildSchedule(pts, dep, s.avgKmh), delayMin: Math.round(R() * 8),
        stationIds: r.ids, lineIds: [...new Set(r.lineIds)],
      })
    }
  }
}

// Metro Line 6 — headway model
const metroLine = lineById.get(metroData.lineId)!
const metroPaths = [metroLine.path, new Path([...metroLine.path.pts].reverse())]
function metroStops(dir: number, dep: number): Stop[] {
  const ids = dir ? [...metroLine.stationIds].reverse() : metroLine.stationIds
  const run = dir ? [...metroData.runSecBetweenStations].reverse() : metroData.runSecBetweenStations
  const stops: Stop[] = []
  let t = dep
  for (let i = 0; i < ids.length; i++) {
    const kmF = metroLine.stationKm[ids[i]]
    const km = dir ? metroLine.path.length - kmF : kmF
    if (i > 0) t += run[i - 1] / 60
    const arr = t
    if (i > 0 && i < ids.length - 1) t += metroData.dwellSec / 60
    stops.push({ stationId: ids[i], km, arr: i === 0 ? dep : arr, dep: t })
  }
  return stops
}
function headwayAt(min: number) {
  for (const [a, b] of metroData.peakWindows) if (min >= parseHHMM(a) && min < parseHHMM(b)) return metroData.headwayPeakMin
  return metroData.headwayOffPeakMin
}
for (const dir of [0, 1]) {
  for (let dep = parseHHMM(metroData.firstTrain); dep <= parseHHMM(metroData.lastTrain); dep += headwayAt(dep)) {
    runs.push({
      id: `M6-${dir}-${Math.round(dep)}`, kind: 'metro', nameEn: 'Metro Line 6', nameBn: 'মেট্রো লাইন ৬',
      fromId: dir ? metroLine.stationIds.at(-1)! : metroLine.stationIds[0], toId: dir ? metroLine.stationIds[0] : metroLine.stationIds.at(-1)!,
      path: metroPaths[dir], stops: metroStops(dir, dep), delayMin: (hashString(`m${dir}${dep}`) % 3),
      stationIds: dir ? [...metroLine.stationIds].reverse() : metroLine.stationIds, lineIds: [metroLine.id],
    })
  }
}

export const network = {
  stations, lines, lineById, runs,
  runById: new Map(runs.map((r) => [r.id, r])),
  totalRouteKm: Math.round(lines.filter((l) => l.kind === 'rail' && l.status === 'open').reduce((s, l) => s + l.path.length, 0)),
}

export { haversineKm }
