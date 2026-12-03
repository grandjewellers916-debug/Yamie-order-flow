#!/usr/bin/env python3
"""Rebuild web/diamond/assets/manifest.json from each shape folder's metadata.json.

Adding renders later: put the files in web/diamond/assets/<shape-folder>/ (e.g. pavilion.png + pavilion.webp),
set that view to "status": "available" in the folder's metadata.json (file, webp, bbox_px), then run:
    python3 tools/diamond-assets.py            # Service Desk copy (PNG masters hosted here)
    python3 tools/diamond-assets.py --check    # verify only
The calculator reads manifest.json at start-up; no code or screen changes are needed.

For the Price Check copy (WebP only, PNG masters fetched from the Service Desk site):
    python3 tools/diamond-assets.py --out <price-check>/web/diamond/assets --png-base https://yamie-orders-repairs.netlify.app/diamond/assets/
"""
import argparse, json, os, shutil, sys
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--src', default='web/diamond/assets')
ap.add_argument('--out', default=None, help='write a copy here (WebP, thumbnails, metadata, manifest; no PNG)')
ap.add_argument('--png-base', default=None, help='absolute URL of the folder that hosts the PNG masters')
ap.add_argument('--check', action='store_true')
a = ap.parse_args()
src = a.src
over = json.load(open(os.path.join(src, 'overrides.json'))) if os.path.exists(os.path.join(src, 'overrides.json')) else {}
recs, problems = [], []

def alpha_bbox(path):
    im = Image.open(path).convert('RGBA'); m = im.getchannel('A').point(lambda v: 255 if v > 128 else 0)
    b = m.getbbox(); return [b[0], b[1], b[2], b[3]] if b else None   # left, top, right(excl), bottom(excl)

for d in sorted(os.listdir(src)):
    mp = os.path.join(src, d, 'metadata.json')
    if not os.path.isfile(mp): continue
    r = json.load(open(mp))
    if r.get('shape') != d: problems.append(f'{d}: metadata shape "{r.get("shape")}" differs from folder name')
    for vk, v in r.get('views', {}).items():
        if v.get('status') != 'available': continue
        for k in ('file', 'webp'):
            if not v.get(k) or not os.path.isfile(os.path.join(src, d, v[k])):
                problems.append(f'{d}/{vk}: {k} missing — view marked unavailable'); v['status'] = 'missing'; break
        if v.get('status') != 'available': continue
        png = os.path.join(src, d, v['file']); bb = alpha_bbox(png)
        if not bb: problems.append(f'{d}/{vk}: image is empty'); v['status'] = 'missing'; continue
        if v.get('bbox_px') and max(abs(x - y) for x, y in zip(v['bbox_px'], bb)) > 3:
            problems.append(f'{d}/{vk}: bbox in metadata {v["bbox_px"]} ≠ measured {bb} — using measured')
        v['bbox_px'] = bb; v['canvas_px'] = list(Image.open(png).size)
        rot = (over.get(d) or {}).get(vk)
        if rot is not None: v['display_rotate_deg'] = rot
    if os.path.isfile(os.path.join(src, d, 'thumbnail.webp')): r['thumbnail'] = 'thumbnail.webp'
    recs.append(r)

avail = sum(1 for r in recs for v in r['views'].values() if v.get('status') == 'available')
print(f'{len(recs)} shapes, {avail} available views'); [print(' !', p) for p in problems]
if a.check: sys.exit(0)

def write(folder, data):
    with open(os.path.join(folder, 'manifest.json'), 'w') as f: json.dump(data, f, indent=1)

if a.out:
    os.makedirs(a.out, exist_ok=True)
    for r in recs:
        d = r['shape']; os.makedirs(os.path.join(a.out, d), exist_ok=True)
        for n in os.listdir(os.path.join(src, d)):
            if not n.lower().endswith('.png'): shutil.copy2(os.path.join(src, d, n), os.path.join(a.out, d, n))
    for n in ('README.txt', 'overrides.json'):
        if os.path.exists(os.path.join(src, n)): shutil.copy2(os.path.join(src, n), os.path.join(a.out, n))
    write(a.out, {'png_base': a.png_base, 'shapes': recs})
    print('copy written to', a.out)
else:
    write(src, {'png_base': a.png_base, 'shapes': recs} if a.png_base else recs)
    print('manifest.json updated')
