'use strict';
// Letzter Kartenschritt: jede Zone ausser dem Dorf bei jedem Aufbau um 0 bis 50 % nach Sueden erweitern. Je Zone trennt eine
// Schnittlinie die Karte, die nur durch freien Boden und senkrechte Randwaende laeuft: alles darueber und
// darunter bleibt, wie es war, und wird nur verschoben. In die Luecke kommt neue Landschaft: eigene
// Bodenflaechen (ground.js), neu verlaufende Randwaende, Gebilde und Baumgruppen der Zone, Wege, Monster.
// Das Dorf behaelt seine Groesse und wird nur als Ganzes verschoben.
import type {ClientMap, ServerMap, Tile, Rand, Zone, Reader, Component, Components, Piece, PieceCell, Library, Placed} from './types';
import type {MapDoor, MapCheckpoint, MapArea, MapHome, RoamingArea, ChestSpot, StaticChest, ServerCave, SheepPen, Coast, Dock, Point} from '../../shared/js/mapdata';
import type {Stretch as Stretching} from '../../shared/js/stretch.cts';
import type {Area as Regrown} from './ground.cts';

type Cell = [x: number, y: number];
type Offset = [dx: number, dy: number];
/** Feld eines Wandstuecks. */
type WallCell = {value: Tile; shut: boolean; soft: boolean; plateau: boolean; key: string};
type Edge = {to: Pattern; dx: number; count: number};
/** Eine Zeile einer Randwand; `next`/`prev`: was in der Zeile darunter/darueber folgen kann. */
type Pattern = {key: string; cells: WallCell[]; next: Map<string, Edge>; prev: {from: Pattern; dx: number}[]};
type Graph = Map<string, Pattern>;
/** Wandstueck einer Zeile; `pure`: laesst sich neu fuehren. */
type Run = {left: number; right: number; pattern: Pattern; pure: boolean; water: boolean};
type Levels = Map<string, Set<number>>[];
type Way = {reach: Levels; first: Pattern};
type Walls = {patterns: Graph; loose: Graph; run(y: number, x: number): Run | null; touching(y: number, left: number, right: number): (Run | null)[];
    isWall(i: number): boolean; over: Map<string, number>; cache?: Map<string, Levels>};
type Row = {pattern: Pattern; left: number};
type Strand = {y: number; start: Run; end: Run; list?: Row[]};
/** Schnittlinie einer Zone. */
type Seam = {at: number[]; rows: number; zone: Zone; score: number};
type Band = Seam & {strands: Strand[]};
type Area = Regrown & {zone: Zone; at: number[]; rows: number; first: number; last: number; placed?: Placed[]; torn?: number};
type Own = {value?: Tile; lock: 'shut' | 'soft' | null; lava?: boolean; ground?: boolean; plateau?: boolean; high?: boolean};
type Next = {width: number; data: Tile[]; shut: Set<number>; soft: Set<number>};
type Link = {up: Cell; down: Cell};
/** Was move() an Koordinaten kennt; Server- und Browserkarte passen beide. */
type Movable = {doors?: MapDoor[]; checkpoints?: MapCheckpoint[]; musicAreas?: MapArea[]; roamingAreas?: RoamingArea[];
    chestAreas?: ChestSpot[]; staticChests?: StaticChest[]; cave?: Partial<ServerCave>;
    witch?: Partial<Record<'house' | 'door' | 'room' | 'exit' | 'cauldron', Point>>; homes?: MapHome[];
    sheepPen?: SheepPen; coast?: Coast; dock?: Dock};
type Growing = Point & {w?: number; h?: number; width?: number; height?: number};
type Plan = {map: Reader; parts: Components; kept: Set<number>; reach: Set<number>; all: Walls; stamps: Map<Zone, Piece[]>; lib: Library};
/** rows: neue Zeilen je streckbarer Zone (auch 0); eine Zone, deren Stueck nicht gelang, fehlt. */
type Info = {total: number; rows: {[zone: string]: number}; objects: number; monsters: number;
    bands: {zone: string; first: number; last: number; rows: number; score: number}[]};
type Attempt = {out: {client: ClientMap; server: ServerMap}; failed: number; torn: number; lost: number; leaks: number; leakAt: string; missing: number; info: Info; attempts?: number};
type Result = Info & {attempts: number; torn: number; lost: number};

