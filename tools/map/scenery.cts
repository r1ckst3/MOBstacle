'use strict';
// Landschaft fuer die neuen Stuecke der Zonen (stretch.js): lernt aus der fertigen Karte ganze Gegenstaende samt Sperren
// und freistehende Felsgebilde, misst, wie dicht jede Zone damit belegt ist, und stellt die neuen Stuecke ebenso voll:
// Felsgebilde, Baumgruppen, Steine und Kleinkram in Gruppen, dazwischen Lichtungen.
import type {Rand, Reader, Components, Zone, ZoneName, Piece, PieceCell, Share, Library, Placed, Tile} from './types';
import type {Area as Regrown} from './ground.cts';

type Offset = [dx: number, dy: number];
type ObjectDef = Pick<Piece, 'name' | 'w' | 'h' | 'also' | 'most' | 'tree' | 'group' | 'never'> & {id: number; on?: number[]};
/** Gegenstand mit seinen Feldern, wie objects() ihn auf der Karte gefunden hat. */
type Thing = Piece & {id: number};
/** Neues Stueck, das furnish() fuellt. */
type Area = Pick<Regrown, 'fresh'> & {zone: Zone; rows: number; placed?: Placed[]};
type Next = {width: number; data: Tile[]; shut: Set<number>; soft: Set<number>};

const Ground = require('./ground.cts') as import('./ground.cts').Api;

