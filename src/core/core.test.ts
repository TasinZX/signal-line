import { describe, it, expect } from 'vitest'
import { network } from '../lib/network'
import { unproject } from '../lib/geo'
import { Tracker, type Fix } from './tracker'
import { view, describePlace, deadReckon } from './live'
import { newCode, parseCode, prettyCode, deriveKeys, seal, open } from './share'
import { serviceMin, runFor, choiceById, CHOICES, ranked } from './trains'
import { riseSet, dhaka } from './sun'

const run = network.runById.get('T709')!

/** A fix on the route at km, pushed sideways by `off` km, with accuracy acc (m), at time ms. */
function fixAt(km: number, t: number, acc = 15, off = 0, speed: number | null = null): Fix {
  const p = run.path.at(km)
  const { lat, lon } = unproject(p.x + Math.cos(p.heading) * off, p.z - Math.sin(p.heading) * off)
  return { lat, lon, acc, speed, t }
}
/** epoch ms for a Dhaka clock time (minutes) on a fixed day */
const DAY = Date.UTC(2026, 10, 4) - 6 * 3600_000
const at = (min: number) => DAY + min * 60_000

describe('tracker', () => {
  it('follows a clean ride and reads the delay', () => {
    const tr = new Tracker(run)
    const delay = 18
    let snap
    for (let t = run.stops[0].dep + 5; t < run.stops[0].dep + 200; t += 0.25) {
      // where the timetable says the train is, `delay` minutes ago
      const stops = run.stops
      let km = 0
      const tt = t - delay
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i], b = stops[i + 1]
        if (tt >= a.dep && tt <= b.arr) { km = a.km + (b.km - a.km) * (tt - a.dep) / Math.max(b.arr - a.dep, 1e-6); break }
        if (tt > b.arr && tt <= b.dep) { km = b.km; break }
      }
      snap = tr.push(fixAt(km, at(t), 12, (Math.random() - 0.5) * 0.04))
      expect(Math.abs(snap.km - km)).toBeLessThan(1.5)
    }
    expect(snap!.q).toBe('ok')
    expect(Math.abs(snap!.delay! - delay)).toBeLessThan(4)
  })

  it('never moves backward on a single noisy fix', () => {
    const tr = new Tracker(run)
    tr.push(fixAt(50, at(500)))
    tr.push(fixAt(50.5, at(500.5)))
    const s = tr.push(fixAt(48, at(501)))
    expect(s.km).toBeGreaterThanOrEqual(50.39)
  })

  it('re-locks after 4 consistent fixes behind (wrong first guess)', () => {
    const tr = new Tracker(run)
    tr.push(fixAt(80, at(500)))
    let s = tr.push(fixAt(60, at(501)))
    for (let i = 0; i < 4; i++) s = tr.push(fixAt(60 + i * 0.1, at(502 + i)))
    expect(s.km).toBeLessThan(62)
  })

  it('flags rough fixes and ignores useless ones', () => {
    const tr = new Tracker(run)
    expect(tr.push(fixAt(40, at(500), 400)).q).toBe('low')
    const before = tr.snap()
    const after = tr.push(fixAt(90, at(501), 5000))
    expect(after.km).toBe(before.km)
  })

  it('says "away" when far from the route', () => {
    const tr = new Tracker(run)
    expect(tr.push(fixAt(40, at(500), 20, 12)).q).toBe('away')
  })
})

