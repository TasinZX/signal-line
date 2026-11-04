// "Share to PC": a short code links one phone to one PC. Everything sent is encrypted on the device
// (AES-GCM, key derived from the code with PBKDF2), so the free relay in the middle only sees scrambled text.
// Relay: ntfy.sh (free, no account, no key). Override with VITE_RELAY_URL (e.g. a self-hosted ntfy).

export const RELAY: string = (import.meta.env.VITE_RELAY_URL as string | undefined)?.replace(/\/$/, '') || 'https://ntfy.sh'

// no 0/O, 1/I/L: easy to read aloud and type
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const CODE_LEN = 10

export function newCode(): string {
  const b = new Uint8Array(CODE_LEN)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join('')
}

/** Accepts "abcd-efgh-jk", a full pairing link, or spaces; returns the 10-char code or null. */
export function parseCode(input: string): string | null {
  let s = input.trim()
  const m = s.match(/[?&#]code=([A-Za-z0-9-]+)/)
  if (m) s = m[1]
  s = s.toUpperCase().replace(/[^0-9A-Z]/g, '')
  if (s.length !== CODE_LEN) return null
  for (const ch of s) if (!ALPHABET.includes(ch)) return null
  return s
}

export const prettyCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`

export type Keys = { topic: string; key: CryptoKey }

const enc = new TextEncoder()
const dec = new TextDecoder()

export async function deriveKeys(code: string): Promise<Keys> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey', 'deriveBits'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode('signal-line/share/v1/key'), iterations: 150_000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode('signal-line/share/v1/topic'), iterations: 20_000, hash: 'SHA-256' }, base, 128,
  )
  const topic = 'sl1' + Array.from(new Uint8Array(bits), (x) => x.toString(16).padStart(2, '0')).join('')
  return { topic, key }
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function seal(keys: Keys, obj: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, keys.key, enc.encode(JSON.stringify(obj))))
  const out = new Uint8Array(iv.length + ct.length)
  out.set(iv)
  out.set(ct, iv.length)
  return b64(out)
}

export async function open<T>(keys: Keys, text: string): Promise<T | null> {
  try {
    const raw = unb64(text.trim())
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, keys.key, raw.slice(12))
    return JSON.parse(dec.decode(pt)) as T
  } catch {
    return null // not ours / tampered
  }
}

/** Messages on a pairing topic. */
export type Msg =
  | { type: 'hello'; from: string; at: number } // a PC is watching
  | { type: 'state'; from: string; sent: number; snap: import('./tracker').Snap } // a phone's position
  | { type: 'bye'; from: string } // the phone stopped sharing

export type PublishResult = 'ok' | 'offline' | 'busy' | 'error'

export async function publish(keys: Keys, msg: Msg): Promise<PublishResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  const body = await seal(keys, msg)
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 12_000)
  try {
    const r = await fetch(`${RELAY}/${keys.topic}`, { method: 'POST', body, signal: ctl.signal, cache: 'no-store' })
    if (r.ok) return 'ok'
    if (r.status === 429) return 'busy'
    return 'error'
  } catch {
    return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error'
  } finally {
    clearTimeout(timer)
  }
}

export type LinkState = 'connecting' | 'open' | 'reconnecting'

/**
 * Listen on the pairing topic (Server-Sent Events). Reconnects by itself; asks for the last few minutes
 * on (re)connect so a late PC still gets the latest position.
 */
export function subscribe(keys: Keys, onMsg: (m: Msg) => void, onState: (s: LinkState) => void) {
  let es: EventSource | null = null
  let closed = false
  let lastId = ''
  let lastEvent = Date.now()
  let retry: ReturnType<typeof setTimeout> | undefined
  const connect = () => {
    if (closed) return
    onState(es ? 'reconnecting' : 'connecting')
    const since = lastId || '10m'
    es = new EventSource(`${RELAY}/${keys.topic}/sse?since=${since}`)
    es.onopen = () => { lastEvent = Date.now(); onState('open') }
    es.onmessage = async (e) => {
      lastEvent = Date.now()
      let data: { id?: string; event?: string; message?: string }
      try { data = JSON.parse(e.data) } catch { return }
      if (data.event && data.event !== 'message') return
      if (data.id) lastId = data.id
      if (!data.message) return
      const m = await open<Msg>(keys, data.message)
      if (m) onMsg(m)
    }
    const alive = () => { lastEvent = Date.now() }
    es.addEventListener('keepalive', alive)
    es.addEventListener('open', alive)
    es.onerror = () => {
      onState('reconnecting')
      // EventSource retries by itself; if the browser gave up (CLOSED), start again after a pause
      if (es && es.readyState === EventSource.CLOSED) {
        clearTimeout(retry)
        retry = setTimeout(reconnect, 5000)
      }
    }
  }
  const reconnect = () => { es?.close(); connect() }
  // the relay sends a keepalive every ~45 s; silence for 2 minutes means a dead connection
  const watchdog = setInterval(() => { if (Date.now() - lastEvent > 120_000) { lastEvent = Date.now(); reconnect() } }, 15_000)
  const onOnline = () => reconnect()
  window.addEventListener('online', onOnline)
  connect()
  return () => {
    closed = true
    clearInterval(watchdog)
    clearTimeout(retry)
    window.removeEventListener('online', onOnline)
    es?.close()
  }
}

/** A random id for this device, so a phone ignores its own messages. */
export const deviceId = (() => {
  try {
    let id = localStorage.getItem('sl-device')
    if (!id) { id = newCode(); localStorage.setItem('sl-device', id) }
    return id
  } catch {
    return newCode()
  }
})()
