import { useEffect, useMemo, useState } from 'react'
import { useT, num, clock } from '../core/i18n'
import { useApp } from '../state/store'
import { useRide } from '../state/ride'
import { ranked, stationName, type Status } from '../core/trains'
import { startRide } from '../core/session'
import { project } from '../lib/geo'
import { Banner, Header, OfflineBanner } from '../ui/bits'

export function Pick() {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const bn = lang === 'bn'
  const pending = useRide((s) => s.pendingCode)
  const [q, setQ] = useState('')
  const [near, setNear] = useState<{ x: number; z: number } | undefined>()
  const [now, setNow] = useState(Date.now())

  // one quick, low-power location read to put the train you're on at the top (no waiting for it)
  useEffect(() => {
    if (!('geolocation' in navigator) || !window.isSecureContext) return
    navigator.geolocation.getCurrentPosition(
      (p) => setNear(project(p.coords.longitude, p.coords.latitude)),
      () => {},
      { enableHighAccuracy: false, maximumAge: 120_000, timeout: 8000 },
    )
  }, [])
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id) }, [])

  const list = useMemo(() => ranked(now, near), [now, near])
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return list
    return list.filter(({ choice: c }) =>
      String(c.number ?? '').includes(s) || c.nameEn.toLowerCase().includes(s) || c.nameBn.includes(q.trim()) ||
      stationName(c.fromId, false).toLowerCase().includes(s) || stationName(c.toId, false).toLowerCase().includes(s) ||
      stationName(c.fromId, true).includes(q.trim()) || stationName(c.toId, true).includes(q.trim()))
  }, [list, q])

  const label: Record<Status, string> = { running: t.running, soon: t.soon, later: t.later, done: t.done, off: t.off }
  const pick = (id: string) => { startRide(id); location.hash = '#/ride/live' }

  return (
    <div className="page">
      <Header back={{ label: t.back, href: '#/' }} />
      <main className="pick">
        <OfflineBanner />
        {pending && <Banner tone="info">{t.pickFirst}</Banner>}
        <h1>{t.pickTitle}</h1>
        <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
        {filtered.length === 0 && <p className="muted">{t.noMatch}</p>}
        <ul className="trains">
          {filtered.map(({ choice: c, run, status, nearKm }) => (
            <li key={c.id}>
              <button type="button" className="train-row" onClick={() => pick(c.id)}>
                <span className="tr-main">
                  <strong>{bn ? c.nameBn : c.nameEn}{c.number ? ' ' + num(c.number, lang) : ''}</strong>
                  <span className="muted">{stationName(c.fromId, bn)} → {stationName(c.toId, bn)}</span>
                </span>
                <span className="tr-side">
                  <span className={`chip ${nearKm < 3 ? 'near' : status}`}>{nearKm < 3 ? t.nearYou : label[status]}</span>
                  <span className="muted">{t.departs} {clock(run.stops[0].dep, lang)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </main>
    </div>
  )
}
