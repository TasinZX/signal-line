// Location fixes from the phone (works without internet). Feeds the tracker; reports a plain status.
import type { Fix } from './tracker'
import type { GeoStatus } from '../state/ride'

export type GeoHandle = { stop: () => void; retry: () => void }

export function watchLocation(onFix: (f: Fix) => void, onStatus: (s: GeoStatus) => void): GeoHandle {
  if (!window.isSecureContext) { onStatus('insecure'); return { stop() {}, retry() {} } }
  if (!('geolocation' in navigator)) { onStatus('unsupported'); return { stop() {}, retry() {} } }
  let id: number | null = null
  let gotFix = false
  const start = () => {
    if (id != null) navigator.geolocation.clearWatch(id)
    onStatus(gotFix ? 'ok' : 'asking')
    id = navigator.geolocation.watchPosition(
      (p) => {
        gotFix = true
        onStatus('ok')
        onFix({
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          acc: p.coords.accuracy,
          speed: p.coords.speed,
          t: Date.now(), // receive time (cached fixes are at most 5 s old)
        })
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) onStatus('denied')
        else if (e.code === e.POSITION_UNAVAILABLE) onStatus('unavailable')
        else onStatus(gotFix ? 'ok' : 'timeout') // timeouts after a fix just mean "no new fix yet"; staleness shows that
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    )
  }
  start()
  return {
    stop() { if (id != null) navigator.geolocation.clearWatch(id); id = null },
    retry: start,
  }
}
