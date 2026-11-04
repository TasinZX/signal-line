// Top-view map of the train's route (SVG, works offline). North up. Whole route or a close-up that follows the train.
import { memo, useMemo } from 'react'
import type { Run } from '../lib/network'
import { network } from '../lib/network'
import { useApp } from '../state/store'

const NEAR_W = 28 // km across in close-up

type Props = { run: Run; km: number; zoom: 'all' | 'near'; dim?: boolean }

export const TopMap = memo(function TopMap({ run, km, zoom, dim }: Props) {
  const lang = useApp((s) => s.lang)
  const geo = useMemo(() => {
    const pts = run.path.pts
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z) }
    const step = Math.max(1, Math.floor(pts.length / 900))
    let d = ''
    for (let i = 0; i < pts.length; i += step) d += `${i ? 'L' : 'M'}${pts[i].x.toFixed(3)} ${pts[i].z.toFixed(3)}`
    const last = pts[pts.length - 1]
    d += `L${last.x.toFixed(3)} ${last.z.toFixed(3)}`
    const stops = run.stops.map((s) => {
      const st = network.stations.get(s.stationId)!
      const p = run.path.at(s.km)
      return { id: s.stationId, km: s.km, x: p.x, z: p.z, en: st.nameEn, bn: st.nameBn }
    })
    return { d, stops, box: { minX, maxX, minZ, maxZ }, total: run.path.length, step }
  }, [run])

  // the part already travelled, as its own plain line (a dashed line on the whole route repaints slowly on phones)
  const doneKm = Math.round(km * 20) / 20
  const doneD = useMemo(() => {
    const { pts, cum } = run.path
    let d = ''
    for (let i = 0; i < pts.length && cum[i] < doneKm; i += geo.step) d += `${d ? 'L' : 'M'}${pts[i].x.toFixed(3)} ${pts[i].z.toFixed(3)}`
    if (!d) return ''
    const e = run.path.at(doneKm)
    return d + `L${e.x.toFixed(3)} ${e.z.toFixed(3)}`
  }, [run, geo.step, doneKm])

  const p = run.path.at(km)
  const { box } = geo
  const allW = Math.max(box.maxX - box.minX, box.maxZ - box.minZ, 10) * 1.15
  const W = zoom === 'near' ? NEAR_W : allW
  const cx = zoom === 'near' ? p.x : (box.minX + box.maxX) / 2
  const cz = zoom === 'near' ? p.z : (box.minZ + box.maxZ) / 2
  const s = W / 100 // 1 "screen unit" in km, for strokes and text
  const nextIdx = geo.stops.findIndex((st) => st.km > km + 0.3)

  // labels: first, last and next always; others in close-up, skipping any that would crowd an earlier label
  const labels: ((typeof geo.stops)[number] & { end: boolean })[] = []
  geo.stops.forEach((st, i) => {
    const important = i === 0 || i === geo.stops.length - 1 || i === nextIdx
    if (!important && zoom !== 'near') return
    // keep the whole label inside the view (approximate text width)
    const name = lang === 'bn' ? st.bn : st.en
    const textW = name.length * 3.6 * s * 0.62 + 2.4 * s
    const dx = st.x - cx, edge = W / 2 - 1.5 * s
    if (Math.abs(dx) > edge) return
    const right = dx + textW <= edge
    const left = dx - textW >= -edge
    if ((!right && !left) || Math.abs(st.z - cz) > W / 2 - 4 * s) return
    if (labels.some((l) => Math.hypot(l.x - st.x, l.z - st.z) < 9 * s)) return
    labels.push({ ...st, end: !right })
  })

  return (
    <svg className={`topmap ${dim ? 'dim' : ''}`} viewBox={`${-50 * s} ${-50 * s} ${100 * s} ${100 * s}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Route map">
      <g className="pan" style={{ transform: `translate(${-cx}px, ${-cz}px)` }}>
        <path d={geo.d} className="tm-route" strokeWidth={1.1 * s} />
        {doneD && <path d={doneD} className="tm-done" strokeWidth={1.6 * s} />}
        {geo.stops.map((st, i) => (
          <rect key={st.id} className={`tm-stop ${st.km <= km + 0.05 ? 'passed' : ''} ${i === nextIdx ? 'next' : ''}`}
            x={st.x - 1.1 * s} y={st.z - 1.1 * s} width={2.2 * s} height={2.2 * s} strokeWidth={0.5 * s} />
        ))}
        {labels.map((st) => (
          <text key={'l' + st.id} x={st.end ? st.x - 2.4 * s : st.x + 2.4 * s} y={st.z + 1.3 * s} textAnchor={st.end ? 'end' : 'start'} className={`tm-label ${lang === 'bn' ? 'bn' : ''}`} fontSize={3.6 * s}
            strokeWidth={0.9 * s}>{lang === 'bn' ? st.bn : st.en}</text>
        ))}
        <g className="tm-train" style={{ transform: `translate(${p.x}px, ${p.z}px)` }}>
          <circle r={4.5 * s} className="tm-pulse" />
          <rect x={-1.9 * s} y={-1.9 * s} width={3.8 * s} height={3.8 * s} strokeWidth={0.7 * s} />
        </g>
      </g>
    </svg>
  )
})
