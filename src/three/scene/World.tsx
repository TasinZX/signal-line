// The demo world: designer-map ground, sky, swept track with glowing route ahead,
// scenery (instanced trees, houses, poles), bridges, level crossings, block signals and station platforms.
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { getWorld, getGroundTexture, getLoop, at, ahead, GROUND_SIZE, RAIL_TOP } from '../world'
import { demo, useDemo, STOPS, CFG } from '../state'
import { useApp } from '../../state/store'

const o = { x: 0, z: 0, tx: 0, tz: 0 }
const tmp = new THREE.Object3D()
export const ACCENT = new THREE.Color('#FF5B1F')
const lerpC = (a: string, b: string) => { const A = new THREE.Color(a), B = new THREE.Color(b); return (out: THREE.Color, t: number) => out.lerpColors(A, B, t) }

/** Calls fn(dn) whenever the day/night slider changes (and once on mount). No React re-render. */
function useDayNight(fn: (dn: number) => void) {
  const last = useRef(-1)
  useFrame(() => {
    const dn = useDemo.getState().dayNight
    if (dn !== last.current) { last.current = dn; fn(dn) }
  })
}

// ------------------------------------------------------------------ sky + fog + light
const skyTop = lerpC('#06080A', '#C3CED2'), skyHor = lerpC('#1B1F1C', '#ECE8DF')
export function SkyAndLight({ shadows }: { shadows: boolean }) {
  const { scene } = useThree()
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uStars: { value: 1 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform float uStars; varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){ float t = smoothstep(-0.05, 0.55, vP.y); vec3 c = mix(uHor, uTop, t);
        vec3 q = floor(vP * 380.0); float s = step(0.9975, h(q)) * smoothstep(0.08, 0.4, vP.y) * uStars;
        gl_FragColor = vec4(c + s * 0.8, 1.0); }`,
  }), [])
  const sun = useRef<THREE.DirectionalLight>(null!)
  const amb = useRef<THREE.AmbientLight>(null!)
  useLayoutEffect(() => { scene.fog = new THREE.Fog('#1B1F1C', 420, 2300) }, [scene])
  useDayNight((dn) => {
    skyTop(mat.uniforms.uTop.value, dn)
    skyHor(mat.uniforms.uHor.value, dn)
    mat.uniforms.uStars.value = 1 - dn
    ;(scene.fog as THREE.Fog).color.copy(mat.uniforms.uHor.value)
    sun.current.intensity = 0.55 + dn * 1.6
    sun.current.color.set(dn > 0.5 ? '#FFF2DC' : '#AFC3D6')
    amb.current.intensity = 0.45 + dn * 0.75
  })
  // shadow camera follows the train so a small shadow map stays sharp
  useFrame(() => {
    at(demo.s, o)
    sun.current.position.set(o.x + 120, 260, o.z + 80)
    sun.current.target.position.set(o.x, 0, o.z)
    sun.current.target.updateMatrixWorld()
  })
  return (
    <>
      <mesh material={mat} scale={3400} frustumCulled={false}><sphereGeometry args={[1, 32, 16]} /></mesh>
      <ambientLight ref={amb} />
      <directionalLight
        ref={sun}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-170} shadow-camera-right={170} shadow-camera-top={170} shadow-camera-bottom={-170}
        shadow-camera-near={50} shadow-camera-far={600} shadow-bias={-0.0006}
      />
    </>
  )
}

// ------------------------------------------------------------------ ground
export function Ground({ texSize }: { texSize: number }) {
  const night = useMemo(() => getGroundTexture('night', texSize), [texSize])
  const day = useMemo(() => getGroundTexture('day', texSize), [texSize])
  const mix = useRef({ value: 0 })
  const mat = useMemo(() => {
    night.needsUpdate = true
    day.needsUpdate = true
    const m = new THREE.MeshBasicMaterial({ map: night, toneMapped: false })
    m.onBeforeCompile = (sh) => {
      sh.uniforms.map2 = { value: day }
      sh.uniforms.uMix = mix.current
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform sampler2D map2;\nuniform float uMix;')
        .replace('#include <map_fragment>', '#ifdef USE_MAP\n vec4 sampledDiffuseColor = mix(texture2D(map, vMapUv), texture2D(map2, vMapUv), uMix);\n diffuseColor *= sampledDiffuseColor;\n#endif')
    }
    return m
  }, [night, day])
  useDayNight((dn) => { mix.current.value = dn })
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
      </mesh>
      {/* everything beyond the map fades into the horizon */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[9000, 9000]} />
        <meshBasicMaterial color="#1B1F1C" />
      </mesh>
      {/* shadows only land on the ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
        <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
        <shadowMaterial transparent opacity={0.28} />
      </mesh>
    </group>
  )
}

// ------------------------------------------------------------------ track
const ballastC = lerpC('#3A3A35', '#B9B1A3'), sleeperC = lerpC('#2B2723', '#6E5D4C'), railC = lerpC('#7E827F', '#9C9D99'), embC = lerpC('#20221E', '#CFC8B9')

export function Track() {
  const w = getWorld()
  const lp = getLoop()
  const sleepers = useRef<THREE.InstancedMesh>(null!)
  const mats = useMemo(() => ({
    ballast: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    emb: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }),
    sleeper: new THREE.MeshLambertMaterial(),
    rail: new THREE.MeshStandardMaterial({ metalness: 0.65, roughness: 0.35, side: THREE.DoubleSide }),
  }), [])
  useLayoutEffect(() => {
    sleepers.current.instanceMatrix.array.set(w.sleepers)
    sleepers.current.instanceMatrix.needsUpdate = true
    sleepers.current.computeBoundingSphere()
  }, [w])
  useDayNight((dn) => { ballastC(mats.ballast.color, dn); sleeperC(mats.sleeper.color, dn); railC(mats.rail.color, dn); embC(mats.emb.color, dn) })

  // route glow: dim behind the train, accent ahead with moving chevrons
  const glow = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { uTrainS: { value: 0 }, uL: { value: lp.L }, uTime: { value: 0 }, uAhead: { value: ACCENT.clone().multiplyScalar(1.3) }, uBehind: { value: new THREE.Color('#77756D') } },
    vertexShader: 'attribute float aS; varying float vS; varying float vU; void main(){ vS = aS; vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTrainS; uniform float uL; uniform float uTime; uniform vec3 uAhead; uniform vec3 uBehind; varying float vS; varying float vU;
      void main(){
        float a = mod(vS - uTrainS + uL, uL);
        float isAhead = step(a, uL * 0.5);
        float edge = 1.0 - smoothstep(0.62, 1.0, abs(vU - 0.5) * 2.0);
        float glow = isAhead * (1.0 - smoothstep(20.0, 1500.0, a)) * smoothstep(0.0, 8.0, a);
        float ch = fract((a - uTime * 16.0) / 24.0 + abs(vU - 0.5) * 0.55);
        float arrow = smoothstep(0.0, 0.05, ch) * (1.0 - smoothstep(0.16, 0.24, ch));
        vec3 col = uAhead * (0.75 + arrow * 0.6);
        float behind = uL - a;
        float trail = (1.0 - isAhead) * (1.0 - smoothstep(160.0, 900.0, behind)) * 0.22;
        col = mix(uBehind, col, step(0.001, glow));
        gl_FragColor = vec4(col, max(glow * (0.3 + arrow * 0.5), trail) * edge);
      }`,
  }), [lp.L])
  const reduced = useApp((s) => s.reducedMotion)
  useFrame(({ clock }) => { glow.uniforms.uTrainS.value = demo.s; glow.uniforms.uTime.value = reduced ? 0 : clock.elapsedTime })

  return (
    <group>
      <mesh geometry={w.embank} material={mats.emb} />
      <mesh geometry={w.ballast} material={mats.ballast} receiveShadow />
      <instancedMesh ref={sleepers} args={[undefined, undefined, w.sleeperCount]} material={mats.sleeper} frustumCulled={false}>
        <boxGeometry args={[2.0, 0.14, 0.24]} />
      </instancedMesh>
      <mesh geometry={w.railL} material={mats.rail} />
      <mesh geometry={w.railR} material={mats.rail} />
      <mesh geometry={w.glow} material={glow} frustumCulled={false} />
    </group>
  )
}

