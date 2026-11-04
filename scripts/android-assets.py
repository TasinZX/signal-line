# Renders the Android launcher icons and splash screens from the Signal Line mark (needs Playwright + Pillow).
# Run from the project folder after `npx cap add android`:  python3 scripts/android-assets.py
import asyncio, os
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw
RES = 'android/app/src/main/res'
BG = '#0E0F0D'
MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="100%" height="100%"><path d="M3 18 C 9 17, 10 7, 21 5" fill="none" stroke="#ECE8DF" stroke-width="1.8" stroke-linecap="round"/><circle cx="14" cy="9.6" r="2.4" fill="#FF5B1F"/></svg>'
def html(w, h, inner, bg):
    return ('<html><body style="margin:0;background:%s;width:%dpx;height:%dpx;display:grid;place-items:center">'
            '<div style="width:%dpx;height:%dpx">%s</div></body></html>') % (bg, w, h, inner, inner, MARK)
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
async def shot(b, w, h, inner, bg, path, transparent=False):
    pg = await b.new_page(viewport={'width': w, 'height': h})
    await pg.set_content(html(w, h, inner, 'transparent' if transparent else bg))
    await pg.screenshot(path=path, omit_background=transparent)
    await pg.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for d, k in DENS.items():
            folder = f'{RES}/mipmap-{d}'
            L = round(48 * k); F = round(108 * k)
            await shot(b, L, L, round(L * 0.72), BG, f'{folder}/ic_launcher.png')
            im = Image.open(f'{folder}/ic_launcher.png').convert('RGBA')
            m = Image.new('L', im.size, 0); ImageDraw.Draw(m).ellipse((0, 0, L - 1, L - 1), fill=255)
            r = Image.new('RGBA', im.size, (0, 0, 0, 0)); r.paste(im, (0, 0), m); r.save(f'{folder}/ic_launcher_round.png')
            await shot(b, F, F, round(F * 0.44), BG, f'{folder}/ic_launcher_foreground.png', transparent=True)
        for name in os.listdir(RES):
            if name.startswith('drawable') and os.path.exists(f'{RES}/{name}/splash.png'):
                w, h = Image.open(f'{RES}/{name}/splash.png').size
                await shot(b, w, h, round(min(w, h) * 0.28), BG, f'{RES}/{name}/splash.png')
        await b.close()
asyncio.run(main())
