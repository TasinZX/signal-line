import { useEffect, useState } from 'react'
import { useApp } from './state/store'
import { isDay } from './core/sun'
import { Home } from './pages/Home'
import { Pick } from './pages/Pick'
import { Ride } from './pages/Ride'
import { Watch } from './pages/Watch'
import { Pair } from './pages/Pair'

function useHash() {
  const [h, setH] = useState(location.hash || '#/')
  useEffect(() => {
    const on = () => { setH(location.hash || '#/'); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return h
}

/** Day or night from the real sun in Bangladesh, rechecked every minute. No manual switch. */
function useAutoTheme() {
  const day = useApp((s) => s.day)
  const set = useApp((s) => s.set)
  useEffect(() => {
    const tick = () => set({ day: isDay() })
    tick()
    const id = setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [set])
  useEffect(() => {
    document.documentElement.dataset.theme = day ? 'day' : 'night'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', day ? '#ECE8DF' : '#0E0F0D')
  }, [day])
}

export default function App() {
  const hash = useHash()
  const lang = useApp((s) => s.lang)
  useAutoTheme()
  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const [path, query = ''] = hash.slice(1).split('?')
  let page
  switch (path) {
    case '/ride': page = <Pick />; break
    case '/ride/live': page = <Ride />; break
    case '/watch': page = <Watch />; break
    case '/pair': page = <Pair query={query} />; break
    default: page = <Home />
  }
  return <div className={`app ${lang === 'bn' ? 'lang-bn' : ''}`} key={path}>{page}</div>
}
