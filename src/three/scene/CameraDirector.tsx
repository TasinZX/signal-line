// Camera modes: Follow (tilted navigation view), Side, Top, Cinematic.
// The visitor can drag to look around; after a few idle seconds the camera eases back to the chosen mode.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { CameraControls } from '@react-three/drei'
import { useDemo } from '../state'
import { carPose } from './Train'
import { useApp } from '../../state/store'

const IDLE_MS = 4000
const tgt = new THREE.Vector3()

export function CameraDirector() {
  const ctl = useRef<CameraControls>(null!)
  const cam = useDemo((s) => s.cam)
  const reduced = useApp((s) => s.reducedMotion)
  const lastUser = useRef(-1e9)
  const dragging = useRef(false)
  const first = useRef(true)

  useEffect(() => {
    const c = ctl.current
    if (!c) return
    const start = () => { dragging.current = true; lastUser.current = performance.now() }
    const end = () => { dragging.current = false; lastUser.current = performance.now() }
    c.addEventListener('controlstart', start)
    c.addEventListener('controlend', end)
    return () => { c.removeEventListener('controlstart', start); c.removeEventListener('controlend', end) }
  }, [])

  // a mode change takes over immediately, even right after a drag
  useEffect(() => { lastUser.current = -1e9 }, [cam])

  const prev = useRef(new THREE.Vector3())
  useFrame(({ clock }) => {
    const c = ctl.current
    if (!c) return
    const loco = carPose[0]
    const mid = carPose[Math.floor(carPose.length / 2)]
    const fx = Math.sin(loco.yaw), fz = Math.cos(loco.yaw)
    const sx = fz, sz = -fx // right-hand side
    const userActive = dragging.current || performance.now() - lastUser.current < IDLE_MS
    if (userActive) {
      // keep the visitor's angle but travel with the train
      const dx = mid.x - prev.current.x, dz = mid.z - prev.current.z
      if (Math.abs(dx) + Math.abs(dz) < 50) {
        c.getTarget(tgt)
        c.moveTo(tgt.x + dx, tgt.y, tgt.z + dz, false)
      }
      prev.current.set(mid.x, 0, mid.z)
      return
    }
    prev.current.set(mid.x, 0, mid.z)
    const t = clock.elapsedTime
    let p: [number, number, number], q: [number, number, number]
    switch (cam) {
      case 'side':
        p = [mid.x + sx * 62, 20, mid.z + sz * 62]
        q = [mid.x, 3, mid.z]
        break
      case 'top':
        // straight down, heading-up, centred a little ahead of the loco so the route ahead is on screen
        p = [loco.x + fx * 29, 290, loco.z + fz * 29]
        q = [loco.x + fx * 30, 0, loco.z + fz * 30]
        break
      case 'cinematic': {
        const a = t * (reduced ? 0 : 0.11) + 0.6
        p = [mid.x + Math.cos(a) * 92, 16 + Math.sin(t * 0.27) * 6, mid.z + Math.sin(a) * 92]
        q = [mid.x, 4, mid.z]
        break
      }
      default: // follow: navigation view, ~60° pitch (map convention: 0° = straight down), slightly offset to the right
        p = [loco.x - fx * 78 + sx * 12, 66, loco.z - fz * 78 + sz * 12]
        q = [loco.x + fx * 28, 2, loco.z + fz * 28]
    }
    const smooth = !first.current
    c.setLookAt(p[0], p[1], p[2], q[0], q[1], q[2], smooth)
    first.current = false
  })

  return (
    <CameraControls
      ref={ctl}
      makeDefault
      smoothTime={reduced ? 0.05 : 0.55}
      draggingSmoothTime={0.15}
      minDistance={12}
      maxDistance={700}
      maxPolarAngle={Math.PI * 0.46}
    />
  )
}