// ------------------------------------------------------------------ scenery
const crownC = lerpC('#2A3A2A', '#7E9A72'), trunkC = lerpC('#2A221C', '#6A5644'), wallC = lerpC('#3A3A35', '#ECE6D8'), roofC = lerpC('#4A2E26', '#B8674A'), poleC = lerpC('#4A4A44', '#6B675F')
export function Scenery() {
  const w = getWorld()
  const crowns = useRef<THREE.InstancedMesh>(null!), trunks = useRef<THREE.InstancedMesh>(null!)
  const walls = useRef<THREE.InstancedMesh>(null!), roofs = useRef<THREE.InstancedMesh>(null!)
  const poles = useRef<THREE.InstancedMesh>(null!), arms = useRef<THREE.InstancedMesh>(null!)
  const mats = useMemo(() => ({
    crown: new THREE.MeshLambertMaterial({ flatShading: true }), trunk: new THREE.MeshLambertMaterial(),
    wall: new THREE.MeshLambertMaterial(), roof: new THREE.MeshLambertMaterial({ flatShading: true }), pole: new THREE.MeshLambertMaterial(),
    wire: new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 }),
  }), [])
  const wire = useMemo(() => {
    const pts = w.poles.map((p) => new THREE.Vector3(p.x, 7.6, p.z))
    pts.push(pts[0].clone())
    return new THREE.BufferGeometry().setFromPoints(pts)
  }, [w])

  useLayoutEffect(() => {
    const col = new THREE.Color()
    w.trees.forEach((t, i) => {
      tmp.position.set(t.x, 1.4 * t.s, t.z); tmp.rotation.set(0, i, 0); tmp.scale.setScalar(t.s); tmp.updateMatrix()
      trunks.current.setMatrixAt(i, tmp.matrix)
      tmp.position.set(t.x, 4.6 * t.s, t.z); tmp.scale.set(t.s, t.s * (1 + (i % 5) * 0.08), t.s); tmp.updateMatrix()
      crowns.current.setMatrixAt(i, tmp.matrix)
      const k = 0.82 + ((i * 37) % 23) / 100
      crowns.current.setColorAt(i, col.setRGB(k, k, k))
    })
    w.houses.forEach((h, i) => {
      tmp.position.set(h.x, h.h / 2, h.z); tmp.rotation.set(0, h.r, 0); tmp.scale.set(h.w, h.h, h.d); tmp.updateMatrix()
      walls.current.setMatrixAt(i, tmp.matrix)
      tmp.position.set(h.x, h.h + h.d * 0.22, h.z); tmp.rotation.set(0, h.r, 0); tmp.scale.set(h.w * 1.08, h.d * 0.45, h.d * 0.62); tmp.updateMatrix()
      roofs.current.setMatrixAt(i, tmp.matrix)
    })
    w.poles.forEach((p, i) => {
      tmp.position.set(p.x, 4, p.z); tmp.rotation.set(0, p.r, 0); tmp.scale.setScalar(1); tmp.updateMatrix()
      poles.current.setMatrixAt(i, tmp.matrix)
      tmp.position.set(p.x, 7.5, p.z); tmp.updateMatrix()
      arms.current.setMatrixAt(i, tmp.matrix)
    })
    for (const r of [crowns, trunks, walls, roofs, poles, arms]) { r.current.instanceMatrix.needsUpdate = true; r.current.computeBoundingSphere() }
    if (crowns.current.instanceColor) crowns.current.instanceColor.needsUpdate = true
  }, [w])
  useDayNight((dn) => { crownC(mats.crown.color, dn); trunkC(mats.trunk.color, dn); wallC(mats.wall.color, dn); roofC(mats.roof.color, dn); poleC(mats.pole.color, dn); poleC(mats.wire.color, dn) })

  return (
    <group>
      <instancedMesh ref={trunks} args={[undefined, undefined, w.trees.length]} material={mats.trunk}><cylinderGeometry args={[0.22, 0.32, 2.8, 5]} /></instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, undefined, w.trees.length]} material={mats.crown}><icosahedronGeometry args={[3.1, 0]} /></instancedMesh>
      <instancedMesh ref={walls} args={[undefined, undefined, w.houses.length]} material={mats.wall}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      <instancedMesh ref={roofs} args={[undefined, undefined, w.houses.length]} material={mats.roof}><cylinderGeometry args={[1, 1, 1, 3]} /></instancedMesh>
      <instancedMesh ref={poles} args={[undefined, undefined, w.poles.length]} material={mats.pole}><cylinderGeometry args={[0.1, 0.14, 8, 5]} /></instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, w.poles.length]} material={mats.pole}><boxGeometry args={[1.6, 0.12, 0.12]} /></instancedMesh>
      <lineLoop geometry={wire} material={mats.wire} />
    </group>
  )
}

