import asyncio, sys
from lib import *
async def main():
    async with async_playwright() as p:
        b = await browser(p); log = Log()
        ctx = await phone(b); await ctx.add_init_script(clock_script(8 * 60))  # 08:00 Dhaka
        pg = await ctx.new_page(); log.hook(pg, 'phone')
        await pg.goto(URL, wait_until='networkidle'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=f'{OUT}/s_home.png'); print('home', await overflow(pg))
        await pg.click('a.choice[href="#/ride"]'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=f'{OUT}/s_pick.png'); print('pick', await overflow(pg))
        print('first rows', await pg.eval_on_selector_all('.train-row', 'els => els.slice(0,3).map(e => e.innerText.replace(/\\n/g," | "))'))
        await pg.click('.train-row:has-text("709")'); await pg.wait_for_timeout(1500)
        for km in [60, 60.4, 60.8, 61.2]:
            await ctx.set_geolocation(pos(km)); await pg.wait_for_timeout(1100)
        await pg.screenshot(path=f'{OUT}/s_live.png'); print('live', await overflow(pg))
        print('headline', await pg.inner_text('.headline'), '| next', (await pg.inner_text('.next')).replace('\n', ' '))
        await pg.click('.viz .seg button:has-text("3D")'); await pg.wait_for_timeout(6000)
        await pg.screenshot(path=f'{OUT}/s_3d.png')
        print(log.report()); await b.close()
asyncio.run(main())
