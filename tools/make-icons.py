# Makes every app icon from branding/service-desk-logo.png (circular logo, transparent corners).
#   python3 tools/make-icons.py
# Android: legacy square + round launcher icons (5 densities), adaptive icon (foreground PNGs + ivory background, Android 8+).
# Web: PWA icons 192/512 (transparent), maskable 512 (logo inside the safe zone on ivory), Apple touch icon 180, favicon.ico + 32 px PNG.
from PIL import Image
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'android/app/src/main/res')
WEB = os.path.join(ROOT, 'web')
IVORY = (251, 244, 241, 255)   # matches the logo's inner disc; background of adaptive / maskable / Apple icons

src = Image.open(os.path.join(ROOT, 'branding/service-desk-logo.png')).convert('RGBA')
box = src.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
logo = src.crop(box)
side = max(logo.size)
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sq.paste(logo, ((side - logo.width) // 2, (side - logo.height) // 2), logo)   # circle centred, proportions kept

def put(size, scale, bg=None):
    """logo of diameter size*scale centred on a size×size canvas (transparent or bg)"""
    c = Image.new('RGBA', (size, size), bg or (0, 0, 0, 0))
    d = max(1, round(size * scale))
    l = sq.resize((d, d), Image.LANCZOS)
    c.alpha_composite(l, ((size - d) // 2, (size - d) // 2))
    return c

dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for k, f in dens.items():
    d = os.path.join(RES, 'mipmap-' + k); os.makedirs(d, exist_ok=True)
    s = round(48 * f)
    put(s, 0.92).save(os.path.join(d, 'ic_launcher.png'), optimize=True)          # legacy: 2 dp margin each side
    put(s, 0.92).save(os.path.join(d, 'ic_launcher_round.png'), optimize=True)
    put(round(108 * f), 66 / 108).save(os.path.join(d, 'ic_launcher_foreground.png'), optimize=True)   # adaptive: logo = 66 dp safe zone
any_ = os.path.join(RES, 'mipmap-anydpi-v26'); os.makedirs(any_, exist_ok=True)
xml = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n'
for n in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    open(os.path.join(any_, n), 'w').write(xml)
open(os.path.join(RES, 'values/ic_launcher_background.xml'), 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FBF4F1</color>\n</resources>\n')

put(192, 0.96).save(os.path.join(WEB, 'icon-192.png'), optimize=True)
put(512, 0.96).save(os.path.join(WEB, 'icon-512.png'), optimize=True)
put(512, 0.78, IVORY).save(os.path.join(WEB, 'icon-maskable-512.png'), optimize=True)   # maskable safe zone = inner 80 %
put(180, 0.88, IVORY).convert('RGB').save(os.path.join(WEB, 'apple-touch-icon.png'), optimize=True)   # iOS fills transparency with black
put(32, 1.0).save(os.path.join(WEB, 'favicon-32.png'), optimize=True)
put(256, 1.0).save(os.path.join(WEB, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
print('icons written; logo crop', box, '→', side, 'px square')