// ------------------------------------------------------------------ bridges over the river
export function Bridges() {
  const w = getWorld()
  const bars = useRef<THREE.InstancedMesh>(null!)
  const items = useMemo(() => {
    const out: THREE.Matrix4[] = []
    for (const b of w.bridges) {
      for (let k = -34; k <= 34; k += 6.8) {
        at(b.s + k, o)
        const yaw = Math.atan2(o.tx, o.tz)
        for (const side of [-1, 1]) {
          const ox = -o.tz * 2.1 * side, oz = o.tx * 2.1 * side
          // diagonal
          tmp.position.set(o.x + ox, RAIL_TOP + 2.6, o.z + oz); tmp.rotation.set((k / 6.8) % 2 ? 0.75 : -0.75, yaw, 0, 'YXZ'); tmp.scale.set(0.18, 6.4, 0.18); tmp.updateMatrix(); out.push(tmp.matrix.clone())
          // chords
          tmp.rotation.set(0, yaw, 0); tmp.scale.set(0.25, 0.25, 7)
          tmp.position.set(o.x + ox, RAIL_TOP + 5, o.z + oz); tmp.updateMatrix(); out.push(tmp.matrix.clone())
          tmp.position.set(o.x + ox, RAIL_TOP + 0.1, o.z + oz); tmp.updateMatrix(); out.push(tmp.matrix.clone())
        }
        // pier
        if (Math.abs(k) % 13.6 < 0.1) { tmp.position.set(o.x, -1, o.z); tmp.rotation.set(0, yaw, 0); tmp.scale.set(4.4, 3, 1.4); tmp.updateMatrix(); out.push(tmp.matrix.clone()) }
      }
    }
    return out
  }, [w])
  const mat = useMemo(() => new THREE.MeshLambertMaterial(), [])
  useLayoutEffect(() => {
    items.forEach((m, i) => bars.current.setMatrixAt(i, m))
    bars.current.instanceMatrix.needsUpdate = true
    bars.current.computeBoundingSphere()
  }, [items])
  useDayNight((dn) => mat.color.lerpColors(new THREE.Color('#4A4C45'), new THREE.Color('#8C877C'), dn))
  return <instancedMesh ref={bars} args={[undefined, undefined, items.length]} material={mat} castShadow><boxGeometry args={[1, 1, 1]} /></instancedMesh>
}

