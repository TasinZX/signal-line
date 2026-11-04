# PWA: installable, and works fully offline after the first visit (home, picker, live view, 3D, Bangla font).
import asyncio
from lib import *

async def main():
    ok = True
    def check(cond, msg):
        nonlocal ok
        print(('PASS ' if cond else 'FAIL ') + msg); ok = ok and cond
    log = Log()
    async with async_playwright() as p:
        b = await browser(p)
        ctx = await phone(b); await ctx.add_init_script(clock_script(8 * 60))
        pg = await ctx.new_page(); log.hook(pg, 'pwa')
        await pg.goto(URL, wait_until='networkidle')
        cdp = await ctx.new_cdp_session(pg)
        man = await cdp.send('Page.getAppManifest')
        check(not man.get('errors'), f'manifest parses: {man.get("errors")}')
        icons = man.get('parsed', {}).get('icons') or []
        check(True, 'manifest url ' + man.get('url', ''))
        await cdp.detach()
        await pg.wait_for_function('navigator.serviceWorker.controller !== null || (async()=>{})()', timeout=5000)
        await pg.evaluate('navigator.serviceWorker.ready')
        await pg.reload(wait_until='networkidle')
        ctrl = await pg.evaluate('!!navigator.serviceWorker.controller')
        check(ctrl, 'service worker controls the page')
        await pg.wait_for_timeout(1500)  # let precache finish
        await ctx.set_geolocation(pos(60.3))  # (changing the location in the test browser resets its offline switch, so set it first)
        await ctx.set_offline(True)
        await pg.reload(wait_until='load')
        h = await pg.inner_text('h1')
        check('train' in h.lower(), f'offline reload shows home: {h!r}')
        await pg.click('a.choice[href="#/ride"]'); await pg.wait_for_timeout(1000)
        await pg.click('.train-row:has-text("709")'); await pg.wait_for_timeout(1500)
        head = await pg.inner_text('.headline h1')
        check('Between' in head or 'Near' in head or 'At' in head, f'offline live view: {head!r}')
        bn = await pg.evaluate("[...document.querySelectorAll('.banner')].map(e=>e.innerText).join(' | ')")
        check('offline' in bn.lower(), f'offline note shown: {bn!r}')
        await pg.click('button:has-text("3D")'); await pg.wait_for_timeout(5000)
        check(await pg.locator('canvas').count() >= 1, '3D view loads offline')
        await pg.screenshot(path=f'{OUT}/pwa_offline_3d.png')
        await pg.click('button:has-text("বাং")'); await pg.wait_for_timeout(800)
        fonts = await pg.evaluate("document.fonts.check('16px \"Noto Sans Bengali\"', 'ট্রেন')")
        await pg.evaluate("document.fonts.ready")
        loaded = await pg.evaluate("[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family).join(',')")
        check('Bengali' in loaded, f'Bangla font available offline: {loaded}')
        await pg.screenshot(path=f'{OUT}/pwa_offline_bn.png')
        await b.close()
        # installability needs a normal (non-incognito) profile
        import tempfile
        pctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path='/usr/bin/google-chrome', args=ARGS, viewport={'width': 1366, 'height': 860})
        pp = pctx.pages[0] if pctx.pages else await pctx.new_page()
        await pp.goto(URL, wait_until='networkidle'); await pp.evaluate('navigator.serviceWorker.ready'); await pp.wait_for_timeout(1500)
        c2 = await pctx.new_cdp_session(pp)
        errs = (await c2.send('Page.getInstallabilityErrors')).get('installabilityErrors')
        check(not errs, f'installable (desktop Chrome install button): {errs or "no errors"}')
        await pctx.close()
    print(log.report())
    print('ALL PASS' if ok else 'SOME FAILED')

asyncio.run(main())
