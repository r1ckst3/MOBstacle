'use strict';
// Waldwege aus den Bausteinen des Originals: gerade Stuecke, 45-Grad-Kurven, Abzweigungen und Kreuzungen,
// bei jedem Kartenaufbau neu zusammengewuerfelt. Die Randkacheln werden von der Originalkarte gelernt.
import type {ClientMap, Tile, Rand, Bounds} from './types';

type Cell = [x: number, y: number];
type Sides = [side: string, dx: number, dy: number][];

const {random} = require('./cave.cts') as import('./cave.cts').Api;
const Ground = require('./ground.cts') as import('./ground.cts').Api;
const SPLIT = 114;       // ab dieser Spalte liegen Innenraeume

const AREA = {left: 2, right: 83, top: 143, bottom: 182};
const DIRT = new Set([459, 460, 479, 480, 552, 553, 572, 573]);
const GRASS = [155, 156, 175, 176];
// Blumen und die zweite Wiesenfarbe: auf dem Weg weg, daneben unveraendert.
const FLOWERS = [158, 159, 160, 15, 16, 35, 36];

const CORE = [459, 460, 479, 480], EDGE = [552, 553, 572, 573];
// Grasrand ueber Erde; Schluessel = Seiten, an denen der Weg liegt.
const FRINGE: {[sides: string]: number[]} = {N: [93, 94, 95, 96], E: [117, 157], S: [193, 195, 196], W: [112, 152],
    NE: [115], NW: [114], SE: [136], SW: [134]};

const layers = (v: Tile) => ([] as number[]).concat(v);
const isPath = (v: Tile) => layers(v).some(id => CORE.includes(id));
const isDirt = (v: Tile) => layers(v).some(id => CORE.includes(id) || EDGE.includes(id));
const cellOf = (id: number): Cell => [(id - 1) % 20, Math.floor((id - 1) / 20)];
// braune Randkacheln und Grasraender aus dem Kachelblatt (auch die der Tagesvarianten)
const brown = (id: number) => { const [col, row] = cellOf(id); return (col >= 8 && col <= 13 && row >= 24 && row <= 29) || CORE.includes(id); };
const fringe = (id: number) => { const [col, row] = cellOf(id); return col >= 11 && col <= 16 && row >= 4 && row <= 9; };

// Weg von a nach b: erst schraeg (45 Grad), dann gerade, oder umgekehrt.
function leg(a: Cell, b: Cell, straightFirst: number): Cell[] {
    const points = [a.slice() as Cell];
    let [x, y] = a;
    while(x !== b[0] || y !== b[1]) {
        const dx = b[0] - x, dy = b[1] - y, diagonal = dx && dy && (!straightFirst || Math.abs(dx) === Math.abs(dy));
        if(diagonal) { x += Math.sign(dx); y += Math.sign(dy); }
        else if(Math.abs(dx) > Math.abs(dy)) { x += Math.sign(dx); }
        else { y += Math.sign(dy); }
        points.push([x, y]);
    }
    return points;
}

// Wege im Rechteck neu kacheln: 'mask' sind die Wegfelder, ringsum gilt die Karte selbst.
// Unterhalb von 'lawnBelow' werden alte Wegreste unter Blumen zu Wiese.
function retile(client: Pick<ClientMap, 'width' | 'data'>, mask: Set<number>, area: Bounds, blocked: Set<number>, rand: Rand, lawnBelow: number): void {
    const w = client.width, at = (x: number, y: number) => y * w + x;
    const lawn = (x: number, y: number) => GRASS[(y % 2) * 2 + (x % 2)]!;
    const parity = (x: number, y: number) => (y % 2) * 2 + (x % 2);
    const inPath = (x: number, y: number) => y < area.top || y > area.bottom ? isPath(client.data[at(x, y)]!) : mask.has(at(x, y));
    // Luecken zwischen zwei Wegen schliessen, damit keine Grasnasen stehen bleiben.
    for(let pass = 0; pass < 2; pass += 1) {
        for(let y = area.top; y <= area.bottom; y += 1) {
            for(let x = area.left; x <= area.right; x += 1) {
                const n = inPath(x, y - 1), e = inPath(x + 1, y), s = inPath(x, y + 1), west = inPath(x - 1, y);
                if(!inPath(x, y) && ((n && s) || (e && west))) { mask.add(at(x, y)); }
            }
        }
    }
    const next = new Map<number, Tile>();
    for(let y = area.top; y <= area.bottom; y += 1) {
        for(let x = area.left; x <= area.right; x += 1) {
            const i = at(x, y), old = layers(client.data[i]!);
            // nur Wiese und Weg anfassen, Wasser, Klippen und Zelte bleiben
            if(!brown(old[0]!) && !GRASS.includes(old[0]!) && !FLOWERS.includes(old[0]!)) { continue; }
            // Uebergaenge zu Sand und Klippen (heller Untergrund mit Grasrand) nicht anfassen
            if(!mask.has(i) && FLOWERS.includes(old[0]!)) {
                const clean = old.filter(id => !brown(id));
                // alte Wegreste am unteren Waldrand werden zu Wiese
                next.set(i, clean.length === old.length ? old.length === 1 ? old[0]! : old : y > lawnBelow ? lawn(x, y) : clean.length === 1 ? clean[0]! : clean);
                continue;
            }
            const keep = old.slice(1).filter(id => !brown(id) && !fringe(id));
            const sides = ([['N', 0, -1], ['S', 0, 1], ['E', 1, 0], ['W', -1, 0]] as Sides).filter(([, dx, dy]) => inPath(x + dx, y + dy)).map(s => s[0]);
            let ground = [FLOWERS.includes(old[0]!) ? old[0]! : lawn(x, y)];
            if(mask.has(i)) {
                ground = [CORE[parity(x, y)]!];
            } else if(sides.length && !blocked.has(i)) {
                const choices = FRINGE[sides.join('')];
                if(choices) { ground = [EDGE[parity(x, y)]!, choices[rand(choices.length)]!]; }
            }
            const value = ground.concat(keep);
            next.set(i, value.length === 1 ? value[0]! : value);
        }
    }
    next.forEach((value, i) => { client.data[i] = value; });
}

