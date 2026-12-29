'use strict';
// Schafgehege: kleiner Zaun auf reiner Wiese, links oder rechts neben einem Haus auf gleicher Hoehe.
// Freistehende Zierbaeume duerfen dafuer weichen. Laeuft nach allen anderen Kartenschritten ausser dem Strecken.
import type {ClientMap, ServerMap} from './types';
import type {SheepPen, MapArea, Point, Rect} from '../../shared/js/mapdata';

type Cell = [x: number, y: number];
type Side = 'south' | 'east' | 'west' | 'north';
type Layout = Rect & {side: Side; gate: Cell[]; farmer: Point; fence: Cell[]};

const {typeOf} = require('./ground.cts') as import('./ground.cts').Api;
const AREA = {left: 2, right: 83, top: 190, bottom: 261}, SQUARE = {x: 38, y: 210};
const W = 7, H = 6, GATE = 2, NEAR = 12;
// groesstes Mass zuerst; kleinere nur, wenn neben keinem Haus genug Wiese ist
const SIZES: Cell[] = [[W, H], [6, 6], [6, 5], [5, 5]];
// halbe Hausbreite samt Randfeld: ab hier liegt ein Gehege neben dem Haus
const BESIDE = 5;
// Wiese samt Blumen; die hellen Sandflaechen und Wege zaehlen nicht dazu.
const FLOWERS = [606, 626, 646];
const GRASS = new Set([153, 154, 155, 156, 173, 174, 175, 176, 178, 179, 180, 198, 199, 200, 158, 159, 160, ...FLOWERS]);
// der grosse Laubbaum im Kachelblatt (20 Spalten): erste Kachel, 4 x 5
const TREE = {id: 213, w: 4, h: 5};
// feste Plaetze der Dorffiguren (village.cts, life.js, giant.cts): nicht ueberbauen
const SPOTS: Cell[] = [[33, 207], [42, 207], [33, 214], [43, 213], [20, 170], [70, 178], [28, 150], [62, 128], [15, 232], [66, 224],
    [30, 211], [45, 216], [26, 224], [55, 218], [16, 230], [37, 210]];
const GROUNDS = ['beach', 'forest', 'desert'];

function flood(width: number, height: number, shut: Set<number>, start: number): Set<number> {
    const seen = new Set([start]), queue = [start];
    for(let n = 0; n < queue.length; n += 1) {
        for(const i of [queue[n]! - 1, queue[n]! + 1, queue[n]! - width, queue[n]! + width]) {
            if(i >= 0 && i < width * height && !seen.has(i) && !shut.has(i)) { seen.add(i); queue.push(i); }
        }
    }
    return seen;
}

// Zaunfelder, Tor und Platz des Bauern fuer ein Rechteck mit Tor auf der genannten Seite.
function layout(x: number, y: number, side: Side, w = W, h = H): Layout {
    const gx = x + ((w - GATE) >> 1), gy = y + ((h - GATE) >> 1), gate: Cell[] = [];
    for(let k = 0; k < GATE; k += 1) {
        gate.push(side === 'south' ? [gx + k, y + h - 1] : side === 'north' ? [gx + k, y] : [side === 'east' ? x + w - 1 : x, gy + k]);
    }
    const farmer = side === 'south' ? {x: gx - 1, y: y + h} : side === 'north' ? {x: gx - 1, y: y - 1} :
        {x: side === 'east' ? x + w : x - 1, y: gy - 1};
    const fence: Cell[] = [];
    for(let j = 0; j < h; j += 1) {
        for(let i = 0; i < w; i += 1) {
            if((i === 0 || i === w - 1 || j === 0 || j === h - 1) && !gate.some(g => g[0] === x + i && g[1] === y + j)) { fence.push([x + i, y + j]); }
        }
    }
    return {x, y, w, h, side, gate, farmer, fence};
}

// Rechteck auf den groessten Teil ohne Zaunfelder kuerzen.
function trim(zone: Rect, fence: Cell[]): void {
    const hit = fence.filter(([x, y]) => x >= zone.x && x < zone.x + zone.w && y >= zone.y && y < zone.y + zone.h);
    if(!hit.length) { return; }
    const xs = hit.map(c => c[0]), ys = hit.map(c => c[1]);
    const [best] = ([
        {w: Math.min(...xs) - zone.x}, {x: Math.max(...xs) + 1, w: zone.x + zone.w - Math.max(...xs) - 1},
        {h: Math.min(...ys) - zone.y}, {y: Math.max(...ys) + 1, h: zone.y + zone.h - Math.max(...ys) - 1}
    ] as Partial<Rect>[]).map(change => Object.assign({}, zone, change)).sort((a, b) => b.w * b.h - a.w * a.h);
    if(best!.w > 0 && best!.h > 0) { Object.assign(zone, best); }
}

