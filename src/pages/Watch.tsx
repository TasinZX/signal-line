import { useEffect, useState } from 'react'
import { network } from '../lib/network'
import { useT, ago } from '../core/i18n'
import { useApp } from '../state/store'
import { useWatch, startWatching, stopWatching, renewCode } from '../state/watch'
import { deadReckon, view as makeView } from '../core/live'
import { prettyCode } from '../core/share'
import { Banner, Header } from '../ui/bits'
import { LiveView } from '../ui/LiveView'
import { QR } from '../ui/QR'

/** How long without any message before we say the connection is lost (phone heartbeats every ≤3 min). */
const LOST_MS = 4 * 60_000
const APP_URL = ((import.meta.env.VITE_APP_URL as string | undefined) || '').replace(/\/$/, '')

export function Watch() {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const online = useApp((s) => s.online)
  const code = useWatch((s) => s.code)
  const link = useWatch((s) => s.link)
  const snap = useWatch((s) => s.snap)
  const fixAt = useWatch((s) => s.fixAt)
  const heardAt = useWatch((s) => s.heardAt)
  const stopped = useWatch((s) => s.stopped)
  const [now, setNow] = useState(Date.now())

  useEffect(() => { startWatching(); return () => stopWatching() }, [code])
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])

  const base = APP_URL || `${location.origin}${location.pathname}`
  const pairUrl = `${base}#/pair?code=${code}`
  const run = snap ? network.runById.get(snap.run) : undefined
  const lost = !!snap && !stopped && now - heardAt > LOST_MS

  const linkBanner = !online ? <Banner tone="warn">{t.pcOffline}</Banner>
    : link === 'reconnecting' ? <Banner tone="warn">{t.reconnecting}</Banner>
    : null

  if (!snap || !run) {
    return (
      <div className="page">
        <Header back={{ label: t.back, href: '#/' }} />
        <main className="watch-pair">
          <div className="pair-text">
            <h1>{t.watchTitle}</h1>
            <p>{t.watchHow}</p>
            {linkBanner}
            <p className="muted">{t.orType}</p>
            <p className="code" aria-label={code.split('').join(' ')}>{prettyCode(code)}</p>
            <p className="wait"><i aria-hidden="true" className={link === 'open' ? 'on' : ''} />{link === 'open' ? t.waitingPhone : t.connecting}</p>
            <button type="button" className="btn btn-sm" onClick={renewCode}>{t.newCode}</button>
            <p className="muted small only-touch">{t.watchOnPhone}</p>
          </div>
          <QR text={pairUrl} label={prettyCode(code)} />
        </main>
      </div>
    )
  }

  const age = now - fixAt
  const est = deadReckon(run, snap, age)
  const v = makeView(run, snap, now, age, est)
  return (
    <div className="page">
      <Header back={{ label: t.back, href: '#/' }} />
      <main>
        <LiveView
          run={run}
          v={v}
          kmh={snap.kmh}
          banners={
            <>
              {linkBanner}
              {stopped ? <Banner tone="warn">{t.phoneStopped}</Banner>
                : lost ? <Banner tone="warn">{t.lost(ago((now - heardAt) / 1000, lang))}</Banner>
                : <p className="live-src"><i aria-hidden="true" />{t.sharedFrom} · {t.updated(ago(age / 1000, lang))}</p>}
            </>
          }
          headline={v.kind === 'waiting-fix' ? <div className="state"><h1 className="pulse-text">{t.finding}</h1></div> : undefined}
          actions={stopped || lost ? <button type="button" className="btn" onClick={renewCode}>{t.newCode}</button> : undefined}
        />
      </main>
    </div>
  )
}
