'use strict';
// Bodenschicht neu erzeugen: aus den Bodenarten am Rand eines Gebiets und Rauschen entsteht ein neues
// Raster (Wiese, Sand, Erde ...), das mit den Randkacheln des Originalblatts gekachelt wird.
import type {Tile, Rand} from './types';

/** Karte im Bau: nur Breite und Kacheln. */
export type Grid = {width: number; data: Tile[]};
/** Kacheln ueber einer Wand und die Nachbarfelder, deren Boden unter ihr liegen kann. */
export type Rim = {over: number[]; beside: number[]};
/** Neues Stueck einer Zone (siehe regrow). */
export type Area = {spans: [first: number, last: number][]; fresh: Set<number>; outside: Set<number>; rims: Map<number, Rim>;
    shares: Map<number, number>; main: number; lake: Map<number, number[]>};
type Offset = [dx: number, dy: number];
type Sides = [side: string, dx: number, dy: number][];
type Steps = [side: string, step: number][];

// Je Bodenart die vier Kacheln des 2x2-Musters.
const FAMILIES = [[155, 156, 175, 176], [15, 16, 35, 36], [299, 300, 319, 320], [339, 340, 359, 360],
    [419, 420, 439, 440], [546, 547, 566, 567], [459, 460, 479, 480], [552, 553, 572, 573], [871, 872, 891, 892],
    [1715, 1716, 1735, 1736], [1358, 1359, 1378, 1379]];
const GRASS = 0, SAND = 1, SMOOTH = 2, BEACH = 3, OLIVE = 5, DIRT = [6, 7], GRAVEL = 8, ASH = 9, DARK = 10;
const TYPE = new Map<number, number>();
FAMILIES.forEach((family, type) => family.forEach(id => TYPE.set(id, type)));
// weitere volle Kacheln derselben Boeden
([[GRASS, [153, 154, 173, 174, 158, 159, 160, 178, 179, 180, 198, 199, 200]], [4, [1827, 1828, 1847, 1848]], [SMOOTH, [335, 336, 355, 356]], [BEACH, [379, 380, 400]],
    [SAND, [556, 557, 558, 559, 576, 577, 578, 579, 11, 12, 13, 14, 31, 32, 33, 34, 53, 54, 55, 56, 73, 74, 75, 76].concat(
        [710, 730, 750, 770].flatMap(id => [0, 1, 2, 3, 4, 5].map(n => id + n)))],
    [GRAVEL, [869, 870, 889, 890]], [ASH, [1713, 1714, 1733, 1734]]] as [type: number, ids: number[]][]).forEach(([type, ids]) => ids.forEach(id => TYPE.set(id, type)));
// Arten mit ausgefranstem Rand: Abstand ihrer Randkacheln im Blatt von denen der Wiese; frueher = liegt weiter oben
const FRINGED = new Map<number, number>([[GRASS, 0], [OLIVE, 391], [GRAVEL, 716], [ASH, 1560]]);
const RANK = new Map([...FRINGED.keys()].map((type, n) => [type, 4 - n]));
const rank = (type: number) => RANK.get(type) || 0;
// Randkacheln der Wiese; Schluessel = Seiten, an denen der andere Boden liegt
const EDGES: {[sides: string]: number[]} = {N: [93, 94, 95, 96], S: [193, 194, 195, 196], W: [112, 132, 152, 172], E: [117, 137, 157, 177],
    NW: [92], NE: [97], SW: [192], SE: [197]};
// geriffelter Strandsand laeuft zum glatten hin so aus
const RIPPLE: {[sides: string]: number} = {N: 339, NW: 339, NE: 340, E: 340, SE: 360, S: 379, SW: 380, W: 400};
// auch Erde (397) und heller Sand (403) haben solche Raender, dort zaehlt der Boden darunter
const DELTAS = [...FRINGED.values(), 397, 403];

// Abwechslung auf voller Flaeche: Streublumen, Kiesel, Verfaerbungen (passen nahtlos zum Muster)
const DOTS = new Map<number, number[]>([[GRASS, [158, 159, 160]], [4, [1827, 1828, 1847, 1848]]]);
const STAINS = [[11, 12, 31, 32], [13, 14, 33, 34], [53, 54, 73, 74], [55, 56, 75, 76]];

const layers = (v: Tile) => ([] as number[]).concat(v);
const parity = (x: number, y: number) => (y % 2) * 2 + (x % 2);
const plain = (type: number | null): type is number => type !== null && !DIRT.includes(type) && type !== DARK;

