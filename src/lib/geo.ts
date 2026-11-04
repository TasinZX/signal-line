// Pure geometry helpers. 1 world unit = 1 km. x = east, z = south (three.js: -z is north).

export const ORIGIN = { lat: 23.7, lon: 90.3 }
const KM_PER_DEG_LAT = 110.574
const KM_PER_DEG_LON = 111.32 * Math.cos((ORIGIN.lat * Math.PI) / 180)

export type XZ = { x: number; z: number }

export function project(lon: number, lat: number): XZ {
  return { x: (lon - ORIGIN.lon) * KM_PER_DEG_LON, z: -(lat - ORIGIN.lat) * KM_PER_DEG_LAT }
}

export function unproject(x: number, z: number): { lon: number; lat: number } {
  return { lon: x / KM_PER_DEG_LON + ORIGIN.lon, lat: -z / KM_PER_DEG_LAT + ORIGIN.lat }
}

export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371
  const dLat = ((bLat - aLat) * Math.PI) / 180
  const dLon = ((bLon - aLon) * Math.PI) / 180
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Centripetal Catmull-Rom resample of a polyline (projected coords). */
export function smoothPolyline(pts: XZ[], samplesPerSeg = 8): XZ[] {
  if (pts.length < 3) {
    // still densify straight segments so towers/lines sample nicely
    const out: XZ[] = []
    for (let i = 0; i < pts.length - 1; i++) {
      for (let s = 0; s < samplesPerSeg; s++) {
        const t = s / samplesPerSeg
        out.push({ x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, z: pts[i].z + (pts[i + 1].z - pts[i].z) * t })
      }
    }
    out.push(pts[pts.length - 1])
    return out
  }
  const out: XZ[] = []
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2]
    const d = (a: XZ, b: XZ) => Math.max(1e-4, Math.hypot(b.x - a.x, b.z - a.z) ** 0.5)
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3)
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = t1 + ((t2 - t1) * s) / samplesPerSeg
      const lerp = (a: XZ, b: XZ, ta: number, tb: number) => {
        const w = tb - ta < 1e-9 ? 0 : (t - ta) / (tb - ta)
        return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w }
      }
      const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3)
      const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3)
      out.push(lerp(B1, B2, t1, t2))
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/** A polyline with cumulative distance, for km-along queries. */
export class Path {
  readonly pts: XZ[]
  readonly cum: number[]
  readonly length: number
  constructor(pts: XZ[]) {
    this.pts = pts
    this.cum = [0]
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))
    }
    this.length = this.cum[this.cum.length - 1]
  }

  /** Point and heading (radians, atan2 of dx,dz) at distance km along path. */
  at(km: number): { x: number; z: number; heading: number } {
    const k = Math.min(Math.max(km, 0), this.length)
    let lo = 0, hi = this.cum.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.cum[mid] <= k) lo = mid
      else hi = mid
    }
    const a = this.pts[lo], b = this.pts[hi]
    const seg = this.cum[hi] - this.cum[lo] || 1
    const t = (k - this.cum[lo]) / seg
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(b.x - a.x, b.z - a.z) }
  }

  /** Project a point onto the path: km along and perpendicular distance. */
  locate(p: XZ): { km: number; dist: number } {
    let best = { km: 0, dist: Infinity }
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1]
      const dx = b.x - a.x, dz = b.z - a.z
      const L2 = dx * dx + dz * dz || 1e-9
      let t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2
      t = Math.max(0, Math.min(1, t))
      const qx = a.x + dx * t, qz = a.z + dz * t
      const d = Math.hypot(p.x - qx, p.z - qz)
      if (d < best.dist) best = { km: this.cum[i] + Math.sqrt(L2) * t, dist: d }
    }
    return best
  }
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
