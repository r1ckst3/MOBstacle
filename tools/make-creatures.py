# Schraege Ansichten der von oben gemalten Tiere. Aufruf: python -I tools/make-creatures.py
# Dreht die geraden Originalzeilen pixelschonend um 45 Grad (Scale2x, drehen, Mehrheit je Pixel) und zieht den
# Umriss nach. Die geraden Zeilen bleiben unberuehrt, darum beliebig oft ausfuehrbar.
import json
from collections import Counter
from pathlib import Path
from PIL import Image

client = Path(__file__).resolve().parent.parent / 'client'
EMPTY = (0, 0, 0, 0)
# Tier: (Quelle, Drehwinkel gegen den Uhrzeiger) fuer schraeg nach unten und schraeg nach oben
TURNS = {
    'rat': (('down', 45), ('up', -45)),
    'snake': (('down', 45), ('up', -45)),
    'bat': (('down', 'near'), ('up', 'near')),     # Vorderansicht: nicht drehen, siehe bank()
    'crab': (('right', -45), ('right', 45)),      # laeuft seitwaerts: die Beinachse zeigt in Laufrichtung
    'eye': (('down', 45), ('right', 45)),         # Iris unten rechts bzw. nur ihr Rand oben rechts
}

def scale2x(im):
    w, h = im.size
    src = im.load()
    out = Image.new('RGBA', (w * 2, h * 2))
    dst = out.load()
    at = lambda x, y: src[x, y] if 0 <= x < w and 0 <= y < h else EMPTY
    for y in range(h):
        for x in range(w):
            p, a, b, c, d = at(x, y), at(x, y - 1), at(x + 1, y), at(x - 1, y), at(x, y + 1)
            dst[2 * x, 2 * y] = a if c == a and c != d and a != b else p
            dst[2 * x + 1, 2 * y] = b if a == b and a != c and b != d else p
            dst[2 * x, 2 * y + 1] = c if d == c and d != b and c != a else p
            dst[2 * x + 1, 2 * y + 1] = d if b == d and b != a and d != c else p
    return out

def rim(im):
    """Farben, die in der Vorlage an Durchsichtiges grenzen (Umriss und z. B. der Rattenschwanz)."""
    w, h = im.size
    px = im.load()
    found = set()
    for y in range(h):
        for x in range(w):
            if px[x, y][3] and any(not (0 <= i < w and 0 <= j < h) or not px[i, j][3]
                                   for i, j in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))):
                found.add(px[x, y])
    return found

def turn(frame, angle):
    w, h = frame.size
    box = frame.getbbox()
    if not box:
        return frame
    # Um die Mitte der Figur drehen, nicht um die des Bildfelds, sonst springt sie beim Richtungswechsel.
    centre = ((box[0] + box[2]) * 4, (box[1] + box[3]) * 4)
    big = scale2x(scale2x(scale2x(frame))).rotate(angle, Image.NEAREST, center=centre)
    out = Image.new('RGBA', (w, h))
    px, src = out.load(), big.load()
    for y in range(h):
        for x in range(w):
            seen = Counter(src[x * 8 + i, y * 8 + j] for j in range(8) for i in range(8))
            if seen[EMPTY] > 32:
                continue
            seen.pop(EMPTY, None)
            px[x, y] = seen.most_common(1)[0][0]
    allowed = rim(frame)
    line = min(allowed, key=lambda c: sum(c[:3]))
    gaps = [(i, j) for y in range(h) for x in range(w) if px[x, y][3] and px[x, y] not in allowed
            for i, j in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)) if 0 <= i < w and 0 <= j < h and not px[i, j][3]]
    for i, j in gaps:
        px[i, j] = line
    return out

def bank(frame, side):
    """Fledermaus dreiviertel nach rechts: hinterer Fluegel verkuerzt und angehoben, vorderer haengt, Kopf gedreht."""
    w, h = frame.size
    mid, half = w // 2, 4
    far = 1 if side == 'down' else -1       # +1: der Fluegel rechts im Bild zeigt nach hinten
    px = frame.load()
    out = Image.new('RGBA', (w, h))
    dst = out.load()
    for x in range(w):
        d = (x - mid + 0.5) * far            # Abstand zur Mitte, positiv = hinterer Fluegel
        if abs(d) <= half:
            sx, dy = x, 0
        else:
            reach = abs(d) - half
            reach = reach / 0.6 if d > 0 else reach / 0.95
            sx = int(mid + (1 if x >= mid else -1) * (half + reach))
            dy = -round((abs(d) - half) * 0.45) if d > 0 else round((abs(d) - half) * 0.35)
        if not 0 <= sx < w:
            continue
        for y in range(h):
            if px[sx, y][3] and 0 <= y + dy < h:
                c = px[sx, y]
                # abgewandter Fluegel etwas dunkler
                dst[x, y + dy] = tuple(round(v * 0.82) for v in c[:3]) + (c[3],) if d > half else c
    # Gesicht (alles Farbige im Rumpf) in Blickrichtung ruecken
    face = [(x, y, dst[x, y]) for y in range(h) for x in range(mid - 6, mid + 6)
            if dst[x, y][3] and max(dst[x, y][:3]) - min(dst[x, y][:3]) > 40]
    for x, y, _ in face:
        dst[x, y] = (70, 70, 70, 255)
    for x, y, c in face:
        dst[x + 2, y] = c
    return out

for name, turns in TURNS.items():
    meta = client / 'sprites' / f'{name}.json'
    text = meta.read_bytes().decode()
    data = json.loads(text)
    anims, w, h = data['animations'], data['width'], data['height']
    src = Image.open(client / 'img' / '1' / f'{name}.png').convert('RGBA')
    straight = {k: a for k, a in anims.items() if not k.endswith(('_downright', '_upright'))}
    todo = [(f'{act}_{side}right', f'{act}_{view}', angle) for side, (view, angle) in zip(('down', 'up'), turns)
            for act in ('walk', 'idle', 'atk') if f'{act}_{view}' in straight]
    first = max(a['row'] for a in straight.values()) + 1
    width = max(src.width, max(anims[s]['length'] for _, s, _ in todo) * w)
    sheet = Image.new('RGBA', (width, (first + len(todo)) * h))
    sheet.paste(src.crop((0, 0, src.width, first * h)), (0, 0))
    for row, (target, source, angle) in enumerate(todo, first):
        a = anims[source]
        for k in range(a['length']):
            frame = src.crop((k * w, a['row'] * h, (k + 1) * w, (a['row'] + 1) * h))
            side = 'down' if target.endswith('_downright') else 'up'
            sheet.paste(bank(frame, side) if angle == 'near' else turn(frame, angle), (k * w, row * h))
        anims[target] = {'length': a['length'], 'row': row}
    for s in (1, 2, 3):
        path = client / 'img' / str(s) / f'{name}.png'
        if path.exists():
            sheet.resize((sheet.width * s, sheet.height * s), Image.NEAREST).save(path)
    nl = '\r\n' if '\r\n' in text else '\n'
    meta.write_bytes((json.dumps(data, indent='\t') + '\n').replace('\n', nl).encode())
    print(name, len(todo))
