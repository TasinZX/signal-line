// Procedural "designer map" world for the live demo. Units: metres, y up.
// Everything heavy (curve tables, swept track geometry, scatter, ground textures) is built once,
// cached at module level, and can be prepared during idle time before the demo opens.
import * as THREE from 'three'
import { rng } from '../lib/geo'

// ---------------------------------------------------------------- loop track
const CTRL: [number, number][] = [
  [0, -650], [420, -560], [700, -250], [760, 150], [560, 520], [180, 640],
  [-220, 560], [-560, 330], [-720, -40], [-600, -380], [-320, -600],
]
export const N = 4096
export type Loop = { L: number; px: Float32Array; pz: Float32Array; tx: Float32Array; tz: Float32Array }

let loop: Loop | null = null
export function getLoop(): Loop {
  if (loop) return loop
  const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal')
  const pts = curve.getSpacedPoints(N)
  const px = new Float32Array(N), pz = new Float32Array(N), tx = new Float32Array(N), tz = new Float32Array(N)
  let L = 0
  for (let i = 0; i < N; i++) {
    px[i] = pts[i].x
    pz[i] = pts[i].z
    L += pts[i].distanceTo(pts[i + 1])
  }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N
    const dx = px[b] - px[a], dz = pz[b] - pz[a], len = Math.hypot(dx, dz) || 1
    tx[i] = dx / len
    tz[i] = dz / len
  }
  loop = { L, px, pz, tx, tz }
  return loop
}

const wrap = (s: number, L: number) => ((s % L) + L) % L
/** Position + tangent at distance s (wraps). Writes into `out` to avoid allocation. */
export function at(s: number, out: { x: number; z: number; tx: number; tz: number }) {
  const lp = getLoop()
  const f = (wrap(s, lp.L) / lp.L) * N
  const i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f)
  out.x = lp.px[i] + (lp.px[j] - lp.px[i]) * u
  out.z = lp.pz[i] + (lp.pz[j] - lp.pz[i]) * u
  const tx = lp.tx[i] + (lp.tx[j] - lp.tx[i]) * u, tz = lp.tz[i] + (lp.tz[j] - lp.tz[i]) * u
  const l = Math.hypot(tx, tz) || 1
  out.tx = tx / l
  out.tz = tz / l
  return out
}
/** Forward distance from a to b along the loop (0..L). */
export function ahead(a: number, b: number) { const L = getLoop().L; return wrap(b - a, L) }

export const GAUGE = 1.0 // metre gauge, as on the Dhaka–Sylhet line
export const RAIL_TOP = 0.72

/** Sweep a 2D profile (x across, y up) around the loop. Adds `aS` (distance) and uv (u across, v along). */
function sweep(profile: [number, number][], step: number, closedProfile = false): THREE.BufferGeometry {
  const lp = getLoop()
  const count = Math.ceil(lp.L / step)
  const P = profile.length
  const pos = new Float32Array((count + 1) * P * 3)
  const aS = new Float32Array((count + 1) * P)
  const uv = new Float32Array((count + 1) * P * 2)
  const o = { x: 0, z: 0, tx: 0, tz: 0 }
  const span = profile[P - 1][0] - profile[0][0] || 1
  for (let k = 0; k <= count; k++) {
    const s = Math.min(k * step, lp.L)
    at(s, o)
    const nx = -o.tz, nz = o.tx // left normal
    for (let p = 0; p < P; p++) {
      const [ox, oy] = profile[p]
      const i = k * P + p
      pos[i * 3] = o.x + nx * ox
      pos[i * 3 + 1] = oy
      pos[i * 3 + 2] = o.z + nz * ox
      aS[i] = s
      uv[i * 2] = (ox - profile[0][0]) / span
      uv[i * 2 + 1] = s / 10
    }
  }
  const idx: number[] = []
  const segs = closedProfile ? P : P - 1
  for (let k = 0; k < count; k++) {
    for (let p = 0; p < segs; p++) {
      const a = k * P + p, b = k * P + ((p + 1) % P), c = (k + 1) * P + p, d = (k + 1) * P + ((p + 1) % P)
      idx.push(a, c, b, b, c, d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 1))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function railProfile(cx: number): [number, number][] {
  const w = 0.07, base = 0.56
  return [[cx - w / 2, base], [cx - w / 2, RAIL_TOP], [cx + w / 2, RAIL_TOP], [cx + w / 2, base]]
}

// ---------------------------------------------------------------- map features
export const RIVER: [number, number][] = [[260, -1600], [330, -1150], [210, -820], [330, -560], [240, -330], [90, -150]]
export const LAKE = { x: 60, z: -90, rx: 150, rz: 95 }
export const ROADS: [number, number][][] = [
  [[-1600, 260], [-900, 170], [-300, 110], [300, 40], [900, -70], [1600, -190]],
  [[-180, 120], [-140, 260], [-60, 420], [40, 1600]],
  [[980, -300], [1150, -700], [1250, -1600]],
  [[-950, 520], [-1250, 900], [-1600, 1200]],
]
export const VILLAGES = [
  { x: -150, z: 230, r: 120, n: 46 },
  { x: 990, z: -320, r: 140, n: 40 },
  { x: -960, z: 540, r: 130, n: 40 },
  { x: 380, z: 260, r: 90, n: 24 },
]

function distToPolyline(x: number, z: number, pl: [number, number][]) {
  let best = Infinity
  for (let i = 0; i < pl.length - 1; i++) {
    const [ax, az] = pl[i], [bx, bz] = pl[i + 1]
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}

function segIntersect(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]]
  const den = r[0] * s[1] - r[1] * s[0]
  if (Math.abs(den) < 1e-9) return null
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}

/** Loop distances where a polyline crosses the track. */
function crossingsWith(pl: [number, number][]) {
  const lp = getLoop()
  const out: { s: number; dir: [number, number] }[] = []
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N
    for (let k = 0; k < pl.length - 1; k++) {
      const t = segIntersect([lp.px[i], lp.pz[i]], [lp.px[j], lp.pz[j]], pl[k], pl[k + 1])
      if (t !== null) {
        const dx = pl[k + 1][0] - pl[k][0], dz = pl[k + 1][1] - pl[k][1], l = Math.hypot(dx, dz)
        out.push({ s: ((i + t) / N) * lp.L, dir: [dx / l, dz / l] })
      }
    }
  }
  return out
}

