// Writes lat/lon along T709 (every 0.25 km) for the browser tests.
import { writeFileSync } from 'node:fs'
import { network } from '../src/lib/network'
import { unproject } from '../src/lib/geo'
const run = network.runById.get('T709')!
const pts = []
for (let km = 0; km <= run.path.length; km += 0.25) {
  const p = run.path.at(km)
  const { lat, lon } = unproject(p.x, p.z)
  pts.push({ km: +km.toFixed(2), lat, lon })
}
writeFileSync('test/t709.json', JSON.stringify({ length: run.path.length, stops: run.stops, pts }))
console.log('points', pts.length, 'length', run.path.length.toFixed(1), 'dep', run.stops[0].dep, 'arr', run.stops.at(-1)!.arr)
