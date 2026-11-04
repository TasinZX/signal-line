// Opened from the QR code on a computer (#/pair?code=…): start sharing the current trip with it.
import { useEffect } from 'react'
import { parseCode } from '../core/share'
import { useRide } from '../state/ride'
import { startShare, ensureTracking } from '../core/session'

export function Pair({ query }: { query: string }) {
  useEffect(() => {
    const code = parseCode(query)
    const { runId } = useRide.getState()
    if (!code) { location.replace('#/'); return }
    if (runId) {
      ensureTracking()
      startShare(code)
      location.replace('#/ride/live')
    } else {
      useRide.getState().set({ pendingCode: code })
      location.replace('#/ride')
    }
  }, [query])
  return null
}