// Boeden, fuer die das Blatt Randkacheln ueber Erde hat (wie die der Wiese, um diesen Abstand verschoben).
const OVER_DIRT = new Map([[0, 0], [5, 391]]);   // Wiese, dunkles Gras (heller Sand stoesst nur unter Klippen an Erde)
const SIDES: Sides = [['N', 0, -1], ['S', 0, 1], ['E', 1, 0], ['W', -1, 0]];

// Ganz am Ende des Kartenbaus: wo noch eine volle Bodenkachel an volle Erde stoesst (Treppen an schraegen
// Wegen, etwa im neuen Stueck einer Zone), kommt der schraege oder gerade Rand aus dem Blatt. Aendert nur
// die Bodenschicht, Sperren bleiben.
function smooth(client: Pick<ClientMap, 'width' | 'data'>): number {
    const w = client.width;
    const dirt = (i: number) => {
        const ids = layers(client.data[i] || 0);
        const ground = ids.filter(id => Ground.TYPE.has(id) || Ground.isFringe(id));
        return ground.length > 0 && !ground.some(Ground.isFringe) && Ground.DIRT.includes(Ground.TYPE.get(ground[ground.length - 1]!)!);
    };
    let changed = 0;
    for(let again = true; again;) {
        again = false;
        const next = new Map<number, Tile>();
        for(let i = w; i < client.data.length - w; i += 1) {
            const x = i % w;
            if(x < 1 || x >= SPLIT) { continue; }
            // sichtbar ist die oberste volle Bodenkachel; Felder mit Rand bleiben
            const ids = layers(client.data[i] || 0), top = ids.filter(id => Ground.TYPE.has(id)).pop();
            const delta = OVER_DIRT.get(Ground.TYPE.get(top!)!);
            if(delta === undefined || !Ground.TYPE.has(ids[0]!) || ids.some(Ground.isFringe)) { continue; }
            // deckende Erde mit Kieseln obenauf: dort ist vom Boden darunter nichts zu sehen
            const over = ids.filter(id => !Ground.TYPE.has(id));
            if(over.some(brown)) { continue; }
            const sides = SIDES.filter(([, dx, dy]) => dirt(i + dy * w + dx));
            if(!sides.length) { continue; }
            const key = sides.map(s => s[0]).join(''), list = FRINGE[key];
            // Platz im 2x2-Muster von der eigenen Wiese: die Zeilennummer verschiebt sich mit der Erweiterung
            const own = Ground.FAMILIES[Ground.TYPE.get(top!)!]!.indexOf(top!), k = own < 0 ? x % 2 : own;
            // zwischen zwei Wegen oder in einer Sackgasse wird aus dem Zipfel Weg
            const ground = list ? [EDGE[k]!, list[x % list.length]! + delta] : [CORE[k]!];
            const value = ground.concat(over);
            next.set(i, value.length === 1 ? value[0]! : value);
        }
        next.forEach((value, i) => { client.data[i] = value; again = true; changed += 1; });
    }
    return changed;
}