// ---------------------------------------------------------------- the cached world
export type World = ReturnType<typeof buildWorld>
let world: World | null = null

function buildWorld() {
  const lp = getLoop()
  const R = rng(709)
  const o = { x: 0, z: 0, tx: 0, tz: 0 }

  // track geometry
  const ballast = sweep([[-2.1, 0.02], [-1.25, 0.46], [1.25, 0.46], [2.1, 0.02]], 2)
  const railL = sweep(railProfile(GAUGE / 2), 2, true)
  const railR = sweep(railProfile(-GAUGE / 2), 2, true)
  // route ribbon: wider than the track so it reads from the navigation camera, rails show through it
  const glow = sweep([[-3.4, 0.82], [3.4, 0.82]], 1.5)
  const embank = sweep([[-6, 0.005], [-2.1, 0.02], [2.1, 0.02], [6, 0.005]], 4)

  // sleepers
  const SLEEPER = 0.7
  const sleeperCount = Math.floor(lp.L / SLEEPER)
  const sleepers = new Float32Array(sleeperCount * 16)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pV = new THREE.Vector3(), sV = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < sleeperCount; i++) {
    at(i * SLEEPER, o)
    q.setFromAxisAngle(up, Math.atan2(o.tx, o.tz))
    pV.set(o.x, 0.5, o.z)
    m.compose(pV, q, sV).toArray(sleepers, i * 16)
  }

  // coarse track samples for distance tests
  const coarse: [number, number][] = []
  for (let s = 0; s < lp.L; s += 6) { at(s, o); coarse.push([o.x, o.z]) }
  const distTrack = (x: number, z: number) => { let b = Infinity; for (const [cx, cz] of coarse) { const d = (x - cx) ** 2 + (z - cz) ** 2; if (d < b) b = d } return Math.sqrt(b) }
  const inLake = (x: number, z: number) => ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2 < 1.25
  const nearWater = (x: number, z: number, pad: number) => distToPolyline(x, z, RIVER) < 22 + pad || inLake(x, z)
  const nearRoad = (x: number, z: number, pad: number) => ROADS.some((r) => distToPolyline(x, z, r) < 5 + pad)

  // houses
  const houses: { x: number; z: number; w: number; d: number; h: number; r: number }[] = []
  for (const v of VILLAGES) {
    let tries = 0
    while (houses.filter((h) => Math.hypot(h.x - v.x, h.z - v.z) < v.r + 1).length < v.n && tries++ < 900) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * v.r
      const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d
      if (distTrack(x, z) < 28 || nearRoad(x, z, 4) || nearWater(x, z, 8)) continue
      if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < 14)) continue
      houses.push({ x, z, w: 7 + R() * 6, d: 6 + R() * 5, h: 3 + R() * 3.5, r: R() * Math.PI })
    }
  }

  // trees: groves + scattered, avoiding track, roads, water, houses
  const trees: { x: number; z: number; s: number }[] = []
  const groves = Array.from({ length: 22 }, () => ({ x: (R() - 0.5) * 2800, z: (R() - 0.5) * 2800, r: 60 + R() * 160 }))
  let guard = 0
  while (trees.length < 1300 && guard++ < 20000) {
    let x: number, z: number
    if (R() < 0.72) { const g = groves[Math.floor(R() * groves.length)]; const a = R() * Math.PI * 2, d = Math.sqrt(R()) * g.r; x = g.x + Math.cos(a) * d; z = g.z + Math.sin(a) * d }
    else { x = (R() - 0.5) * 3000; z = (R() - 0.5) * 3000 }
    if (distTrack(x, z) < 15 || nearRoad(x, z, 3) || nearWater(x, z, 4)) continue
    if (houses.some((h) => Math.abs(h.x - x) < 9 && Math.abs(h.z - z) < 9)) continue
    trees.push({ x, z, s: 0.7 + R() * 0.9 })
  }

  // poles along the outer side
  const poles: { x: number; z: number; r: number }[] = []
  for (let s = 0; s < lp.L; s += 55) { at(s, o); poles.push({ x: o.x + o.tz * 7, z: o.z - o.tx * 7, r: Math.atan2(o.tx, o.tz) }) }

  // level crossings (main road crosses the loop twice), bridges over the river
  const crossings = crossingsWith(ROADS[0]).slice(0, 2)
  const bridges = crossingsWith(RIVER)
  const trackLights = [0.12, 0.37, 0.62, 0.87].map((f) => f * lp.L)

  return { ballast, railL, railR, glow, embank, sleepers, sleeperCount, houses, trees, poles, crossings, bridges, trackLights, distTrack }
}