// Lava (auch mit Blasen) und ihr Ufer: dunkler Boden mit gluehendem Rand, im Blatt wie der Wiesenrand angeordnet
const LAVA = 1181, BUBBLES = [1401, 1411, 1421, 1428], SHORE = 1203;
const isLava = (id: number) => id === LAVA || (id >= 1401 && id <= 1417) || (id >= 1421 && id <= 1435);
const isShore = (id: number) => { const col = (id - 1) % 20, row = Math.floor((id - 1) / 20); return row >= 64 && row <= 69 && col >= 14; };

// Randkachel: 6x6-Block ohne die vollen Mittelkacheln. Ergebnis: Abstand ihres Blocks oder null.
function fringeOf(id: number): number | null {
    const delta = DELTAS.find(d => {
        const t = id - d - 1, col = t % 20, row = Math.floor(t / 20);
        return t >= 0 && col >= 11 && col <= 16 && row >= 4 && row <= 9 && !(col >= 12 && col <= 15 && row >= 7 && row <= 8);
    });
    return delta === undefined ? null : delta;
}
const isFringe = (id: number) => fringeOf(id) !== null;

// Bodenart eines Kachelstapels, wenn er nur aus Boden und Rand besteht; sonst null.
function typeOf(value: Tile): number | null {
    const [base, ...over] = layers(value);
    if(!TYPE.has(base!)) { return null; }
    let type = TYPE.get(base!)!;
    for(const id of over) {
        if(TYPE.has(id)) { type = TYPE.get(id)!; continue; }
        const delta = fringeOf(id);
        if(delta === null) { return null; }
        for(const [own, d] of FRINGED) { if(d === delta) { type = own; } }
    }
    return type;
}

// Weiches Rauschen zwischen 0 und 1.
function noise(rand: Rand, size: number): (x: number, y: number) => number {
    const grid = new Map<string, number>();
    const at = (x: number, y: number) => {
        const key = x + ',' + y;
        if(!grid.has(key)) { grid.set(key, rand(1000) / 1000); }
        return grid.get(key)!;
    };
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const octave = (x: number, y: number) => {
        const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
        return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
    };
    return (x: number, y: number) => octave(x / size, y / size) * 0.7 + octave(x / size * 2.3 + 71, y / size * 2.3 + 37) * 0.3;
}

