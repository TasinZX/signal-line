import { useEffect, useState } from 'react'
import { network } from '../lib/network'
import { useT } from '../core/i18n'
import { useRide } from '../state/ride'
import { useApp } from '../state/store'
import { view as makeView } from '../core/live'
import { ensureTracking, retryLocation, stopRide } from '../core/session'
import { Banner, Header, OfflineBanner } from '../ui/bits'
import { LiveView } from '../ui/LiveView'
import { ShareSheet } from '../ui/ShareSheet'

export function Ride() {
  const t = useT()
  const runId = useRide((s) => s.runId)
  const snap = useRide((s) => s.snap)
  const geo = useRide((s) => s.geo)
  const share = useRide((s) => s.share)
  const watcherAt = useRide((s) => s.watcherAt)
  const day = useApp((s) => s.day)
  const [sheet, setSheet] = useState(false)
  const [now, setNow] = useState(Date.now())
  const run = runId ? network.runById.get(runId) : undefined

  useEffect(() => { if (run) ensureTracking() }, [run])
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(id) }, [])
  useEffect(() => { if (!run) location.replace('#/ride') }, [run])
  if (!run) return null

  const v = makeView(run, snap, now)
  const problem = geo === 'denied' || geo === 'unavailable' || geo === 'insecure' || geo === 'unsupported'

  let headline: React.ReactNode = undefined
  if (problem && (!snap || snap.q === 'waiting' || v.stale)) {
    const map = {
      denied: [t.deniedTitle, t.deniedSub, t.deniedHow],
      unavailable: [t.unavailableTitle, t.unavailableSub, ''],
      insecure: [t.insecureTitle, t.insecureSub, ''],
      unsupported: [t.unsupported, '', ''],
    } as const
    const [h, sub, how] = map[geo as keyof typeof map]
    headline = (
      <div className="state">
        <h1>{h}</h1>
        {sub && <p>{sub}</p>}
        {how && <p className="muted small">{how}</p>}
        {(geo === 'denied' || geo === 'unavailable') && <button type="button" className="btn btn-primary" onClick={retryLocation}>{t.tryAgain}</button>}
      </div>
    )
  } else if (v.kind === 'waiting-fix') {
    headline = (
      <div className="state">
        <h1 className="pulse-text">{t.finding}</h1>
        <p className="muted">{t.findingSub}</p>
      </div>
    )
  } else if (v.kind === 'away') {
    headline = (
      <div className="state">
        <h1>{t.awayTitle}</h1>
        <p className="muted">{t.awaySub}</p>
        <a className="btn" href="#/ride">{t.changeTrain}</a>
      </div>
    )
  }

  const watching = now - watcherAt < 5 * 60_000
  const banners = (
    <>
      <OfflineBanner />
      {share !== 'off' && (
        <button type="button" className={`share-pill ${share}`} onClick={() => setSheet(true)}>
          <i aria-hidden="true" />{share === 'live' ? (watching ? t.computerWatching : t.sharing) : share === 'offline' ? t.pausedOffline : share === 'busy' ? t.busy : share === 'retry' ? t.retry : t.connecting}
        </button>
      )}
      {v.kind === 'arrived' && <Banner tone="ok">{t.arrived}</Banner>}
    </>
  )

  return (
    <div className={`page ride ${day ? '' : 'night'}`}>
      <Header back={{ label: t.back, href: '#/' }} />
      <main>
        <LiveView
          run={run}
          v={v}
          kmh={snap?.kmh ?? 0}
          headline={headline}
          banners={banners}
          actions={
            <>
              <button type="button" className="btn btn-primary" onClick={() => setSheet(true)}>{t.share}</button>
              <a className="btn" href="#/ride">{t.changeTrain}</a>
              <button type="button" className="btn" onClick={() => { stopRide(); location.hash = '#/' }}>{t.stop}</button>
            </>
          }
        />
        <p className="muted small hint">{t.keepOpen}</p>
      </main>
      {sheet && <ShareSheet onClose={() => setSheet(false)} />}
    </div>
  )
}