export function getWorld(): World {
  if (!world) world = buildWorld()
  return world
}

// ---------------------------------------------------------------- ground textures (day / night)
export const GROUND_SIZE = 3200
type Pal = { land: string; fields: string[]; water: string; waterEdge: string; road: string; roadEdge: string; contour: string; village: string; corridor: string; grain: number }
const PAL: Record<'day' | 'night', Pal> = {
  day: { land: '#E4DFD3', fields: ['#D9DCC6', '#D3D9C0', '#E1D8C3', '#D8D2BE', '#CFD7C3'], water: '#A9BDC6', waterEdge: '#8FA6B1', road: '#F6F3EC', roadEdge: '#C9C2B4', contour: 'rgba(94,122,90,0.30)', village: '#DDD3C1', corridor: 'rgba(110,104,92,0.14)', grain: 9 },
  night: { land: '#181A17', fields: ['#1C211B', '#1F241D', '#1D1E19', '#20241C', '#1A1F1A'], water: '#24313A', waterEdge: '#30414B', road: '#33352F', roadEdge: '#24261F', contour: 'rgba(94,122,90,0.45)', village: '#22231E', corridor: 'rgba(0,0,0,0.25)', grain: 7 },
}

const texCache = new Map<string, THREE.CanvasTexture>()

