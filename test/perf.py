# Smoothness check with the CPU slowed 4x (roughly a mid-range Android phone): frame times on the live map,
# while the train moves, while scrolling the train list, and in 3D (3D numbers here use a software GPU, so they are pessimistic).
import asyncio
from lib import *

MEASURE = """async (ms) => {
  const t = []; let last = performance.now()
  await new Promise(res => { const end = last + ms; const f = (now) => { t.push(now - last); last = now; now < end ? requestAnimationFrame(f) : res() }; requestAnimationFrame(f) })
  t.shift(); t.sort((a, b) => a - b)
  const avg = t.reduce((a, b) => a + b, 0) / t.length
  return { fps: Math.round(1000 / avg), p95: Math.round(t[Math.floor(t.length * 0.95)]), long: t.filter(x => x > 50).length, n: t.length }
}"""

async def main():
    async with async_playwright() as p:
        b = await browser(p)
        ctx = await phone(b); await ctx.add_init_script(clock_script(8 * 60))
        pg = await ctx.new_page()
        await pg.goto(URL, wait_until='networkidle')
        cdp = await ctx.new_cdp_session(pg)
        await cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        await pg.click('a.choice[href="#/ride"]'); await pg.wait_for_timeout(1500)
        # scroll the train list
        async def scroller():
            for _ in range(20):
                await pg.mouse.wheel(0, 200); await pg.wait_for_timeout(100)
        task = asyncio.create_task(scroller())
        r = await pg.evaluate(MEASURE, 2500); await task
        print('train list scroll   ', r)
        await pg.evaluate('window.scrollTo(0,0)')
        await pg.click('.train-row:has-text("709")'); await pg.wait_for_timeout(1500)
        r = await pg.evaluate(MEASURE, 3000); print('live map, idle      ', r)
        async def mover():
            km = 60
            for _ in range(6):
                km += 0.4; await ctx.set_geolocation(pos(km)); await pg.wait_for_timeout(500)
        task = asyncio.create_task(mover())
        r = await pg.evaluate(MEASURE, 3000); await task
        print('live map, moving    ', r)
        await pg.click('button:has-text("3D")'); await pg.wait_for_timeout(5000)
        r = await pg.evaluate(MEASURE, 4000); print('3D (software GPU)   ', r)
        await cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
        r = await pg.evaluate(MEASURE, 4000); print('3D no throttle (sw) ', r)
        tier = await pg.evaluate("document.documentElement.dataset.tier || ''")
        print('quality tier chosen:', tier)
        await b.close()

asyncio.run(main())
