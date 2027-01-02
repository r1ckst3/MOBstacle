# Haengt an alle Ruestungs-Sprites die schraegen Ansichten an. Aufruf: python -I tools/make-diagonals.py
import json, re
from pathlib import Path
from PIL import Image

client = Path(__file__).resolve().parent.parent / 'client'
ARMORS = ['clotharmor', 'leatherarmor', 'mailarmor', 'chainarmor', 'platearmor', 'redarmor',
          'goldenarmor', 'spikedarmor', 'steelarmor', 'firefox']

def turned(f, side):
    """Dreiviertel-Ansicht nach rechts: Inneres in Blickrichtung, abgewandte Seite schmal und dunkler."""
    box = f.getbbox()
    if not box:
        return f
    out = f.copy()
    legs = box[1] + (box[3] - box[1]) * 0.8
    for y in range(box[1], box[3]):
        xs = [x for x in range(f.width) if f.getpixel((x, y))[3] > 200]
        if len(xs) < 5:
            continue
        l, r = min(xs), max(xs)
        for x in range(l + 1, r):
            if f.getpixel((x, y))[3] <= 200:
                continue
            u = (x - l) / (r - l)
            src = l + round((u ** (1.55 if y < legs else 1.2)) * (r - l))
            p = f.getpixel((min(max(src, l + 1), r - 1), y))
            if p[3] <= 200:
                p = f.getpixel((x, y))
            # Licht: hinten (links) dunkler, vorne eine Spur heller
            k = 0.78 if u < 0.3 else (1.08 if u > 0.72 else 1.0)
            out.putpixel((x, y), tuple(min(255, round(v * k)) for v in p[:3]) + (p[3],))
    return out

# Tiere mit eigenen Schraegbildern (make-creatures.py, make-chickens.cts, make-sheep.cts, make-spider.py)
HANDMADE = ['rat', 'bat', 'crab', 'snake', 'eye', 'chick', 'hen', 'rooster', 'sheep', 'blacksheep']
others = sorted(p.stem for p in (client / 'sprites').glob('*.json') if '"walk_down"' in p.read_text() and p.stem not in ARMORS + HANDMADE and not re.search('sword|axe|morningstar|spider', p.stem))
for name in ARMORS + others:
    meta = client / 'sprites' / f'{name}.json'
    if not meta.exists():
        print('fehlt', name)
        continue
    text = meta.read_bytes().decode()
    data = json.loads(text)
    anims, w, h = data['animations'], data['width'], data['height']
    todo = [(f'{a}_{side}right', f'{a}_{side}', side) for side in ('down', 'up') for a in ('walk', 'idle', 'atk')
            if f'{a}_{side}' in anims and name not in ('clotharmor', 'spider', 'spiderboss')]
    if not todo:
        continue
    src = Image.open(client / 'img' / '1' / f'{name}.png').convert('RGBA')
    old = [anims[t]['row'] for t, _, _ in todo if t in anims]
    first = min(old) if old else src.height // h
    sheet = Image.new('RGBA', (src.width, max(src.height, (first + len(todo)) * h)))
    sheet.paste(src, (0, 0))
    new = []
    for i, (target, source, side) in enumerate(todo):
        a = anims[source]
        row = anims[target]['row'] if target in anims else first + i
        for k in range(a['length']):
            f = src.crop((k * w, a['row'] * h, (k + 1) * w, (a['row'] + 1) * h))
            sheet.paste(turned(f, side), (k * w, row * h))
        if target not in anims:
            new.append(f'"{target}": {{"length": {a["length"]}, "row": {row}}}')
    for s in (1, 2, 3):
        path = client / 'img' / str(s) / f'{name}.png'
        if path.exists():
            sheet.resize((sheet.width * s, sheet.height * s), Image.NEAREST).save(path)
    nl = '\r\n' if '\r\n' in text else ('\r' if '\r' in text else '\n')
    m = re.search(r'"idle_down":\s*\{[^}]*\}', text)
    if new:
        text = text[:m.end()] + ''.join(f',{nl}\t\t{n}' for n in new) + text[m.end():]
    json.loads(text)
    meta.write_bytes(text.encode())
    print(name, len(todo))
