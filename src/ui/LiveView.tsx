// The live train screen, shared by the phone (ride) and the computer (watch).
import { lazy, Suspense, type ReactNode } from 'react'
import type { Run } from '../lib/network'
import type { View } from '../core/live'
import { useT, num, clock, ago } from '../core/i18n'
import { useApp } from '../state/store'
import { useRide } from '../state/ride'
import { stationName } from '../core/trains'
import { DelayBadge, Progress, Seg } from './bits'
import { TopMap } from './TopMap'

const View3D = lazy(() => import('../three/View3D'))

type Props = {
  run: Run
  v: View
  kmh: number
  banners?: ReactNode
  actions?: ReactNode
  /** replaces the headline (e.g. "Finding your position…") */
  headline?: ReactNode
}

export function LiveView({ run, v, kmh, banners, actions, headline }: Props) {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const bn = lang === 'bn'
  const view = useRide((s) => s.view)
  const zoom = useRide((s) => s.zoom)
  const set = useRide((s) => s.set)
  const name = `${bn ? run.nameBn : run.nameEn}${run.trainNo ? ' ' + num(run.trainNo, lang) : ''}`
  const showNumbers = v.kind === 'moving' || v.kind === 'at' || v.kind === 'before'

  return (
    <div className="live">
      <section className="live-info">
        <p className="kicker">
          <span className="kicker-name">{name}</span>
          <span className="kicker-route">{stationName(run.fromId, bn)} → {stationName(run.toId, bn)}</span>
        </p>
        {banners}
        <div className="headline">
          {headline ?? (
            <>
              <h1 className={v.rough ? 'rough' : ''}>{v.place ? (bn ? v.place.bn : v.place.en) : ''}</h1>
              <div className="chips">
                {v.kind !== 'before' && <DelayBadge delay={v.delayMin} />}
                {v.rough && v.kind !== 'arrived' && <span className="badge muted">{v.stale ? t.lastUpdate(ago(v.ageSec, lang)) : t.rough}</span>}
              </div>
            </>
          )}
        </div>

        {showNumbers && v.next && (
          <div className="next">
            <div className="next-l">
              <span className="label">{v.kind === 'before' ? t.departs : t.next}</span>
              <strong>{v.kind === 'before' ? stationName(run.stops[0].stationId, bn) : (bn ? v.next.bn : v.next.en)}</strong>
            </div>
            {v.etaMin != null && (
              <div className="next-r">
                <strong className="eta">{v.etaMin <= 0 ? t.now : t.inMin(num(v.etaMin, lang))}</strong>
                {v.etaClock != null && <span className="label">{t.expected(clock(v.etaClock, lang))}</span>}
              </div>
            )}
          </div>
        )}

        <div className="route">
          <Progress run={run} progress={v.progress} />
          <div className="route-ends">
            <span>{stationName(run.stops[0].stationId, bn)}</span>
            <span>{num(Math.round(v.km), lang)} / {num(Math.round(run.path.length), lang)} {t.km}</span>
            <span>{stationName(run.stops[run.stops.length - 1].stationId, bn)}</span>
          </div>
        </div>
        {actions && <div className="actions">{actions}</div>}
      </section>

      <section className="viz" aria-label={t.map}>
        <div className="viz-bar">
          <Seg label={t.map} value={view} onChange={(x) => set({ view: x })} options={[{ v: 'map', label: t.map }, { v: '3d', label: t.view3d }]} />
          {view === 'map' && <Seg label={t.map} value={zoom} onChange={(x) => set({ zoom: x })} options={[{ v: 'near', label: t.routeNear }, { v: 'all', label: t.routeAll }]} />}
        </div>
        <div className="viz-stage">
          {view === 'map' ? (
            <TopMap run={run} km={v.km} zoom={zoom} dim={v.kind === 'waiting-fix'} />
          ) : (
            <Suspense fallback={<div className="v3d v3d-wait" />}>
              <View3D run={run} km={v.km} kmh={v.kind === 'moving' ? kmh : 0} standing={v.kind !== 'moving'} />
            </Suspense>
          )}
        </div>
      </section>
    </div>
  )
}
