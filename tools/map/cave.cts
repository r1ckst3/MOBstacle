'use strict';
// Zufallshoehle: beim Start unten an die Karte angehaengt (6-9 verbundene Raeume in verschiedenen Formen).
// Die Waende werden nach dem Muster der vorhandenen Hoehlen der Karte gekachelt.
import type {ClientMap, ServerMap, Tile, Rand} from './types';
import type {ServerCave, StaticChest, MapDoor} from '../../shared/js/mapdata';

type Cell = [x: number, y: number];
/** crown: Kachel ueber der Deko (begehbar), z.B. die Kerzen auf dem Staender. */
type Deco = {tiles: number[][]; solid: boolean; base?: number; crown?: number};
type DecoName = 'bones' | 'scatter' | 'crossbones' | 'shards' | 'candles' | 'logs' | 'fire' | 'stone' | 'grave' |
    'tomb' | 'tent' | 'pond' | 'rock' | 'column' | 'ribcage' | 'horns' | 'throne' | 'carpet';
type Loot = [name: DecoName, times: number];
type Theme = {boss: string; mobs: string[]; sets: Loot[][]};
type Kind = 'start' | 'halle' | 'grotte' | 'winkel' | 'kreuz' | 'schlucht' | 'boss' | 'rund' | 'nische';
/** Zeile eines Raums: [dx0, dx1, dy]. */
type Row = [dx0: number, dx1: number, dy: number];
type Shape = {parts: Row[][]; cut?: (dx: number, dy: number) => boolean; chasm?: boolean};
/** Raum im Bau; alles ab `kind` setzt apply() nach plan(). */
type Room = {col: number; row: number; depth: number; links: Room[]; parent?: Room;
    kind: Kind; cx: number; cy: number; cells: number[]; x: number; y: number; w: number; h: number};
type Tiler = {(key: string): Tile; fits(key: string): boolean};

const VOID = 4, SLOT_W = 25, SLOT_H = 21, COLS = 4, ROWS = 3, LEFT = 2, MARGIN = 5;
const EXTRA_ROWS = ROWS * SLOT_H + 2 * MARGIN;
// Vorhandene Hoehlen der Karte als Kachelvorbild.
const SAMPLES: [x: number, y: number, w: number, h: number][] = [[116, 191, 52, 27], [121, 217, 46, 25]];
const SPECIAL = new Set([406, 459, 460, 479, 480, 648, 650, 669, 670, 688, 690, 746, 747,
    1163, 1164, 1165, 1183, 1184, 1185, 1203, 1204, 1205, 1221, 1222, 1223, 1224, 1420, 1440, 1460, 1480,
    1724, 1725, 1726, 1744, 1745, 1746, 1747, 1764, 1765, 1766, 1767]);
const TORCH = 1747;
// Kerzenstaender (tools/make-candles.cts): Fuss auf Kachel 2, flackernde Krone ab Kachel 1956
const CANDLES = 1956;
const FACE: [number, number] = [1364, 1368], LOWER_CORNERS: {[id: number]: number} = {1243: 1247, 1248: 1244};
// Felsbogen der unveraenderten Karte (Tor bei 70,80): [dx, dy, Kacheln, fest].
// Fest hinterlegt, weil die Tageskarte diese Stelle umbaut.
const MOUTH: [dx: number, dy: number, tiles: number[], wall: number][] = [[-4,-6,[1625],0],[-2,-6,[921],1],[-1,-6,[922],1],[0,-6,[923],1],[1,-6,[924],1],[2,-6,[925,1625],1],[-1,-5,[942],1],[0,-5,[943],1],[1,-5,[944],1],[2,-5,[1645],0],[-3,-4,[956],1],[-1,-4,[962],0],[0,-4,[963],1],[1,-4,[964],0],[3,-4,[955],1],[-3,-3,[976],1],[-2,-3,[1033],0],[-1,-3,[982],0],[0,-3,[983],0],[1,-3,[984],0],[2,-3,[1038],0],[3,-3,[975],1],[-3,-2,[996],1],[-2,-2,[888,1053,1032],1],[-1,-2,[1351],0],[0,-2,[1352],0],[1,-2,[1353],0],[2,-2,[1058],1],[3,-2,[995],1],[-3,-1,[1016],1],[-2,-1,[1073,1052],1],[-1,-1,[1374],0],[0,-1,[1372],1],[1,-1,[1373],1],[2,-1,[1078],1],[3,-1,[1015],1],[-2,0,[1093,1072],1],[-1,0,[1391],1],[0,0,[1392],0],[1,0,[1393],1],[2,0,[1098],1]];

