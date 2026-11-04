// App-wide UI state (Zustand). Read with selectors: useApp((s) => s.lang).
import { create } from 'zustand'

export type Lang = 'en' | 'bn'
export type Tier = 'high' | 'low'

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('sl-lang')
    if (saved === 'en' || saved === 'bn') return saved
  } catch { /* private mode */ }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('bn') ? 'bn' : 'en'
}

function initialTier(): Tier {
  if (typeof window === 'undefined') return 'low'
  const cores = navigator.hardwareConcurrency ?? 4
  const mem = (navigator as any).deviceMemory ?? 4
  const coarse = window.matchMedia?.('(pointer: coarse)').matches
  return coarse || cores <= 4 || mem <= 4 ? 'low' : 'high'
}

type State = {
  lang: Lang
  /** true between sunrise and sunset in Bangladesh (set by useAutoTheme) */
  day: boolean
  reducedMotion: boolean
  tier: Tier
  online: boolean
  set: (p: Partial<State>) => void
  setLang: (l: Lang) => void
}

export const useApp = create<State>((set) => ({
  lang: initialLang(),
  day: true,
  reducedMotion: typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  tier: initialTier(),
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  set: (p) => set(p),
  setLang: (l) => {
    try { localStorage.setItem('sl-lang', l) } catch { /* private mode */ }
    set({ lang: l })
  },
}))
