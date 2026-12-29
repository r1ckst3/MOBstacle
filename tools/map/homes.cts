'use strict';
// Wohnhaeuser: jede verschlossene Haustuer im Dorf fuehrt in eine moeblierte Stube.
// Die Stuben entstehen in neuen Zeilen unter der Karte, aus den Kacheln des Koenigszimmers.
import type {ClientMap, ServerMap, Tile} from './types';
import type {MapHome, MapDoor, Furniture, Point} from '../../shared/js/mapdata';

type Cell = [x: number, y: number];
type Item = [name: string, x: number, y: number];
type Plan = {w: number; h: number; items: Item[]; rug: Item; seat: Cell};

const AREA = {left: 1, right: 84, top: 190, bottom: 261}, SQUARE = {x: 38, y: 210};
// Tuerkachel je Haustyp und wo darin die Oeffnung sitzt (Pixel: Mitte, Grundlinie); der Browser
// zeichnet dort den offenen Torbogen (renderer.js, drawOpenDoors).
const DOORS = [168, 367, 1636], OPENING: {[leaf: number]: Cell} = {168: [0, 16], 367: [8, 8], 1636: [0, 0]};
const VOID = 4, SLOT_W = 28, SLOT_H = 18, COLS = 6;

// Ausschnitte in client/img/common/furniture.png: x, y, Breite, Hoehe (siehe tools/make-furniture.cts)
const SHEET = {w: 362, h: 32};
const SPRITES: Furniture['sprites'] = {
    bed_red: [0, 0, 16, 32], bed_blue: [16, 0, 16, 32], bed_green: [32, 0, 16, 32],
    cover_red: [48, 0, 16, 32], cover_blue: [64, 0, 16, 32], cover_green: [80, 0, 16, 32],
    table_candle: [96, 0, 16, 16], table_meal: [112, 0, 16, 16], table_long: [128, 0, 32, 16],
    chair_left: [160, 0, 16, 16], chair_right: [176, 0, 16, 16], shelf: [192, 0, 16, 24],
    chest: [208, 0, 16, 16], barrel: [224, 0, 16, 16], plant: [96, 16, 16, 16], rug: [240, 0, 32, 32],
    rug_red: [272, 0, 32, 32], window: [112, 16, 16, 16],
    chessboard: [128, 16, 16, 16], table_small: [144, 16, 16, 16],
    wallclock: [304, 0, 16, 24], mirror: [320, 0, 26, 26], memoryboard: [346, 0, 16, 16]
};

// Grundrisse (Breite x Hoehe des Bodens): 'spot' = Spalte/Zeile im Boden. Die Mittelspalte und
// die unterste Zeile bleiben frei. seat: dort steht man abends; bed: dort schlaeft man.
// Stuben (in der Reihenfolge der Haustueren) mit Schachbrett: Grundrisse mit zwei Stuehlen am Tisch.
// Dort steht statt des langen bzw. gedeckten Tisches ein kleiner: Stuhl, Tisch, Stuhl direkt nebeneinander.
const CHESS = [1, 3, 5];
// Stube mit dem Memorytisch: derselbe kleine Tisch mit zwei Stuehlen.
const MEMORY = 2;
function chessPlan(plan: Plan): Plan {
    const [, x, y] = plan.items.find(([name]) => name === 'chair_left')!;
    const others = plan.items.filter(([name]) => !name.startsWith('chair_') && !name.startsWith('table_'));
    return {...plan, seat: [x, y], items: others.concat([['chair_left', x, y], ['table_small', x + 1, y], ['chair_right', x + 2, y]])};
}

const PLANS: Plan[] = [
    {w: 7, h: 6, items: [['bed_red', 0, 0], ['shelf', 2, 0], ['chest', 6, 0], ['chair_left', 4, 3], ['table_meal', 5, 3], ['plant', 0, 4]],
        rug: ['rug', 1, 2], seat: [4, 3]},
    {w: 9, h: 6, items: [['bed_blue', 8, 0], ['bed_blue', 6, 0], ['shelf', 1, 0], ['shelf', 2, 0], ['chair_left', 0, 3], ['table_long', 1, 3], ['chair_right', 3, 3], ['barrel', 8, 4]],
        rug: ['rug_red', 5, 2], seat: [0, 3]},
    {w: 7, h: 6, items: [['bed_green', 6, 0], ['barrel', 0, 0], ['barrel', 1, 0], ['chair_left', 0, 3], ['table_candle', 1, 3], ['chair_right', 2, 3], ['chest', 6, 4]],
        rug: ['rug', 4, 2], seat: [2, 3]},
    {w: 9, h: 6, items: [['bed_green', 0, 0], ['plant', 2, 0], ['shelf', 6, 0], ['chest', 8, 0], ['chair_left', 5, 3], ['table_long', 6, 3], ['chair_right', 8, 3], ['barrel', 0, 4]],
        rug: ['rug_red', 1, 2], seat: [8, 3]},
    {w: 7, h: 6, items: [['bed_blue', 0, 0], ['shelf', 4, 0], ['plant', 6, 0], ['chair_left', 4, 2], ['table_candle', 5, 2], ['chair_right', 6, 2], ['chest', 0, 4]],
        rug: ['rug', 1, 2], seat: [6, 2]},
    {w: 9, h: 6, items: [['bed_red', 8, 0], ['chest', 6, 0], ['shelf', 2, 0], ['barrel', 0, 0], ['chair_left', 1, 2], ['table_meal', 2, 2], ['chair_right', 3, 2], ['plant', 8, 4]],
        rug: ['rug_red', 5, 2], seat: [1, 2]}
];