// Deko als Kachelbloecke (Zeilen), alles aus dem Original-Kachelblatt; solid = man kann nicht hindurchlaufen.
const block = (first: number, w: number, h: number): number[][] => Array.from({length: h}, (_, y) => Array.from({length: w}, (_, x) => first + y * 20 + x));
const DECO: Record<DecoName, Deco> = {
    bones: {tiles: [[883]], solid: false}, scatter: {tiles: [[882]], solid: false},
    crossbones: {tiles: [[1728]], solid: false}, shards: {tiles: [[903]], solid: false},
    candles: {tiles: [[2]], solid: true, crown: CANDLES}, logs: {tiles: [[25]], solid: true}, fire: {tiles: [[6]], solid: true},
    stone: {tiles: [[98]], solid: true}, grave: {tiles: block(61, 1, 2), solid: true},
    tomb: {tiles: block(101, 1, 2), solid: true}, tent: {tiles: block(141, 2, 3), solid: true},
    pond: {tiles: block(666, 2, 2), solid: true},
    rock: {tiles: block(757, 3, 3), solid: true}, column: {tiles: block(1561, 3, 5), solid: true, base: 1},
    ribcage: {tiles: block(781, 4, 4), solid: true}, horns: {tiles: block(921, 5, 3), solid: true},
    throne: {tiles: block(885, 3, 2), solid: true}, carpet: {tiles: block(825, 3, 3), solid: false}
};
// Einrichtung je Raumart: [Deko, Anzahl]
const THEMES: Record<'skelett' | 'goblin', Theme> = {
    skelett: {boss: 'skeleton', mobs: ['skeleton', 'skeleton', 'skeleton2'], sets: [
        [['grave', 4], ['tomb', 3], ['crossbones', 3], ['candles', 2]],
        [['ribcage', 1], ['bones', 4], ['scatter', 3], ['stone', 2]],
        [['tomb', 2], ['candles', 3], ['shards', 3], ['bones', 2]]]},
    goblin: {boss: 'goblin', mobs: ['goblin'], sets: [
        [['tent', 2], ['fire', 1], ['logs', 3], ['bones', 3]],
        [['fire', 1], ['logs', 4], ['shards', 3], ['stone', 2]],
        [['horns', 1], ['candles', 2], ['crossbones', 3], ['scatter', 3]]]}
};
const GROTTO_SET: Loot[] = [['rock', 2], ['stone', 4], ['scatter', 4], ['bones', 2]];
// Original-Steg ueber Wasser (9 x 7 Kacheln, begehbar ist die dritte Zeile ab der Wand) und Seilbruecke.
const WATER = {x: 137, y: 221, w: 9, h: 7, walk: 3};
const ROPE = [7, 8, 10];

function random(seed: number): Rand {
    let state = seed >>> 0 || 1;
    return (range: number) => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * range);
    };
}

// Raumplan: zufaelliger Baum auf dem Raster, der Boss sitzt am Ende des laengsten Weges.
function plan(rand: Rand): {rooms: Room[]; start: Room; boss: Room} {
    const count = 6 + rand(4), start = {col: rand(COLS), row: ROWS - 1, depth: 0, links: []} as unknown as Room, rooms: Room[] = [start];
    const taken = new Map([[start.col + ',' + start.row, start]]);
    while(rooms.length < count) {
        // meist am juengsten Raum weiterbauen (lange Wege), sonst Abzweigung (Sackgassen)
        const from = (rand(100) < 65 ? rooms[rooms.length - 1] : rooms[rand(rooms.length)])!;
        const next = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as Cell[]).map(([x, y]): Cell => [from.col + x, from.row + y])
            .filter(([x, y]) => x >= 0 && x < COLS && y >= 0 && y < ROWS && !taken.has(x + ',' + y));
        if(!next.length) { continue; }
        const [col, row] = next[rand(next.length)]!, room = {col, row, depth: from.depth + 1, links: [from], parent: from} as unknown as Room;
        from.links.push(room);
        rooms.push(room);
        taken.set(col + ',' + row, room);
    }
    const boss = rooms.reduce((best, room) => room.depth > best.depth ? room : best, rooms[0]!);
    return {rooms, start, boss};
}

function sampler(client: ClientMap): Tiler {
    const width = client.width, collisions = new Set(client.collisions), samples = new Map<string, Tile>();
    const doors = client.doors.filter(d => d.x > 110);
    for(const [left, top, w, h] of SAMPLES) {
        for(let y = top; y < top + h; y += 1) {
            for(let x = left; x < left + w; x += 1) {
                const tiles = ([] as number[]).concat(client.data[y * width + x]!);
                if(tiles.some(id => SPECIAL.has(id)) ||
                   doors.some(d => Math.abs(d.x - x) <= 2 && y - d.y >= -4 && y - d.y <= 2)) { continue; }
                const key = maskKey((i, j) => !collisions.has((y + j) * width + x + i));
                if(!samples.has(key)) { samples.set(key, client.data[y * width + x]!); }
            }
        }
    }
    const list = [...samples.entries()], cache = new Map<string, Tile>(), known = new Map<string, [string, Tile][]>();
    for(const entry of list) {
        const shape = core(entry[0]);
        if(!known.has(shape)) { known.set(shape, []); }
        known.get(shape)!.push(entry);
    }
    const tile = (key: string): Tile => {
        if(samples.has(key)) { return samples.get(key)!; }
        if(!cache.has(key)) {
            let best: Tile | null = null, score = Infinity;
            // gleiches 3x3-Umfeld geht immer vor
            for(const [other, tiles] of known.get(core(key)) || list) {
                let cost = 0;
                for(let i = 0; i < key.length && cost < score; i += 1) { if(key[i] !== other[i]) { cost += WEIGHTS[i]!; } }
                if(cost < score) { score = cost; best = tiles; }
            }
            cache.set(key, best!);
        }
        return cache.get(key)!;
    };
    // Gibt es fuer das 3x3-Umfeld ein Vorbild? Sonst sieht die Kante ausgefranst aus.
    tile.fits = (key: string) => known.has(core(key));
    return tile;
}

