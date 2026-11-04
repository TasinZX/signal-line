// Phone: pair with a computer by scanning its code (or typing it), then show the sharing status.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT, ago } from '../core/i18n'
import { useApp } from '../state/store'
import { useRide } from '../state/ride'
import { parseCode, prettyCode } from '../core/share'
import { startShare, stopShare } from '../core/session'
import { Scanner } from './Scanner'

export function ShareSheet({ onClose }: { onClose: () => void }) {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const code = useRide((s) => s.shareCode)
  const state = useRide((s) => s.share)
  const watcherAt = useRide((s) => s.watcherAt)
  const lastSentAt = useRide((s) => s.lastSentAt)
  const [input, setInput] = useState('')
  const [err, setErr] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [, tick] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(id) }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    box.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const go = useCallback((c: string) => { setScanning(false); setErr(false); startShare(c) }, [])
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const c = parseCode(input)
    if (!c) { setErr(true); return }
    go(c)
  }
  const watching = Date.now() - watcherAt < 5 * 60_000

  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={t.shareTitle} onClick={onClose}>
      <div className="sheet" ref={box} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t.shareTitle}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label={t.close}>×</button>
        </div>
        {code ? (
          <>
            <div className={`share-state ${state}`}>
              <i aria-hidden="true" />
              <div>
                <strong>{state === 'live' ? (watching ? t.computerWatching : t.sharing) : state === 'offline' ? t.pausedOffline : state === 'busy' ? t.busy : state === 'retry' ? t.retry : t.connecting}</strong>
                <span className="muted">
                  {prettyCode(code)}
                  {state === 'live' && lastSentAt > 0 ? ` · ${t.updated(ago((Date.now() - lastSentAt) / 1000, lang))}` : ''}
                  {state === 'live' && !watching ? ` · ${t.waitingComputer}` : ''}
                </span>
              </div>
            </div>
            <p className="muted small">{t.sharePrivacy}</p>
            <button type="button" className="btn" onClick={() => stopShare()}>{t.stopSharing}</button>
          </>
        ) : scanning ? (
          <Scanner onCode={go} onClose={() => setScanning(false)} />
        ) : (
          <>
            <ol className="steps">{t.shareSteps.map((s) => <li key={s}>{s}</li>)}</ol>
            <button type="button" className="btn btn-primary btn-wide" onClick={() => setScanning(true)}>{t.scan}</button>
            <form className="code-form" onSubmit={submit}>
              <label htmlFor="pair-code">{t.codeLabel}</label>
              <div className="code-row">
                <input id="pair-code" value={input} onChange={(e) => { setInput(e.target.value); setErr(false) }} placeholder={t.codePh}
                  autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text" maxLength={20} />
                <button type="submit" className="btn">{t.connect}</button>
              </div>
              {err && <p className="err">{t.badCode}</p>}
            </form>
            <p className="muted small">{t.sharePrivacy}</p>
          </>
        )}
      </div>
    </div>
  )
}
