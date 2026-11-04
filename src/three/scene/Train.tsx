// The demo train, built in code: locomotive + coaches, bogies with rotating wheels (instanced),
// instanced windows, couplings, headlight with a soft cone and ground pool, plus the live-position marker.
// Swappable: replace the body of <Train> with a gltfjsx component that keeps the same props/slots.
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { at, GAUGE, RAIL_TOP } from '../world'
import { demo, useDemo, CFG } from '../state'
import { ACCENT } from './World'
import { useApp } from '../../state/store'

export const LOCO_L = 17, COACH_L = 22, GAP = 1.1
const COACHES = CFG.coaches.length
const CARS = [{ L: LOCO_L, b: 5.0, axles: 3 }, ...Array.from({ length: COACHES }, () => ({ L: COACH_L, b: 7.6, axles: 2 }))]
export const TRAIN_LENGTH = CARS.reduce((s, c) => s + c.L + GAP, 0)
const WHEEL_R = 0.45
const BODY_Y = 1.3

/** Where each car sits: front-bogie / rear-bogie points on the track → centre + yaw. */
const o1 = { x: 0, z: 0, tx: 0, tz: 0 }, o2 = { x: 0, z: 0, tx: 0, tz: 0 }
export const carPose = CARS.map(() => ({ x: 0, z: 0, yaw: 0 }))
function placeCars(sFront: number) {
  let front = sFront
  CARS.forEach((c, i) => {
    const mid = front - c.L / 2
    at(mid + c.b, o1)
    at(mid - c.b, o2)
    carPose[i].x = (o1.x + o2.x) / 2
    carPose[i].z = (o1.z + o2.z) / 2
    carPose[i].yaw = Math.atan2(o1.x - o2.x, o1.z - o2.z)
    front -= c.L + GAP
  })
}