const OFFSETS: Cell[] = [];
for(let j = -3; j <= 3; j += 1) { for(let i = -2; i <= 2; i += 1) { OFFSETS.push([i, j]); } }
const WEIGHTS = OFFSETS.map(([i, j]) => i === 0 && j === 0 ? 10000 : 100 / ((1 + Math.abs(i) + Math.abs(j)) ** 3));
const CORE = OFFSETS.map(([i, j], n) => Math.abs(i) <= 1 && Math.abs(j) <= 1 ? n : -1).filter(n => n >= 0);
const core = (key: string) => CORE.map(n => key[n]).join('');
const maskKey = (floor: (dx: number, dy: number) => boolean) => OFFSETS.map(([i, j]) => floor(i, j) ? '1' : '0').join('');

// Freien Platz im Norden der Oberwelt fuer den Hoehlenmund suchen.
function findEntrance(client: ClientMap, server: ServerMap, center: number): {x: number; y: number} {
    const width = client.width, blocked = new Set((client.collisions || []).concat(client.blocking || [], client.plateau || []));
    const busy = new Set(Object.keys(server.staticEntities || {}).map(index => Number(index) - 1));
    const doors = client.doors || [];
    const zones = client.checkpoints || [];
    // vom Dorfplatz aus erreichbare Felder, wenn zusaetzlich die Felder in 'extra' gesperrt sind
    const reach = (extra: number[]) => {
        const shut = new Set((client.collisions || []).concat(client.blocking || [], extra));
        const links = new Map(doors.map(d => [d.y * width + d.x, d.ty * width + d.tx]));
        let start = 210 * width + 38;
        while(shut.has(start)) { start += 1; }
        const seen = new Set([start]), queue = [start];
        for(let n = 0; n < queue.length; n += 1) {
            const i = queue[n]!, next = [i - 1, i + 1, i - width, i + width];
            if(links.has(i)) { next.push(links.get(i)!); }
            for(const j of next) { if(j >= 0 && j < width * client.height && !shut.has(j) && !seen.has(j)) { seen.add(j); queue.push(j); } }
        }
        return seen;
    };
    let open: Set<number> | null = null;
    // der Felsbogen darf keinen Weg abschneiden
    const passable = (x: number, y: number) => {
        open = open || reach([]);
        const rocks = MOUTH.filter(([i, j, , wall]) => wall && (i || j)).map(([i, j]) => (y + j) * width + x + i);
        const after = reach(rocks);
        return [...open].every(i => after.has(i) || rocks.includes(i));
    };
    const free = (x: number, y: number) => {
        const i = y * width + x;
        return !blocked.has(i) && !busy.has(i) &&
            !zones.some(z => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) &&
            !doors.some(d => (Math.abs(d.x - x) < 3 && Math.abs(d.y - y) < 3) || (Math.abs(d.tx - x) < 3 && Math.abs(d.ty - y) < 3));
    };
    for(let radius = 0; radius < 60; radius += 1) {
        for(let y = 100 - radius; y <= 100 + radius; y += 1) {
            for(let x = center - radius; x <= center + radius; x += 1) {
                if(x < 6 || x > 80 || y < 62 || y > 135) { continue; }
                let ok = true;
                for(let j = -6; j <= 2 && ok; j += 1) { for(let i = -4; i <= 4; i += 1) { if(!free(x + i, y + j)) { ok = false; break; } } }
                if(ok && passable(x, y)) { return {x, y}; }
            }
        }
    }
    throw new Error('kein Platz fuer den Hoehleneingang');
}

// Raumformen: Zeilen [dx0, dx1, dy] relativ zum Mittelpunkt (cx, cy); der liegt immer im Raum,
// und von dort ist es gerade bis zu allen vier Raendern (ausser ueber eine Schlucht).
const SHAPES: Record<Kind, (rand: Rand) => Shape> = {
    start(rand) { return {parts: [oct(-6, -4, 13, 9, 3)]}; },
    halle(rand) {
        const w = 15 + 2 * rand(2), h = 12 + rand(2);
        return {parts: [oct(-(w >> 1), -(h >> 1), w, h, 1)]};
    },
    grotte(rand) {
        const parts = [oct(-4, -3, 9, 7, 2)];
        for(const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Cell[]) {
            const w = 6 + rand(4), h = 5 + rand(3);
            parts.push(oct(sx < 0 ? -(w + rand(3)) : rand(3), sy < 0 ? -(h + rand(2)) : rand(2), w + 1, h + 1, 2 + rand(2)));
        }
        return {parts};
    },
    winkel(rand) {
        // Rechteck, dem ein oder zwei Viertel fehlen: L- oder T-Form
        const w = 15, h = 13, corners: Cell[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]], first = rand(4);
        const gone: Cell[] = [corners[first]!];
        if(rand(3) === 0) { gone.push(corners[first ^ 1]!); }
        return {parts: [oct(-7, -6, w, h, 1)],
            cut: (dx, dy) => gone.some(([sx, sy]) => dx * sx! >= 2 && dy * sy! >= 2)};
    },
    kreuz(rand) { return {parts: [oct(-3, -7, 7, 14, 1), oct(-8, -3, 17, 7, 1)]}; },
    schlucht(rand) {
        return {parts: [oct(-7, -10, 15, 15, 2)], cut: (dx, dy) => dy >= -6 && dy <= -2, chasm: true};
    },
    boss() { return {parts: [oct(-9, -8, 19, 16, 3)]}; },
    // runde Goldgrotte
    rund() {
        const rows: Row[] = [];
        for(let dy = -6; dy <= 6; dy += 1) { const half = Math.floor(Math.sqrt(42 - dy * dy)); rows.push([-half, half, dy]); }
        return {parts: [rows]};
    },
    nische() { return {parts: []}; }
};