export function getGroundTexture(mode: 'day' | 'night', size: number) {
  const key = mode + size
  const hit = texCache.get(key)
  if (hit) return hit
  const pal = PAL[mode]
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const S = size / GROUND_SIZE
  const X = (x: number) => (x + GROUND_SIZE / 2) * S
  const R = rng(17)

  g.fillStyle = pal.land
  g.fillRect(0, 0, size, size)

  // field patches
  for (let i = 0; i < 260; i++) {
    const x = (R() - 0.5) * GROUND_SIZE, z = (R() - 0.5) * GROUND_SIZE
    g.save()
    g.translate(X(x), X(z))
    g.rotate(R() * Math.PI)
    g.fillStyle = pal.fields[Math.floor(R() * pal.fields.length)]
    const w = (60 + R() * 200) * S, h = (40 + R() * 140) * S
    g.fillRect(-w / 2, -h / 2, w, h)
    if (R() < 0.5) { g.strokeStyle = pal.corridor; g.lineWidth = Math.max(1, 1.2 * S); g.strokeRect(-w / 2, -h / 2, w, h) }
    g.restore()
  }

  // topographic contours from a smooth noise field
  const GN = 160, cell = GROUND_SIZE / GN
  const H = new Float32Array((GN + 1) * (GN + 1))
  const n2 = (x: number, z: number) => Math.sin(x * 0.0021 + 1.3) * Math.cos(z * 0.0017 - 0.4) + 0.5 * Math.sin((x + z) * 0.0043) + 0.25 * Math.cos(x * 0.0071 - z * 0.0059)
  for (let j = 0; j <= GN; j++) for (let i = 0; i <= GN; i++) H[j * (GN + 1) + i] = n2(i * cell - GROUND_SIZE / 2, j * cell - GROUND_SIZE / 2)
  g.strokeStyle = pal.contour
  g.lineWidth = Math.max(1, 1.1 * S * 2)
  g.beginPath()
  for (let lvl = -1.6; lvl <= 1.6; lvl += 0.18) {
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const v = [H[j * (GN + 1) + i], H[j * (GN + 1) + i + 1], H[(j + 1) * (GN + 1) + i + 1], H[(j + 1) * (GN + 1) + i]]
      let code = 0
      for (let k = 0; k < 4; k++) if (v[k] > lvl) code |= 1 << k
      if (code === 0 || code === 15) continue
      const x0 = i * cell - GROUND_SIZE / 2, z0 = j * cell - GROUND_SIZE / 2
      const P = [[x0, z0], [x0 + cell, z0], [x0 + cell, z0 + cell], [x0, z0 + cell]]
      const E = (a: number, b: number) => { const t = (lvl - v[a]) / (v[b] - v[a] || 1e-6); return [P[a][0] + (P[b][0] - P[a][0]) * t, P[a][1] + (P[b][1] - P[a][1]) * t] }
      const pairs: Record<number, [number, number][]> = { 1: [[3, 0]], 14: [[3, 0]], 2: [[0, 1]], 13: [[0, 1]], 3: [[3, 1]], 12: [[3, 1]], 4: [[1, 2]], 11: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 9: [[0, 2]], 7: [[3, 2]], 8: [[3, 2]], 10: [[0, 1], [2, 3]] }
      const edges = [[0, 1], [1, 2], [2, 3], [3, 0]]
      for (const [ea, eb] of pairs[code]) {
        const A = E(edges[ea][0], edges[ea][1]), B = E(edges[eb][0], edges[eb][1])
        g.moveTo(X(A[0]), X(A[1]))
        g.lineTo(X(B[0]), X(B[1]))
      }
    }
  }
  g.stroke()

  // villages (soft ground patches)
  for (const v of VILLAGES) { g.fillStyle = pal.village; g.beginPath(); g.arc(X(v.x), X(v.z), v.r * 1.1 * S, 0, Math.PI * 2); g.fill() }

  // water
  const stroke = (pl: [number, number][], w: number, color: string) => {
    g.strokeStyle = color
    g.lineWidth = w * S
    g.lineCap = g.lineJoin = 'round'
    g.beginPath()
    pl.forEach(([x, z], i) => (i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z))))
    g.stroke()
  }
  stroke(RIVER, 48, pal.waterEdge)
  stroke(RIVER, 40, pal.water)
  g.fillStyle = pal.waterEdge
  g.beginPath(); g.ellipse(X(LAKE.x), X(LAKE.z), (LAKE.rx + 5) * S, (LAKE.rz + 5) * S, 0.2, 0, Math.PI * 2); g.fill()
  g.fillStyle = pal.water
  g.beginPath(); g.ellipse(X(LAKE.x), X(LAKE.z), LAKE.rx * S, LAKE.rz * S, 0.2, 0, Math.PI * 2); g.fill()

  // roads
  for (const r of ROADS) { stroke(r, 10, pal.roadEdge); stroke(r, 7, pal.road) }

  // rail corridor shading
  const lp = getLoop()
  g.strokeStyle = pal.corridor
  g.lineWidth = 14 * S
  g.beginPath()
  for (let i = 0; i <= N; i += 4) { const k = i % N; i ? g.lineTo(X(lp.px[k]), X(lp.pz[k])) : g.moveTo(X(lp.px[k]), X(lp.pz[k])) }
  g.stroke()

  // paper grain
  const img = g.getImageData(0, 0, size, size)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (R() - 0.5) * pal.grain
    d[i] += n; d[i + 1] += n; d[i + 2] += n
  }
  g.putImageData(img, 0, 0)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  texCache.set(key, tex)
  return tex
}

/** Build everything ahead of time (call from requestIdleCallback while the visitor scrolls). */
export function prepareWorld(textureSize: number) {
  getWorld()
  getGroundTexture('night', textureSize)
  getGroundTexture('day', textureSize)
}

/** Free GPU memory when the demo closes. CPU-side data stays cached, so reopening is instant. */
export function disposeWorldGPU() {
  if (!world) return
  for (const g of [world.ballast, world.railL, world.railR, world.glow, world.embank]) g.dispose()
  for (const t of texCache.values()) t.dispose()
}