// map = {width, data}; area: spans[x] = [erste, letzte Zeile] des neuen Stuecks je Spalte; fresh = seine begehbaren,
// outside = seine gesperrten Bodenfelder (hinter den Randwaenden); rims = Wandfelder auf Bodenkacheln; shares = Anteile
// der Bodenarten in der Umgebung; main = haeufigste.
function regrow(map: Grid, area: Area, rand: Rand): void {
    const {spans, fresh, outside, rims, shares, main} = area;
    const w = map.width, width = spans.length, at = (x: number, y: number) => y * w + x;
    const rows = map.data.length / w;
    const read = (i: number) => typeOf(map.data[i]!);
    // Bodenart knapp ueber und unter dem Stueck: dort laeuft der Boden weiter
    const edge = (x: number, y: number, step: number, wanted: (type: number | null) => boolean) => {
        for(let n = 0; n < 4; n += 1) {
            const row = y + n * step;
            if(row < 0 || row >= rows) { break; }
            const type = read(at(x, row));
            if(wanted(type)) { return type; }
        }
        return null;
    };
    const shared = (type: number | null) => shares.has(type!);
    const fields = FAMILIES.map(() => noise(rand, 8)), wobble = noise(rand, 4);
    const kind = new Map<number, number>();
    for(const i of fresh) {
        const x = i % w, y = Math.floor(i / w), [from, to] = spans[x]!;
        const reach = 5 + Math.round((wobble(x, y) - 0.5) * 6);
        const side = Math.max(0, Math.min(width - 1, x + Math.round((wobble(y, x) - 0.5) * 7)));
        const near: [own: number | null, distance: number][] = [[edge(side, spans[side]![0] - 1, -1, shared), y - from], [edge(side, spans[side]![1] + 1, 1, shared), to - y]];
        let best = main, score = -Infinity;
        shares.forEach((share, type) => {
            let value = share + (fields[type]!(x, y) - 0.5) * 2.2;
            near.forEach(([own, distance]) => {
                if(own === type) { value += Math.max(0, 1 - distance / Math.max(2, reach)) * 1.4; }
            });
            if(value > score) { score = value; best = type; }
        });
        kind.set(i, best);
    }
    // Hinter den Waenden laeuft nur weiter, was dort schon liegt
    for(const i of outside) {
        const x = i % w, y = Math.floor(i / w), [from, to] = spans[x]!;
        const above = edge(x, from - 1, -1, plain), below = edge(x, to + 1, 1, plain);
        if(above === null && below === null) { continue; }
        const share = (y - from + 0.5) / (to - from + 1) + (fields[0]!(x, y) - 0.5) * 0.9;
        kind.set(i, (below === null || (above !== null && share < 0.5) ? above : below)!);
    }
    const spread = [...outside].filter(i => kind.has(i));
    for(let n = 0; n < spread.length; n += 1) {
        for(const d of [-1, 1, -w, w]) {
            const j = spread[n]! + d;
            if(outside.has(j) && !kind.has(j)) { kind.set(j, kind.get(spread[n]!)!); spread.push(j); }
        }
    }
    for(const i of outside) { if(!kind.has(i)) { kind.set(i, main); } }
    // unter der Wand liegt der Boden, der daneben liegt
    const under = new Map<number, number>();
    for(const [i, rim] of rims) {
        const type = rim.beside.map(j => (kind.has(j) ? kind.get(j)! : j >= 0 ? read(j) : null)).find(plain);
        under.set(i, type === undefined ? main : type);
    }
    under.forEach((type, i) => kind.set(i, type));

    // null = Feld, neben dem jede Art sein darf
    const typeAt = (x: number, y: number): number | null => {
        if(x < 0 || x >= width || y < 0 || y >= rows) { return null; }
        const i = at(x, y);
        return kind.has(i) ? kind.get(i)! : read(i);
    };
    // Keine einzelnen Felder und keine ein Feld breiten Streifen: jedes Feld gehoert zu einem 2x2-Block.
    const thick = (x: number, y: number, type: number) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as Offset[]).some(([dx, dy]) =>
        ([[0, 0], [1, 0], [0, 1], [1, 1]] as Offset[]).every(([a, b]) => {
            const other = typeAt(x + dx + a, y + dy + b);
            return (x + dx + a === x && y + dy + b === y) || other === null || other === type;
        }));
    for(let pass = 0; pass < 20; pass += 1) {
        let changed = 0;
        for(const [i, type] of kind) {
            const x = i % w, y = Math.floor(i / w);
            const around = [typeAt(x - 1, y), typeAt(x + 1, y), typeAt(x, y - 1), typeAt(x, y + 1)].filter(plain);
            const count = (t: number) => around.filter(o => o === t).length;
            const other = around.filter(t => t !== type).sort((a, b) => count(b) - count(a))[0];
            if(other === undefined) { continue; }
            const eight = [-1, 0, 1].reduce((sum, dy) => sum + [-1, 0, 1].filter(dx => (dx || dy) && typeAt(x + dx, y + dy) === other).length, 0);
            // glaetten, dann Duennes entfernen; in den letzten Durchgaengen gewinnt die obere Art nicht zurueck
            if((pass < 6 && eight >= 5) || (!thick(x, y, type) && (thick(x, y, other) || (pass > 8 && rank(other) < rank(type))))) {
                kind.set(i, other);
                changed += 1;
            }
        }
        if(!changed && pass > 8) { break; }
        if(!changed) { pass = Math.max(pass, 8); }
    }
    // kacheln: das neue Stueck und die nackten Felder direkt daneben, deren Raender davon abhaengen
    const paint = new Set(kind.keys());
    for(const i of kind.keys()) {
        for(const d of [-1, 1, -w, w]) {
            const j = i + d;
            if(kind.has(j) || j % w >= width || map.data[j] === undefined) { continue; }
            const own = read(j)!;
            // nur anfassen, was einen Rand hat oder jetzt einen braucht
            if(FRINGED.has(own) && (Array.isArray(map.data[j]) || rank(own) > rank(kind.get(i)!))) { paint.add(j); }
        }
    }
    const next = new Map<number, Tile>();
    for(const i of paint) {
        const x = i % w, y = Math.floor(i / w), type = typeAt(x, y)!;
        let value = [FAMILIES[type]![parity(x, y)]!];
        if(type === BEACH) {
            const key = ([['N', 0, -1], ['S', 0, 1], ['W', -1, 0], ['E', 1, 0]] as Sides).filter(([, dx, dy]) => typeAt(x + dx, y + dy) === SMOOTH).map(d => d[0]).join('');
            value = [RIPPLE[key] || 359];
        }
        if(FRINGED.has(type)) {
            const lower = (dx: number, dy: number) => { const t = typeAt(x + dx, y + dy); return plain(t) && rank(t) < rank(type) ? t : null; };
            const sides = ([['N', 0, -1], ['S', 0, 1], ['W', -1, 0], ['E', 1, 0]] as Sides).map(([name, dx, dy]): [string, number | null] => [name, lower(dx, dy)]).filter(s => s[1] !== null);
            const key = sides.map(s => s[0]).join(''), list = EDGES[key];
            if(list) {
                const n = key.length === 2 ? 0 : key === 'N' || key === 'S' ? x % 4 : y % 4;
                value = [FAMILIES[sides[0]![1]!]![parity(x, y)]!, list[n]! + FRINGED.get(type)!];
            }
        }
        if(rims.has(i)) { value = value.concat(rims.get(i)!.over); }
        next.set(i, value.length === 1 ? value[0]! : value);
    }
    const flat = (i: number) => kind.get(i) === SMOOTH && fresh.has(i) && [299, 300, 319, 320].includes(next.get(i) as number);
    const full = (i: number, type: number) => fresh.has(i) && kind.get(i) === type && !Array.isArray(next.get(i));
    for(const i of fresh) {
        const type = kind.get(i)!;
        if(DOTS.has(type) && full(i, type) && !rand(70)) { next.set(i, DOTS.get(type)![rand(DOTS.get(type)!.length)]!); }
        const block = [i, i + 1, i + w, i + w + 1];
        if(!rand(45) && block.every(j => full(j, SAND) && (next.get(j) as number) < 40 && (next.get(j) as number) > 14 && ![31, 32, 33, 34].includes(next.get(j) as number))) {
            const stain = STAINS[rand(STAINS.length)]!;
            block.forEach((j, n) => next.set(j, stain[n]!));
        }
        if(!rand(60) && block.every(flat)) { block.forEach((j, n) => next.set(j, [335, 336, 355, 356][n]!)); }
    }
    next.forEach((value, i) => { map.data[i] = value; });
}