function oct(dx: number, dy: number, w: number, h: number, cut: number): Row[] {
    const rows: Row[] = [];
    for(let j = 0; j < h; j += 1) {
        const inset = Math.max(0, cut - j, cut - (h - 1 - j));
        rows.push([dx + inset, dx + w - 1 - inset, dy + j]);
    }
    return rows;
}

// Kanten ohne Vorbild wegarbeiten: Felszacken abtragen, bis das Muster passt (nur Wand wird Boden).
function smooth(floor: Set<number>, keep: Set<number>, fits: Tiler['fits'], width: number, from: number, to: number): void {
    const bad = (i: number) => !fits(maskKey((dx, dy) => floor.has(i + dy * width + dx)));
    const around = [-width - 1, -width, -width + 1, -1, 0, 1, width - 1, width, width + 1];
    const count = (c: number) => around.concat(around.map(d => 2 * d)).reduce((n, d) => n + (bad(c + d) ? 1 : 0), 0);
    for(let changed = true, round = 0; changed && round < 6; round += 1) {
        changed = false;
        for(let i = from; i < to; i += 1) {
            if(!bad(i)) { continue; }
            let best: number | null = null, gain = 0;
            for(const d of around) {
                const c = i + d;
                if(floor.has(c) || keep.has(c)) { continue; }
                const before = count(c);
                floor.add(c);
                const better = before - count(c);
                floor.delete(c);
                if(better > gain) { gain = better; best = c; }
            }
            if(best !== null) { floor.add(best); changed = true; }
        }
    }
}

// Zu duenne Waende schliessen und einzelne Bodenspitzen entfernen: nur so passen die Original-Kanten.
function tidy(floor: Set<number>, keep: Set<number>, width: number, from: number, to: number): void {
    for(let changed = true, round = 0; changed && round < 8; round += 1) {
        changed = false;
        for(let i = from; i < to; i += 1) {
            if(floor.has(i)) { continue; }
            for(const [step, min] of [[1, 3], [width, 4]] as Cell[]) {
                if(!floor.has(i - step)) { continue; }
                let n = 1;
                while(n < min && !floor.has(i + n * step)) { n += 1; }
                if(n < min) {
                    for(let k = 0; k < n; k += 1) { if(!keep.has(i + k * step)) { floor.add(i + k * step); changed = true; } }
                }
            }
        }
        for(const i of floor) {
            if([1, width].some(step => !floor.has(i - step) && !floor.has(i + step))) { floor.delete(i); changed = true; }
        }
    }
}

function flood(from: number, open: Set<number>): (width: number) => Set<number> {
    const seen = new Set([from]), queue = [from];
    return (width: number) => {
        for(let n = 0; n < queue.length; n += 1) {
            const i = queue[n]!;
            for(const next of [i - 1, i + 1, i - width, i + width]) {
                if(!seen.has(next) && open.has(next)) { seen.add(next); queue.push(next); }
            }
        }
        return seen;
    };
}

