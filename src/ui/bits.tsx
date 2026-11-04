// Small shared pieces: square buttons, segmented toggles, header, banners, badges, progress line.
import type { ReactNode } from 'react'
import { useApp } from '../state/store'
import { useT, num } from '../core/i18n'
import { useInstall, isStandalone } from '../core/device'
import type { Run } from '../lib/network'

export function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="mark" aria-hidden="true">
      <path d="M3 18 C 9 17, 10 7, 21 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="14" cy="9.6" r="2.4" fill="var(--accent)" />
    </svg>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; label: string; lang?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} lang={o.lang} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  )
}

export function Header({ back }: { back?: { label: string; href: string } }) {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const setLang = useApp((s) => s.setLang)
  const canInstall = useInstall((s) => s.canInstall)
  const prompt = useInstall((s) => s.prompt)
  return (
    <header className="top">
      {back ? (
        <a className="back" href={back.href}><span aria-hidden="true">←</span> {back.label}</a>
      ) : (
        <a className="brand" href="#/"><Mark /><span>{t.brand}</span></a>
      )}
      <div className="top-r">
        {canInstall && !isStandalone() && <button type="button" className="btn btn-sm" onClick={prompt}>{t.install}</button>}
        <Seg label="Language" value={lang} onChange={setLang} options={[{ v: 'en', label: 'EN' }, { v: 'bn', label: 'বাং', lang: 'bn' }]} />
      </div>
    </header>
  )
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children: ReactNode }) {
  return <div className={`banner ${tone}`} role="status">{children}</div>
}

export function OfflineBanner() {
  const online = useApp((s) => s.online)
  const t = useT()
  if (online) return null
  return <Banner tone="info">{t.offline}</Banner>
}

export function DelayBadge({ delay }: { delay: number | null }) {
  const t = useT()
  const lang = useApp((s) => s.lang)
  if (delay == null) return null
  const d = Math.round(delay)
  const late = d > 2
  const text = Math.abs(d) <= 2 ? t.onTime : d > 0 ? t.late(num(d, lang)) : t.early(num(-d, lang))
  return <span className={`badge ${late ? 'late' : 'ok'}`}>{text}</span>
}

/** Route line with a square per stop and the train. */
export function Progress({ run, progress }: { run: Run; progress: number }) {
  const total = run.path.length
  return (
    <div className="prog" aria-hidden="true">
      <div className="prog-line" />
      <div className="prog-done" style={{ transform: `scaleX(${progress})` }} />
      {run.stops.map((s) => (
        <i key={s.stationId} className={s.km / total <= progress + 1e-4 ? 'passed' : ''} style={{ left: `${(s.km / total) * 100}%` }} />
      ))}
      <b style={{ left: `${progress * 100}%` }} />
    </div>
  )
}