function apply(client: ClientMap, original: ClientMap, seed: number): {paths: number; cells: number} {
    const rand = random(seed), w = client.width, at = (x: number, y: number) => y * w + x;
    const blocked = new Set(client.collisions), high = new Set(client.high || []);
    const object = (i: number) => blocked.has(i) || layers(client.data[i]!).some(id => high.has(id));

    // Anschluesse: wo Wege oben und unten das Gebiet verlassen, und die Tore im Wald.
    const ends: Cell[] = [];
    for(const [row, inner] of [[AREA.top - 1, AREA.top], [AREA.bottom + 1, AREA.bottom]] as Cell[]) {
        for(let x = AREA.left; x <= AREA.right; x += 1) {
            if(!isDirt(client.data[at(x, row)]!)) { continue; }
            let end = x;
            while(end < AREA.right && isDirt(client.data[at(end + 1, row)]!)) { end += 1; }
            ends.push([(x + end) >> 1, inner]);
            x = end;
        }
    }
    client.doors.filter(d => d.x >= AREA.left && d.x <= AREA.right && d.y >= AREA.top && d.y <= AREA.bottom)
        .forEach(d => ends.push([d.x, d.y + 1]));

    const cost = (points: Cell[]) => points.reduce((sum, [x, y]) => {
        for(let dy = -1; dy <= 1; dy += 1) { for(let dx = -1; dx <= 1; dx += 1) {
            const i = at(x + dx, y + dy), base = layers(client.data[i]!)[0]!;
            // durch Wasser, Zelte oder Klippen fuehrt kein Weg, an Baeumen eher vorbei
            if(!brown(base) && !GRASS.includes(base) && !FLOWERS.includes(base)) { sum += y + dy >= AREA.top && y + dy <= AREA.bottom ? 25 : 0; }
            else if(object(i)) { sum += 1; }
        } }
        return sum;
    }, points.length * 0.15);

    const mask = new Set<number>();
    const line: Cell[] = [];
    const paint = (points: Cell[]) => {
        points.forEach(([x, y]) => {
            line.push([x, y]);
            for(let dy = 0; dy <= 1; dy += 1) { for(let dx = -1; dx <= 0; dx += 1) { mask.add(at(x + dx, y + dy)); } }
        });
    };
    // Guenstigste von vielen zufaelligen Fuehrungen ueber einen Zwischenpunkt.
    const route = (from: Cell, targets: Cell[]): Cell[] => {
        let found: Cell[] | null = null, score = Infinity;
        for(let n = 0; n < 250; n += 1) {
            const to = targets[rand(targets.length)]!;
            const via: Cell = [Math.max(AREA.left + 6, Math.min(AREA.right - 6, ((from[0] + to[0]) >> 1) + rand(25) - 12)),
                         Math.max(AREA.top + 3, Math.min(AREA.bottom - 3, ((from[1] + to[1]) >> 1) + rand(13) - 6))];
            const points = leg(from, via, rand(2)).concat(leg(via, to, rand(2)));
            const value = cost(points) + rand(6);
            if(value < score) { score = value; found = points; }
        }
        return found!;
    };

    // Hauptweg zwischen den beiden am weitesten getrennten Anschluessen, alles andere zweigt ab.
    let pair: [Cell, Cell] = [ends[0]!, ends[1] || [AREA.left + 40, AREA.bottom]];
    for(const a of ends) {
        for(const b of ends) {
            if(Math.abs(a[1] - b[1]) > Math.abs(pair[0][1] - pair[1][1])) { pair = [a, b]; }
        }
    }
    paint(route(pair[0], [pair[1]]));
    for(const end of ends) {
        if(end === pair[0] || end === pair[1]) { continue; }
        const near = line.filter((p, n) => n % 3 === 0)
            .sort((p, q) => Math.hypot(p[0] - end[0], p[1] - end[1]) - Math.hypot(q[0] - end[0], q[1] - end[1])).slice(0, 8);
        paint(route(end, near));
    }

    for(let n = 2 + rand(2); n > 0; n -= 1) {
        let found: Cell[] | null = null, score = Infinity;
        for(let tries = 0; tries < 200; tries += 1) {
            const from = line[rand(line.length)]!;
            const to: Cell = [AREA.left + 8 + rand(AREA.right - AREA.left - 16), AREA.top + 5 + rand(AREA.bottom - AREA.top - 10)];
            const length = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
            if(length < 10 || length > 26) { continue; }
            const points = leg(from, to, rand(2));
            // nicht dicht neben vorhandenen Wegen herlaufen
            const crowded = points.slice(5).filter(([x, y]) => [-3, 3].some(d => mask.has(at(x + d, y)) || mask.has(at(x, y + d)))).length;
            const value = cost(points) + crowded * 3 + rand(4);
            if(value < score) { score = value; found = points; }
        }
        if(found) { paint(found); }
    }

    retile(client, mask, AREA, blocked, rand, 180);

    return {paths: ends.length - 1, cells: mask.size};
}

const api = {apply, retile, smooth, leg, isPath, AREA};
module.exports = api;
export type Api = typeof api;