describe('live view', () => {
  it('names places plainly', () => {
    const bhairab = run.stops.find((s) => s.stationId === 'bhairab')!
    expect(describePlace(run, bhairab.km + 1, false).en).toBe('Near Bhairab Bazar')
    expect(describePlace(run, bhairab.km, true).en).toBe('At Bhairab Bazar')
    expect(describePlace(run, bhairab.km + 9, false).en.startsWith('Between')).toBe(true)
  })

  it('hides ETA when the data is stale or rough', () => {
    const tr = new Tracker(run)
    const s = tr.push(fixAt(60, at(600)))
    const fresh = view(run, s, at(600.2))
    expect(fresh.etaMin).not.toBeNull()
    const old = view(run, s, at(603))
    expect(old.stale).toBe(true)
    expect(old.etaMin).toBeNull()
  })

  it('shows "waiting" with no fix and "before" at the origin before departure', () => {
    expect(view(run, null).kind).toBe('waiting-fix')
    const tr = new Tracker(run)
    const s = tr.push(fixAt(0.05, at(run.stops[0].dep - 20), 15, 0, 0))
    expect(view(run, s, at(run.stops[0].dep - 20)).kind).toBe('before')
  })

  it('dead reckoning never passes the next stop or goes backward', () => {
    const s = { v: 1 as const, run: run.id, km: 30, kmh: 80, acc: 10, delay: 0, q: 'ok' as const, t: 0 }
    const next = run.stops.find((x) => x.km > 30.3)!
    expect(deadReckon(run, s, 3_600_000)).toBeLessThanOrEqual(next.km)
    expect(deadReckon(run, s, 60_000)).toBeGreaterThan(30)
    expect(deadReckon(run, { ...s, kmh: 0 }, 60_000)).toBe(30)
  })
})

describe('share', () => {
  it('codes are 10 readable characters and parse back from links', () => {
    const c = newCode()
    expect(c).toMatch(/^[2-9A-HJKMNP-Z]{10}$/)
    expect(parseCode(prettyCode(c).toLowerCase())).toBe(c)
    expect(parseCode(`https://x.app/#/pair?code=${c}`)).toBe(c)
    expect(parseCode('short')).toBeNull()
  })

  it('encrypts so only the same code can read it', async () => {
    const a = await deriveKeys('ABCDEFGH23')
    const b = await deriveKeys('ABCDEFGH23')
    const c = await deriveKeys('ABCDEFGH24')
    expect(a.topic).toBe(b.topic)
    expect(a.topic).not.toBe(c.topic)
    const text = await seal(a, { hello: 'world' })
    expect(text).not.toContain('hello')
    expect(await open(b, text)).toEqual({ hello: 'world' })
    expect(await open(c, text)).toBeNull()
  })
})

describe('trains', () => {
  it('has intercity trains and metro/commuter groups', () => {
    expect(CHOICES.some((c) => c.id === 'T709')).toBe(true)
    expect(CHOICES.some((c) => c.kind === 'metro')).toBe(true)
  })
  it('overnight trains keep counting past midnight', () => {
    const night = network.runs.find((r) => r.kind === 'rail' && r.stops[r.stops.length - 1].arr > 1440)
    if (!night) return
    const svc = serviceMin(night, at(60)) // 01:00
    expect(svc).toBeGreaterThan(1440)
  })
  it('picks the metro run running now', () => {
    const metro = CHOICES.find((c) => c.kind === 'metro')!
    const r = runFor(choiceById.get(metro.id)!, at(9 * 60))
    expect(r.stops[0].dep).toBeLessThanOrEqual(9 * 60)
    expect(r.stops[r.stops.length - 1].arr).toBeGreaterThanOrEqual(9 * 60)
  })
  it('puts a train near the phone first', () => {
    const p = run.path.at(run.stops[3].km)
    const list = ranked(at((run.stops[3].arr + run.stops[3].dep) / 2), { x: p.x, z: p.z })
    expect(list[0].nearKm).toBeLessThan(3)
  })
})

describe('sun', () => {
  it('Dhaka sunrise/sunset are plausible', () => {
    const [rise, set] = riseSet(172)
    expect(rise).toBeGreaterThan(5 * 60)
    expect(rise).toBeLessThan(5 * 60 + 30)
    expect(set).toBeGreaterThan(18 * 60 + 30)
    expect(dhaka(Date.UTC(2026, 0, 1, 0, 0)).min).toBe(360)
  })
})
