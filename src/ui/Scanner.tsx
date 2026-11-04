// Camera QR scanner for the pairing code. Uses the browser's built-in detector when there is one,
// otherwise a small decoder (jsQR) loaded only when needed.
import { useEffect, useRef, useState } from 'react'
import { useT } from '../core/i18n'
import { parseCode } from '../core/share'

export function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const t = useT()
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let stopped = false
    let raf = 0
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (stopped) { stream.getTracks().forEach((tr) => tr.stop()); return }
        const v = video.current!
        v.srcObject = stream
        await v.play()
        const Detector = (window as any).BarcodeDetector
        let detector: any = null
        if (Detector) {
          try {
            const formats: string[] = await Detector.getSupportedFormats?.() ?? []
            if (formats.includes('qr_code')) detector = new Detector({ formats: ['qr_code'] })
          } catch { detector = null }
        }
        const jsQR = detector ? null : (await import('jsqr')).default
        let last = 0
        const tick = async (ts: number) => {
          if (stopped) return
          raf = requestAnimationFrame(tick)
          if (ts - last < 180 || v.readyState < 2) return // ~5 scans a second is plenty
          last = ts
          let text: string | null = null
          try {
            if (detector) {
              const found = await detector.detect(v)
              text = found[0]?.rawValue ?? null
            } else if (jsQR && ctx) {
              const w = Math.min(640, v.videoWidth), h = Math.round((v.videoHeight / v.videoWidth) * w)
              canvas.width = w; canvas.height = h
              ctx.drawImage(v, 0, 0, w, h)
              const img = ctx.getImageData(0, 0, w, h)
              text = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' })?.data ?? null
            }
          } catch { /* frame not ready */ }
          const code = text ? parseCode(text) : null
          if (code) { stopped = true; cancelAnimationFrame(raf); onCode(code) }
        }
        raf = requestAnimationFrame(tick)
      } catch {
        setFailed(true)
      }
    })()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((tr) => tr.stop())
    }
  }, [onCode])

  return (
    <div className="scanner">
      {failed ? <p className="muted">{t.cameraNo}</p> : (
        <>
          <video ref={video} playsInline muted aria-label={t.pointCamera} />
          <p className="muted">{t.pointCamera}</p>
        </>
      )}
      <button type="button" className="btn" onClick={onClose}>{t.cancel}</button>
    </div>
  )
}