const GRASS = 0, SAND = 1, SMOOTH = 2, BEACH = 3, OLIVE = 5, GRAVEL = 8;
const AROUND: Offset[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const layers = (v: Tile) => ([] as number[]).concat(v);
const pack = (list: number[]): Tile => (list.length === 1 ? list[0]! : list);
const parity = (x: number, y: number) => (y % 2) * 2 + (x % 2);
const place = (id: number): [col: number, row: number] => [(id - 1) % 20, Math.floor((id - 1) / 20)];
const tile = (col: number, row: number) => row * 20 + col + 1;

// Gegenstaende im Kachelblatt: erste Kachel, Breite, Hoehe; on = nur auf diesen Boeden; also = Gewicht in Zonen,
// in denen sie (fast) nicht vorkommen, aber passen; most = hoechstens so oft je Stueck
const SANDY = [SAND, SMOOTH, OLIVE, GRAVEL], DRY = [SAND, SMOOTH, GRAVEL];
const OBJECTS: ObjectDef[] = [
    {name: 'Baum', id: 213, w: 4, h: 5, on: [GRASS], tree: true},
    {name: 'Laubloser Baum', id: 617, w: 4, h: 5, on: SANDY, tree: true},
    {name: 'Toter Baum', id: 794, w: 3, h: 6, on: SANDY, tree: true},
    {name: 'Verkohlter Baum', id: 1678, w: 3, h: 4, tree: true},
    {name: 'Palme', id: 1821, w: 5, h: 5, on: [SMOOTH, BEACH], tree: true},
    {name: 'Findling', id: 18, w: 3, h: 4, on: [GRASS], also: {Wald: 3}, most: 3},
    {name: 'Heller Findling', id: 757, w: 3, h: 4, also: {Strand: 2, Lava: 2}, most: 3},
    {name: 'Stein', id: 98, w: 1, h: 1, also: {Strand: 1}},
    {name: 'Grabstein', id: 61, w: 1, h: 2, on: [OLIVE], group: true},
    {name: 'Grabplatte', id: 101, w: 1, h: 2, on: [OLIVE], most: 2},
    {name: 'Zelt', id: 141, w: 2, h: 3, most: 1},
    {name: 'Brunnen', id: 281, w: 3, h: 4, on: [GRASS, SAND], most: 1},
    {name: 'Huette', id: 381, w: 3, h: 5, on: SANDY, most: 1},
    {name: 'Verfallene Huette', id: 601, w: 3, h: 5, on: SANDY, most: 1},
    // Sonnenschirme stehen nur direkt am Wasser (beach.js), nie in einem neuen Stueck
    {name: 'Sonnenschirm', id: 481, w: 2, h: 2, never: true},
    {name: 'Strauch', id: 312, w: 1, h: 1},
    {name: 'Kaktus', id: 332, w: 2, h: 3, on: DRY},
    {name: 'Pfahl', id: 701, w: 1, h: 4, on: SANDY, group: true},
    {name: 'Pfahl', id: 702, w: 1, h: 4, on: SANDY, group: true},
    {name: 'Pfahl', id: 703, w: 1, h: 4, on: SANDY, group: true},
    {name: 'Pfahl', id: 704, w: 1, h: 4, on: SANDY, group: true},
    // Zaeune stehen nie frei in einem neuen Stueck (siehe auch fences.js)
    {name: 'Zaun', id: 736, w: 5, h: 1, never: true},
    {name: 'Gerippe', id: 781, w: 4, h: 7, also: {Lava: 2}, most: 2},
    {name: 'Schaedel', id: 921, w: 5, h: 4, also: {Lava: 1.5}, most: 1},
    {name: 'Saeule', id: 1561, w: 3, h: 5, on: DRY, also: {Strand: 0.7}, most: 2},
    {name: 'Holzstapel', id: 5, w: 1, h: 2, on: [GRASS, SAND], also: {Wald: 2}, group: true, most: 5},
    {name: 'Felsbrocken', id: 257, w: 2, h: 2, on: [GRASS]},
    {name: 'Felsbrocken', id: 259, w: 2, h: 2, on: [GRASS], also: {Wald: 1}},
    {name: 'Steinplatten', id: 219, w: 2, h: 2, on: [GRASS]}
];

// ---- Klippen: der Felsring liegt dreimal im Blatt (braun, dunkel, braun mit Grasfuss) ----
const DARK_ROCK = 'dunkel', SAND_ROCK = 'braun', GRASS_ROCK = 'gras';
const within = (v: number, a: number, b: number) => v >= a && v <= b;
const rock = (id: number): string | null => {
    const [col, row] = place(id);
    if(within(row, 61, 69) && col <= 9) { return DARK_ROCK; }
    if((within(row, 55, 60) && col >= 6) || (within(row, 50, 53) && (col === 6 || col === 7)) || (within(row, 47, 49) && within(col, 6, 9))) { return GRASS_ROCK; }
    return within(row, 46, 54) && col >= 10 ? SAND_ROCK : null;
};
// dieselbe Kachel spiegelverkehrt
function mirrored(id: number): number {
    const [col, row] = place(id);
    if(within(row, 61, 69)) { return col === 3 && row === 65 ? id : tile(9 - col, row); }
    if(within(row, 55, 60)) { return tile(25 - col, row); }
    if(within(row, 50, 53) && col <= 7) { return tile(13 - col, row); }
    if(within(row, 47, 49) && col <= 9) { return tile(15 - col, row); }
    return col === 13 && row === 50 ? id : tile(29 - col, row);
}
// braune Klippe -> dunkel oder mit Grasfuss
function recolor(id: number, kind: string): number | null {
    const [col, row] = place(id);
    if(kind === SAND_ROCK) { return id; }
    if(kind === DARK_ROCK) { return tile(col - 10, row + 15); }
    if(row <= 48 && (col < 13 || col > 16)) { return id; }
    if((col === 14 || col === 15) && within(row, 47, 50)) { return tile(col - 8, row + 3); }
    // die geraden Mittelstuecke darueber sind dort leer
    if(row <= 51 && within(col, 13, 16) && (col !== 13 || row !== 50)) { return id; }
    if(row >= 49 && (col !== 13 || row !== 50)) { return tile(col <= 12 ? col - 4 : col, row + 6); }
    return null;
}
// Hoehlentor in der geraden Wand -> geschlossene Wand
const isGate = (id: number) => { const [col, row] = place(id); return within(row, 67, 69) && within(col, 10, 13); };
const closed = (id: number, x: number) => tile(13 + x % 4, place(id)[1] - 15);
const isLadder = (id: number) => { const [col, row] = place(id); return within(row, 91, 93) && within(col, 8, 11); };
const FORMS: Record<ZoneName, string> = {Lava: DARK_ROCK, Oedland: SAND_ROCK, Wald: GRASS_ROCK, Dorf: GRASS_ROCK, Strand: SAND_ROCK};
const FEET: {[rock: string]: number[] | null} = {[GRASS_ROCK]: [GRASS], [SAND_ROCK]: [SAND, SMOOTH, BEACH, OLIVE, GRAVEL], [DARK_ROCK]: null};

const catalog = new Map<number, ObjectDef>();
OBJECTS.forEach(o => { for(let r = 0; r < o.h; r += 1) { for(let c = 0; c < o.w; c += 1) { catalog.set(o.id + r * 20 + c, o); } } });

// Felder eines Gebildes, die von aussen nicht zu erreichen sind (Ringinneres)
function enclosed(cells: PieceCell[], w: number, h: number): Offset[] {
    const solid = new Set(cells.filter(c => c.shut || c.soft).map(c => (c.dy + 1) * (w + 2) + c.dx + 1)), seen = new Set([0]);
    for(const i of seen) {
        const x = i % (w + 2), y = Math.floor(i / (w + 2));
        for(const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as Offset[]) {
            const a = x + dx, b = y + dy, j = b * (w + 2) + a;
            if(a >= 0 && b >= 0 && a < w + 2 && b < h + 2 && !solid.has(j)) { seen.add(j); }
        }
    }
    const inside: Offset[] = [];
    for(let y = 0; y < h; y += 1) { for(let x = 0; x < w; x += 1) { const j = (y + 1) * (w + 2) + x + 1; if(!seen.has(j) && !solid.has(j)) { inside.push([x, y]); } } }
    return inside;
}

function finish(form: Piece): Piece {
    const mine = new Map(form.cells.map(c => [c.dx + ',' + c.dy, c])), inside = enclosed(form.cells, form.w, form.h);
    // das Innere eines Rings ist gesperrt wie auf der Originalkarte
    inside.forEach(([dx, dy]) => {
        const own = mine.get(dx + ',' + dy);
        if(own) { own.shut = true; } else { form.cells.push({dx, dy, over: [], shut: true, inside: true}); }
    });
    form.hill = inside.length;
    return form;
}

// Einzelne Gegenstaende: vollstaendige Vorkommen auf der Karte suchen, Sperren nach Mehrheit.
function objects(map: Reader, zones: Zone[], split: number, rows: number): Thing[] {
    type Seen = {dx: number; dy: number; id: number; shut: boolean};
    const {w, stack, solid} = map, found = new Map(OBJECTS.map(o => [o, new Map<number, Seen[]>()]));
    for(let i = 0; i < rows * w; i += 1) {
        if(i % w >= split) { continue; }
        for(const id of stack(i)) {
            const o = catalog.get(id);
            if(!o) { continue; }
            const dx = (id - o.id) % 20, dy = Math.floor((id - o.id) / 20), key = i - dy * w - dx, spots = found.get(o)!;
            if(!spots.has(key)) { spots.set(key, []); }
            spots.get(key)!.push({dx, dy, id, shut: solid(i)});
        }
    }
    const list: Thing[] = [];
    for(const [o, spots] of found) {
        const most = Math.max(0, ...[...spots.values()].map(c => c.length)), whole = [...spots].filter(([, c]) => c.length === most);
        if(!most || o.never) { continue; }
        // Sperren nach allen (fast) vollstaendigen Exemplaren: das groesste allein kann ein ganz gesperrter Randbaum sein
        const near = [...spots.values()].filter(c => c.length >= most * 0.7);
        const cells = whole[0]![1].flatMap(c => {
            const same = near.flatMap(l => l.filter(d => d.id === c.id));
            // eine Ecke, die nur die Ausnahme hat, gehoert nicht zur Vorlage
            return same.length * 2 < near.length ? [] : [{dx: c.dx, dy: c.dy, over: [c.id], shut: same.filter(d => d.shut).length * 2 > same.length}];
        });
        const counts: {[zone: string]: number} = {};
        for(const zone of zones) {
            counts[zone.name] = [...spots].filter(([i, c]) => c.length >= most * 0.7 && Math.floor(i / w) >= zone.top && Math.floor(i / w) <= zone.bottom).length;
        }
        list.push(Object.assign({}, o, {cells, counts, on: o.on || null}));
    }
    return list;
}

// Freistehende Felsgebilde (Ringe, Boegen, Waende) aus brauner und dunkler Klippe, Tore darin verschlossen.
function formations(map: Reader, split: number, rows: number): Piece[] {
    const {w, stack, solid, bare, empty, liquid} = map, seen = new Set<number>(), found = new Map<string, Piece & {rock: string}>();
    const stone = (i: number) => stack(i).some(id => rock(id) || isGate(id));
    for(let start = 0; start < rows * w; start += 1) {
        if(seen.has(start) || start % w >= split || !stone(start)) { continue; }
        const cells = [start];
        let free = true;
        seen.add(start);
        for(let n = 0; n < cells.length; n += 1) {
            const x = cells[n]! % w, y = Math.floor(cells[n]! / w);
            if(x < 2 || x >= split - 2 || y < 2 || cells.length > 260) { free = false; }
            for(const [dx, dy] of AROUND) {
                const i = (y + dy) * w + x + dx;
                if(x + dx < 0 || x + dx >= split || y + dy < 0 || y + dy >= rows) { continue; }
                if(stone(i)) { if(!seen.has(i)) { seen.add(i); cells.push(i); } continue; }
                // haengt an Leere, Lava, Wasser, Leitern oder fremden Bauteilen
                if(empty(i) || liquid(i) || stack(i).some(isLadder) || (!bare(i) && !stack(i).slice(1).every(id => catalog.has(id) || Ground.TYPE.has(id) || Ground.isFringe(id)) && solid(i))) { free = false; }
            }
        }
        const kinds = new Set(cells.flatMap(i => stack(i).map(rock)).filter(Boolean));
        if(!free || cells.length < 12 || kinds.size !== 1) { continue; }
        const xs = cells.map(i => i % w), ys = cells.map(i => Math.floor(i / w));
        const left = Math.min(...xs), top = Math.min(...ys), width = Math.max(...xs) - left + 1, height = Math.max(...ys) - top + 1;
        if(width > 30 || height > 18 || cells.some(i => stack(i).some(isLadder))) { continue; }
        const list = cells.map(i => {
            const gate = stack(i).some(isGate);
            const over = stack(i).filter(id => rock(id) || isGate(id)).map(id => (isGate(id) ? closed(id, i % w) : id));
            return {dx: i % w - left, dy: Math.floor(i / w) - top, over, shut: solid(i) || (gate && over.some(id => place(id)[1] > 52))};
        });
        const form = {name: 'Fels', w: width, h: height, rock: [...kinds][0]!, cells: list};
        found.set(list.map(c => c.dx + '.' + c.dy + ':' + c.over.join('+')).join(';'), form);
    }
    const all: Piece[] = [];
    for(const form of found.values()) {
        const flip = {name: form.name, w: form.w, h: form.h, rock: form.rock,
            cells: form.cells.map(c => ({dx: form.w - 1 - c.dx, dy: c.dy, over: c.over.map(mirrored), shut: c.shut}))};
        for(const one of [form, flip]) {
            for(const kind of one.rock === SAND_ROCK ? [SAND_ROCK, DARK_ROCK, GRASS_ROCK] : [one.rock]) {
                const cells = one.cells.map(c => ({dx: c.dx, dy: c.dy, shut: c.shut, over: kind === one.rock ? c.over : c.over.map(id => recolor(id, kind)!)}));
                if(cells.some(c => c.over.some(id => !id))) { continue; }
                all.push(finish({name: 'Fels', w: one.w, h: one.h, rock: kind, own: one.rock === kind, on: FEET[kind]!, cells, form: true}));
            }
        }
    }
    return all;
}

// Wie dicht ist eine Zone belegt? Randwaende (grosse Zusammenhaenge) zaehlen nicht mit.
const EDGE = 250;
function census(map: Reader, parts: Components, zone: Zone, split: number, reach: Set<number>, houses: Set<number>): Share {
    const {w, bare, stack} = map, sum = {land: 0, rock: 0, thing: 0};
    for(let y = zone.top; y <= zone.bottom; y += 1) {
        for(let x = 0; x < split; x += 1) {
            const i = y * w + x, part = parts.of[i];
            if(bare(i)) { sum.land += reach.has(i) ? 1 : 0; continue; }
            if(!part || part.cells.length > EDGE || houses.has(i)) { continue; }
            sum.land += 1;
            sum[stack(i).some(id => rock(id) || isGate(id)) ? 'rock' : 'thing'] += 1;
        }
    }
    return {land: sum.land, rock: sum.rock / Math.max(1, sum.land), thing: sum.thing / Math.max(1, sum.land)};
}

// Alles, was nur von der alten Karte abhaengt.
function library(map: Reader, parts: Components, zones: Zone[], split: number, rows: number, reach: Set<number>, houses: Set<number>): Library {
    const things = objects(map, zones, split, rows), forms = formations(map, split, rows), share: Library['share'] = {};
    // Kacheln, die auf der Karte immer gesperrt sind
    const stats = new Map<number, {shut: number; all: number}>();
    for(let i = 0; i < rows * map.w; i += 1) {
        for(const id of map.stack(i)) {
            const s = stats.get(id) || {shut: 0, all: 0};
            s.all += 1;
            s.shut += map.solid(i) ? 1 : 0;
            stats.set(id, s);
        }
    }
    for(const o of (things as Piece[]).concat(forms)) {
        o.cells.forEach(c => { if(c.over.some(id => { const s = stats.get(id); return s && s.all >= 4 && s.shut / s.all >= 0.9; })) { c.shut = true; } });
    }
    forms.forEach(finish);
    zones.forEach(zone => { share[zone.name] = census(map, parts, zone, split, reach, houses); });
    return {things, forms, share};
}

// So viel mehr als der Zonenschnitt: gleicht aus, dass Randwaende im neuen Stueck keine Vorspruenge und Tore haben
const PLUS: Record<ZoneName, number> = {Lava: 1.25, Oedland: 1.15, Wald: 1.1, Dorf: 1.15, Strand: 1.15};
const LEAST: Record<ZoneName, number> = {Lava: 0.11, Oedland: 0.08, Wald: 0.045, Dorf: 0.05, Strand: 0.1};

// Stellt das neue Stueck voll. 'taken' waechst mit; loose = kleine Einzelstuecke und Teiche der Zone (stretch.js).
function furnish(next: Next, area: Area, lib: Library, loose: Piece[], taken: Set<number>, rand: Rand, split: number): {rock: number; thing: number; small: number; count: number} {
    const w = next.width, zone = area.zone.name, at = (x: number, y: number) => y * w + x, share = lib.share[zone]!;
    const blocked = (i: number) => next.shut.has(i) || next.soft.has(i);
    const ground = (i: number) => Ground.typeOf(next.data[i]!);
    const spots = [...area.fresh].filter(i => !taken.has(i) && !blocked(i));
    const made = {rock: 0, thing: 0, small: 0, count: 0};
    area.placed = [];
    if(!spots.length) { return made; }

    // Dichte schwankt weich: Haufen und Lichtungen
    const field = Ground.noise(rand, 9);
    const fits = (o: Piece, x: number, y: number, margin: number, inside?: Set<number>) => {
        if(x < 1 || x + o.w >= split) { return false; }
        const own = new Set(o.cells.map(c => at(x + c.dx, y + c.dy)));
        for(const c of o.cells) {
            const i = at(x + c.dx, y + c.dy);
            if(inside) { if(!inside.has(i)) { return false; } }
            else {
                if(!area.fresh.has(i) || taken.has(i) || blocked(i)) { return false; }
                const type = ground(i);
                if(type === null || (o.on && !o.on.includes(type))) { return false; }
                // eingebackener Boden: nur auf voller Flaeche
                if((o.whole || o.baked) && Array.isArray(next.data[i])) { return false; }
            }
            if(!c.shut || inside) { continue; }
            // rundum bleibt begehbar: nichts wird abgeschlossen
            for(let dy = -margin; dy <= margin; dy += 1) {
                for(let dx = -margin; dx <= margin; dx += 1) {
                    const j = i + dy * w + dx;
                    if(!own.has(j) && blocked(j)) { return false; }
                }
            }
        }
        return true;
    };
    const lay = (o: Piece, x: number, y: number) => {
        for(const c of o.cells) {
            const i = at(x + c.dx, y + c.dy);
            if(c.over.length) { next.data[i] = pack((c.whole ? [] : layers(next.data[i]!)).concat(c.over)); }
            if(c.shut) { next.shut.add(i); }
            if(c.soft) { next.soft.add(i); }
            taken.add(i);
        }
        area.placed!.push({name: o.name, id: o.id || 0, x, y, w: o.w, h: o.h, cells: o.cells.length, form: o.form ? o.cells : null});
        made.count += 1;
    };
    // keine Reihen: gleichartige Nachbarn nie auf derselben Zeile oder Spalte, und der vierte nie auf einer Schraege
    const lined = (o: Piece, x: number, y: number) => area.placed!.some(p => p.id === (o.id || 0) && p.w === o.w && p.h === o.h &&
        ((Math.abs(p.y - y) < (o.h > 2 ? 2 : 1) && Math.abs(p.x - x) < 2 * o.w + 6) || (p.x === x && Math.abs(p.y - y) < 2 * o.h + 4)));
    const spot = () => spots[rand(spots.length)]!;
    const wild = (i: number) => { const v = field(i % w, Math.floor(i / w)); return v * v * 1000 * 1.9 > rand(1000); };

    // 1. Felsgebilde: gross zuerst, jedes hoechstens einmal
    const land = spots.length, rocks = Math.max(share.rock, LEAST[zone]) * PLUS[zone] * land;
    let things = share.thing * PLUS[zone] * land;
    const forms = lib.forms.filter(f => f.rock === FORMS[zone] && f.h <= area.rows + 6), uses = new Map<Piece | string, number>(), hills: number[][] = [];
    const shape = (f: Piece) => f.w + 'x' + f.h + ':' + f.cells.length;
    for(let tries = 0; forms.length && made.rock < rocks && tries < 4000; tries += 1) {
        const f = forms[rand(forms.length)]!, size = f.cells.length;
        // am Anfang die grossen, spaeter was noch hineinpasst
        if((tries < 800 && size < 40 && rand(4)) || size > (rocks - made.rock) * 1.7 + 14 || uses.has(shape(f)) && tries < 2500) { continue; }
        const i = spot(), x = i % w - rand(f.w), y = Math.floor(i / w) - rand(f.h);
        if((uses.get(shape(f)) || 0) > 1 || !fits(f, x, y, 2)) { continue; }
        const inner = f.cells.filter(c => c.inside).map(c => at(x + c.dx, y + c.dy));
        lay(f, x, y);
        uses.set(shape(f), (uses.get(shape(f)) || 0) + 1);
        made.rock += size;
        if(inner.length > 3) { hills.push(inner); }
    }

    // auf den Huegeln in den Ringen wachsen Baeume und Straeucher
    const pick = (list: Piece[]): Piece => {
        const sum = list.reduce((all, o) => all + o.weight!, 0);
        let roll = rand(10000) / 10000 * sum;
        return list.find(o => { roll -= o.weight!; return roll <= 0; }) || list[list.length - 1]!;
    };
    const stock = lib.things.map(o => Object.assign({}, o, {baked: [257, 259, 219].includes(o.id!), weight: o.counts![zone] || (o.also && o.also[zone]) || 0})).filter(o => o.weight);
    hills.forEach(inner => {
        const cells = new Set(inner);
        for(let n = 0, tries = 0; n < 1 + inner.length / 25 && tries < 40; tries += 1) {
            const o = pick(stock.filter(s => s.tree || s.w * s.h < 7).concat(stock[0]!)), i = inner[rand(inner.length)]!;
            const x = i % w - rand(o.w), y = Math.floor(i / w) - rand(o.h);
            if(o.baked || (o.on && !o.on.includes(ground(i)!)) || !fits(o, x, y, 1, cells)) { continue; }
            lay(o, x, y);
            o.cells.forEach(c => cells.delete(at(x + c.dx, y + c.dy)));
            n += 1;
        }
    });

    // 2. Teiche und andere grosse Einzelstuecke der Zone
    const pools = loose.filter(o => o.pool && o.h <= area.rows + 4);
    for(let tries = 0, n = 0; pools.length && n < 1 + Math.floor(land / 1100) && tries < 400; tries += 1) {
        const o = pools[rand(pools.length)]!, i = spot(), x = i % w - rand(o.w), y = Math.floor(i / w) - rand(o.h);
        if(uses.has(o) || !fits(o, x, y, 2)) { continue; }
        uses.set(o, 1);
        lay(o, x, y);
        made.thing += o.cells.length;
        n += 1;
    }

    // 3. Gegenstaende in Gruppen: Haeufigkeit wie in der Zone; was an Fels nicht unterkam, kommt hier dazu
    things += Math.max(0, rocks - made.rock) * 0.8;
    let plenty = 1;
    // nichts wird deutlich haeufiger als in der Zone selbst
    const cap = (o: Piece) => Math.min(o.most || Infinity, Math.ceil(o.weight! / share.land * land * (o.tree ? 2.5 : 1.5) * plenty) + (o.tree ? 3 : 1));
    const count = (o: Piece) => uses.get(o) || 0, room = (o: Piece) => count(o) < (o.name ? cap(o) : 6);
    for(let tries = 0; stock.length && made.thing < things && tries < 9000; tries += 1) {
        // reicht der Vorrat auf diesem Boden nicht, darf es mehr vom Gleichen sein
        plenty = tries < 5000 ? 1 : 2;
        const o = pick(stock), i = spot();
        if(!room(o) || (!wild(i) && tries < 4000)) { continue; }
        const x = i % w - (o.w >> 1), y = Math.floor(i / w) - (o.h >> 1);
        if(lined(o, x, y) || !fits(o, x, y, 1)) { continue; }
        const add = (one: Piece, a: number, b: number) => { lay(one, a, b); uses.set(one, count(one) + 1); made.thing += one.cells.length; };
        add(o, x, y);
        const size = o.group ? 2 + rand(4) : o.tree ? rand(4) : rand(2);
        const mates = o.name === 'Pfahl' ? stock.filter(s => s.name === 'Pfahl') : o.tree ? stock.filter(s => s.tree || rand(3) === 0) : stock.filter(s => s === o || s.w * s.h < 5);
        const wide = o.w + 5, tall = o.h + 3;
        for(let n = 0, more = 0; n < size && more < 25 && made.thing < things * 1.05; more += 1) {
            const one = o.group && o.name !== 'Pfahl' ? o : pick(mates), a = x + rand(2 * wide + 1) - wide, b = y + rand(2 * tall + 1) - tall;
            if(!room(one) || lined(one, a, b) || !fits(one, a, b, 1)) { continue; }
            add(one, a, b);
            n += 1;
        }
    }

    // 4. Kleinkram (Blumen, Kiesel, Muscheln), gern neben Groesserem
    const tiny = loose.filter(o => !o.pool), big = area.placed!.slice();
    for(let tries = 0; tiny.length && made.small < land * 0.011 && tries < 800; tries += 1) {
        const o = tiny[rand(tiny.length)]!;
        let i = spot();
        if(big.length && rand(3)) {
            const p = big[rand(big.length)]!;
            i = at(p.x + rand(p.w + 5) - 2, p.y + rand(p.h + 4) - 1);
        }
        const x = i % w, y = Math.floor(i / w);
        if(count(o) > 5 || lined(o, x, y) || !fits(o, x, y, 1)) { continue; }
        lay(o, x, y);
        uses.set(o, count(o) + 1);
        made.small += o.cells.length;
    }
    return made;
}

const isParasol = (id: number) => Boolean(catalog.get(id) && catalog.get(id)!.name === 'Sonnenschirm');

const api = {isParasol, isGate, objects, library, furnish, census, rock, catalog, OBJECTS, EDGE};
module.exports = api;
export type Api = typeof api;
