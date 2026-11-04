# Shared helpers for the browser tests.
import json, asyncio, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'shots'); os.makedirs(OUT, exist_ok=True)
URL = 'http://localhost:4174/'
RELAY = 'http://localhost:8787'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
T709 = json.load(open(os.path.join(ROOT, 't709.json')))
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'

def pos(km, off_deg=0.0):
    p = min(T709['pts'], key=lambda q: abs(q['km'] - km))
    return {'latitude': p['lat'] + off_deg, 'longitude': p['lon'], 'accuracy': 12}

# Dhaka clock for the tests: run the page as if it were HH:MM in Bangladesh today
def clock_script(dhaka_min):
    return """
    (() => {
      const real = Date.now.bind(Date)
      const d = new Date(real() + 6 * 3600000)
      const mid = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 6 * 3600000
      window.__clockOff = mid + %d * 60000 - real()
      Date.now = () => real() + window.__clockOff
    })()
    """ % dhaka_min

class Log:
    def __init__(self): self.items = []
    def hook(self, page, tag):
        page.on('pageerror', lambda e: self.items.append(f'{tag} PAGEERROR {e}'))
        page.on('console', lambda m: self.items.append(f'{tag} {m.type}: {m.text[:220]}') if m.type in ('error', 'warning') else None)
    def report(self):
        bad = [x for x in self.items if 'TUNNEL' not in x and 'net::ERR_' not in x]
        return '\n'.join(bad) or 'console clean'

async def browser(p):
    return await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)

async def phone(b, w=390, h=844, geo=True, offline=False, lang='en', dark=False):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              user_agent=ANDROID_UA, locale='bn-BD' if lang == 'bn' else 'en-US',
                              permissions=['geolocation'] if geo else [], geolocation=pos(60) if geo else None,
                              color_scheme='dark' if dark else 'light')
    return ctx

async def desktop(b, w=1366, h=860):
    return await b.new_context(viewport={'width': w, 'height': h})

async def overflow(page):
    return await page.evaluate('''() => {
      const W = document.documentElement.clientWidth, out = []
      if (document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth)
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue
        if (el.closest('svg') || el.closest('.v3d')) continue
        if (r.right > W + 1 || r.left < -1) out.push('off-screen: ' + el.tagName + '.' + el.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right))
        if ((el.scrollWidth > el.clientWidth + 1) && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && el.children.length === 0 && cs.textOverflow !== 'ellipsis')
          out.push('text cut: ' + el.tagName + '.' + el.className + ' "' + el.textContent.slice(0, 40) + '"')
      }
      // overlapping text: leaf text elements whose boxes intersect
      const modal = document.querySelector('.sheet')
      const leaves = [...(modal || document).querySelectorAll('h1,h2,p,strong,span,a,button,label,li')].filter(e => {
        const r = e.getBoundingClientRect(); return r.width && r.height && e.textContent.trim() && !e.closest('svg') && !e.closest('.v3d') && getComputedStyle(e).visibility !== 'hidden'
      })
      const rects = leaves.map(e => e.getBoundingClientRect())
      for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
        if (leaves[i].contains(leaves[j]) || leaves[j].contains(leaves[i])) continue
        const a = rects[i], b = rects[j]
        const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (ix > 2 && iy > 2) out.push('overlap: "' + leaves[i].textContent.slice(0, 25) + '" / "' + leaves[j].textContent.slice(0, 25) + '"')
      }
      // square corners
      for (const el of document.querySelectorAll('button, .btn, input, .seg, .badge, .chip')) {
        const r = getComputedStyle(el).borderRadius; if (r && r !== '0px') out.push('rounded: ' + el.tagName + '.' + el.className + ' ' + r)
      }
      return [...new Set(out)].slice(0, 25)
    }''')