function apply(client: ClientMap, server: ServerMap, seed: number): ServerCave {
    const rand = random(seed), width = client.width, baseHeight = client.height, height = baseHeight + EXTRA_ROWS;
    const layout = plan(rand), theme = THEMES[rand(2) ? 'skelett' : 'goblin'];
    const tileFor = sampler(client), floor = new Set<number>(), chasm = new Set<number>();
    const at = (x: number, y: number) => y * width + x;
    const dig = (x: number, y: number, w: number, h: number) => {
        for(let j = 0; j < h; j += 1) { for(let i = 0; i < w; i += 1) { if(!chasm.has(at(x + i, y + j))) { floor.add(at(x + i, y + j)); } } }
    };

    // Formen verteilen: jede Art moeglichst nur einmal, erst dann von vorn.
    let bag: Kind[] = [];
    const draw = (): Kind => {
        if(!bag.length) { bag = ['halle', 'grotte', 'winkel', 'kreuz', 'schlucht', 'grotte']; }
        return bag.splice(rand(bag.length), 1)[0]!;
    };
    const others = layout.rooms.filter(r => r !== layout.boss && r !== layout.start), round = others[rand(others.length)]!;
    for(const room of layout.rooms) {
        room.kind = room === layout.boss ? 'boss' : room === layout.start ? 'start' : room === round ? 'rund' : draw();
        room.cx = LEFT + room.col * SLOT_W + (SLOT_W >> 1);
        room.cy = baseHeight + MARGIN + room.row * SLOT_H + 11;
        const shape = SHAPES[room.kind](rand);
        room.cells = [];
        for(const [x0, x1, dy] of ([] as Row[]).concat(...shape.parts)) {
            for(let dx = x0; dx <= x1; dx += 1) {
                const i = at(room.cx + dx, room.cy + dy);
                if(shape.cut && shape.cut(dx, dy)) { if(shape.chasm) { chasm.add(i); } continue; }
                floor.add(i);
                room.cells.push(i);
            }
        }
        const xs = room.cells.map(i => i % width), ys = room.cells.map(i => Math.floor(i / width));
        room.x = Math.min(...xs);
        room.y = Math.min(...ys);
        room.w = Math.max(...xs) - room.x + 1;
        room.h = Math.max(...ys) - room.y + 1;
    }

    // Gaenge: gerade, mit Versatz, eng mit Ausbuchtung, breit, als Steg ueber Wasser oder als Seilbruecke.
    const bridges: ServerCave['bridges'] = [], waters: ServerCave['waters'] = [];
    let style = rand(4);
    for(const room of layout.rooms) {
        if(!room.parent) { continue; }
        const flat = room.parent.row === room.row;
        const [a, b] = [room.parent, room].sort((p, q) => flat ? p.col - q.col : p.row - q.row) as [Room, Room];
        // Wandstueck zwischen den beiden Raeumen auf der Verbindungslinie
        const step = flat ? 1 : width, start = at(a.cx, a.cy), end = at(b.cx, b.cy), line: number[] = [];
        for(let i = start; i <= end; i += step) { if(!floor.has(i) && !chasm.has(i)) { line.push(i); } }
        const gap = line.length, from = gap ? line[0]! : start, to = gap ? line[gap - 1]! : end;
        const solidRun = gap && (to - from) / step === gap - 1;
        if(flat && solidRun && gap >= WATER.w + 1 && (!waters.length || rand(3) === 0)) {
            const x = from % width + ((gap - WATER.w) >> 1);
            dig(a.cx, a.cy - 1, b.cx - a.cx + 1, 2);
            waters.push({x, y: a.cy - WATER.walk});
        } else if(!flat && solidRun && gap >= 6 && (!bridges.length || rand(3) === 0)) {
            bridges.push({x: a.cx, from: Math.floor(from / width) - 1, to: Math.floor(to / width) + 1});
        } else {
            const kind = style++ % 4, length = flat ? b.cx - a.cx : b.cy - a.cy;
            // u laeuft entlang des Gangs, v quer dazu
            const run = (u0: number, u1: number, v: number, size: number) => {
                if(flat) { dig(a.cx + u0, a.cy + v, u1 - u0 + 1, size); }
                else { dig(a.cx + v, a.cy + u0, size, u1 - u0 + 1); }
            };
            const middle = gap ? ((flat ? from % width - a.cx : Math.floor(from / width) - a.cy) + (gap >> 1)) : length >> 1;
            if(kind === 0) {
                // Versatz: zwei Halbgaenge mit Querstueck
                const off = rand(2) ? 3 : -3;
                run(0, middle - 1, -1, 3);
                for(let u = -1; u <= 1; u += 1) { run(middle + u, middle + u, Math.min(off, 0) - 1, Math.abs(off) + 3); }
                run(middle + 2, middle + 4, off - 1, 3);
                for(let u = 3; u <= 5; u += 1) { run(middle + u, middle + u, Math.min(off, 0) - 1, Math.abs(off) + 3); }
                run(middle + 5, length, -1, 3);
            } else if(kind === 1) {
                // enger Durchlass mit kleiner Kammer in der Mitte
                run(0, length, -1, 2);
                run(middle - 2, middle + 2, -3, 6);
            } else if(kind === 2) {
                run(0, length, -1, 3);
                run(middle - 3, middle - 1, -3, 4);
                run(middle + 1, middle + 3, 0, 4);
            } else {
                run(0, length, -2, 4);
            }
        }
    }

    // Seitennischen mit Truhe an Waenden, hinter denen genug Fels liegt.
    const niches: {room: Room; x: number; y: number}[] = [], solidBox = (x: number, y: number, w: number, h: number) => {
        for(let j = 0; j < h; j += 1) {
            for(let i = 0; i < w; i += 1) {
                if(floor.has(at(x + i, y + j)) || chasm.has(at(x + i, y + j)) || x + i < LEFT || x + i >= LEFT + COLS * SLOT_W ||
                   y + j < baseHeight + 3 || y + j >= height - 3 ||
                   waters.some(s => x + i >= s.x && x + i < s.x + WATER.w && y + j >= s.y && y + j < s.y + WATER.h) ||
                   bridges.some(s => Math.abs(x + i - s.x) <= 2 && y + j >= s.from && y + j <= s.to)) { return false; }
            }
        }
        return true;
    };
    const rooms = layout.rooms.filter(r => r !== layout.start && r !== layout.boss);
    for(let tries = 0; niches.length < 3 && tries < 300; tries += 1) {
        const room = rooms[rand(rooms.length)]!, side = rand(2) ? 1 : -1, y = room.y + 1 + rand(Math.max(1, room.h - 3));
        if(niches.some(n => n.room === room)) { continue; }
        let x = room.cx;
        while(floor.has(at(x + side, y))) { x += side; }
        // drei Felder Fels zwischen Raum und Nische, ringsum Abstand zu allem anderen
        const left = side > 0 ? x + 4 : x - 7;
        if(!floor.has(at(x, y + 1)) || !solidBox(side > 0 ? x + 2 : x - 9, y - 4, 8, 10)) { continue; }
        dig(left, y - 1, 4, 3);
        dig(side > 0 ? x + 1 : x - 3, y, 3, 2);
        niches.push({room, x: side > 0 ? left + 2 : left + 1, y});
    }

    for(let round = 0; round < 2; round += 1) {
        tidy(floor, chasm, width, at(0, baseHeight + 1), at(0, height - 1));
        smooth(floor, chasm, tileFor.fits, width, at(0, baseHeight + 1), at(0, height - 1));
    }

    client.height = server.height = height;
    for(let i = width * baseHeight; i < width * height; i += 1) { client.data[i] = VOID; }
    const solid = new Set<number>();
    for(let y = baseHeight; y < height; y += 1) {
        for(let x = 0; x < width; x += 1) {
            const i = at(x, y);
            if(!floor.has(i)) { solid.add(i); }
            if(x < LEFT + COLS * SLOT_W + 2) {
                client.data[i] = tileFor(maskKey((dx, dy) => floor.has(at(x + dx, y + dy))));
            }
        }
    }
    const add = (x: number, y: number, id: number) => { const i = at(x, y); client.data[i] = ([] as number[]).concat(client.data[i]!, id); };
    const original = client.data.slice(0, width * baseHeight), used = new Set<number>();
    const stamp = (fromX: number, fromY: number, toX: number, toY: number, w: number, h: number) => {
        for(let j = 0; j < h; j += 1) { for(let i = 0; i < w; i += 1) { client.data[at(toX + i, toY + j)] = original[at(fromX + i, fromY + j)]!; } }
    };
    const walk = (i: number, open: boolean) => { if(open) { solid.delete(i); } else { solid.add(i); } };

    // Steg ueber Wasser: Stueck samt Kollision aus der vorhandenen Hoehle.
    const shut = new Set(client.collisions);
    for(const water of waters) {
        stamp(WATER.x, WATER.y, water.x, water.y, WATER.w, WATER.h);
        for(let j = 0; j < WATER.h; j += 1) {
            for(let i = 0; i < WATER.w; i += 1) {
                walk(at(water.x + i, water.y + j), !shut.has(at(WATER.x + i, WATER.y + j)));
                used.add(at(water.x + i, water.y + j));
            }
        }
    }
    // Seilbruecken: nur die Mitte ist begehbar. Ueber Schluchten in Raeumen eine oder zwei.
    for(const room of layout.rooms.filter(r => r.kind === 'schlucht')) {
        const side = rand(2) ? 4 : -4;
        for(const dx of rand(2) ? [0, side] : [side, -side]) {
            bridges.push({x: room.cx + dx, from: room.cy - 7, to: room.cy - 1});
        }
        // liegt ein Gang von oben in der Mitte, fuehrt dort auf jeden Fall eine Bruecke hinueber
        if(!bridges.some(b => b.x === room.cx && b.from === room.cy - 7) && floor.has(at(room.cx, room.y - 1))) {
            bridges.push({x: room.cx, from: room.cy - 7, to: room.cy - 1});
        }
    }
    for(const bridge of bridges) {
        for(let y = bridge.from; y <= bridge.to; y += 1) {
            ROPE.forEach((id, i) => {
                const x = bridge.x + i - 1;
                add(x, y, id);
                used.add(at(x, y));
                // die Randkacheln sind wie im Original ueberall fest
                walk(at(x, y), i === 1);
            });
        }
    }

    // Ausgang unten im ersten Raum: Nebel-Durchgang aus einer vorhandenen Hoehle uebernehmen.
    const start = layout.start, exit = {x: start.cx, y: start.y + start.h};
    stamp(126, 200, exit.x - 1, exit.y - 2, 3, 4);
    for(const y of [exit.y - 2, exit.y - 1, exit.y]) { walk(at(exit.x, y), true); used.add(at(exit.x, y)); }
    const inside = {x: exit.x, y: exit.y - 2};

    // Eingang im Norden: freistehender Felsbogen, nur die Felsebene, der Boden bleibt.
    const mouth = findEntrance(client, server, 14 + rand(60)), blocks = [];
    for(const [i, j, rock, wall] of MOUTH) {
        const x = mouth.x + i, y = mouth.y + j;
        client.data[at(x, y)] = ([] as number[]).concat(client.data[at(x, y)]!, rock);
        if(wall && (i !== 0 || j !== 0)) { blocks.push(at(x, y)); }
    }

    // Kerben an Wandecken ausbessern (auch unter Seilbruecken).
    const bare = (i: number) => ([] as number[]).concat(client.data[i]!).filter(id => !ROPE.includes(id)).join() === String(VOID);
    for(let i = width * baseHeight; i < width * height; i += 1) {
        const [base, id, ...rest] = ([] as number[]).concat(client.data[i]!);
        if(id! >= FACE[0] && id! <= FACE[1] && bare(i - width)) {
            // Wandflaeche unter Leere: die Kantenkachel steht im Kachelblatt eine Zeile darueber.
            // Grundkachel Leere, sonst schiene bei duennen Waenden Boden hinter der Kante durch.
            client.data[i] = [VOID, id! - 20, ...rest];
        } else if(base === VOID && LOWER_CORNERS[id!] && bare(i + width)) {
            // untere Ecke: die Schraege liefe ins Leere, hier gehoert die gerade Kante hin
            client.data[i] = [VOID, LOWER_CORNERS[id!]!, ...rest];
        }
    }

    // Deko; Festes nur, wenn danach noch jedes freie Feld erreichbar bleibt.
    const open = new Set<number>();
    for(let i = width * baseHeight; i < width * height; i += 1) { if(!solid.has(i)) { open.add(i); } }
    let pieces = flood(at(inside.x, inside.y), open)(width);
    // Abgeschnittene Bodenreste neben Stegen und Bruecken sperren.
    for(const i of open) { if(!pieces.has(i)) { solid.add(i); open.delete(i); used.add(i); } }
    // Raummitte bleibt immer frei (Gaenge treffen sich dort).
    const centers = new Set<number>();
    for(const room of layout.rooms) {
        for(let j = -1; j <= 1; j += 1) { for(let i = -1; i <= 1; i += 1) { centers.add(at(room.cx + i, room.cy + j)); } }
    }
    const place = (name: DecoName, x: number, y: number): boolean => {
        const deco = DECO[name], h = deco.tiles.length, w = deco.tiles[0]!.length, cells: [number, number][] = [], blockers: number[] = [];
        for(let j = 0; j < h; j += 1) {
            for(let i = 0; i < w; i += 1) {
                const cell = at(x + i, y + j);
                if(!open.has(cell) || used.has(cell) || (deco.solid && centers.has(cell))) { return false; }
                cells.push([cell, deco.tiles[j]![i]!]);
                // hohe Saeulen nur am Fuss fest
                if(deco.solid && (!deco.base || j >= h - 2)) { blockers.push(cell); }
            }
        }
        if(blockers.length) {
            blockers.forEach(c => open.delete(c));
            if(flood(at(inside.x, inside.y), open)(width).size !== open.size) {
                blockers.forEach(c => open.add(c));
                return false;
            }
        }
        // die Krone ragt ins Feld darueber und darf dort nichts anderes verdecken
        if(deco.crown) {
            const above = at(x, y - 1);
            if(used.has(above)) { blockers.forEach(c => open.add(c)); return false; }
            cells.push([above, deco.crown]);
        }
        for(const [cell, id] of cells) {
            used.add(cell);
            client.data[cell] = ([] as number[]).concat(client.data[cell]!, id);
        }
        blockers.forEach(c => solid.add(c));
        return true;
    };
    const scatter = (room: Room, name: DecoName, times: number) => {
        const deco = DECO[name], w = deco.tiles[0]!.length, h = deco.tiles.length;
        for(let tries = 0; times > 0 && tries < 150; tries += 1) {
            const cell = room.cells[rand(room.cells.length)]!, x = cell % width, y = Math.floor(cell / width);
            // Festes mit einem Feld Luft rundum, damit nichts klumpt oder in der Wand steckt
            let free = true;
            for(let j = -1; deco.solid && j <= h; j += 1) {
                for(let i = -1; i <= w; i += 1) { if(!open.has(at(x + i, y + j)) || used.has(at(x + i, y + j))) { free = false; } }
            }
            if(free && place(name, x, y)) { times -= 1; }
        }
    };
    const chests: StaticChest[] = [];
    for(const niche of niches) {
        used.add(at(niche.x, niche.y));
        chests.push({x: niche.x, y: niche.y, i: [[35], [36], [38]][rand(3)]!}); // FLASK, BURGER, FIREPOTION
        place(rand(2) ? 'candles' : 'stone', niche.x, niche.y - 1);
    }
    // Fackeln an den Nordwaenden
    const torch = (x: number, y: number) => {
        if(floor.has(at(x, y)) && !floor.has(at(x, y - 1)) && !floor.has(at(x, y - 2)) && !floor.has(at(x - 1, y - 1)) &&
           !floor.has(at(x + 1, y - 1)) && !used.has(at(x, y - 1))) { add(x, y - 1, TORCH); used.add(at(x, y - 1)); }
    };
    for(const room of layout.rooms) {
        const tops = new Map<number, number>();
        for(const i of room.cells) {
            const x = i % width, y = Math.floor(i / width);
            if(!tops.has(x) || y < tops.get(x)!) { tops.set(x, y); }
        }
        const every = room === layout.boss ? 2 : 5;
        // in der Goldgrotte bleiben die Waende frei fuer das Gold
        for(const [x, y] of room === round ? [] : tops) { if(Math.abs(x - room.cx) % every === (every === 2 ? 1 : 2)) { torch(x, y); } }
    }
    for(const niche of niches) { torch(niche.x, niche.y - 1); }

    const boss = layout.boss, chest = {x: boss.cx + 3, y: boss.cy - 5};
    used.add(at(chest.x, chest.y));
    let sets = theme.sets.slice();
    for(const room of layout.rooms) {
        const {cx, cy} = room;
        if(room === boss) {
            // Thronsaal: Thron, Teppichlaeufer, Saeulengang, Schaedel und Kerzen
            place('throne', cx - 1, cy - 6);
            for(let y = cy - 3; y <= cy + 3; y += 2) {
                DECO.carpet.tiles.forEach((row, j) => row.forEach((id, i) => { add(cx - 1 + i, y + j, id); used.add(at(cx - 1 + i, y + j)); }));
            }
            for(const dx of [-6, 4]) { place('column', cx + dx, cy - 6); place('column', cx + dx, cy + 1); }
            for(const [dx, dy] of [[-2, -5], [2, -5], [-2, -2], [2, -2], [-2, 2], [2, 2], [-2, 5], [2, 5]] as Cell[]) { place('candles', cx + dx, cy + dy); }
            for(const name of ['crossbones', 'bones', 'scatter', 'shards'] as DecoName[]) { scatter(room, name, 3); }
        } else if(room.kind === 'halle') {
            for(const dx of [-5, 3]) { place('column', cx + dx, cy - 5); place('column', cx + dx, cy + 1); }
            place('carpet', cx - 1, cy - 1);
            for(const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as Cell[]) { place('candles', cx + dx, cy + dy); }
            scatter(room, 'shards', 3);
            scatter(room, 'bones', 2);
        } else if(room.kind === 'rund') {
            for(const [name, times] of [['candles', 2], ['shards', 3], ['scatter', 3]] as Loot[]) { scatter(room, name, times); }
        } else if(room === start) {
            place('candles', cx - 2, exit.y - 3);
            place('candles', cx + 2, exit.y - 3);
            scatter(room, 'stone', 2);
            scatter(room, 'scatter', 3);
        } else {
            if(!sets.length) { sets = theme.sets.slice(); }
            const set = room.kind === 'grotte' ? GROTTO_SET : sets.splice(rand(sets.length), 1)[0]!;
            set.forEach(([name, times]) => scatter(room, name, times));
        }
    }

    solid.delete(at(chest.x, chest.y));
    // Der Kuchen wartet in einem zufaelligen Raum der Hoehle (nicht gleich im ersten), auf freiem, erreichbarem Boden.
    const reachable = flood(at(inside.x, inside.y), open)(width);
    const spots = layout.rooms.filter(room => room !== start).map(room =>
        room.cells.filter(i => reachable.has(i) && !solid.has(i) && !used.has(i) && i !== at(chest.x, chest.y)))
        .filter(cells => cells.length);
    const cells = spots[rand(spots.length)]!, entities = server.staticEntities || (server.staticEntities = {});
    Object.keys(entities).map(Number).filter(key => entities[key] === 'cake').forEach(key => { delete entities[key]; });
    entities[cells[rand(cells.length)]! + 1] = 'cake';
    server.collisions = server.collisions.concat([...solid], blocks);
    client.collisions = client.collisions.concat([...solid], blocks);
    server.staticChests = (server.staticChests || []).concat(chests);
    server.roamingAreas = server.roamingAreas.concat(layout.rooms.filter(room => room !== start).map((room, n) => {
        const type = theme.mobs[rand(theme.mobs.length)]!;
        return {id: 9000 + n, x: room.x + 2, y: room.y + 2, width: room.w - 4, height: room.h - 4,
            type, nb: room === boss ? 2 : 2 + rand(3)};
    }));
    const doors: MapDoor[] = [
        {x: mouth.x, y: mouth.y, p: 0, to: 'u', tx: inside.x, ty: inside.y},
        {x: exit.x, y: exit.y, p: 0, to: 'd', tx: mouth.x, ty: mouth.y + 2}
    ];
    server.doors = server.doors.concat(doors);
    client.doors = client.doors.concat(doors);
    client.animated = {...client.animated, [CANDLES]: {l: 3}};
    client.musicAreas = (client.musicAreas || []).concat({x: 0, y: baseHeight, w: width, h: EXTRA_ROWS, id: 'cave'});
    // Goldstellen: Boden direkt unter der Nordwand der runden Grotte.
    const gold = {x: round.cx, y: round.cy, spots: round.cells
        .filter(i => !solid.has(i) && !floor.has(i - width) && solid.has(i - width) && !solid.has(i + width))
        .map((i): Cell => [i % width, Math.floor(i / width)])};
    server.cave = {
        seed, gold, theme: theme.boss, entrance: {x: mouth.x, y: mouth.y}, inside, exit,
        boss: {kind: theme.boss, x: boss.cx, y: boss.cy - 2}, chest, chests, bridges, waters,
        rooms: layout.rooms.map(room => ({x: room.x, y: room.y, w: room.w, h: room.h, cx: room.cx, cy: room.cy, depth: room.depth,
            kind: room.kind, links: room.links.length, boss: room === boss})),
        antechamber: {x: boss.parent!.cx, y: boss.parent!.cy, w: boss.parent!.w, h: boss.parent!.h},
        top: baseHeight
    };
    client.cave = {entrance: {x: mouth.x, y: mouth.y}};
    // In der Hoehle vor dem Koenig liegen Traenke nur noch je neuem Spieler bereit (giant.supply).
    for(const x of [152, 156]) { for(const y of [88, 90, 92]) { delete (server.staticEntities || {})[y * width + x + 1]; } }
    return server.cave;
}

const api = {apply, plan, random, sampler, maskKey};
module.exports = api;
export type Api = typeof api;
