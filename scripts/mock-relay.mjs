#!/usr/bin/env node
// A tiny stand-in for the ntfy relay (the part Signal Line uses: POST /<topic>, GET /<topic>/sse?since=…).
// For local testing only:  node scripts/mock-relay.mjs [port]   then build with VITE_RELAY_URL=http://localhost:<port>
// Test hooks: POST /__admin/drop (close all live connections), POST /__admin/down?ms=… (refuse everything for a while)
import http from 'node:http'

const port = Number(process.argv[2] || 8787)
const topics = new Map() // topic -> { msgs: [], subs: Set<res> }
let downUntil = 0
let seq = 0

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': '*',
}
const T = (name) => {
  if (!topics.has(name)) topics.set(name, { msgs: [], subs: new Set() })
  return topics.get(name)
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  if (url.pathname === '/__admin/drop') {
    for (const t of topics.values()) for (const s of t.subs) s.destroy()
    res.writeHead(200, cors); return res.end('dropped')
  }
  if (url.pathname === '/__admin/down') {
    downUntil = Date.now() + Number(url.searchParams.get('ms') || 30000)
    for (const t of topics.values()) for (const s of t.subs) s.destroy()
    res.writeHead(200, cors); return res.end('down')
  }
  if (url.pathname === '/__admin/stats') {
    const out = {}
    for (const [k, t] of topics) out[k] = { msgs: t.msgs.length, subs: t.subs.size }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify(out))
  }
  if (Date.now() < downUntil) { req.socket.destroy(); return }

  const m = url.pathname.match(/^\/([A-Za-z0-9_-]{1,64})(\/sse)?$/)
  if (!m) { res.writeHead(404, cors); return res.end() }
  const topic = T(m[1])
  if (req.method === 'POST' || req.method === 'PUT') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      const msg = { id: `m${++seq}`, time: Math.floor(Date.now() / 1000), event: 'message', topic: m[1], message: body }
      topic.msgs.push(msg)
      if (topic.msgs.length > 200) topic.msgs.shift()
      for (const s of topic.subs) s.write(`data: ${JSON.stringify(msg)}\n\n`)
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' })
      res.end(JSON.stringify(msg))
    })
    return
  }
  if (req.method === 'GET' && m[2]) {
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
    res.write(`event: open\ndata: ${JSON.stringify({ id: `o${++seq}`, time: Math.floor(Date.now() / 1000), event: 'open', topic: m[1] })}\n\n`)
    const since = url.searchParams.get('since') || ''
    let replay = []
    const dur = since.match(/^(\d+)([smh])$/)
    if (dur) {
      const sec = Number(dur[1]) * { s: 1, m: 60, h: 3600 }[dur[2]]
      replay = topic.msgs.filter((x) => x.time >= Date.now() / 1000 - sec)
    } else if (since) {
      const i = topic.msgs.findIndex((x) => x.id === since)
      replay = i >= 0 ? topic.msgs.slice(i + 1) : topic.msgs
    }
    for (const x of replay) res.write(`data: ${JSON.stringify(x)}\n\n`)
    topic.subs.add(res)
    const ka = setInterval(() => res.write(`event: keepalive\ndata: ${JSON.stringify({ id: `k${++seq}`, event: 'keepalive' })}\n\n`), 20000)
    req.on('close', () => { clearInterval(ka); topic.subs.delete(res) })
    return
  }
  res.writeHead(405, cors); res.end()
}).listen(port, () => console.log(`mock relay on http://localhost:${port}`))
