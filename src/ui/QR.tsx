import { useMemo } from 'react'
import { renderSVG } from 'uqr'

/** QR code as inline SVG (dark on light so every phone camera reads it, in both themes). */
export function QR({ text, label }: { text: string; label: string }) {
  const svg = useMemo(() => renderSVG(text, { ecc: 'M', border: 2, whiteColor: '#ECE8DF', blackColor: '#0E0F0D' }), [text])
  return <div className="qr" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />
}
