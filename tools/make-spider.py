# Zeichnet Spinne und Spinnenboss. Aufruf: python -I tools/make-spider.py
import math
from pathlib import Path
from PIL import Image, ImageDraw
c = Path(__file__).resolve().parent.parent / 'client'
dark, leg, hi, red = (20, 16, 24, 255), (34, 26, 40, 255), (96, 74, 104, 255), (235, 50, 40, 255)
def spider(ang, step, bite, size=32, z=0.76):
    im = Image.new('RGBA', (size, size)); d = ImageDraw.Draw(im)
    a = math.radians(-ang); mid = size / 2 - 0.5
    def p(x, y): return (round(mid + z * (x * math.cos(a) - y * math.sin(a))), round(mid + z * (x * math.sin(a) + y * math.cos(a))))
    w = 1 if z < 1.5 else 2
    for side in (-1, 1):
        for i, (knee, foot) in enumerate((((6, 7), (6, 12)), ((8, 2), (12, 5)), ((8, -3), (12, -2)), ((6, -7), (8, -12)))):
            m = step * (1.6 if (i + (side > 0)) % 2 else -1.6)
            up = bite * 3 if i == 0 else 0
            d.line([p(side * 2, 2 - i * 1.3), p(side * knee[0], knee[1] + m - up), p(side * foot[0], foot[1] + m - up)], fill=leg, width=w)
    def disc(x, y, r, col):
        cx, cy = p(x, y); r *= z; d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=col)
    disc(0, -3.5, 4.2, dark)
    disc(-1.2, -4.8, 1.2, hi)
    disc(0, -2.8, 1.1, red)
    disc(0, 3 + bite, 2.3, dark)
    for x in (-1, 1):
        d.point(p(x, 4 + bite), fill=red)
        if z > 1.5:
            disc(x * 1.1, 3.6 + bite, 0.55, red)
            d.line([p(x * 0.8, 5 + bite), p(x * 0.5, 7 + bite * 2)], fill=(235, 225, 200, 255), width=2)
    return im
ANG = {'down': 0, 'right': 90, 'up': 180, 'downright': 45, 'upright': 135}
ACT = {'walk': [(0, 0), (1, 0), (0, 0), (-1, 0)], 'idle': [(0, 0), (.3, 0)], 'atk': [(0, 0), (0, -.4), (0, .6), (0, 1), (0, .3)]}
rows = [(a, k) for k in ('right', 'up', 'down', 'downright', 'upright') for a in ('atk', 'walk', 'idle')]
sheet = Image.new('RGBA', (160, len(rows) * 32))
for y, (act, k) in enumerate(rows):
    for x, (st, bi) in enumerate(ACT[act]):
        sheet.paste(spider(ANG[k], st, bi), (x * 32, y * 32))
prev = Image.new('RGBA', (5 * 192, 192), (92, 140, 72, 255))
for i, k in enumerate(('down', 'downright', 'right', 'upright', 'up')):
    prev.alpha_composite(spider(ANG[k], 0, 0).resize((192, 192), Image.NEAREST), (i * 192, 0))

import json
def build(name, size, z, ox, oy):
    sheet = Image.new('RGBA', (5 * size, len(rows) * size))
    for y, (act, k) in enumerate(rows):
        for x, (st, bi) in enumerate(ACT[act]):
            sheet.paste(spider(ANG[k], st, bi, size, z), (x * size, y * size))
    for s in (1, 2, 3):
        sheet.resize((5 * size * s, len(rows) * size * s), Image.NEAREST).save(c / f'img/{s}/{name}.png')
    (c / f'sprites/{name}.json').write_text(json.dumps({'id': name, 'width': size, 'height': size, 'animations':
        {f'{a}_{k}': {'length': len(ACT[a]), 'row': y} for y, (a, k) in enumerate(rows)}, 'offset_x': ox, 'offset_y': oy}, indent='\t'))
build('spider', 32, 0.76, -8, -10)
build('spiderboss', 64, 2.3, -24, -30)
