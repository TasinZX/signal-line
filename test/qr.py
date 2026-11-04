# Pairing by camera: the phone's in-app scanner reads the QR code shown on the PC (fake camera fed with a screenshot of it).
import asyncio, subprocess, os
from lib import *

async def main():
    ok = True
    def check(cond, msg):
        nonlocal ok
        print(('PASS ' if cond else 'FAIL ') + msg); ok = ok and cond
    log = Log()
    async with async_playwright() as p:
        b = await browser(p)
        pc_ctx = await desktop(b); await pc_ctx.add_init_script(clock_script(8 * 60))
        pc = await pc_ctx.new_page(); log.hook(pc, 'pc')
        await pc.goto(URL + '#/watch', wait_until='networkidle')
        await pc.wait_for_function("document.querySelector('.wait i.on')", timeout=15000)
        code = (await pc.inner_text('.code')).replace('-', '')
        await pc.locator('.qr').screenshot(path=f'{OUT}/qr_src.png')
        # build a short camera clip: QR on a grey "desk", slightly small, like holding a phone at a screen
        y4m = f'{OUT}/qr_cam.y4m'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', f'{OUT}/qr_src.png', '-t', '3', '-r', '10',
                        '-vf', 'scale=300:-1,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0x9a9a9a,format=yuv420p', y4m], check=True)
        b2 = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS + [
            '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={y4m}'])
        ph_ctx = await phone(b2); await ph_ctx.add_init_script(clock_script(8 * 60))
        await ph_ctx.grant_permissions(['geolocation', 'camera'])
        ph = await ph_ctx.new_page(); log.hook(ph, 'phone')
        await ph.goto(URL, wait_until='networkidle')
        await ph.click('a.choice[href="#/ride"]'); await ph.wait_for_timeout(1000)
        await ph.click('.train-row:has-text("709")'); await ph.wait_for_timeout(1500)
        await ph.click('button:has-text("Share to PC")')
        await ph.click('button:has-text("Scan")')
        await ph.wait_for_timeout(800)
        await ph.screenshot(path=f'{OUT}/qr_scanning.png')
        try:
            await ph.wait_for_function("document.querySelector('.share-state')", timeout=20000)
            stored = await ph.evaluate("JSON.parse(localStorage.getItem('sl-ride')||'{}').shareCode")
            await ph.wait_for_timeout(600)
            stored = await ph.evaluate("JSON.parse(localStorage.getItem('sl-ride')||'{}').shareCode")
            check(stored == code, f'scanned code matches PC: {stored} == {code}')
            await ph.wait_for_function("document.querySelector('.share-state')?.innerText.includes('watching')", timeout=25000)
            check(True, 'phone: computer is watching after scan')
            await pc.wait_for_function("!!document.querySelector('.live-info')", timeout=25000)
            check(True, 'PC switched to the live view')
        except Exception as e:
            check(False, f'scan flow: {e}')
        await ph.screenshot(path=f'{OUT}/qr_done.png')
        # camera refused: friendly message, no crash
        ctx3 = await phone(b); p3 = await ctx3.new_page(); log.hook(p3, 'nocam')
        await p3.goto(URL, wait_until='networkidle')
        await p3.click('a.choice[href="#/ride"]'); await p3.wait_for_timeout(800)
        await p3.click('.train-row:has-text("709")'); await p3.wait_for_timeout(800)
        await p3.click('button:has-text("Share to PC")'); await p3.click('button:has-text("Scan")')
        await p3.wait_for_timeout(2500)
        msg = await p3.inner_text('.scanner')
        check('camera' in msg.lower() or 'code' in msg.lower(), f'no camera permission message: {msg[:80]!r}')
        await p3.click('.scanner button'); check(await p3.locator('#pair-code').count() == 1, 'cancel returns to code entry')
        await b2.close(); await b.close()
    print(log.report())
    print('ALL PASS' if ok else 'SOME FAILED')

asyncio.run(main())
