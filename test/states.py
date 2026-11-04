# Every screen and state at 360 / 390 / 768 / 1366, English + Bangla, day + night. Screenshots + layout checks.
import asyncio, sys, json
from lib import *

NEVER = "navigator.geolocation.watchPosition = () => 1; navigator.geolocation.getCurrentPosition = () => {};"
UNAVAIL = """navigator.geolocation.watchPosition = (ok, err) => { setTimeout(() => err({ code: 2, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: 'x' }), 300); return 1 };"""
RIDE = lambda km=60: "localStorage.setItem('sl-ride', JSON.stringify({ choiceId: 'T709', runId: 'T709', snap: null, shareCode: null }));"

async def shot(b, log, name, w, *, lang='en', time=8*60, geo=True, km=60, acc=12, extra='', path='#/', after=None, off=0.0, wait=1800, offline=False):
    h = 860 if w >= 1000 else (1024 if w == 768 else 780)
    ctx = await (desktop(b, w, h) if w >= 1000 else phone(b, w, h, geo=geo, lang=lang))
    if w >= 1000 and geo:
        await ctx.grant_permissions(['geolocation']); await ctx.set_geolocation(pos(km))
    await ctx.add_init_script(clock_script(time))
    await ctx.add_init_script(f"localStorage.setItem('sl-lang', '{lang}');" + extra)
    if geo:
        g = pos(km, off); g['accuracy'] = acc; await ctx.set_geolocation(g)
    pg = await ctx.new_page(); log.hook(pg, name)
    await pg.goto(URL + path, wait_until='networkidle')
    if offline: await ctx.set_offline(True); await pg.evaluate("dispatchEvent(new Event('offline'))")
    await pg.wait_for_timeout(wait)
    if after: await after(pg, ctx)
    await pg.screenshot(path=f'{OUT}/{name}.png', full_page=True)
    issues = await overflow(pg)
    head = ''
    try: head = (await pg.inner_text('h1', timeout=500)).replace('\n', ' ')[:70]
    except Exception: pass
    print(f'{name:28s} {head:70s} {issues if issues else "OK"}')
    await ctx.close()
    return issues

async def stale(pg, ctx):
    await pg.wait_for_timeout(1500)
    await pg.evaluate('window.__clockOff += 3 * 60000')
    await pg.wait_for_timeout(5500)

async def share_open(pg, ctx):
    await pg.click('button:has-text("Share to PC"), button:has-text("পিসিতে শেয়ার")'); await pg.wait_for_timeout(500)

async def main():
    async with async_playwright() as p:
        b = await browser(p); log = Log(); bad = 0
        for w in [360, 390, 768, 1366]:
            for lang in ['en', 'bn']:
                s = f'{w}_{lang}'
                bad += len(await shot(b, log, f'home_{s}', w, lang=lang))
                bad += len(await shot(b, log, f'pick_{s}', w, lang=lang, path='#/ride'))
                bad += len(await shot(b, log, f'live_{s}', w, lang=lang, extra=RIDE(), path='#/ride/live'))
                bad += len(await shot(b, log, f'night_{s}', w, lang=lang, time=22*60, extra=RIDE(), path='#/ride/live', km=200))
                bad += len(await shot(b, log, f'share_{s}', w, lang=lang, extra=RIDE(), path='#/ride/live', after=share_open))
                bad += len(await shot(b, log, f'watchpair_{s}', w, lang=lang, path='#/watch', geo=False))
            s = f'{w}_en'
            bad += len(await shot(b, log, f'waiting_{s}', w, extra=RIDE() + NEVER, path='#/ride/live'))
            bad += len(await shot(b, log, f'denied_{s}', w, geo=False, extra=RIDE(), path='#/ride/live'))
            bad += len(await shot(b, log, f'unavail_{s}', w, extra=RIDE() + UNAVAIL, path='#/ride/live'))
            bad += len(await shot(b, log, f'lowacc_{s}', w, acc=600, extra=RIDE(), path='#/ride/live'))
            bad += len(await shot(b, log, f'stale_{s}', w, extra=RIDE(), path='#/ride/live', after=stale, wait=500))
            bad += len(await shot(b, log, f'away_{s}', w, off=0.2, extra=RIDE(), path='#/ride/live'))
            bad += len(await shot(b, log, f'before_{s}', w, time=6*60, km=0.05, extra=RIDE(), path='#/ride/live'))
            bad += len(await shot(b, log, f'arrived_{s}', w, time=13*60, km=280.9, extra=RIDE(), path='#/ride/live'))
            bad += len(await shot(b, log, f'offline_{s}', w, extra=RIDE(), path='#/ride/live', offline=True))
            bad += len(await shot(b, log, f'notrain_{s}', w, path='#/ride/live'))
        print('LAYOUT ISSUES:', bad)
        print(log.report())
        await b.close()
asyncio.run(main())