// ------------------------------------------------------------------ level crossings
const TRAIN_LEN = 160
/** Gate is down from 380 m before the train arrives until the last coach has cleared the road. */
export function crossingClosed(sc: number) {
  const a = ahead(demo.s, sc), b = ahead(sc, demo.s)
  return a < 380 || b < TRAIN_LEN + 25
}

function Crossing({ s, dir, index }: { s: number; dir: [number, number]; index: number }) {
  at(s, o)
  const center = new THREE.Vector3(o.x, 0, o.z)
  const d = new THREE.Vector3(dir[0], 0, dir[1])
  const n = new THREE.Vector3(-dir[1], 0, dir[0])
  const yaw = Math.atan2(n.x, n.z) - Math.PI / 2 // local +x along n
  const arms = useRef<THREE.Group[]>([])
  const lamps = useRef<THREE.MeshBasicMaterial[]>([])
  const angle = useRef(1.35)
  const lampOn = useMemo(() => ACCENT.clone().multiplyScalar(3), [])
  const lampOff = useMemo(() => new THREE.Color('#3A2A24'), [])
  const reduced = useApp((st) => st.reducedMotion)
  useFrame(({ clock }, dt) => {
    const closed = crossingClosed(s)
    const target = closed ? 0 : 1.35
    angle.current += (target - angle.current) * Math.min(1, dt * 2.2)
    for (const g of arms.current) if (g) g.rotation.z = angle.current
    const blink = closed && (reduced || Math.floor(clock.elapsedTime * 2.4) % 2 === 0)
    lamps.current.forEach((m, i) => m && m.color.copy(closed && ((i % 2 === 0) === blink) ? lampOn : lampOff))
  })
  const sides: [number, number][] = [[1, -1], [-1, 1]] // (along road, across road) for the two gates
  return (
    <group>
      {/* planks between the rails */}
      <mesh position={[center.x, RAIL_TOP - 0.02, center.z]} rotation={[0, Math.atan2(d.x, d.z), 0]}>
        <boxGeometry args={[3.2, 0.08, 9]} />
        <meshLambertMaterial color="#5B5A55" />
      </mesh>
      {sides.map(([along, across], gi) => {
        const p = center.clone().addScaledVector(d, along * 7).addScaledVector(n, across * 4.4)
        const flip = across > 0 ? Math.PI : 0
        return (
          <group key={gi} position={p} rotation={[0, yaw + flip, 0]}>
            <mesh position={[0, 0.6, 0]}><boxGeometry args={[0.5, 1.2, 0.5]} /><meshLambertMaterial color="#6B675F" /></mesh>
            <group position={[0, 1.05, 0]} ref={(g) => { if (g) arms.current[gi] = g }}>
              {Array.from({ length: 6 }).map((_, k) => (
                <mesh key={k} position={[0.5 + k * 1.15, 0, 0]}>
                  <boxGeometry args={[1.15, 0.16, 0.12]} />
                  <meshBasicMaterial color={k % 2 ? '#ECE8DF' : '#FF5B1F'} toneMapped={false} />
                </mesh>
              ))}
            </group>
            {/* warning post with two lamps */}
            <group position={[-0.9, 0, 0]}>
              <mesh position={[0, 1.6, 0]}><cylinderGeometry args={[0.07, 0.07, 3.2, 6]} /><meshLambertMaterial color="#6B675F" /></mesh>
              {[-0.28, 0.28].map((x, li) => (
                <mesh key={li} position={[x, 2.9, 0.1]}>
                  <sphereGeometry args={[0.16, 10, 8]} />
                  <meshBasicMaterial ref={(m) => { if (m) lamps.current[gi * 2 + li] = m }} toneMapped={false} />
                </mesh>
              ))}
            </group>
          </group>
        )
      })}
      <CrossingAnchor x={center.x} z={center.z} index={index} />
    </group>
  )
}