function locoGeometry() {
  const sh = new THREE.Shape()
  const h = LOCO_L / 2
  sh.moveTo(-h, 0)
  sh.lineTo(h, 0)
  sh.lineTo(h, 1.15)
  sh.lineTo(h - 0.35, 1.25)
  sh.lineTo(h - 1.45, 2.75)
  sh.lineTo(h - 2.1, 2.95)
  sh.lineTo(-h, 2.95)
  sh.closePath()
  const g = new THREE.ExtrudeGeometry(sh, { depth: 2.8, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 })
  g.rotateY(-Math.PI / 2)
  g.translate(1.4, BODY_Y, 0)
  return g
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.35, 'rgba(255,255,255,0.35)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

type Props = { locoSlot?: ReactNode; coachSlot?: ReactNode; coachSlotIndex?: number }

export function Train({ locoSlot, coachSlot, coachSlotIndex = 3 }: Props) {
  const cars = useRef<THREE.Group[]>([])
  const wheels = useRef<THREE.InstancedMesh>(null!)
  const windows = useRef<THREE.InstancedMesh>(null!)
  const couplings = useRef<THREE.InstancedMesh>(null!)
  const marker = useRef<THREE.Group>(null!)
  const rings = useRef<THREE.Mesh[]>([])
  const halo = useRef<THREE.Sprite>(null!)
  const cone = useRef<THREE.Mesh>(null!)
  const pool = useRef<THREE.Mesh>(null!)
  const reduced = useApp((s) => s.reducedMotion)

  const geo = useMemo(() => ({ loco: locoGeometry(), glow: glowTexture(), wheel: new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.14, 14).rotateZ(Math.PI / 2) }), [])
  const mats = useMemo(() => ({
    body: new THREE.MeshStandardMaterial({ color: '#E6E0D2', roughness: 0.55, metalness: 0.15 }),
    locoBody: new THREE.MeshStandardMaterial({ color: '#24261F', roughness: 0.5, metalness: 0.25 }),
    roof: new THREE.MeshStandardMaterial({ color: '#5A5D57', roughness: 0.7, metalness: 0.3 }),
    stripe: new THREE.MeshBasicMaterial({ color: ACCENT.clone().multiplyScalar(1.05), toneMapped: false }),
    glass: new THREE.MeshBasicMaterial({ color: '#2B3236', toneMapped: false }),
    win: new THREE.MeshBasicMaterial({ color: '#2B3236', toneMapped: false }),
    under: new THREE.MeshStandardMaterial({ color: '#1A1B18', roughness: 0.9 }),
    wheel: new THREE.MeshStandardMaterial({ color: '#3C3D3A', metalness: 0.7, roughness: 0.35 }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFF3DD').multiplyScalar(4), toneMapped: false }),
    ringMat: new THREE.MeshBasicMaterial({ color: ACCENT.clone().multiplyScalar(2.2), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    halo: new THREE.SpriteMaterial({ map: geo.glow, color: ACCENT.clone().multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    cone: new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { uI: { value: 1 } },
      vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uI; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(abs(dot(vN, vV)), 1.5); float a = vY * vY * 0.22 * uI * rim; gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * a * 2.0, a); }',
    }),
    pool: new THREE.MeshBasicMaterial({ map: geo.glow, color: new THREE.Color('#FFE6C2').multiplyScalar(0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  }), [geo])
  const ringMats = useMemo(() => [mats.ringMat, mats.ringMat.clone()], [mats])

  // local transforms for instanced parts (relative to their car)
  const wheelLocal = useMemo(() => {
    const out: { car: number; m: THREE.Vector3; z: number }[] = []
    CARS.forEach((c, i) => {
      for (const bz of [c.b, -c.b]) for (let a = 0; a < c.axles; a++) {
        const z = bz + (a - (c.axles - 1) / 2) * 1.9
        for (const x of [GAUGE / 2 + 0.04, -GAUGE / 2 - 0.04]) out.push({ car: i, m: new THREE.Vector3(x, RAIL_TOP + WHEEL_R, z), z })
      }
    })
    return out
  }, [])
  const windowLocal = useMemo(() => {
    const out: { car: number; m: THREE.Matrix4 }[] = []
    const q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1)
    CARS.forEach((c, i) => {
      if (i === 0) {
        for (const x of [1.43, -1.43]) out.push({ car: 0, m: new THREE.Matrix4().compose(new THREE.Vector3(x, BODY_Y + 2.15, 5.6), q, new THREE.Vector3(1, 0.9, 1.4)) })
        return
      }
      for (const x of [1.42, -1.42]) for (let k = 0; k < 11; k++) {
        out.push({ car: i, m: new THREE.Matrix4().compose(new THREE.Vector3(x, BODY_Y + 1.95, -8 + k * 1.6), q, s) })
      }
    })
    return out
  }, [])

  const wM = new THREE.Matrix4(), tmpM = new THREE.Matrix4(), rot = new THREE.Matrix4(), carM = useMemo(() => CARS.map(() => new THREE.Matrix4()), [])
  const lastDn = useRef(-1)

  useFrame(({ clock }) => {
    placeCars(demo.s)
    const speedK = Math.min(demo.v / 20, 1)
    const t = clock.elapsedTime
    CARS.forEach((_, i) => {
      const g = cars.current[i]
      if (!g) return
      const p = carPose[i]
      const sway = reduced ? 0 : Math.sin(t * 1.6 + i * 0.9) * 0.012 * speedK
      const vib = reduced ? 0 : Math.sin(t * 29 + i * 2.1) * 0.012 * speedK
      g.position.set(p.x, vib, p.z)
      g.rotation.set(0, p.yaw, sway)
      g.updateMatrix()
      carM[i].copy(g.matrix)
    })
    // wheels spin with distance travelled
    const ang = -demo.travelled / WHEEL_R
    rot.makeRotationX(ang)
    wheelLocal.forEach((w, k) => {
      tmpM.makeTranslation(w.m.x, w.m.y, w.m.z).multiply(rot)
      wM.multiplyMatrices(carM[w.car], tmpM)
      wheels.current.setMatrixAt(k, wM)
    })
    wheels.current.instanceMatrix.needsUpdate = true
    windowLocal.forEach((w, k) => { wM.multiplyMatrices(carM[w.car], w.m); windows.current.setMatrixAt(k, wM) })
    windows.current.instanceMatrix.needsUpdate = true
    // couplings sit halfway between neighbouring cars
    for (let i = 0; i < CARS.length - 1; i++) {
      const a = carPose[i], b = carPose[i + 1]
      const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 1
      const off = (CARS[i].L / 2 + GAP / 2) / d
      tmpM.makeRotationY(Math.atan2(dx, dz)).setPosition(a.x - dx * off, BODY_Y + 0.35, a.z - dz * off)
      couplings.current.setMatrixAt(i, tmpM)
    }
    couplings.current.instanceMatrix.needsUpdate = true

    // marker: ring pulse + halo above the locomotive
    const lp = carPose[0]
    marker.current.position.set(lp.x, 0, lp.z)
    rings.current.forEach((r, i) => {
      const ph = reduced ? 0.5 + i * 0.25 : (t * 0.6 + i * 0.5) % 1
      r.scale.setScalar(6 + ph * 26)
      ;(r.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * 0.75
    })
    halo.current.scale.setScalar(16 + (reduced ? 0 : Math.sin(t * 2.4) * 2.5))

    // day / night: windows, headlight cone, ground pool
    const dn = useDemo.getState().dayNight
    if (dn !== lastDn.current) {
      lastDn.current = dn
      const night = 1 - dn
      mats.win.color.lerpColors(new THREE.Color('#2B3236'), new THREE.Color('#FFD9A8').multiplyScalar(1.9), night)
      mats.glass.color.lerpColors(new THREE.Color('#2B3236'), new THREE.Color('#3E4A50'), night)
      mats.cone.uniforms.uI.value = night
      mats.pool.opacity = night * 0.85
      cone.current.visible = pool.current.visible = night > 0.05
      mats.body.color.lerpColors(new THREE.Color('#B9B4A8'), new THREE.Color('#E6E0D2'), dn)
    }
  })

  const nose = LOCO_L / 2
  return (
    <group>
      {CARS.map((c, i) => (
        <group key={i} ref={(g) => { if (g) { cars.current[i] = g; g.rotation.order = 'YXZ'; g.matrixAutoUpdate = false } }}>
          {i === 0 ? (
            <>
              <mesh geometry={geo.loco} material={mats.locoBody} castShadow />
              {/* stripe, windscreen, roof details */}
              {[1.46, -1.46].map((x) => <mesh key={x} position={[x, BODY_Y + 0.75, -0.6]} material={mats.stripe}><boxGeometry args={[0.04, 0.32, LOCO_L - 1.6]} /></mesh>)}
              <mesh position={[0, BODY_Y + 2.05, nose - 0.95]} rotation={[-0.92, 0, 0]} material={mats.glass}><boxGeometry args={[2.3, 1.15, 0.05]} /></mesh>
              <mesh position={[0, BODY_Y + 3.05, -2.4]} material={mats.roof}><boxGeometry args={[2.2, 0.25, 6.5]} /></mesh>
              <mesh position={[0, BODY_Y + 3.2, -6.2]} material={mats.roof}><cylinderGeometry args={[0.22, 0.26, 0.5, 10]} /></mesh>
              <mesh position={[0, BODY_Y + 3.0, nose - 2.6]} material={mats.head}><sphereGeometry args={[0.18, 12, 10]} /></mesh>
              {[0.85, -0.85].map((x) => <mesh key={'m' + x} position={[x, BODY_Y + 0.65, nose + 0.06]} material={mats.head}><sphereGeometry args={[0.1, 8, 6]} /></mesh>)}
              {/* headlight cone + ground pool */}
              <mesh ref={cone} position={[0, BODY_Y + 2.2, nose + 18]} rotation={[-Math.PI / 2, 0, 0]} material={mats.cone}><coneGeometry args={[6, 36, 24, 1, true]} /></mesh>
              <mesh ref={pool} position={[0, 0.08, nose + 26]} rotation={[-Math.PI / 2, 0, 0]} scale={[14, 34, 1]} material={mats.pool}><planeGeometry args={[1, 1]} /></mesh>
              {locoSlot}
            </>
          ) : (
            <>
              <mesh position={[0, BODY_Y + 1.6, 0]} material={mats.body} castShadow><boxGeometry args={[2.85, 3.0, COACH_L - 0.2]} /></mesh>
              <mesh position={[0, BODY_Y + 3.18, 0]} material={mats.roof}><boxGeometry args={[2.55, 0.28, COACH_L - 0.5]} /></mesh>
              {[1.44, -1.44].map((x) => <mesh key={x} position={[x, BODY_Y + 1.25, 0]} material={mats.stripe}><boxGeometry args={[0.03, 0.12, COACH_L - 0.6]} /></mesh>)}
              {[1.44, -1.44].map((x) => [COACH_L / 2 - 1.3, -COACH_L / 2 + 1.3].map((z) => (
                <mesh key={`${x}${z}`} position={[x, BODY_Y + 1.5, z]} material={mats.glass}><boxGeometry args={[0.03, 2.3, 1.0]} /></mesh>
              )))}
              {i === coachSlotIndex && coachSlot}
            </>
          )}
          {/* underframe + bogies */}
          <mesh position={[0, BODY_Y - 0.12, 0]} material={mats.under}><boxGeometry args={[2.4, 0.3, c.L - 1.2]} /></mesh>
          {[c.b, -c.b].map((bz) => (
            <mesh key={bz} position={[0, RAIL_TOP + WHEEL_R, bz]} material={mats.under}><boxGeometry args={[1.5, 0.5, c.axles === 3 ? 4.6 : 3.2]} /></mesh>
          ))}
        </group>
      ))}
      <instancedMesh ref={wheels} args={[geo.wheel, mats.wheel, wheelLocal.length]} frustumCulled={false} />
      <instancedMesh ref={windows} args={[undefined, undefined, windowLocal.length]} material={mats.win} frustumCulled={false}>
        <boxGeometry args={[0.03, 0.78, 1.05]} />
      </instancedMesh>
      <instancedMesh ref={couplings} args={[undefined, undefined, CARS.length - 1]} material={mats.under} frustumCulled={false}>
        <boxGeometry args={[0.4, 0.3, GAP + 0.6]} />
      </instancedMesh>
      <group ref={marker}>
        {[0, 1].map((i) => (
          <mesh key={i} ref={(m) => { if (m) rings.current[i] = m }} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12 + i * 0.01, 0]} material={ringMats[i]}>
            <ringGeometry args={[0.93, 1, 64]} />
          </mesh>
        ))}
        <sprite ref={halo} position={[0, 9.5, 0]} material={mats.halo} />
      </group>
    </group>
  )
}
