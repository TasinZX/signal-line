// Sunrise/sunset in Bangladesh (NOAA approximation, ±2 min) for the automatic day/night look.
const LAT = 23.81, LON = 90.41

/** Minutes after local midnight (Bangladesh time, UTC+6) of sunrise and sunset on a day of the year. */
export function riseSet(dayOfYear: number): [number, number] {
  const g = (2 * Math.PI / 365) * (dayOfYear - 1)
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const lat = (LAT * Math.PI) / 180
  const zen = (90.833 * Math.PI) / 180
  const cosHa = Math.min(1, Math.max(-1, Math.cos(zen) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)))
  const ha = (Math.acos(cosHa) * 180) / Math.PI
  const noon = 720 - 4 * LON - eq + 360
  return [noon - 4 * ha, noon + 4 * ha]
}

/** Bangladesh local time for an epoch ms: minutes since midnight and day of year. */
export function dhaka(ms: number) {
  const d = new Date(ms + 6 * 3600_000)
  const start = Date.UTC(d.getUTCFullYear(), 0, 1)
  return {
    min: d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60,
    dayOfYear: Math.floor((d.getTime() - start) / 86_400_000) + 1,
    weekday: d.getUTCDay(), // 0 = Sunday
  }
}

export function isDay(ms = Date.now()) {
  const { min, dayOfYear } = dhaka(ms)
  const [rise, set] = riseSet(dayOfYear)
  return min >= rise && min <= set
}
