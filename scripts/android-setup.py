# Prepares a freshly generated Capacitor Android project (npx cap add android) for Signal Line:
# permissions, brand colours, splash screen and launcher icons. Needs Python 3 + Pillow.
# Used by the GitHub build so no image files have to be uploaded.
import os, re
from PIL import Image, ImageDraw

RES = 'android/app/src/main/res'
BG, FG, ACCENT = (14, 15, 13, 255), (236, 232, 223, 255), (255, 91, 31, 255)

def bezier(p0, p1, p2, p3, n=200):
    out = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        out.append((u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
                    u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1]))
    return out

def mark(size, frac, bg):
    """Draw the Signal Line mark (route line + orange dot) centred, filling `frac` of the image."""
    S = 4  # supersample for smooth edges
    W = size * S
    im = Image.new('RGBA', (W, W), bg)
    d = ImageDraw.Draw(im)
    box = W * frac; off = (W - box) / 2; k = box / 24
    P = lambda x, y: (off + x * k, off + y * k)
    pts = [P(*p) for p in bezier((3, 18), (9, 17), (10, 7), (21, 5), 600)]
    rr = 0.9 * k  # stroke drawn as overlapping round dots: smooth at any size
    for x, y in pts:
        d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=FG)
    cx, cy = P(14, 9.6); r = 2.4 * k
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ACCENT)
    return im.resize((size, size), Image.LANCZOS)

dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for name, k in dens.items():
    folder = f'{RES}/mipmap-{name}'; os.makedirs(folder, exist_ok=True)
    L, F = round(48 * k), round(108 * k)
    sq = mark(L, 0.72, BG); sq.save(f'{folder}/ic_launcher.png')
    m = Image.new('L', (L * 4, L * 4), 0); ImageDraw.Draw(m).ellipse((0, 0, L * 4 - 1, L * 4 - 1), fill=255)
    rnd = Image.new('RGBA', (L, L), (0, 0, 0, 0)); rnd.paste(sq, (0, 0), m.resize((L, L), Image.LANCZOS)); rnd.save(f'{folder}/ic_launcher_round.png')
    mark(F, 0.44, (0, 0, 0, 0)).save(f'{folder}/ic_launcher_foreground.png')

for name in os.listdir(RES):
    f = f'{RES}/{name}/splash.png'
    if name.startswith('drawable') and os.path.exists(f):
        w, h = Image.open(f).size
        s = min(w, h); logo = mark(round(s * 0.28), 1.0, (0, 0, 0, 0))
        im = Image.new('RGBA', (w, h), BG); im.paste(logo, ((w - logo.width) // 2, (h - logo.height) // 2), logo)
        im.convert('RGB').save(f)

open(f'{RES}/values/ic_launcher_background.xml', 'w').write(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0E0F0D</color>\n</resources>\n')

p = f'{RES}/values/styles.xml'; s = open(p).read()
s = s.replace('@color/colorPrimaryDark', '#0E0F0D').replace('@color/colorPrimary', '#0E0F0D').replace('@color/colorAccent', '#FF5B1F')
s = s.replace('<item name="android:background">@drawable/splash</item>',
              '<item name="android:background">@drawable/splash</item>\n'
              '        <item name="windowSplashScreenBackground">#0E0F0D</item>\n'
              '        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>\n'
              '        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>\n'
              '        <item name="android:statusBarColor">#0E0F0D</item>\n'
              '        <item name="android:navigationBarColor">#0E0F0D</item>')
s = s.replace('<item name="android:background">@null</item>',
              '<item name="android:background">@null</item>\n'
              '        <item name="android:statusBarColor">#0E0F0D</item>\n'
              '        <item name="android:navigationBarColor">#0E0F0D</item>', 1)
open(p, 'w').write(s)

p = 'android/app/src/main/AndroidManifest.xml'; s = open(p).read()
if 'ACCESS_FINE_LOCATION' not in s:
    s = s.replace('<uses-permission android:name="android.permission.INTERNET" />',
                  '<uses-permission android:name="android.permission.INTERNET" />\n'
                  '    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />\n'
                  '    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n'
                  '    <uses-permission android:name="android.permission.CAMERA" />\n'
                  '    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n'
                  '    <uses-feature android:name="android.hardware.camera" android:required="false" />')
open(p, 'w').write(s)
print('Android project prepared')