const {random} = require('./cave.cts') as import('./cave.cts').Api;
const Paths = require('./paths.cts') as import('./paths.cts').Api;
const Ground = require('./ground.cts') as import('./ground.cts').Api;
const Scenery = require('./scenery.cts') as import('./scenery.cts').Api;
const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const SPLIT = 114;       // ab dieser Spalte liegen Innenraeume
const VOID = 4;
const MAX = 0.5;         // hoechste Erweiterung einer Zone (Anteil ihrer Hoehe)
const GRASS = 0;
// Kacheln mit eingebackener Wiese (Blumen, Kiesel, Felsbrocken): nur auf Wiese
const onGrass = (id: number) => { const col = (id - 1) % 20, row = Math.floor((id - 1) / 20); return col >= 16 && row >= 7 && row <= 13; };
const WIDEST = 14;       // breiteste Randwand, die neu verlaufen kann
const SWING = 4;         // so weit weicht eine neue Wand seitlich hoechstens aus
// top/bottom: Originalzeilen der Zone, from/to: hier darf die Schnittlinie laufen, fixed: waechst nie
const ZONES: Zone[] = [
    {name: 'Lava', top: 1, bottom: 60, from: 8, to: 56},
    {name: 'Oedland', top: 63, bottom: 142, from: 68, to: 138},
    {name: 'Wald', top: 143, bottom: 188, from: 147, to: 182},
    {name: 'Dorf', top: 195, bottom: 252, from: 198, to: 250, fixed: true},
    {name: 'Strand', top: 256, bottom: 300, from: 260, to: 290}
];
const NEVER = 1e7;
const AROUND: Offset[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

const layers = (v: Tile) => ([] as number[]).concat(v);
const pack = (list: number[]): Tile => (list.length === 1 ? list[0]! : list);
const parity = (x: number, y: number) => (y % 2) * 2 + (x % 2);
const isPalm = (id: number) => id >= 1821 && id <= 1905 && (id - 1821) % 20 < 5;

// Die beiden Felsringe im Kachelblatt: nur ihre mittleren Zeilen sind gerade Seitenwaende
const isCurve = (id: number) => {
    const col = (id - 1) % 20, row = Math.floor((id - 1) / 20);
    const inside = (first: number, last: number) => row >= first && row <= last;
    return col >= 10 ? inside(46, 48) || inside(51, 54) : inside(61, 63) || inside(66, 69);
};

// Wegmitte: volle Erde, auch die der alten schmalen Wege (dort ohne Grasrand)
const isRoad = (v: Tile) => {
    const ids = layers(v);
    return Paths.isPath(v) || (ids.some(id => Ground.DIRT.includes(Ground.TYPE.get(id)!)) && !ids.some(id => Ground.isFringe(id)) && Ground.typeOf(v) !== null);
};
const isTree = (id: number) => { const col = (id - 1) % 20, row = Math.floor((id - 1) / 20); return row >= 10 && row <= 14 && col >= 12 && col <= 15; };

// Klippen (hell und dunkel): daraus laesst sich eine Wand neu fuehren
const isCliff = (id: number) => {
    const col = (id - 1) % 20, row = Math.floor((id - 1) / 20);
    if(row >= 61 && row <= 69) { return col <= 9; }
    return (row >= 46 && row <= 54 && col >= 10) || (row >= 47 && row <= 53 && (col === 6 || col === 7)) || (row >= 55 && row <= 60 && col >= 8);
};
// Wasser und seine Ufer
const isWater = (id: number) => { const col = (id - 1) % 20, row = Math.floor((id - 1) / 20); return row >= 20 && row <= 23 && col >= 5 && col <= 11; };
const {isLava, isShore, LAVA} = Ground;

// Alles, was eine Karte an Feldern ueber die Kachel hinaus sagt.
function reader(client: ClientMap): Reader {
    const w = client.width;
    const shut = new Set(client.collisions), soft = new Set(client.blocking || []), high = new Set(client.high || []);
    const plateau = new Set(client.plateau || []);
    const stack = (i: number) => layers(client.data[i] || 0);
    const solid = (i: number) => shut.has(i) || soft.has(i);
    const hard = (i: number) => solid(i) || plateau.has(i) || stack(i).some(id => high.has(id));
    // Leere ausserhalb der Landschaft
    const empty = (i: number) => stack(i).length === 1 && (stack(i)[0] === 0 || stack(i)[0] === VOID);
    // nackter Boden (samt Randkacheln), auch der gesperrte ausserhalb der Raender
    const bare = (i: number) => !empty(i) && Ground.typeOf(client.data[i] || 0) !== null;
    // Lava samt ihrem dunklen Ufer trennt die Klippen links und rechts von ihr
    const liquid = (i: number) => solid(i) && stack(i).every(id => isLava(id) || isShore(id));
    return {w, shut, soft, high, plateau, stack, solid, hard, empty, bare, liquid};
}

// Zusammenhaengendes, das nicht nackter Boden ist. 'wall': gross (Waende, Ufer, Klippen); sonst ein Gegenstand.
function components(map: Reader, rows: number): Components {
    const {w, empty, bare, liquid} = map, size = w * rows;
    const of = new Array<Component | undefined>(size), list: Component[] = [];
    const taken = (i: number) => !bare(i) && !empty(i) && !liquid(i);
    for(let start = 0; start < size; start += 1) {
        if(of[start] || start % w >= SPLIT || !taken(start)) { continue; }
        const part = {cells: [start]} as Component;
        of[start] = part;
        for(let n = 0; n < part.cells.length; n += 1) {
            const x = part.cells[n]! % w, y = Math.floor(part.cells[n]! / w);
            for(const [dx, dy] of AROUND) {
                const i = (y + dy) * w + x + dx;
                if(x + dx < 0 || x + dx >= SPLIT || y + dy < 0 || y + dy >= rows || of[i] || !taken(i)) { continue; }
                of[i] = part;
                part.cells.push(i);
            }
        }
        const xs = part.cells.map(i => i % w), ys = part.cells.map(i => Math.floor(i / w));
        part.left = Math.min(...xs);
        part.top = Math.min(...ys);
        part.width = Math.max(...xs) - part.left + 1;
        part.height = Math.max(...ys) - part.top + 1;
        part.wall = part.cells.length > 70 || part.width > 10 || part.height > 10;
        list.push(part);
    }
    return {of, list};
}

// Felder, die nicht zertrennt oder ueberbaut werden duerfen: Tore, Haeuser, Speicherpunkte, Gehege ...
function protect(map: Reader, client: ClientMap, server: ServerMap): Set<number> {
    const {w} = map, cells = new Set<number>();
    const keep = (left: number, top: number, right: number, bottom: number) => {
        for(let y = top; y <= bottom; y += 1) { for(let x = left; x <= right; x += 1) { cells.add(y * w + x); } }
    };
    const houses = new Set((server.homes || []).map(h => h.house.x + ',' + h.house.y));
    client.doors.forEach(d => {
        if(houses.has(d.x + ',' + d.y)) { keep(d.x - 4, d.y - 7, d.x + 4, d.y + 2); }
        else if(d.x < SPLIT) { keep(d.x - 2, d.y - 3, d.x + 2, d.y + 2); }
        if(d.tx < SPLIT) { keep(d.tx - 1, d.ty - 1, d.tx + 1, d.ty + 1); }
    });
    (server.staticChests || []).filter(c => c.x < SPLIT).forEach(c => keep(c.x - 1, c.y - 1, c.x + 1, c.y + 1));
    (server.chestAreas || []).filter(c => c.x < SPLIT).forEach(c => keep(c.x, c.y, c.x + c.w, c.y + c.h));
    (client.checkpoints || []).filter(c => c.x < SPLIT).forEach(c => keep(c.x, c.y, c.x + c.w - 1, c.y + c.h - 1));
    const pen = client.sheepPen;
    if(pen) { keep(pen.x - 1, pen.y - 1, pen.x + pen.w, pen.y + pen.h + 1); }
    if(server.witch) { keep(server.witch.house.x - 1, server.witch.house.y, server.witch.house.x + 7, server.witch.house.y + 10); }
    if(server.cave) { const e = server.cave.entrance; keep(e.x - 4, e.y - 6, e.x + 4, e.y + 2); }
    if(client.dock) { keep(0, client.dock.y - 2, SPLIT - 1, client.dock.y + 20); }
    if(client.coast) { keep(0, client.coast.row + Math.floor(Math.min(...client.coast.off) / 16) - 2, SPLIT - 1, client.coast.row + 4); }
    // zwischen einen Sonnenschirm am Wasser und die Wasserlinie kommt kein neues Stueck
    if(client.coast) {
        const {row, off} = client.coast;
        for(let i = (row - 30) * w; i < (row + 4) * w; i += 1) {
            const x = i % w, y = Math.floor(i / w), line = row + Math.floor((off[x * 16 + 8] || 0) / 16);
            if(x < SPLIT && y < line && line - y <= 8 && map.stack(i).some(Scenery.isParasol)) { keep(x, y - 1, x, line); }
        }
    }
    // Gelaender (alle Zaeune, die fences.js stehen laesst) werden nicht von ihrer Kante getrennt
    client.data.forEach((v, i) => {
        if(i % w < SPLIT && layers(v).some(id => id >= 736 && id <= 740)) { keep(i % w, Math.floor(i / w), i % w, Math.floor(i / w) + 2); }
    });
    // Drachenschaedel ueber dem Tor vor dem Koenig
    keep(66, 15, 76, 23);
    return cells;
}

// Aufsatz aus mehreren Kacheln des Blatts: 'from' setzt sich in 'to' fort (Abstand 1 = Nachbar, 20 = darunter).
const linked = (map: Reader, from: number, to: number, step: number) => {
    const next = map.stack(to).slice(1);
    return next.length > 0 && map.stack(from).slice(1).some(id => next.includes(id + step));
};

// Aufsaetze einer Wandkachel; ihr Boden (auch Lava oder Ufer) zaehlt nur als 'g'
const outline = (ids: number[]): (number | string)[] => {
    if(!Ground.TYPE.has(ids[0]!) && !(isLava(ids[0]!) && ids.length > 1)) { return ids; }
    return (['g'] as (number | string)[]).concat(ids.slice(1).filter(id => !Ground.isFringe(id) && !Ground.TYPE.has(id) && !isShore(id)));
};

// Randwaende: je Zeile die zusammenhaengenden Wandstuecke, und welches Stueck im Original auf welches folgt.
function walls(map: Reader, parts: Components, rows: number, kept: Set<number>): Walls {
    const {w, stack, shut, soft, plateau} = map;
    const isWall = (i: number) => Boolean(parts.of[i]) && parts.of[i]!.wall;
    // Der Boden unter der Wand zaehlt nicht zum Muster; er wird beim Setzen passend gewaehlt.
    const cellKey = (i: number) => outline(stack(i)).join('+') + (shut.has(i) ? '!' : '') + (soft.has(i) ? '~' : '') + (plateau.has(i) ? '^' : '');
    const patterns: Graph = new Map();
    const pattern = (y: number, left: number, right: number): Pattern => {
        const cells: WallCell[] = [];
        for(let x = left; x <= right; x += 1) {
            const i = y * w + x;
            cells.push({value: pack(stack(i)), shut: shut.has(i), soft: soft.has(i), plateau: plateau.has(i), key: cellKey(i)});
        }
        const key = cells.map(c => c.key).join(' ');
        if(!patterns.has(key)) { patterns.set(key, {key, cells, next: new Map()} as Partial<Pattern> as Pattern); }
        return patterns.get(key)!;
    };
    // Wandstueck der Zeile y um die Spalte x; null, wenn dort keine Wand oder sie zu breit ist
    const run = (y: number, x: number): Run | null => {
        if(!isWall(y * w + x)) { return null; }
        let left = x, right = x;
        while(left > 0 && isWall(y * w + left - 1)) { left -= 1; }
        while(right < SPLIT - 1 && isWall(y * w + right + 1)) { right += 1; }
        if(right - left >= WIDEST) { return null; }
        const found = {left, right, pattern: pattern(y, left, right), pure: true, water: false};
        for(let k = left; k <= right; k += 1) {
            const i = y * w + k, ids = outline(stack(i)).filter(id => id !== 'g') as number[];
            if(ids.some(isWater)) { found.water = true; }
            // Tore, Stege, Baeume und Haeuser in der Wand lassen sich nicht neu fuehren
            if(kept.has(i) || !ids.every(id => isCliff(id) || isWater(id) || isLava(id))) { found.pure = false; }
        }
        return found;
    };
    // die Stuecke der Zeile y, die an left..right anschliessen
    const touching = (y: number, left: number, right: number) => {
        const found: (Run | null)[] = [];
        for(let x = Math.max(0, left); x <= Math.min(SPLIT - 1, right); x += 1) {
            if(!isWall(y * w + x)) { continue; }
            const next = run(y, x);
            found.push(next);
            while(x < SPLIT - 1 && isWall(y * w + x + 1)) { x += 1; }
        }
        return found;
    };
    // Klippenkachel -> liegt sie in der Karte eher ueber Lava (> 0) oder ueber Boden (< 0)?
    const over = new Map<string, number>();
    const vote = (y: number, {left, right}: Run) => {
        if(![left - 1, right + 1].some(x => x >= 0 && x < SPLIT && map.liquid(y * w + x))) { return; }
        for(let x = left; x <= right; x += 1) {
            const ids = stack(y * w + x), type = Ground.TYPE.get(ids[0]!), wet = isLava(ids[0]!) || type === Ground.DARK;
            if(wet || type !== undefined) { const key = outline(ids).join('+'); over.set(key, (over.get(key) || 0) + (wet ? 1 : -1)); }
        }
    };
    for(let y = 0; y + 1 < rows; y += 1) {
        for(let x = 0; x < SPLIT; x += 1) {
            const here = run(y, x);
            if(here) { vote(y, here); }
            if(!here) {
                while(x < SPLIT - 1 && isWall(y * w + x) && isWall(y * w + x + 1)) { x += 1; }
                continue;
            }
            const next = touching(y + 1, here.left, here.right);
            if(here.pure && next.length === 1 && next[0] && next[0].pure) {
                const dx = next[0].left - here.left, id = next[0].pattern.key + '@' + dx;
                const edge = here.pattern.next.get(id) || {to: next[0].pattern, dx, count: 0};
                edge.count += 1;
                here.pattern.next.set(id, edge);
            }
            x = here.right;
        }
    }
    const like = (p: Pattern) => p.cells.map(c => outline(layers(c.value)).map(id => (typeof id === 'string' || isCurve(id) || isLava(id) || isWater(id) ? id : 'c' + (id - 1) % 20)).join('+') + (c.shut ? '!' : '')).join(' ');
    const kin = new Map<string, Pattern[]>();
    for(const p of patterns.values()) {
        const name = like(p);
        if(!kin.has(name)) { kin.set(name, []); }
        kin.get(name)!.push(p);
    }
    const loose: Graph = new Map();
    for(const p of patterns.values()) { loose.set(p.key, {key: p.key, cells: p.cells, next: new Map(p.next)} as Partial<Pattern> as Pattern); }
    for(const group of kin.values()) {
        for(const p of group) {
            const own = loose.get(p.key)!.next;
            for(const other of group) {
                for(const [id, edge] of other.next) { if(!own.has(id)) { own.set(id, {to: edge.to, dx: edge.dx, count: 0.2}); } }
            }
        }
    }
    for(const p of loose.values()) { for(const [id, edge] of p.next) { p.next.set(id, {to: loose.get(edge.to.key)!, dx: edge.dx, count: edge.count}); } }
    // rueckwaerts: welche Muster auf ein Muster hinfuehren
    for(const graph of [patterns, loose]) {
        for(const p of graph.values()) { p.prev = []; }
        for(const p of graph.values()) { for(const edge of p.next.values()) { edge.to.prev.push({from: p, dx: edge.dx}); } }
    }
    return {patterns, loose, run, touching, isWall, over};
}

// Neuer Verlauf zwischen zwei Wandstuecken ueber 'rows' Zeilen: reach[k] = von hier in k Schritten ans Ziel.
function course(all: Walls, start: Run, end: Run, rows: number): Way | null {
    if(start.left === start.right || end.left === end.right || !start.pure || !end.pure) { return null; }
    return search(all, all.patterns, 'exact', start, end, rows) || search(all, all.loose, 'loose', start, end, rows);
}

// Laengster senkrechter Strich eines Verlaufs: so viele Zeilen steht die Wand unveraendert.
function stiff(list: Row[]): number {
    let most = 0, same = 0;
    list.forEach((row, n) => {
        const last = list[n - 1];
        same = last && last.pattern.key === row.pattern.key && last.left === row.left ? same + 1 : 0;
        most = Math.max(most, same);
    });
    return most;
}

function search(all: Walls, graph: Graph, kind: string, start: Run, end: Run, rows: number): Way | null {
    const cache = all.cache || (all.cache = new Map<string, Levels>()), goal = end.left - start.left;
    // am Kartenrand darf die Wand nicht abruecken
    const low = start.left === 0 ? 0 : -Math.min(SWING, start.left), high = start.left === 0 ? 0 : SWING;
    if(goal < low || goal > high) { return null; }
    const id = [kind, end.pattern.key, goal, low, high].join('|');
    // die Stufen haengen nur vom Ziel ab und wachsen nach Bedarf
    if(!cache.has(id)) { cache.set(id, [new Map([[end.pattern.key, new Set([goal])]])]); }
    const reach = cache.get(id)!;
    for(let k = reach.length; k <= rows + 1; k += 1) {
        const level: Levels[number] = new Map();
        for(const [key, offs] of reach[k - 1]!) {
            for(const {from, dx} of graph.get(key)!.prev) {
                for(const off of offs) {
                    const here = off - dx;
                    if(here < low || here > high) { continue; }
                    if(!level.has(from.key)) { level.set(from.key, new Set()); }
                    level.get(from.key)!.add(here);
                }
            }
        }
        reach.push(level);
    }
    const offs = reach[rows + 1]!.get(start.pattern.key);
    return offs && offs.has(0) ? {reach, first: graph.get(start.pattern.key)!} : null;
}

// Ausgewuerfelter Verlauf; Abwechslung wird bevorzugt, damit keine langen gleichen Striche entstehen.
function wander({reach, first}: Way, start: Run, rows: number, rand: Rand): Row[] {
    let here = first, off = 0, same = 0;
    const list: Row[] = [];
    for(let k = rows; k >= 1; k -= 1) {
        const open = [...here.next.values()].filter(e => { const set = reach[k]!.get(e.to.key); return set && set.has(off + e.dx); });
        const weigh = (e: Edge) => (e.to === here && !e.dx ? (same > 1 ? 0.02 : 0.3) : 1) * Math.sqrt(e.count);
        let roll = rand(1000) / 1000 * open.reduce((sum, e) => sum + weigh(e), 0), edge = open[0]!;
        for(const e of open) { roll -= weigh(e); if(roll <= 0) { edge = e; break; } }
        same = edge.to === here && !edge.dx ? same + 1 : 0;
        here = edge.to;
        off += edge.dx;
        list.push({pattern: here, left: start.left + off});
    }
    return list;
}

// Billigste Schnittlinie: at[x] = erste Zeile, die nach unten rutscht. null, wenn es keine gibt.
function seam(map: Reader, parts: Components, all: Walls, kept: Set<number>, zone: Zone, rows: number, rand: Rand, banned = new Set<string>()): Seam | null {
    const {w, stack, bare} = map, n = zone.to - zone.from + 1;
    const road = (i: number) => isRoad(stack(i));
    const bridge = (i: number) => stack(i).some(id => id >= 7 && id <= 10);
    const same = (i: number, j: number) => Boolean(parts.of[i]) && parts.of[i] === parts.of[j];
    // Kosten, zwischen Zeile y - 1 und y in Spalte x zu trennen
    const cell = (x: number, y: number): number => {
        const a = (y - 1) * w + x, b = y * w + x;
        if((kept.has(a) && kept.has(b)) || bridge(a) || bridge(b) || (stack(a).some(isPalm) && stack(b).some(isPalm))) { return NEVER; }
        if(map.liquid(a) && map.liquid(b)) { return 0; }
        // die dunkle Insel bleibt ganz
        if(Ground.typeOf(stack(a)) === Ground.DARK || Ground.typeOf(stack(b)) === Ground.DARK) { return NEVER; }
        // moeglichst wenige Wege zerschneiden, und nicht an ihnen entlang
        if(bare(a) && bare(b)) { return ((road(a) ? 1.5 : 0) + (road(b) ? 1.5 : 0)) * (zone.name === 'Wald' ? 1 : 20); }
        const wallA = all.isWall(a), wallB = all.isWall(b);
        if(!bare(a) && !bare(b) && !map.empty(a) && !map.empty(b) && !map.liquid(a) && !map.liquid(b)) {
            // Gegenstaende bleiben ganz
            if(!wallA || !wallB) { return linked(map, a, b, 20) || same(a, b) ? NEVER : 5; }
        } else if(!wallA && !wallB) {
            return 0;
        }
        if(!wallA && !wallB) { return 5; }
        // Wand: muss sich neu fuehren lassen
        const start = wallA ? all.run(y - 1, x) : null;
        if(!start) {
            if(!wallB) { return 20; }
            const below = all.run(y, x);
            return below && !all.touching(y - 1, below.left - 1, below.right + 1).length ? 20 : NEVER;
        }
        const ends = all.touching(y, start.left, start.right);
        if(!ends.length) { return all.touching(y, start.left - 1, start.right + 1).length ? NEVER : 20; }
        return ends.length === 1 && ends[0] && all.touching(y - 1, ends[0].left, ends[0].right).length === 1 &&
            !banned.has(start.left + ',' + y) && course(all, start, ends[0], rows) ? (start.water || ends[0].water ? 60 : 10) / (start.right - start.left + 1) : NEVER;
    };
    // Versatz zwischen Spalte x - 1 und x in Zeile y trennt Nachbarn
    const side = (x: number, y: number) => {
        const a = y * w + x - 1, b = y * w + x;
        // ein Weg wird nur quer durchtrennt, nie der Laenge nach
        if(road(a) && road(b)) { return 12; }
        const torn = same(a, b) || linked(map, a, b, 1) || bridge(a) || bridge(b) || (kept.has(a) && kept.has(b));
        return torn ? NEVER : (bare(a) && bare(b)) || (map.liquid(a) && map.liquid(b)) ? 0.3 : 3;
    };
    const cost = Array.from({length: SPLIT}, (_, x) => Array.from({length: n}, (_, k) => cell(x, zone.from + k)));
    let score = cost[0]!.map(v => v + rand(100) / 100);
    const back: number[][] = [];
    for(let x = 1; x < SPLIT; x += 1) {
        const torn = Array.from({length: n}, (_, k) => side(x, zone.from + k));
        const next = new Array<number>(n), pick = new Array<number>(n);
        // von oben und von unten: Versatz kostet je getrennter Zeile
        let best = Infinity, from = 0;
        for(let k = 0; k < n; k += 1) {
            if(score[k]! <= best) { best = score[k]!; from = k; }
            next[k] = best;
            pick[k] = from;
            best += torn[k]!;
        }
        best = Infinity;
        for(let k = n - 1; k >= 0; k -= 1) {
            if(k < n - 1) { best += torn[k]!; }
            if(score[k]! <= best) { best = score[k]!; from = k; }
            if(best < next[k]!) { next[k] = best; pick[k] = from; }
        }
        score = next.map((v, k) => v + cost[x]![k]! + rand(100) / 100);
        back.push(pick);
    }
    let k = score.indexOf(Math.min(...score));
    if(score[k]! >= NEVER) { return null; }
    const total = score[k]!, at = new Array<number>(SPLIT);
    for(let x = SPLIT - 1; x >= 0; x -= 1) {
        at[x] = zone.from + k;
        if(x) { k = back[x - 1]![k]!; }
    }
    return {at, rows, zone, score: total};
}

// Wandstuecke, die die Linie durchtrennt: oben und unten.
function strands(all: Walls, band: Seam): {y: number; start: Run; end: Run | null}[] {
    const found: {y: number; start: Run; end: Run | null}[] = [], seen = new Set<string>();
    for(let x = 0; x < SPLIT; x += 1) {
        const y = band.at[x]!, start = all.run(y - 1, x);
        if(!start || seen.has(start.left + ',' + y)) { continue; }
        const ends = all.touching(y, start.left, start.right);
        if(ends.length !== 1 || !ends[0] || !course(all, start, ends[0], band.rows)) { continue; }
        // die Linie darf nicht mitten in der Wand die Zeile wechseln
        if(band.at.slice(start.left, start.right + 1).some(at => at !== y)) { found.push({y, start, end: null}); return found; }
        seen.add(start.left + ',' + y);
        found.push({y, start, end: ends[0]});
    }
    return found;
}

// Verlaeufe fuer alle durchtrennten Waende: im neuen Stueck und ohne einander zu beruehren.
// Ergebnis: Liste mit 'list' je Wand, oder die Wand, die nicht passt.
function layout(all: Walls, band: Seam, rand: Rand): {stuck: string; strands?: undefined} | {stuck?: undefined; strands: Strand[]} {
    const used = new Map<number, {left: number; right: number}[]>(), found = strands(all, band) as Strand[], broken = found.find(f => !f.end);
    if(broken) { return {stuck: broken.start.left + ',' + broken.y}; }
    for(const strand of found) {
        const {y, start, end} = strand;
        const ways = [search(all, all.patterns, 'exact', start, end, band.rows), search(all, all.loose, 'loose', start, end, band.rows)].filter(Boolean);
        const fits = (list: Row[]) => list.every((row, j) => {
            const right = row.left + row.pattern.cells.length - 1, line = y + j;
            if(right >= SPLIT || (used.get(line) || []).some(o => row.left <= o.right + 1 && right >= o.left - 1)) { return false; }
            for(let x = Math.max(0, Math.min(row.left, start.left) - 1); x <= Math.min(SPLIT - 1, Math.max(right, start.right) + 1); x += 1) {
                if(line < band.at[x]! || line >= band.at[x]! + band.rows) { if(x >= row.left && x <= right) { return false; } }
            }
            return true;
        });
        // der abwechslungsreichste Verlauf gewinnt
        let least = Infinity;
        for(let tries = 0; tries < 80 && least > 2; tries += 1) {
            const list = wander(ways[tries % ways.length]!, start, band.rows, rand), lines = stiff(list);
            if(lines < least && fits(list)) { strand.list = list; least = lines; }
        }
        if(!strand.list) { return {stuck: start.left + ',' + y}; }
        strand.list.forEach((row, j) => {
            if(!used.has(y + j)) { used.set(y + j, []); }
            used.get(y + j)!.push({left: row.left, right: row.left + row.pattern.cells.length - 1});
        });
    }
    return {strands: found};
}

// Neue Karte aus der alten: Zeilen verschieben, Luecken mit Leere, Wand und Grundboden belegen.
function build(client: ClientMap, server: ServerMap, bands: Band[], all: Walls, rand: Rand) {
    const map = reader(client), {w, solid, empty, shut, bare, liquid} = map;
    const base = server.cave!.top, total = bands.reduce((sum, b) => sum + b.rows, 0), height = client.height + total;
    const stretch: Stretching = {split: SPLIT, base, total, bands: bands.map(b => ({at: b.at, rows: b.rows}))};
    const moveY = (x: number, y: number) => Stretch.y(stretch, x, y);

    const data = new Array<Tile>(w * height);
    const sets = {shut: new Set<number>(), soft: new Set<number>(), plateau: new Set<number>()};
    const serverPlateau = new Set<number>(), oldPlateau = new Set(server.plateau || []);
    for(let y = 0; y < client.height; y += 1) {
        for(let x = 0; x < w; x += 1) {
            const from = y * w + x, to = moveY(x, y) * w + x;
            data[to] = client.data[from]!;
            for(const name of ['shut', 'soft', 'plateau'] as const) { if(map[name].has(from)) { sets[name].add(to); } }
            if(oldPlateau.has(from)) { serverPlateau.add(to); }
        }
    }
    // Innenraeume neben den verschobenen Zeilen: Leere
    for(let y = base; y < base + total; y += 1) {
        for(let x = SPLIT; x < w; x += 1) { data[y * w + x] = VOID; sets.shut.add(y * w + x); }
    }

    const areas: Area[] = [];
    for(const band of bands) {
        const zone = band.zone;
        // Bodenarten rund um den Schnitt und ihre Anteile
        const count = new Map<number, number>();
        let sum = 0;
        const low = Math.max(zone.top, Math.min(...band.at) - 12), high = Math.min(zone.bottom, Math.max(...band.at) + 12);
        for(let y = low; y <= high; y += 1) {
            for(let x = 0; x < SPLIT; x += 1) {
                const type = bare(y * w + x) && !solid(y * w + x) ? Ground.typeOf(client.data[y * w + x]!) : null;
                if(type !== null && !Ground.DIRT.includes(type) && type !== Ground.DARK) { count.set(type, (count.get(type) || 0) + 1); sum += 1; }
            }
        }
        const shares = new Map([...count].filter(([, n]) => n >= sum * 0.05).map(([type, n]) => [type, n / sum]));
        const main = [...shares].sort((a, b) => b[1] - a[1])[0]![0];
        const spans: Regrown['spans'] = [], fresh = new Set<number>(), outside = new Set<number>(), rims: Regrown['rims'] = new Map(), lake: Regrown['lake'] = new Map();
        // was in Spalte x weiterlaeuft: Leere, Lava, Boden, gesperrter Boden hinter der Wand
        const sort = (x: number): Own => {
            const above = (band.at[x]! - 1) * w + x, below = above + w;
            const raised = {plateau: map.plateau.has(above) && map.plateau.has(below), high: oldPlateau.has(above) && oldPlateau.has(below)};
            if(empty(above) && empty(below)) { return {value: client.data[above]!, lock: solid(above) ? 'shut' : null}; }
            if(liquid(above) || liquid(below)) { const own = liquid(above) ? above : below; return {lava: true, lock: shut.has(own) ? 'shut' : solid(own) ? 'soft' : null}; }
            const closed = solid(above) && solid(below) && (bare(above) || bare(below));
            return Object.assign(raised, {ground: true, lock: closed ? (shut.has(above) ? 'shut' : 'soft') : null} as const);
        };
        const put = (i: number, own: Own) => {
            const x = i % w, y = Math.floor(i / w);
            for(const name of ['shut', 'soft', 'plateau'] as const) { sets[name].delete(i); }
            serverPlateau.delete(i);
            fresh.delete(i);
            outside.delete(i);
            rims.delete(i);
            lake.delete(i);
            if(own.lava) { lake.set(i, []); }
            data[i] = own.ground ? Ground.FAMILIES[main]![parity(x, y)]! : own.lava ? LAVA : own.value!;
            if(own.lock) { sets[own.lock].add(i); }
            if(own.plateau) { sets.plateau.add(i); }
            if(own.high) { serverPlateau.add(i); }
            if(own.ground) { (own.lock ? outside : fresh).add(i); }
        };
        for(let x = 0; x < SPLIT; x += 1) {
            const top = moveY(x, band.at[x]!) - band.rows, own = sort(x);
            spans.push([top, top + band.rows - 1]);
            for(let j = 0; j < band.rows; j += 1) { put((top + j) * w + x, own); }
        }
        const area: Area = {zone, at: band.at, rows: band.rows, spans, shares, main, fresh, outside, rims, lake,
            first: Math.min(...spans.map(s => s[0])), last: Math.max(...spans.map(s => s[1]))};
        const walled = new Set<number>();
        // Randwaende neu fuehren; neben ihnen laeuft weiter, was links und rechts von ihnen liegt
        for(const {start, end, list: rowsOfWall} of band.strands) {
            const list = rowsOfWall!;
            const top = spans[start.left]![0], rights = list.map(row => row.left + row.pattern.cells.length - 1);
            const low = Math.min(start.left, end.left, ...list.map(row => row.left)), high = Math.min(SPLIT - 1, Math.max(start.right, end.right, ...rights));
            const before = start.left > 0 ? sort(start.left - 1) : null, after = start.right < SPLIT - 1 ? sort(start.right + 1) : null;
            list.forEach((row, j) => {
                const y = top + j, right = rights[j]!;
                for(let x = low; x <= high; x += 1) {
                    if(y < spans[x]![0] || y > spans[x]![1]) { continue; }
                    const i = y * w + x;
                    if(x < row.left || x > right) {
                        const own = x < row.left ? before : after;
                        // eine schon gesetzte Nachbarwand bleibt stehen
                        if(own && !walled.has(i)) { put(i, own); }
                        continue;
                    }
                    walled.add(i);
                    const cell = row.pattern.cells[x - row.left]!, [first, ...rest] = layers(cell.value), type = Ground.TYPE.get(first!);
                    put(i, {value: cell.value, lock: null, plateau: cell.plateau, high: cell.plateau});
                    if(cell.shut) { sets.shut.add(i); }
                    if(cell.soft) { sets.soft.add(i); }
                    if((type === undefined && !isLava(first!)) || !rest.length) { continue; }
                    const wet = [before, after].find(side => side && side.lava), key = outline(layers(cell.value)).join('+');
                    const half = x - row.left < (right - row.left + 1) / 2 ? before : after;
                    // die aeusserste Kachel auf der Bodenseite steht nie ueber Lava
                    const dry = wet && x === (wet === after ? row.left : right) && right > row.left;
                    const own = dry ? null : wet && all.over.get(key) ? (all.over.get(key)! > 0 ? wet : null) : half;
                    const over = outline(layers(cell.value)).slice(1) as number[];
                    const beside = [y * w + row.left - 1, right + 1 < SPLIT ? y * w + right + 1 : -1];
                    if(own && own.lava) { lake.set(i, over); if(!sets.soft.has(i)) { sets.shut.add(i); } continue; }
                    rims.set(i, {over, beside: (wet ? wet === after : x - row.left < (right - row.left + 1) / 2) ? beside : beside.reverse()});
                }
            });
        }
        areas.push(area);
    }
    return {map, stretch, data, sets, serverPlateau, moveY, areas, height};
}

// Gebilde und Gegenstaende der Zone, die frei stehen: ganz uebernehmbar (Baeume, Felsen, Teiche, Felsringe ...).
function stamps(map: Reader, client: ClientMap, server: ServerMap, kept: Set<number>, zone: Zone): Piece[] {
    const {w, stack, shut, soft, high, bare, empty} = map;
    const doors = new Set(client.doors.map(d => d.y * w + d.x));
    const seen = new Set<number>(), found = new Map<string, Piece>();
    const taken = (i: number) => !bare(i) && !empty(i);
    for(let start = zone.top * w; start < (zone.bottom + 1) * w; start += 1) {
        if(seen.has(start) || start % w >= SPLIT || !taken(start)) { continue; }
        const cells = [start];
        let free = true;
        seen.add(start);
        for(let n = 0; n < cells.length; n += 1) {
            const x = cells[n]! % w, y = Math.floor(cells[n]! / w);
            if(x < 2 || x >= SPLIT - 2 || y <= zone.top || y >= zone.bottom) { free = false; }
            for(const [dx, dy] of AROUND) {
                const i = (y + dy) * w + x + dx;
                if(x + dx < 0 || x + dx >= SPLIT || y + dy < 0 || y + dy >= client.height || seen.has(i) || !taken(i)) { continue; }
                seen.add(i);
                cells.push(i);
            }
        }
        if(!free || cells.length > 130) { continue; }
        const xs = cells.map(i => i % w), ys = cells.map(i => Math.floor(i / w));
        const left = Math.min(...xs), top = Math.min(...ys), width = Math.max(...xs) - left + 1, height = Math.max(...ys) - top + 1;
        if(width > 16 || height > 12) { continue; }
        if(cells.some(i => stack(i)[0] === 1181 && !stack(i).some(id => high.has(id)) && stack(i).length === 1) ||
            cells.some(i => Ground.TYPE.get(stack(i)[0]!) === Ground.DARK || stack(i).some(id => (id >= 241 && id <= 243) || (id >= 542 && id <= 574)))) { continue; }
        if(cells.some(i => kept.has(i) || doors.has(i) || Paths.isPath(client.data[i]!) || stack(i).some(id => (id >= 7 && id <= 10) || (id >= 1861 && id <= 1883)))) { continue; }
        const list = cells.map((i): PieceCell => {
            const [first, ...rest] = stack(i), own = Ground.TYPE.has(first!);
            return {dx: i % w - left, dy: Math.floor(i / w) - top, ground: own ? Ground.TYPE.get(first!)! : null,
                // eine deckende Kachel ohne Grund bleibt, wie sie ist
                over: own ? rest.filter(id => !Ground.isFringe(id) && !Ground.TYPE.has(id)) : [first!, ...rest], whole: !own,
                shut: shut.has(i), soft: soft.has(i), high: stack(i).some(id => high.has(id))};
        });
        if(!list.some(c => c.over.length)) { continue; }
        // deckende Einzelkacheln gaeben eckige Flecken
        if(list.length <= 4 && zone.name !== 'Strand' && list.some(c => c.whole && !onGrass(c.over[0]!))) { continue; }
        const grounds = list.map(c => c.ground).filter(g => g !== null) as number[];
        const meadow = cells.some(i => stack(i).some(onGrass));
        const ground = meadow ? GRASS : grounds.sort((a, b) => grounds.filter(g => g === b).length - grounds.filter(g => g === a).length)[0];
        const name = list.map(c => c.dx + '.' + c.dy + ':' + c.over.join('+')).join(';');
        found.set(name, {name, w: width, h: height, meadow, tree: width < 6 && height < 8 && cells.some(i => stack(i).some(isTree)), ground: ground === undefined ? null : ground, cells: list});
    }
    return [...found.values()];
}

// Was die Landschaft (scenery.js) davon als Kleinkram oder Teich braucht; Baeume, Steine und Felsen kennt sie selbst.
const isPool = (id: number) => { const col = (id - 1) % 20, row = Math.floor((id - 1) / 20); return isWater(id) || (row >= 30 && row <= 36 && col >= 5 && col <= 12); };
function loose(list: Piece[]): Piece[] {
    const ids = (s: Piece) => s.cells.flatMap(c => c.over);
    return list.filter(s => !ids(s).some(id => Scenery.rock(id) || Scenery.isParasol(id))).map(s => {
        const pool = s.cells.length > 9 && ids(s).some(isPool);
        return Object.assign({}, s, {pool, on: s.ground === null ? null : [s.ground!], whole: s.cells.some(c => c.whole)});
    }).filter(s => s.pool || (s.cells.length <= 4 && !ids(s).some(id => Scenery.catalog.has(id))));
}

// Geschlaengelter Weg durch das neue Stueck vom Feld a (oben) zum Feld b (unten).
function meander(area: Pick<Area, 'rows'>, a: Cell, b: Cell, rand: Rand, swing = 5): Cell[] {
    const points = [a], height = b[1] - a[1], steps = Math.max(1, Math.round(area.rows / 9));
    for(let n = 1; n < steps; n += 1) {
        const x = Math.max(3, Math.min(SPLIT - 4, Math.round(a[0] + (b[0] - a[0]) * n / steps) + rand(2 * swing + 1) - swing));
        points.push([x, a[1] + Math.round(height * n / steps)]);
    }
    points.push(b);
    return points.slice(1).reduce((all, to, n) => all.concat(Paths.leg(points[n]!, to, rand(2))), [] as Cell[]);
}

// Wo die Schnittlinie einen Weg durchtrennt: je Weg das Feld darueber und das darunter (auf der neuen Karte).
function severed(area: Area, isPath: (x: number, y: number) => boolean): Link[] {
    const {at, spans} = area, links: Link[] = [];
    const up = (x: number, y: number): Cell => [x, y + spans[x]![0] - at[x]!], down = (x: number, y: number): Cell => [x, y + spans[x]![1] + 1 - at[x]!];
    const both = (a: Cell, b: Cell) => { if(isPath(...a) && isPath(...b)) { links.push({up: a, down: b}); } };
    for(let x = 2; x < SPLIT - 2; x += 1) {
        for(let y = Math.min(at[x - 1]!, at[x]!); y < Math.max(at[x - 1]!, at[x]!); y += 1) {
            if(at[x]! > y) { both(up(x, y), down(x - 1, y)); } else { both(up(x - 1, y), down(x, y)); }
        }
        both(up(x, at[x]! - 1), down(x, at[x]!));
    }
    // benachbarte Trennstellen gehoeren zum selben Weg
    const groups: Link[][] = [];
    for(const link of links) {
        const last = groups[groups.length - 1], own = last && last[last.length - 1];
        if(own && link.up[0] - own.up[0] < 3 && Math.abs(link.up[1] - own.up[1]) < 4) { last.push(link); } else { groups.push([link]); }
    }
    return groups.map(group => group[group.length >> 1]!);
}

// Braune Wege, die am Schnitt enden, durch das neue Stueck verbinden.
function paths(next: Next, area: Area, rand: Rand): Set<number> | null {
    const w = next.width;
    const isPath = (x: number, y: number) => Paths.isPath(next.data[y * w + x]!);
    const cuts = severed(area, (x, y) => isRoad(next.data[y * w + x]!));
    area.torn = 0;
    if(!cuts.length) { return null; }
    const routes: Cell[][] = [], gap = area.rows < 14 ? 7 : 20;
    // Wege, die dicht nebeneinander laufen, werden im neuen Stueck zu einem
    const bundles = cuts.reduce((all, cut) => {
        const last = all[all.length - 1];
        if(last && cut.up[0] - last[last.length - 1]!.up[0] < gap) { last.push(cut); } else { all.push([cut]); }
        return all;
    }, [] as Link[][]);
    // Felder nahe an schon gelegten Wegen und an Waenden meiden
    const rate = (way: Cell[]) => way.reduce((sum, [x, y], n) => {
        const near = n > 5 && n < way.length - 6 && routes.some(other => other.some(([a, b]) => Math.abs(a - x) < 7 && Math.abs(b - y) < 4));
        const wall = [-2, 0, 2].some(d => next.shut.has(y * w + x + d));
        // im alten Gelaende daneben wird nichts gemalt, dort risse der Weg ab
        const old = n > 0 && n < way.length - 1 && (y < area.spans[x]![0] || y > area.spans[x]![1]) && !isPath(x, y);
        return sum + (near ? 3 : 0) + (wall ? 4 : 0) + (old ? 20 : 0);
    }, way.length * 0.02 + rand(3));
    const best = (make: (n: number) => Cell[]): Cell[] => {
        let found: Cell[] | null = null, score = Infinity;
        for(let n = 0; n < 40; n += 1) {
            const way = make(n), value = rate(way);
            if(value < score) { score = value; found = way; }
        }
        return found!;
    };
    for(const bundle of bundles) {
        const main = bundle[bundle.length >> 1]!, way = best(n => meander(area, main.up, main.down, rand, 3 + n % 5));
        routes.push(way);
        // die Nachbarn muenden nach wenigen Zeilen ein und zweigen kurz vor dem Ende wieder ab
        const back = way.slice().reverse(), at = (list: Cell[], n: number) => list[Math.min(list.length - 1, 3 + n % 9)]!;
        bundle.filter(cut => cut !== main).forEach(cut => {
            const pair = [best(n => Paths.leg(cut.up, at(way, n), n % 2)), best(n => Paths.leg(cut.down, at(back, n), n % 2))];
            routes.push(...pair);
        });
    }
    const box = {left: 2, right: SPLIT - 3, top: area.first - 1, bottom: area.last + 1};
    const inside = (x: number, y: number) => y >= area.spans[x]![0] && y <= area.spans[x]![1];
    const before = next.data.slice(box.top * w, (box.bottom + 1) * w);
    const draw = () => {
        const mask = new Set<number>(), painted = new Set<number>();
        before.forEach((value, n) => { next.data[box.top * w + n] = value; });
        for(let y = box.top; y <= box.bottom; y += 1) {
            for(let x = box.left; x <= box.right; x += 1) { if(isPath(x, y)) { mask.add(y * w + x); } }
        }
        cuts.forEach(cut => [cut.up, cut.down].forEach(([x, y]) => mask.add(y * w + x)));
        for(const route of routes) {
            for(const [x, y] of route) {
                for(const [a, b] of [[x - 1, y], [x, y], [x - 1, y + 1], [x, y + 1]] as Cell[]) {
                    if(a >= box.left && a <= box.right && inside(a, b) && !next.shut.has(b * w + a)) { mask.add(b * w + a); painted.add(b * w + a); }
                }
            }
        }
        Paths.retile({width: w, data: next.data}, mask, box, next.shut, rand, Infinity);
        // ausserhalb bleibt alles, wie es war, bis auf den Rand direkt am neuen Weg
        before.forEach((value, n) => {
            const i = box.top * w + n, x = i % w, y = Math.floor(i / w);
            if(x >= SPLIT || inside(x, y) || AROUND.some(([dx, dy]) => painted.has(i + dy * w + dx))) { return; }
            next.data[i] = value;
        });
        return painted;
    };
    // jeder durchtrennte Weg muss wieder durchgehen
    const open = () => cuts.filter(({up, down}) => {
        const seen = new Set([up[1] * w + up[0]]);
        for(const i of seen) {
            for(const d of [-1, 1, -w, w]) {
                const y = Math.floor((i + d) / w);
                if(y >= area.first - 12 && y <= area.last + 12 && !seen.has(i + d) && isRoad(next.data[i + d]!)) { seen.add(i + d); }
            }
        }
        return !seen.has(down[1] * w + down[0]);
    });
    let painted = draw();
    const torn = open();
    if(torn.length) {
        // klappt der Bogen nicht, auf kuerzestem Weg
        torn.forEach(({up, down}) => routes.push(Paths.leg(up, down, 0)));
        painted = draw();
        area.torn = open().length;
    }
    return painted;
}

const isMonster = (kind: string) => { const id = Types.getKindFromString(kind)!; return Types.isMob(id) && id !== Types.Entities.BOSS; };

// Monster in gleicher Dichte wie im Rest der Zone.
function monsters(client: ClientMap, server: ServerMap, next: {shut: Set<number>; soft: Set<number>; reach: Set<number>; statics: {[tile: number]: string}}, area: Area, rand: Rand): number {
    const w = client.width, {solid} = reader(client), zone = area.zone;
    const inZone = Object.entries(server.staticEntities).filter(([key, kind]) => {
        const x = (Number(key) - 1) % w, y = Math.floor((Number(key) - 1) / w);
        return x < SPLIT && y >= zone.top && y <= zone.bottom && isMonster(kind);
    });
    if(!inZone.length) { return 0; }
    let floor = 0;
    for(let y = zone.top; y <= zone.bottom; y += 1) { for(let x = 0; x < SPLIT; x += 1) { floor += solid(y * w + x) ? 0 : 1; } }
    const free = [...area.fresh].filter(i => !next.shut.has(i) && !next.soft.has(i) && next.reach.has(i));
    const want = Math.round(inZone.length * free.length / Math.max(1, floor));
    const placed: number[] = [];
    for(let tries = 0; placed.length < want && tries < 1000 && free.length; tries += 1) {
        const i = free[rand(free.length)]!;
        if(next.statics[i + 1] || placed.some(p => Math.abs(p % w - i % w) + Math.abs(Math.floor(p / w) - Math.floor(i / w)) < 4)) { continue; }
        next.statics[i + 1] = inZone[rand(inZone.length)]![1];
        placed.push(i);
    }
    return placed.length;
}

// Alle vom Dorfplatz aus (auch durch Tore) erreichbaren Felder.
function flood(width: number, height: number, shut: Set<number>, doors: MapDoor[], start: number): Set<number> {
    while(shut.has(start)) { start += 1; }
    const links = new Map(doors.map(d => [d.y * width + d.x, d.ty * width + d.tx]));
    const seen = new Set([start]), queue = [start];
    for(let n = 0; n < queue.length; n += 1) {
        const i = queue[n]!, around = [i - 1, i + 1, i - width, i + width];
        if(links.has(i)) { around.push(links.get(i)!); }
        for(const j of around) { if(j >= 0 && j < width * height && !shut.has(j) && !seen.has(j)) { seen.add(j); queue.push(j); } }
    }
    return seen;
}

// Alle Koordinaten einer Karte (Server oder Browser) auf die neue Hoehe umrechnen.
function move(map: Movable, moveY: (x: number, y: number) => number): void {
    const point = (p: Point | undefined) => { if(p) { p.y = moveY(p.x, p.y); } };
    // Rechtecke wachsen mit, wenn die Schnittlinie durch sie laeuft
    const rect = (r: Growing | undefined, hKey: 'h' | 'height') => {
        if(!r) { return; }
        const width = r.w || r.width || 1, mid = r.x + width / 2 >= SPLIT;
        const columns = mid ? [SPLIT] : Array.from({length: Math.max(1, Math.min(width, SPLIT - r.x))}, (_, i) => r.x + i);
        const tops = columns.map(x => moveY(x, r.y)), top = Math.min(...tops);
        r[hKey] = Math.max(...columns.map(x => moveY(x, r.y + r[hKey]! - 1))) - top + 1;
        r.y = top;
    };
    (map.doors || []).forEach(d => {
        point(d);
        d.ty = moveY(d.tx, d.ty);
        if(d.tcy !== undefined) { d.tcy = moveY(d.tcx!, d.tcy); }
    });
    (map.checkpoints || []).forEach(c => rect(c, 'h'));
    (map.musicAreas || []).forEach(a => rect(a, 'h'));
    (map.roamingAreas || []).forEach(a => {
        const before = a.height;
        rect(a, 'height');
        a.nb = Math.round(a.nb * a.height / before);
    });
    (map.chestAreas || []).forEach(a => {
        rect(a, 'h');
        if(a.ty !== undefined) { a.ty = moveY(a.tx, a.ty); }
    });
    (map.staticChests || []).forEach(point);
    const cave = map.cave;
    if(cave) {
        (['entrance', 'inside', 'exit', 'boss', 'chest', 'gold'] as const).forEach(name => point(cave[name]));
        (cave.chests || []).forEach(c => { if(c !== cave.chest) { point(c); } });
        (cave.bridges || []).forEach(b => { b.from = moveY(b.x, b.from); b.to = moveY(b.x, b.to); });
        (cave.waters || []).forEach(point);
        (cave.rooms || []).forEach(r => { const top = moveY(r.x, r.y); r.cy += top - r.y; r.y = top; });
        point(cave.antechamber);
        if(cave.gold) { cave.gold.spots = cave.gold.spots.map(([x, y]) => [x, moveY(x, y)]); }
        if(cave.top !== undefined) { cave.top = moveY(0, cave.top); }
    }
    if(map.witch) { (['house', 'door', 'room', 'exit', 'cauldron'] as const).forEach(name => point(map.witch![name])); }
    (map.homes || []).forEach(home => {
        // der Torbogen steht in Bildpunkten in der Karte
        if(home.arch) { home.arch.y += (moveY(home.house.x, home.house.y) - home.house.y) * 16; }
        (['house', 'front', 'exit', 'room', 'seat'] as const).forEach(name => point(home[name]));
        home.beds.forEach(point);
        home.items.forEach(item => { item[2] = moveY(item[1], item[2]); });
    });
    const pen = map.sheepPen;
    if(pen) {
        point(pen);
        point(pen.farmer);
        point(pen.house);
        pen.gate = pen.gate.map(([x, y]) => [x, moveY(x, y)]);
        pen.grounds.forEach(a => rect(a, 'h'));
    }
    if(map.coast) { map.coast.row = moveY(0, map.coast.row); }
    if(map.dock) { point(map.dock); point(map.dock.deck); }
}

const clone = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

// Alles, was nur von der alten Karte abhaengt.
function survey(client: ClientMap, server: ServerMap): Plan {
    const map = reader(client), parts = components(map, server.cave!.top), kept = protect(map, client, server);
    const shut = new Set(client.collisions.concat(client.blocking || []));
    const reach = flood(client.width, client.height, shut, client.doors, 210 * client.width + 38);
    const houses = new Set<number>();
    (server.homes || []).forEach(({house}) => {
        for(let y = house.y - 9; y <= house.y + 3; y += 1) { for(let x = house.x - 4; x <= house.x + 5; x += 1) { houses.add(y * client.width + x); } }
    });
    return {map, parts, kept, reach, all: walls(map, parts, server.cave!.top, kept), stamps: new Map(),
        lib: Scenery.library(map, parts, ZONES, SPLIT, server.cave!.top, reach, houses)};
}

// Neue Zeilen je streckbarer Zone, jede fuer sich gewuerfelt: 0 bis MAX ihrer Hoehe.
function roll(rand: Rand): {zone: Zone; want: number}[] {
    return ZONES.filter(zone => !zone.fixed).map(zone => ({zone, want: rand(Math.floor((zone.bottom - zone.top + 1) * MAX) + 1)}));
}

function attempt(client: ClientMap, server: ServerMap, seed: number, plan = survey(client, server)): Attempt {
    const rand = random(seed), {map, parts, all, kept} = plan;
    const bands: Band[] = [];
    const wanted = roll(rand);
    for(const {zone, want} of wanted) {
        // geht es mit der gewuerfelten Hoehe nicht, etwas weniger versuchen; 0 = diesmal kein neues Stueck
        for(let rows = want, done = false; rows > 0 && !done; rows -= 3) {
            const banned = new Set<string>();
            for(let tries = 0; tries < 15 && !done; tries += 1) {
                const found = seam(map, parts, all, kept, zone, rows, rand, banned);
                if(!found) { break; }
                const walled = layout(all, found, rand);
                if(walled.stuck) { banned.add(walled.stuck); continue; }
                bands.push(Object.assign(found, walled) as Band);
                done = true;
            }
        }
    }
    const built = build(client, server, bands, all, rand);
    const w = client.width, {stretch, moveY, sets} = built;
    const next = {width: w, data: built.data, shut: sets.shut, soft: sets.soft};

    const scenery = (zone: Zone) => { if(!plan.stamps.has(zone)) { plan.stamps.set(zone, loose(stamps(map, client, server, kept, zone))); } return plan.stamps.get(zone)!; };
    let objects = 0;
    const taken = new Set<number>();
    Object.keys(server.staticEntities).forEach(key => taken.add(moveY((Number(key) - 1) % w, Math.floor((Number(key) - 1) / w)) * w + (Number(key) - 1) % w));
    for(const area of built.areas) {
        Ground.regrow(next, area, rand);
        Ground.pour(next, area, rand);
        const painted = paths(next, area, rand);
        if(painted) { painted.forEach(i => taken.add(i)); }
        objects += Scenery.furnish(next, area, plan.lib, scenery(area.zone), taken, rand, SPLIT).count;
    }

    const out = {client: clone(client), server: clone(server)};
    const lists = {collisions: sets.shut, blocking: sets.soft};
    for(const side of ['client', 'server'] as const) {
        const result = out[side];
        move(result, moveY);
        result.height = built.height;
        for(const name of Object.keys(lists) as (keyof typeof lists)[]) { if(result[name]) { result[name] = [...lists[name]].sort((a, b) => a - b); } }
        result.stretch = clone(stretch);
    }
    out.client.data = built.data;
    out.client.plateau = [...sets.plateau].sort((a, b) => a - b);
    if(out.server.plateau) { out.server.plateau = [...built.serverPlateau].sort((a, b) => a - b); }
    out.client.dragon = Stretch.point(stretch, {x: 71, y: 21});
    out.client.outdoor = out.server.cave!.top;

    const statics: {[tile: number]: string} = {};
    Object.entries(server.staticEntities).forEach(([key, kind]) => {
        const x = (Number(key) - 1) % w, y = Math.floor((Number(key) - 1) / w);
        statics[moveY(x, y) * w + x + 1] = kind;
    });
    out.server.staticEntities = statics;

    // Alles, was vorher erreichbar war, muss es bleiben.
    const blocked = (m: ClientMap) => new Set(m.collisions.concat(m.blocking || []));
    const start = (y: number) => y * w + 38;
    const before = plan.reach;
    const reach = flood(w, out.client.height, blocked(out.client), out.client.doors, start(moveY(38, 210)));
    let lost = 0, leaks = 0, leakAt = '';
    for(let i = 0; i < w * server.cave!.top; i += 1) {
        if(i % w < SPLIT && !before.has(i) && reach.has(moveY(i % w, Math.floor(i / w)) * w + i % w)) { leaks += 1; leakAt = leakAt || i % w + ',' + Math.floor(i / w); }
    }
    before.forEach(i => {
        const x = i % w, y = Math.floor(i / w), to = moveY(x, y) * w + x;
        if(!reach.has(to) && !sets.shut.has(to) && !sets.soft.has(to)) { lost += 1; }
    });
    const goals = (m: ClientMap, s: ServerMap) => m.doors.map(d => d.y * w + d.x)
        .concat((s.staticChests || []).map(c => c.y * w + c.x), (s.chestAreas || []).map(c => c.ty * w + c.tx));
    const now = goals(out.client, out.server), near = (seen: Set<number>, i: number) => [0, -1, 1, -w, w].some(d => seen.has(i + d));
    const missing = goals(client, server).filter((i, n) => near(before, i) && !near(reach, now[n]!)).length;

    let added = 0;
    for(const area of built.areas) {
        added += monsters(client, server, {shut: sets.shut, soft: sets.soft, reach, statics}, area, rand);
    }
    const rows: Info['rows'] = {};
    wanted.forEach(({zone, want}) => { if(!want) { rows[zone.name] = 0; } });
    built.areas.forEach(a => { rows[a.zone.name] = a.rows; });
    const failed = wanted.filter(w => rows[w.zone.name] === undefined).length;
    return {out, failed, torn: built.areas.reduce((sum, a) => sum + (a.torn || 0), 0), lost, leaks, leakAt, missing, info: {total: stretch.total, rows, objects, monsters: added,
        bands: built.areas.map((a, n) => ({zone: a.zone.name, first: a.first, last: a.last, rows: a.rows, score: Math.round(bands[n]!.score)}))}};
}

// Streckt client und server an Ort und Stelle; null, wenn kein Versuch alles erreichbar liess.
function apply(client: ClientMap, server: ServerMap, seed: number): Result | null {
    const plan = survey(client, server);
    let fallback: Attempt | null = null;
    for(let n = 0; n < 8; n += 1) {
        const result = attempt(client, server, (seed + n * 7919) % 2147483647 || 1, plan);
        if(result.missing || result.leaks || result.lost > 60) { continue; }
        const complete = !result.failed && !result.torn, worth = (r: Attempt) => -r.failed * 100 - r.torn;
        if(!fallback || worth(result) > worth(fallback)) { fallback = Object.assign(result, {attempts: n + 1}); }
        if(complete) { break; }
    }
    if(!fallback) { return null; }
    Object.assign(client, fallback.out.client);
    Object.assign(server, fallback.out.server);
    return Object.assign({attempts: fallback.attempts!, torn: fallback.torn, lost: fallback.lost}, fallback.info);
}

const api = {apply, attempt, survey, scatter: (plan: Plan, client: ClientMap, server: ServerMap, zone: Zone) => stamps(plan.map, client, server, plan.kept, zone), components, reader, protect, walls, seam, roll, ZONES, SPLIT, MAX};
module.exports = api;
export type Api = typeof api;
