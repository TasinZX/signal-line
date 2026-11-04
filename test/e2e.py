# Full flow: pick a train on the phone, live view, share to PC, PC watching, connection lost, recovery, stop.
import asyncio, urllib.request
from lib import *

def admin(path):
    return urllib.request.urlopen(urllib.request.Request(RELAY + path, method='POST'), timeout=5).read().decode()

async def text(pg, sel):
    try: return (await pg.inner_text(sel, timeout=3000)).replace('\n', ' ')
    except Exception as e: return f'<none {sel}>'

async def wait_for(pg, js, timeout=40000):
    await pg.wait_for_function(js, timeout=timeout)

async def main():
    async with async_playwright() as p:
        b = await browser(p); log = Log(); ok = True
        def check(cond, msg):
            nonlocal ok
            print(('PASS ' if cond else 'FAIL ') + msg); ok = ok and cond
        # --- PC
        pc_ctx = await desktop(b); await pc_ctx.add_init_script(clock_script(8 * 60))
        pc = await pc_ctx.new_page(); log.hook(pc, 'pc')
        await pc.goto(URL + '#/watch', wait_until='networkidle')
        await wait_for(pc, "document.querySelector('.wait i.on')", 15000)
        code = (await pc.inner_text('.code')).replace('-', '')
        check(len(code) == 10, f'PC shows a pairing code {code}')
        check(await pc.locator('.qr svg').count() == 1, 'PC shows a QR code')
        await pc.screenshot(path=f'{OUT}/e2e_1_pc_pair.png')
        # --- phone: install-style start, pick a train
        ph_ctx = await phone(b); await ph_ctx.add_init_script(clock_script(8 * 60))
        ph = await ph_ctx.new_page(); log.hook(ph, 'phone')
        await ph.goto(URL, wait_until='networkidle')
        await ph.click('a.choice[href="#/ride"]'); await ph.wait_for_timeout(1200)
        await ph.click('.train-row:has-text("709")')
        await ph_ctx.set_geolocation(pos(60)); await ph.wait_for_timeout(1500)
        await ph_ctx.set_geolocation(pos(60.3)); await ph.wait_for_timeout(1200)
        head = await text(ph, '.headline h1')
        check('Narsingdi' in head or 'Bhairab' in head, f'phone live headline: {head}')
        # --- share
        await ph.click('button:has-text("Share to PC")')
        await ph.fill('#pair-code', code[:4].lower() + '-' + code[4:8] + ' ' + code[8:])
        await ph.click('button:has-text("Connect")')
        await wait_for(ph, "document.querySelector('.share-state.live')", 20000)
        await wait_for(ph, "document.querySelector('.share-state')?.innerText.includes('watching')", 20000)
        check(True, 'phone: sharing live, computer watching')
        await ph.screenshot(path=f'{OUT}/e2e_2_phone_sharing.png')
        await ph.click('.sheet-head button')
        await wait_for(pc, "document.querySelector('.live')", 20000)
        pch = await text(pc, '.headline h1')
        check(pch == head, f'PC shows the same place: {pch}')
        check('Parabat Express 709' in await text(pc, '.kicker'), 'PC shows the train')
        await pc.screenshot(path=f'{OUT}/e2e_3_pc_live.png')
        # --- train moves past Bhairab: phone sends on the station change (after the 15 s minimum gap)
        await ph.wait_for_timeout(16000)
        for km in [70, 75, 80, 84, 85]:
            await ph_ctx.set_geolocation(pos(km)); await ph.wait_for_timeout(1200)
        print('DBG phone', await text(ph, '.headline h1'), '| pill', await text(ph, '.share-pill'), '| relay', urllib.request.urlopen(RELAY + '/__admin/stats').read().decode())
        print('DBG phone store', await ph.evaluate("localStorage.getItem('sl-ride')"))
        await wait_for(pc, "!document.querySelector('.headline h1')?.innerText.includes('Narsingdi')", 25000)
        check(True, f'PC updated after the train moved: {await text(pc, ".headline h1")} / phone: {await text(ph, ".headline h1")}')
        # PC moves the train smoothly between updates (dead reckoning): km counter grows without new messages
        k1 = await text(pc, '.route-ends span:nth-child(2)')
        await pc.evaluate('window.__clockOff += 90000'); await pc.wait_for_timeout(2500)
        k2 = await text(pc, '.route-ends span:nth-child(2)')
        check(k1 != k2, f'PC estimate advances between updates: {k1} -> {k2}')
        # --- connection lost
        admin('/__admin/down?ms=25000')
        await wait_for(pc, "document.querySelector('.banner')?.innerText.includes('Reconnecting')", 20000)
        check(True, 'PC shows "Reconnecting…" when the relay drops')
        await ph.evaluate('window.__clockOff += 70000')
        await ph_ctx.set_geolocation(pos(86)); await ph.wait_for_timeout(1500)
        await ph_ctx.set_geolocation(pos(86.2))
        await wait_for(ph, "document.querySelector('.share-pill.offline, .share-pill.busy, .share-pill.retry')", 20000)
        check(True, f'phone shows sharing paused: {await text(ph, ".share-pill")}')
        await ph.screenshot(path=f'{OUT}/e2e_4_phone_paused.png')
        await pc.evaluate('window.__clockOff += 5 * 60000'); await pc.wait_for_timeout(1500)
        lost = await text(pc, '.banner')
        check('Connection lost' in lost or 'Reconnecting' in lost, f'PC banner while lost: {lost}')
        await pc.screenshot(path=f'{OUT}/e2e_5_pc_lost.png')
        # --- recovery: relay back; phone retries; PC reconnects and shows fresh data
        await ph.wait_for_timeout(26000)
        await wait_for(ph, "document.querySelector('.share-pill.live')", 60000)
        check(True, 'phone sharing recovered')
        await wait_for(pc, "!document.querySelector('.banner') || !/lost|Reconnecting/.test(document.querySelector('.banner').innerText)", 60000)
        check(True, f'PC recovered: {await text(pc, ".live-src")}')
        await pc.screenshot(path=f'{OUT}/e2e_6_pc_recovered.png')
        # --- phone offline (no data at all) then back
        await ph_ctx.set_offline(True); await ph.evaluate("dispatchEvent(new Event('offline'))")
        await ph.wait_for_timeout(800)
        check(await ph.locator('.banner:has-text("offline")').count() == 1, 'phone shows offline note, trip continues')
        await ph_ctx.set_geolocation(pos(87)); await ph.wait_for_timeout(1500)
        check('Between' in await text(ph, '.headline h1') or 'Near' in await text(ph, '.headline h1'), 'phone still tracks offline')
        await ph_ctx.set_offline(False); await ph.evaluate("dispatchEvent(new Event('online'))")
        await wait_for(ph, "document.querySelector('.share-pill.live')", 30000)
        check(True, 'sharing resumes when back online')
        # --- stop sharing
        await ph.click('.share-pill'); await ph.click('button:has-text("Stop sharing")')
        await wait_for(pc, "document.querySelector('.banner')?.innerText.includes('stopped sharing')", 20000)
        check(True, 'PC: "The phone stopped sharing."')
        await pc.screenshot(path=f'{OUT}/e2e_7_pc_stopped.png')
        # --- reload keeps the trip (app reopened)
        await ph.reload(wait_until='networkidle'); await ph.wait_for_timeout(1500)
        check('709' in await text(ph, '.kicker'), 'trip resumes after reopening the app')
        print(log.report())
        print('ALL PASS' if ok else 'SOME FAILED')
        await b.close()
asyncio.run(main())
