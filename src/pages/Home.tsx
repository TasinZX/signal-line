import { useT, num } from '../core/i18n'
import { useApp } from '../state/store'
import { useRide } from '../state/ride'
import { network } from '../lib/network'
import { Header, OfflineBanner } from '../ui/bits'

export function Home() {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const runId = useRide((s) => s.runId)
  const run = runId ? network.runById.get(runId) : undefined
  const desktop = typeof window !== 'undefined' && window.matchMedia('(pointer: fine) and (min-width: 900px)').matches
  const rideCard = (
    <a className="choice" href={run ? '#/ride/live' : '#/ride'}>
      <span className="choice-k">01</span>
      <strong>{t.ride}</strong>
      <span className="muted">{run ? `${lang === 'bn' ? run.nameBn : run.nameEn}${run.trainNo ? ' ' + num(run.trainNo, lang) : ''}` : t.rideSub}</span>
      <span className="arrow" aria-hidden="true">→</span>
    </a>
  )
  const watchCard = (
    <a className="choice" href="#/watch">
      <span className="choice-k">02</span>
      <strong>{t.watch}</strong>
      <span className="muted">{t.watchSub}</span>
      <span className="arrow" aria-hidden="true">→</span>
    </a>
  )
  return (
    <div className="page">
      <Header />
      <main className="home">
        <OfflineBanner />
        <h1 className="hero">{t.tagline}</h1>
        <div className="choices">
          {desktop ? <>{watchCard}{rideCard}</> : <>{rideCard}{watchCard}</>}
        </div>
      </main>
    </div>
  )
}