/** Invisible anchor the Level-crossing hotspot attaches to (see Hotspots). */
export const crossingAnchors: THREE.Vector3[] = []
function CrossingAnchor({ x, z, index }: { x: number; z: number; index: number }) {
  crossingAnchors[index] = new THREE.Vector3(x, 6, z)
  return null
}

export function Crossings() {
  const w = getWorld()
  return <group>{w.crossings.map((c, i) => <Crossing key={i} s={c.s} dir={c.dir} index={i} />)}</group>
}

// ------------------------------------------------------------------ block signals
const RED = new THREE.Color('#FF3B2F').multiplyScalar(3), YEL = new THREE.Color('#FFC233').multiplyScalar(2.6), GRN = new THREE.Color('#3BE07A').multiplyScalar(2.4), OFF = new THREE.Color('#1E201C')
function LampHead({ s, side = 1, logic }: { s: number; side?: number; logic: (s: number) => 'red' | 'yellow' | 'green' }) {
  at(s, o)
  const p = new THREE.Vector3(o.x + o.tz * 3.2 * side, 0, o.z - o.tx * 3.2 * side)
  const yaw = Math.atan2(o.tx, o.tz) + Math.PI
  const lamps = useRef<THREE.MeshBasicMaterial[]>([])
  useFrame(() => {
    const a = logic(s)
    lamps.current[0]?.color.copy(a === 'red' ? RED : OFF)
    lamps.current[1]?.color.copy(a === 'yellow' ? YEL : OFF)
    lamps.current[2]?.color.copy(a === 'green' ? GRN : OFF)
  })
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <mesh position={[0, 2.6, 0]}><cylinderGeometry args={[0.09, 0.11, 5.2, 6]} /><meshLambertMaterial color="#5E5B54" /></mesh>
      <mesh position={[0, 5.4, 0]}><boxGeometry args={[0.6, 1.5, 0.35]} /><meshLambertMaterial color="#1A1B18" /></mesh>
      {[0.45, 0, -0.45].map((y, i) => (
        <mesh key={i} position={[0, 5.4 + y, 0.19]}>
          <circleGeometry args={[0.15, 14]} />
          <meshBasicMaterial ref={(m) => { if (m) lamps.current[i] = m }} toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}

const blockLogic = (s: number) => {
  const b = ahead(s, demo.s) // how far the train is past this signal
  if (b < TRAIN_LEN + 260) return 'red' as const
  if (b < TRAIN_LEN + 900) return 'yellow' as const
  return 'green' as const
}
export function TrackLights() {
  const w = getWorld()
  return <group>{w.trackLights.map((s, i) => <LampHead key={i} s={s} logic={blockLogic} />)}</group>
}

// ------------------------------------------------------------------ stations (platforms that appear where the real stops are)
const SEGS = 12, SEG_LEN = 20, PLAT_OFF = 3.6
export type StationSlotHandle = { group: THREE.Group | null }
export const stationAnchor = { pos: new THREE.Vector3(), visible: false, stopIndex: 0 }

function StationSlot({ which }: { which: 'next' | 'prev' }) {
  const group = useRef<THREE.Group>(null!)
  const segs = useRef<THREE.Mesh[]>([])
  const roofs = useRef<THREE.Mesh[]>([])
  const board = useRef<THREE.Group>(null!)
  const label = useRef<HTMLDivElement>(null)
  const placedAt = useRef(NaN)
  const lang = useApp((st) => st.lang)
  const signal = useRef<THREE.Group>(null!)
  const lamps = useRef<THREE.MeshBasicMaterial[]>([])
  const mats = useMemo(() => ({ plat: new THREE.MeshLambertMaterial(), edge: new THREE.MeshBasicMaterial({ color: '#E8C547', toneMapped: false }), roof: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), bld: new THREE.MeshLambertMaterial() }), [])
  useDayNight((dn) => {
    mats.plat.color.lerpColors(new THREE.Color('#3A3B36'), new THREE.Color('#CFC8B8'), dn)
    mats.roof.color.lerpColors(new THREE.Color('#2E3A40'), new THREE.Color('#5E7A5A'), dn)
    mats.bld.color.lerpColors(new THREE.Color('#3A3A35'), new THREE.Color('#E6DFD0'), dn)
  })

  useFrame(() => {
    let sStop = NaN, idx = 0
    if (which === 'next') {
      const dNext = (STOPS[Math.min(demo.next, STOPS.length - 1)].km - demo.km) * 1000
      if (dNext < 1700) { sStop = demo.s + dNext; idx = Math.min(demo.next, STOPS.length - 1) }
    } else if (demo.lastStopS > -1e8 && ahead(demo.lastStopS, demo.s) < 900) {
      sStop = demo.lastStopS
      idx = Math.max(demo.next - 1, 0)
    }
    const visible = !Number.isNaN(sStop)
    group.current.visible = visible
    if (label.current) label.current.style.display = visible ? '' : 'none'
    if (which === 'next') { stationAnchor.visible = visible; stationAnchor.stopIndex = idx }
    if (!visible) return
    if (Math.abs(sStop - placedAt.current) > 0.5) {
      placedAt.current = sStop
      for (let k = 0; k < SEGS; k++) {
        const sk = sStop + 18 - (k + 0.5) * SEG_LEN
        at(sk, o)
        const yaw = Math.atan2(o.tx, o.tz)
        const nx = -o.tz, nz = o.tx
        const m = segs.current[k]
        if (m) { m.position.set(o.x + nx * (PLAT_OFF + 2), 0.48, o.z + nz * (PLAT_OFF + 2)); m.rotation.set(0, yaw, 0) }
        const r = roofs.current[k]
        if (r) { r.visible = k >= 3 && k <= 8; r.position.set(o.x + nx * (PLAT_OFF + 2.4), 4.2, o.z + nz * (PLAT_OFF + 2.4)); r.rotation.set(0, yaw, 0.08) }
      }
      at(sStop - 100, o)
      board.current.position.set(o.x - o.tz * (PLAT_OFF + 7), 0, o.z + o.tx * (PLAT_OFF + 7))
      board.current.rotation.set(0, Math.atan2(o.tx, o.tz), 0)
      at(sStop - 420, o)
      signal.current.position.set(o.x + o.tz * 3.2, 0, o.z - o.tx * 3.2)
      signal.current.rotation.set(0, Math.atan2(o.tx, o.tz) + Math.PI, 0)
      if (label.current) {
        const st = STOPS[idx]
        label.current.textContent = lang === 'bn' ? st.nameBn : st.nameEn
      }
    }
    if (which === 'next') board.current.getWorldPosition(stationAnchor.pos).setY(9)
    // home accent: yellow while approaching a stop, red during the dwell, green on departure
    const aspect = which === 'prev' ? 'green' : demo.dwell > 0 ? 'red' : 'yellow'
    lamps.current[0]?.color.copy(aspect === 'red' ? RED : OFF)
    lamps.current[1]?.color.copy(aspect === 'yellow' ? YEL : OFF)
    lamps.current[2]?.color.copy(aspect === 'green' ? GRN : OFF)
  })
  // language change: force label refresh
  useLayoutEffect(() => { placedAt.current = NaN }, [lang])

  return (
    <group ref={group} visible={false}>
      {Array.from({ length: SEGS }).map((_, k) => (
        <mesh key={k} ref={(m) => { if (m) segs.current[k] = m }} material={mats.plat} receiveShadow>
          <boxGeometry args={[4.2, 0.96, SEG_LEN + 0.05]} />
        </mesh>
      ))}
      {Array.from({ length: SEGS }).map((_, k) => (
        <mesh key={'r' + k} ref={(m) => { if (m) roofs.current[k] = m }} material={mats.roof}>
          <boxGeometry args={[4.6, 0.12, SEG_LEN + 0.05]} />
        </mesh>
      ))}
      <group ref={board}>
        <mesh position={[0, 3.2, 0]} material={mats.bld}><boxGeometry args={[9, 6.4, 22]} /></mesh>
        <mesh position={[0, 6.9, 0]} material={mats.roof}><boxGeometry args={[10.4, 0.6, 24]} /></mesh>
        <Html position={[0, 10.5, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={label} className={`d-station ${lang === 'bn' ? 'bn' : ''}`} style={{ display: 'none' }} />
        </Html>
      </group>
      <group ref={signal}>
        <mesh position={[0, 2.6, 0]}><cylinderGeometry args={[0.09, 0.11, 5.2, 6]} /><meshLambertMaterial color="#5E5B54" /></mesh>
        <mesh position={[0, 5.4, 0]}><boxGeometry args={[0.6, 1.5, 0.35]} /><meshLambertMaterial color="#1A1B18" /></mesh>
        {[0.45, 0, -0.45].map((y, i) => (
          <mesh key={i} position={[0, 5.4 + y, 0.19]}>
            <circleGeometry args={[0.15, 14]} />
            <meshBasicMaterial ref={(m) => { if (m) lamps.current[i] = m }} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

export function Stations() {
  return (
    <>
      <StationSlot which="next" />
      <StationSlot which="prev" />
    </>
  )
}

export { CFG }