// Felder unter einem Moebel (die Matte und der obere Teil des Regals sperren nichts)
function footprint(name: string, x: number, y: number): Cell[] {
    if(name.startsWith('bed_')) { return [[x, y], [x, y + 1]]; }
    return name === 'table_long' ? [[x, y], [x + 1, y]] : [[x, y]];
}

// Verschlossene Haustueren, deren Vorplatz vom Dorfplatz aus zu Fuss erreichbar ist.
function houseDoors(client: ClientMap): (Point & {leaf: number})[] {
    const w = client.width, shut = new Set(client.collisions.concat(client.blocking || []));
    // In manchen Tagesvarianten steht etwas auf der Dorfmitte: dann gilt das naechste freie Feld.
    let start = SQUARE.y * w + SQUARE.x;
    for(let r = 1; shut.has(start) && r <= 8; r += 1) {
        for(let y = SQUARE.y - r; y <= SQUARE.y + r && shut.has(start); y += 1) {
            for(let x = SQUARE.x - r; x <= SQUARE.x + r && shut.has(start); x += 1) { if(!shut.has(y * w + x)) { start = y * w + x; } }
        }
    }
    const seen = new Set([start]), queue = [start];
    for(let n = 0; n < queue.length; n += 1) {
        for(const i of [queue[n]! - 1, queue[n]! + 1, queue[n]! - w, queue[n]! + w]) {
            const x = i % w, y = Math.floor(i / w);
            if(x < AREA.left || x > AREA.right || y < AREA.top || y > AREA.bottom || seen.has(i) || shut.has(i)) { continue; }
            seen.add(i);
            queue.push(i);
        }
    }
    const found: (Point & {leaf: number})[] = [];
    for(let y = AREA.top; y <= AREA.bottom; y += 1) {
        for(let x = AREA.left; x <= AREA.right; x += 1) {
            const layers = ([] as number[]).concat(client.data[y * w + x]!), leaf = DOORS.find(id => layers.includes(id));
            if(leaf && seen.has((y + 1) * w + x) && !client.doors.some(d => d.x === x && d.y === y)) { found.push({x, y, leaf}); }
        }
    }
    return found;
}

// Stube aus den Kacheln des Koenigszimmers (innen w x h, Ausgang unten in der Mitte).
function walls(w: number, h: number): Tile[][] {
    const rows: Tile[][] = [];
    const alt = (i: number, a: number, b: number) => (i % 2 ? b : a);
    const line = <T,>(n: number, make: (i: number) => T) => Array.from({length: n}, (_, i) => make(i));
    rows.push(([[VOID, 1445]] as Tile[]).concat(line(w + 2, i => [VOID, alt(i, 1446, 1447)]), [[VOID, 1450]]));
    rows.push(([[VOID, 1465], 1466] as Tile[]).concat(line(w, i => alt(i, 1467, 1468)), [1469, [VOID, 1470]]));
    for(let j = 0; j < h; j += 1) {
        const floor = line(w, i => alt(j, alt(i, 1487, 1488), alt(i, 1507, 1508)));
        rows.push(([[VOID, alt(j, 1485, 1505)], alt(j, 1486, 1506)] as Tile[]).concat(floor, [alt(j, 1489, 1509), [VOID, alt(j, 1490, 1510)]]));
    }
    const c = (w - 1) / 2;
    rows.push(([[VOID, 1525], 1526] as Tile[]).concat(line<Tile>(w, i => {
        if(i === c - 1) { return [1487, 1626]; }
        if(i === c) { return [1488, 1627]; }
        if(i === c + 1) { return [1487, 1628]; }
        return alt(i, 1527, 1528);
    }), [1529, [VOID, 1530]]));
    rows.push(([[VOID, 1545]] as Tile[]).concat(line(w + 2, i => {
        const d = i - 1 - c;
        return [VOID, Math.abs(d) <= 1 ? 1647 + d : alt(i, 1546, 1547)];
    }), [[VOID, 1550]]));
    return rows;
}