function apply(client: ClientMap, server: ServerMap): SheepPen | null {
    const width = client.width, at = (x: number, y: number) => y * width + x;
    const shut = new Set(server.collisions.concat(client.blocking || [])), high = new Set(client.high || []);
    const statics = Object.keys(server.staticEntities || {}).map(k => Number(k) - 1).map((i): Cell => [i % width + 1, Math.floor(i / width)]);
    const keep = SPOTS.concat(statics, (server.staticChests || []).map((c): Cell => [c.x, c.y]));
    const doors = server.doors.flatMap((d): Cell[] => [[d.x, d.y], [d.x, d.y + 1]]);
    let start = at(SQUARE.x, SQUARE.y);
    while(shut.has(start)) { start += 1; }
    const before = flood(width, server.height, shut, start);
    const layersAt = (i: number) => ([] as number[]).concat(client.data[i]!);

    // Zierbaeume: je Baum seine Felder und die Kacheln, die dort ohne ihn liegen
    const trees: {x: number; y: number; cells: {i: number; id: number}[]}[] = [];
    for(let y = AREA.top - TREE.h; y <= AREA.bottom; y += 1) {
        for(let x = AREA.left - TREE.w; x <= AREA.right; x += 1) {
            if(!layersAt(at(x, y)).includes(TREE.id)) { continue; }
            const cells: {i: number; id: number}[] = [];
            for(let j = 0; j < TREE.h; j += 1) {
                for(let i = 0; i < TREE.w; i += 1) {
                    const n = at(x + i, y + j), id = TREE.id + j * 20 + i;
                    if(layersAt(n).includes(id)) { cells.push({i: n, id}); }
                }
            }
            trees.push({x, y, cells});
        }
    }
    // Baeume, deren Krone oder Stamm ins Gehege samt Randfeld ragt
    const inTheWay = (x: number, y: number, w: number, h: number) =>
        trees.filter(t => t.x <= x + w && t.x + TREE.w >= x && t.y <= y + h && t.y + TREE.h >= y);
    // Kacheln und Sperren, nachdem diese Baeume gefaellt sind
    const felled = (list: typeof trees) => {
        const tiles = new Map<number, number[]>();
        list.forEach(t => t.cells.forEach(c => tiles.set(c.i, (tiles.get(c.i) || layersAt(c.i)).filter(id => id !== c.id))));
        // Wo nur Boden uebrig bleibt (Wiese, Sand, Weg ...), faellt die Sperre weg; am Ufer liegt Wasser unter dem Baum.
        const opened = [...tiles].filter(([, rest]) => rest.length && (rest.every(id => GRASS.has(id)) || typeOf(rest) !== null)).map(([i]) => i);
        return {tiles, opened};
    };

    // Rechteck samt einem Feld Rand frei; so bleibt aussen herum immer ein Weg. Das Gehege selbst ist reine Wiese.
    const fits = (x: number, y: number, w: number, h: number) => {
        if(x - 1 < AREA.left || y - 1 < AREA.top || x + w > AREA.right || y + h > AREA.bottom) { return null; }
        const near = ([px, py]: Cell, d: number) => px >= x - d && px <= x + w - 1 + d && py >= y - d && py <= y + h - 1 + d;
        if(keep.some(p => near(p, 2)) || doors.some(p => near(p, 2))) { return null; }
        const fell = inTheWay(x, y, w, h), {tiles, opened} = felled(fell), open = new Set(opened);
        for(let j = -1; j <= h; j += 1) {
            for(let i = -1; i <= w; i += 1) {
                const n = at(x + i, y + j), layers = tiles.get(n) || layersAt(n), edge = i < 0 || j < 0 || i === w || j === h;
                if((shut.has(n) ? !open.has(n) : !before.has(n)) || layers.some(id => high.has(id))) { return null; }
                if(!edge && !layers.every(id => GRASS.has(id))) { return null; }
            }
        }
        return {fell, tiles, opened};
    };
    // Kein Feld, das vorher erreichbar war, darf durch den Zaun abgeschnitten werden.
    const build = (pen: Layout, opened: number[]) => {
        const closed = new Set(shut);
        opened.forEach(i => closed.delete(i));
        pen.fence.forEach(([x, y]) => closed.add(at(x, y)));
        const after = flood(width, server.height, closed, start);
        const fenced = new Set(pen.fence.map(([x, y]) => at(x, y)));
        const lost = [...before].some(i => !after.has(i) && !fenced.has(i));
        return !lost && after.has(at(pen.farmer.x, pen.farmer.y)) && after.has(at(pen.x + 1, pen.y + 1));
    };
    const gap = (house: Point, x: number, y: number, w: number, h: number) =>
        Math.max(0, x - house.x, house.x - (x + w - 1)) + Math.max(0, y - house.y, house.y - (y + h - 1));
    // Zuerst dicht links oder rechts neben einem Haus auf gleicher Hoehe (Unterkante hoechstens zwei Felder
    // neben der Tuerzeile), sonst etwas weiter daneben, sonst irgendwo in Hausnaehe.
    const spots: {x: number; y: number; w: number; h: number; house: Point; tier: number; score: number}[] = [];
    (server.homes || []).forEach(({house}) => {
        for(const [w, h] of SIZES) {
            for(let y = house.y - h - NEAR; y <= house.y + NEAR; y += 1) {
                for(let x = house.x - w - NEAR; x <= house.x + NEAR; x += 1) {
                    const d = gap(house, x, y, w, h);
                    if(d > NEAR) { continue; }
                    const right = x - house.x - BESIDE, left = house.x - BESIDE - (x + w - 1), side = Math.max(right, left);
                    const low = Math.abs(y + h - 1 - house.y);
                    const tier = side >= 0 && side <= 3 && low <= 2 ? 0 : side >= 0 && side <= 6 && low <= 4 ? 1 : 2;
                    const score = (tier < 2 ? side * 8 + low * 6 : d * 5) + (W * H - w * h) * 3;
                    spots.push({x, y, w, h, house, tier, score});
                }
            }
        }
    });
    spots.sort((a, b) => a.tier - b.tier || a.score - b.score || a.y - b.y || a.x - b.x);
    let pen: (Layout & {house: Point}) | null = null, ground: ReturnType<typeof fits> = null;
    for(const spot of spots) {
        const fit = fits(spot.x, spot.y, spot.w, spot.h);
        if(!fit) { continue; }
        const found = (['south', 'east', 'west', 'north'] as Side[]).map(side => layout(spot.x, spot.y, side, spot.w, spot.h))
            .find(plan => build(plan, fit.opened));
        if(found) { pen = Object.assign(found, {house: {x: spot.house.x, y: spot.house.y}}); ground = fit; break; }
    }
    if(!pen || !ground) { return null; }
    ground.tiles.forEach((rest, i) => { client.data[i] = rest.length === 1 ? rest[0]! : rest; });
    // animierte Blumen wuerden ueber den Zaun gezeichnet
    for(let y = pen.y; y < pen.y + pen.h; y += 1) {
        for(let x = pen.x; x < pen.x + pen.w; x += 1) {
            if(layersAt(at(x, y)).some(id => FLOWERS.includes(id))) { client.data[at(x, y)] = 155; }
        }
    }
    const opened = new Set(ground.opened), closed = pen.fence.map(([x, y]) => at(x, y));
    const data: SheepPen = {x: pen.x, y: pen.y, w: pen.w, h: pen.h, side: pen.side, gate: pen.gate, farmer: pen.farmer, house: pen.house,
        grounds: GROUNDS.map(id => (client.musicAreas || []).find(a => a.id === id && a.x < AREA.right)).filter(Boolean) as MapArea[]};
    if(client.blocking) { client.blocking = client.blocking.filter(i => !opened.has(i)); }
    for(const map of [client, server]) {
        map.collisions = [...new Set(map.collisions.filter(i => !opened.has(i)).concat(closed))];
        map.sheepPen = data;
        // Speicherpunkte (dort erscheinen Spieler) duerfen nicht unter dem Zaun liegen
        (map.checkpoints || []).forEach(zone => trim(zone, pen!.fence));
    }
    return data;
}

const api = {apply, layout, W, H, GRASS};
module.exports = api;
export type Api = typeof api;