// Lava im neuen Stueck: lake = Feld -> Aufsaetze (Klippenteile ueber der Lava). Am Fuss der Klippen liegt
// stellenweise dunkles Ufer.
function pour(map: Grid, area: Pick<Area, 'lake'>, rand: Rand): void {
    const {lake} = area, w = map.width;
    if(!lake.size) { return; }
    // was schon da ist: true = Ufer, false = Lava, null = etwas anderes
    const read = (i: number) => {
        const ids = layers(map.data[i]!);
        if(!ids.every(id => isLava(id) || isShore(id))) { return null; }
        return ids.some(isShore);
    };
    const swell = noise(rand, 5), dark = new Map<number, boolean>();
    const cliff = (i: number) => (lake.has(i) ? lake.get(i)!.length > 0 : read(i) === null);
    for(const [i, over] of lake) {
        const x = i % w, y = Math.floor(i / w);
        // in der Mitte bleibt immer ein Lavastrom
        let left = i, right = i;
        while(!cliff(left - 1) && i - left < 20) { left -= 1; }
        while(!cliff(right + 1) && right - i < 20) { right += 1; }
        const reach = Math.min(Math.round((swell(x, y) - 0.38) * 9), over.length ? 9 : (right - left - 1) >> 1);
        let near = over.length > 0 && reach > 0;
        for(let d = 1; d <= reach && !near; d += 1) { near = [d, -d].some(k => cliff(i + k)); }
        dark.set(i, near);
    }
    const at = (i: number) => (dark.has(i) ? dark.get(i)! : read(i));
    const thick = (i: number, own: boolean) => [-1 - w, -w, -1, 0].some(o => [0, 1, w, w + 1].every(c => { const t = at(i + o + c); return i + o + c === i || t === null || t === own; }));
    for(let pass = 0; pass < 16; pass += 1) {
        let changed = 0;
        for(const [i, own] of dark) {
            // duenne Streifen verschwinden; am Ende gewinnt die Lava
            if(!thick(i, own) && (own || pass < 8)) { dark.set(i, !own); changed += 1; }
        }
        if(!changed) { break; }
    }
    const paint = new Set(dark.keys());
    for(const i of dark.keys()) { for(const d of [-1, 1, -w, w]) { if(!dark.has(i + d) && read(i + d)) { paint.add(i + d); } } }
    const next = new Map<number, Tile>();
    for(const i of paint) {
        const x = i % w, y = Math.floor(i / w), over = lake.get(i) || [];
        let value = [over.length || rand(12) ? LAVA : BUBBLES[rand(BUBBLES.length)]!];
        if(at(i)) {
            const key = ([['N', -w], ['S', w], ['W', -1], ['E', 1]] as Steps).filter(([, d]) => at(i + d) === false).map(([name]) => name).join(''), list = EDGES[key];
            if(!key) { value = [FAMILIES[DARK]![parity(x, y)]!]; }
            else if(list) { value = [LAVA, list[key.length === 2 ? 0 : key === 'N' || key === 'S' ? x % 4 : y % 4]! + SHORE]; }
        }
        value = value.concat(over);
        next.set(i, value.length === 1 ? value[0]! : value);
    }
    next.forEach((value, i) => { map.data[i] = value; });
}

const api = {LAVA, isLava, isShore, pour, FAMILIES, TYPE, DIRT, DARK, isFringe, typeOf, noise, regrow};
module.exports = api;
export type Api = typeof api;