function apply(client: ClientMap, server: ServerMap): MapHome[] {
    const found = houseDoors(client), width = client.width, base = client.height;
    const height = base + Math.ceil(found.length / COLS) * SLOT_H, at = (x: number, y: number) => y * width + x;
    for(let i = width * base; i < width * height; i += 1) { client.data[i] = VOID; }
    const floor = new Set<number>(), doors: MapDoor[] = [], homes: MapHome[] = [];

    const Saloon = require('./saloon.cts') as import('./saloon.cts').Api;
    found.forEach((house, n) => {
        const bar = n === Saloon.HOUSE;
        const usual = PLANS[n % PLANS.length]!, plan = bar ? {...Saloon.PLAN, rug: null} : CHESS.includes(n) || n === MEMORY ? chessPlan(usual) : usual, c = (plan.w - 1) / 2;
        const left = n % COLS * SLOT_W + 10, top = base + Math.floor(n / COLS) * SLOT_H + 5;
        walls(plan.w, plan.h).forEach((row, j) => row.forEach((tile, i) => { client.data[at(left + i - 2, top + j - 2)] = tile; }));
        for(let j = 0; j < plan.h; j += 1) { for(let i = 0; i < plan.w; i += 1) { floor.add(at(left + i, top + j)); } }
        const exit = {x: left + c, y: top + plan.h};
        floor.add(at(exit.x, exit.y));

        const [ox, oy] = OPENING[house.leaf]!;
        const home: MapHome = {house: {x: house.x, y: house.y}, arch: {x: house.x * 16 + ox, y: house.y * 16 + oy}, front: {x: house.x, y: house.y + 1}, exit,
            room: {x: left, y: top, w: plan.w, h: plan.h}, items: [], beds: [], seat: null!};
        // Fenster an der Rueckwand, wo kein Regal davorsteht
        for(const dx of bar ? [] : [-2, 2]) {
            if(!plan.items.some(([name, i]) => name === 'shelf' && i === c + dx)) { home.items.push(['window', left + c + dx, top - 1]); }
        }
        if(bar) {
            home.bar = true;
            // Dielen zuerst, die Moebel stehen darauf
            for(let j = 0; j < plan.h; j += 1) { for(let i = 0; i < plan.w; i += 1) { home.items.push(['floor', left + i, top + j]); } }
        }
        for(const [name, i, j] of ((plan.rug ? [plan.rug] : []) as Item[]).concat(plan.items)) {
            home.items.push([name, left + i, top + j]);
            // an der Wand haengende Stuecke sperren nichts
            if(name.startsWith('rug') || j < 0) { continue; }
            (bar ? Saloon.footprint(name, i, j) : footprint(name, i, j)).forEach(([x, y]) => { floor.delete(at(left + x, top + y)); });
            // Geschlafen wird mit dem Kopf auf dem Kissen: die Figur steht auf dem Fussende.
            if(name.startsWith('bed_')) { home.beds.push({x: left + i, y: top + j + 1, cover: name.replace('bed', 'cover')}); }
        }
        home.seat = {x: left + plan.seat[0], y: top + plan.seat[1]};
        // auf dem kleinen Tisch zwischen den Stuehlen
        if(CHESS.includes(n) || n === MEMORY) {
            const [, i, j] = plan.items.find(([name]) => name === 'table_small')!;
            home.items.push([n === MEMORY ? 'memoryboard' : 'chessboard', left + i, top + j]);
        }
        homes.push(home);

        doors.push({x: house.x, y: house.y, p: 0, to: 'u', tx: exit.x, ty: exit.y - 1},
            {x: exit.x, y: exit.y, p: 0, to: 'd', tx: home.front.x, ty: home.front.y});
    });

    const entries = new Set(found.map(d => at(d.x, d.y)));
    for(const map of [client, server]) {
        map.height = height;
        const set = new Set(map.collisions);
        entries.forEach(i => set.delete(i));
        for(let i = width * base; i < width * height; i += 1) { if(!floor.has(i)) { set.add(i); } }
        map.collisions = [...set];
        if(map.blocking) { map.blocking = map.blocking.filter(i => !entries.has(i)); }
        map.doors = map.doors.concat(doors);
        map.homes = homes;
    }
    if(height > base) { client.musicAreas = (client.musicAreas || []).concat({x: 0, y: base, w: width, h: height - base, id: 'village'}); }
    client.furniture = {sheet: SHEET, sprites: SPRITES};
    client.saloon = {sheet: Saloon.SHEET, sprites: Saloon.SPRITES};
    // die Klaviermusik laeuft nur in der Bar (samt Ausgangsfeld); vor dem Dorfgebiet, das erste Gebiet gilt
    for(const home of homes) {
        if(home.bar) { client.musicAreas!.unshift({x: home.room.x, y: home.room.y, w: home.room.w, h: home.room.h + 1, id: 'saloon'}); }
    }
    return homes;
}

const api = {apply, houseDoors, footprint, SPRITES, SHEET, PLANS};
module.exports = api;
export type Api = typeof api;
