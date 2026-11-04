// 3D train view (lazy-loaded chunk). A stylised map world with the chosen train, eased to the live position.
// No playback controls: it only ever shows where the train is now.
import { useEffect, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Run } from '../lib/network'
import { useApp } from '../state/store'
import { setRide, drive, useDemo } from './state'
import { prepareWorld, disposeWorldGPU } from './world'
import { SkyAndLight, Ground, Track, Scenery, Bridges, Crossings, TrackLights, Stations } from './scene/World'
import { Train } from './scene/Train'
import { CameraDirector } from './scene/CameraDirector'

type Live = { km: number; kmh: number; standing: boolean }

function Driver({ live }: { live: React.MutableRefObject<Live> }) {
  useFrame((_, dt) => drive(dt, live.current.km, live.current.kmh, live.current.standing))
  return null
}

export default function View3D({ run, km, kmh, standing }: { run: Run; km: number; kmh: number; standing: boolean }) {
  const tier = useApp((s) => s.tier)
  const day = useApp((s) => s.day)
  const live = useRef<Live>({ km, kmh, standing })
  live.current = { km, kmh, standing }
  const texSize = tier === 'high' ? 2048 : 1024
  const [ready, setReady] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    prepareWorld(texSize)
    setRide(run, km)
    setReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id, texSize])
  useEffect(() => { useDemo.getState().set({ dayNight: day ? 1 : 0, cam: 'follow' }) }, [day])
  useEffect(() => () => disposeWorldGPU(), [])
  // stop rendering while scrolled off screen
  useEffect(() => {
    const el = host.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div ref={host} className="v3d">
      {ready && (
        <Canvas
          frameloop={visible ? 'always' : 'never'}
          dpr={[1, tier === 'high' ? 1.75 : 1.25]}
          shadows={tier === 'high'}
          camera={{ fov: 40, near: 1, far: 6000, position: [0, 120, 160] }}
          gl={{ antialias: tier === 'high', powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
          resize={{ offsetSize: true, scroll: false }}
        >
          <Driver live={live} />
          <SkyAndLight shadows={tier === 'high'} />
          <Ground texSize={texSize} />
          <Track />
          <Scenery />
          <Bridges />
          <Crossings />
          <TrackLights />
          <Stations />
          <Train />
          <CameraDirector />
        </Canvas>
      )}
    </div>
  )
}
