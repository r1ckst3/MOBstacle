'use strict';
// Suedstrand bei jedem Aufbau neu: Felsen (samt Tueren und Truhen), Palmen, Muscheln und Buschwerk,
// eine Kueste mit Buchten und der Platz fuer Steg und Schiff. Ergebnis wird auf Erreichbarkeit geprueft,
// sonst neuer Versuch.
// Das Kachelblatt kennt nur ein gerades Ufer: client.coast.off verschiebt es je Pixelspalte
// (renderer.drawCoast), die Kollisionen folgen derselben Linie.
import type {ClientMap, ServerMap, GameMap, Tile, Rand, Cluster} from './types';
import type {Beach, StaticChest, Point, Rect} from '../../shared/js/mapdata';

type Cell = [x: number, y: number];
/** Feld einer Palme oder eines Kleinteils: [Spalte, Zeile, Kachel, gesperrt]. */
type Stamp = [i: number, j: number, id: number, block: boolean];
type Small = {name: string; tiles: [i: number, j: number, id: number][]; count: [number, number]; blocked?: boolean; shore?: boolean};
type Entity = Point & {k: string};
type Stored = Point & {value: Tile; shut: boolean; soft: boolean; high: boolean; serverHigh: boolean};
/** Felsformation samt allem, was mit ihr umzieht. */
type Part = Cluster & {stored: Stored[]; doors: number[]; chests: StaticChest[]; entities: Entity[]; carried: Set<string>};
type Target = Point & {name: string};
type Result = Beach & {attempts: number; lost: number};

const {random} = require('./cave.cts') as import('./cave.cts').Api;
const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');

const WIDTH = 112;                 // Spalten rechts davon sind keine Landschaft
const SHORE = 299;                 // erste Wasserreihe der Originalkarte
const ROCKS = {left: 5, right: 80, top: 262, bottom: 297};
const COAST = {left: 6, right: 82, north: -7 * 16, south: 2 * 16, slope: 0.5};
const SHIP = 17;                   // Spalten von Steg bis Schiffsheck (tools/make-ship.cts)
const SAND = 359, SEA = 1820;
const GROUND = new Set([299, 300, 319, 320, 339, 340, 355, 356, 359, 360, 379, 380, 400, 335, 336]);
// Palme: 5 x 5 Kacheln ab 1821 im Kachelblatt (die Krone reicht in die fuenfte Spalte)
const isPalm = (id: number) => id >= 1821 && id <= 1905 && (id - 1821) % 20 < 5;
const SMALL: Small[] = [
    {name: 'muschel', tiles: [[0, 0, 1826]], count: [3, 7]},
    {name: 'schnecke', tiles: [[0, 0, 1846]], count: [3, 7]},
    {name: 'busch', tiles: [[0, 0, 312], [1, 0, 313]], count: [6, 12]},
    {name: 'schirm', tiles: [[0, 0, 481], [1, 0, 482], [0, 1, 501], [1, 1, 502]], count: [1, 2], blocked: true, shore: true}
];
const PROP = new Set(([] as number[]).concat(...SMALL.map(p => p.tiles.map(t => t[2]))));

const layers = (v: Tile) => ([] as number[]).concat(v);
const pack = (list: number[]): Tile => (list.length === 1 ? list[0]! : list);

// Palme von der Originalkarte abnehmen: Felder und Sperren relativ zur linken oberen Ecke.
function palmStamp(client: ClientMap): Stamp[] | null {
    const w = client.width, blocked = new Set(client.collisions);
    for(let y = ROCKS.top; y < ROCKS.bottom; y += 1) {
        for(let x = ROCKS.left; x < ROCKS.right; x += 1) {
            if(!layers(client.data[y * w + x]!).includes(1821)) { continue; }
            const cells: Stamp[] = [];
            let whole = true;
            for(let j = 0; j < 5; j += 1) {
                for(let i = 0; i < 5; i += 1) {
                    const at = (y + j) * w + x + i, id = 1821 + j * 20 + i;
                    const all = layers(client.data[at]!).filter(isPalm);
                    if(all.length > 1) { whole = false; }
                    if(all.includes(id)) { cells.push([i, j, id, blocked.has(at)]); }
                }
            }
            if(whole && cells.length > 10) { return cells; }
        }
    }
    return null;
}

function attempt(client: ClientMap, server: ServerMap, rand: Rand): Beach | null {
    const w = client.width, at = (x: number, y: number) => y * w + x;
    const shut = new Set(client.collisions), soft = new Set(client.blocking || []);
    const plateau = new Set(client.plateau || []), serverPlateau = new Set(server.plateau || []);
    const extra = (i: number) => layers(client.data[i]!).filter(id => !GROUND.has(id));
    const statics = () => Object.keys(server.staticEntities || {}).map(k => ({k, x: (Number(k) - 1) % w, y: Math.floor((Number(k) - 1) / w)}));
    const palm = palmStamp(client);

    // Alte Palmen und Kleinkram abraeumen.
    for(let y = 255; y < SHORE + 1; y += 1) {
        for(let x = 4; x <= 84; x += 1) {
            const i = at(x, y), old = layers(client.data[i]!);
            const rest = old.filter((id, n) => !(isPalm(id) || PROP.has(id)) || (n === 0 && GROUND.has(id)));
            if(rest.length === old.length) { continue; }
            // Stand hier nur Kleinkram (Stamm, Schirm), wird das Feld wieder begehbar
            if(rest.every(id => GROUND.has(id))) { shut.delete(i); soft.delete(i); }
            client.data[i] = rest.length ? pack(rest) : SAND;
        }
    }

    // Felsformationen: zusammenhaengende Felder, die nicht zur Randwand gehoeren.
    const solid = (i: number) => extra(i).length > 0 || shut.has(i) || plateau.has(i);
    const seen = new Set<number>(), parts: Part[] = [];
    for(let y = 250; y <= ROCKS.bottom; y += 1) {
        for(let x = 0; x <= 90; x += 1) {
            if(seen.has(at(x, y)) || !solid(at(x, y))) { continue; }
            const cells: Cell[] = [[x, y]];
            seen.add(at(x, y));
            for(let n = 0; n < cells.length; n += 1) {
                for(let dy = -1; dy <= 1; dy += 1) {
                    for(let dx = -1; dx <= 1; dx += 1) {
                        const a = cells[n]![0] + dx, b = cells[n]![1] + dy;
                        if(a < 0 || a > 90 || b < 250 || b > ROCKS.bottom || seen.has(at(a, b)) || !solid(at(a, b))) { continue; }
                        seen.add(at(a, b));
                        cells.push([a, b]);
                    }
                }
            }
            const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
            const box = {x: Math.min(...xs), y: Math.min(...ys)} as Rect;
            box.w = Math.max(...xs) - box.x + 1;
            box.h = Math.max(...ys) - box.y + 1;
            if(cells.length >= 12 && box.x >= ROCKS.left && box.x + box.w <= ROCKS.right && box.y >= ROCKS.top && box.w <= 28 && box.h <= 23) {
                parts.push({cells, box} as Part);
            }
        }
    }
    parts.sort((a, b) => b.cells.length - a.cells.length);

    // Ausschneiden, samt allem was darauf steht.
    for(const part of parts) {
        const {box} = part, inside = (o: Point) => o.x >= box.x && o.x < box.x + box.w && o.y >= box.y && o.y < box.y + box.h;
        const own = new Set(part.cells.map(c => at(c[0], c[1])));
        part.stored = part.cells.map(([x, y]) => {
            const i = at(x, y), value = client.data[i]!;
            const stored = {x, y, value, shut: shut.has(i), soft: soft.has(i), high: plateau.has(i), serverHigh: serverPlateau.has(i)};
            client.data[i] = Array.isArray(value) && GROUND.has(value[0]!) ? value[0]! : SAND;
            [shut, soft, plateau, serverPlateau].forEach(set => set.delete(i));
            return stored;
        });
        part.doors = client.doors.map((d, n) => n).filter(n => inside(client.doors[n]!));
        part.chests = (server.staticChests || []).filter(inside);
        part.entities = statics().filter(e => own.has(at(e.x, e.y)));
        part.carried = new Set(part.entities.map(e => e.k));
    }

    // Belegt: Tueren, Truhen, Figuren, Schatzplaetze und Speicherpunkte.
    const carried = new Set(([] as string[]).concat(...parts.map(p => [...p.carried])));
    const keep = new Set<number>();
    const reserve = (x: number, y: number, width: number, height: number, margin: number) => {
        for(let b = y - margin; b < y + height + margin; b += 1) { for(let a = x - margin; a < x + width + margin; a += 1) { keep.add(at(a, b)); } }
    };
    const moving = new Set(([] as number[]).concat(...parts.map(p => p.doors)));
    client.doors.forEach((d, n) => { if(!moving.has(n) && d.x < WIDTH) { reserve(d.x, d.y, 1, 1, 2); } });
    (server.staticChests || []).filter(c => !parts.some(p => p.chests.includes(c))).forEach(c => reserve(c.x, c.y, 1, 1, 1));
    statics().filter(e => !carried.has(e.k)).forEach(e => reserve(e.x, e.y, 1, 1, 2));
    (server.chestAreas || []).forEach(a => reserve(a.x, a.y, a.w, a.h, 1));
    (client.checkpoints || []).forEach(a => reserve(a.x, a.y, a.w, a.h, 1));
    const bare = (x: number, y: number) => {
        const i = at(x, y);
        return x >= 4 && x <= 82 && !solid(i) && !soft.has(i) && GROUND.has(layers(client.data[i]!)[0]!);
    };
    const fits = (x: number, y: number, width: number, height: number, margin: number) => {
        for(let b = y - margin; b < y + height + margin; b += 1) {
            for(let a = x - margin; a < x + width + margin; a += 1) { if(!bare(a, b) || keep.has(at(a, b))) { return false; } }
        }
        return true;
    };

    // Kueste: je Pixelspalte die Verschiebung gegen das gerade Ufer.
    const length = 96 * 16, floor = new Array<number>(length).fill(-9999);
    for(let x = COAST.left; x <= COAST.right; x += 1) {
        for(let y = SHORE - 2; y > 250; y -= 1) {
            const i = at(x, y);
            if(!solid(i) && !keep.has(i)) { continue; }
            for(let p = 0; p < 16; p += 1) { floor[x * 16 + p] = (y + 2 - SHORE) * 16; }
            break;
        }
    }
    const points: [x: number, off: number][] = [[COAST.left * 16, 0]];
    for(let x = COAST.left + 5 + rand(5); x < COAST.right - 5; x += 7 + rand(8)) {
        points.push([x * 16, COAST.north + rand(COAST.south - COAST.north + 1)]);
    }
    points.push([(COAST.right + 1) * 16, 0]);
    const off = new Array<number>(length).fill(0);
    for(let n = 1; n < points.length; n += 1) {
        const [x0, a] = points[n - 1]!, [x1, b] = points[n]!;
        for(let p = x0; p < x1; p += 1) { off[p] = a + (b - a) * (1 - Math.cos(Math.PI * (p - x0) / (x1 - x0))) / 2; }
    }
    const limit = (list: number[], down: boolean) => {
        for(let p = 1; p < length; p += 1) { list[p] = down ? Math.min(list[p]!, list[p - 1]! + COAST.slope) : Math.max(list[p]!, list[p - 1]! - COAST.slope); }
        for(let p = length - 2; p >= 0; p -= 1) { list[p] = down ? Math.min(list[p]!, list[p + 1]! + COAST.slope) : Math.max(list[p]!, list[p + 1]! - COAST.slope); }
    };
    limit(off, true);
    limit(floor, false);
    // an den Randwaenden laeuft die Kueste auf das gerade Ufer aus
    for(let p = 0; p < length; p += 1) {
        const edge = Math.max(0, Math.min(p - COAST.left * 16, (COAST.right + 1) * 16 - p));
        off[p] = Math.round(Math.max(off[p]!, floor[p]!, -edge * COAST.slope)) || 0;
    }

    // darunter liegen Hoehlen und Stuben
    const base = server.cave ? server.cave.top : client.height;
    const waterRow: number[] = [];
    for(let x = 0; x < WIDTH; x += 1) {
        const column = off.slice(x * 16, x * 16 + 16), low = Math.min(0, ...column), top = Math.max(0, ...column);
        waterRow[x] = SHORE;
        if(!low && !top) { continue; }
        waterRow[x] = Math.ceil((SHORE * 16 + column[8]! - 8) / 16);
        const first = Math.floor(((SHORE - 1) * 16 + low) / 16);
        for(let y = Math.min(first, SHORE - 1); y < base; y += 1) {
            const i = at(x, y), water = y >= waterRow[x]!;
            // noerdlich des Ufers bleibt, was schon Sand ist
            if(!water && y < first && y < SHORE - 1) { continue; }
            client.data[i] = water ? SEA : SAND;
            [soft, plateau, serverPlateau].forEach(set => set.delete(i));
            if(water) { shut.add(i); } else { shut.delete(i); }
        }
    }

    // Formationen an neue Plaetze setzen, die grossen zuerst.
    const moves: {box: Rect; dx: number; dy: number}[] = [];
    for(const part of parts) {
        const {box} = part;
        let target: {dx: number; dy: number} | null = null;
        for(let tries = 0; tries < 1500 && !target; tries += 1) {
            const x = ROCKS.left + rand(ROCKS.right - ROCKS.left - box.w + 1), y = ROCKS.top + rand(ROCKS.bottom - 3 - ROCKS.top - box.h + 1);
            // zwei Reihen Sand zwischen Fels und Wasser
            if(fits(x, y, box.w, box.h, 1) && waterRow.slice(x - 1, x + box.w + 1).every(row => y + box.h < row - 2)) { target = {dx: x - box.x, dy: y - box.y}; }
        }
        if(!target) { return null; }
        const {dx, dy} = target;
        moves.push({box, dx, dy});
        for(const c of part.stored) {
            const i = at(c.x + dx, c.y + dy);
            client.data[i] = Array.isArray(c.value) && GROUND.has(c.value[0]!) ? pack(layers(client.data[i]!).slice(0, 1).concat(c.value.slice(1))) : c.value;
            if(c.shut) { shut.add(i); }
            if(c.soft) { soft.add(i); }
            if(c.high) { plateau.add(i); }
            if(c.serverHigh) { serverPlateau.add(i); }
        }
    }
    parts.forEach((part, n) => {
        const {dx, dy} = moves[n]!;
        // Tueren samt Gegenstellen mitnehmen (client und server haben dieselbe Reihenfolge).
        for(const map of [client, server]) {
            for(const index of part.doors) {
                const door = map.doors[index]!;
                map.doors.forEach(other => {
                    if(Math.abs(other.tx - door.x) <= 1 && Math.abs(other.ty - door.y) <= 2) { other.tx += dx; other.ty += dy; }
                });
            }
            part.doors.forEach(index => { map.doors[index]!.x += dx; map.doors[index]!.y += dy; });
        }
        part.chests.forEach(c => { c.x += dx; c.y += dy; });
        const kinds = part.entities.map((e): [number, string] => [Number(e.k) + dy * w + dx, server.staticEntities[e.k]!]);
        part.entities.forEach(e => { delete server.staticEntities[e.k]; });
        kinds.forEach(([k, kind]) => { server.staticEntities[k] = kind; });
    });

    // Steg: das Schiff rechts daneben muss ganz im Wasser liegen.
    const places: Point[] = [];
    for(let x = 8; x + SHIP <= 84; x += 1) {
        const y = Math.min(waterRow[x]!, waterRow[x + 1]!, waterRow[x + 2]!);
        const hull = waterRow.slice(x + 3, x + SHIP + 1);
        if(y > SHORE + 1 || hull.some(row => row > y + 2) || Math.max(waterRow[x]!, waterRow[x + 1]!, waterRow[x + 2]!) > y + 3) { continue; }
        if(bare(x + 1, y - 1) && bare(x + 1, y - 2)) { places.push({x, y}); }
    }
    if(!places.length) { return null; }
    const pier = places[rand(places.length)]!;
    reserve(pier.x, pier.y - 4, 3, 4, 1);
    reserve(pier.x + 3, pier.y - 1, SHIP - 3, 1, 0);

    // Palmen und Kleinkram neu verteilen.
    // shore: direkt an die Wasserlinie, nur eine Reihe Sand dazwischen
    const place = (cells: Stamp[], width: number, height: number, margin: number, want: number, shore?: boolean) => {
        let done = 0;
        for(let tries = 0; done < want && tries < 1500; tries += 1) {
            const x = 5 + rand(77 - width), line = Math.min(...waterRow.slice(x, x + width));
            const y = shore ? line - 1 - height : 260 + rand(40 - height);
            const dry = shore ? Math.max(...waterRow.slice(x, x + width)) - line <= 1 : cells.every(([i]) => y + height < waterRow[x + i]! - 1);
            if(!dry || !fits(x, y, width, height, margin)) { continue; }
            for(const [i, j, id, block] of cells) {
                const to = at(x + i, y + j);
                client.data[to] = layers(client.data[to]!).concat(id);
                if(block) { shut.add(to); }
            }
            reserve(x, y, width, height, 0);
            done += 1;
        }
        return done;
    };
    const palms = palm ? place(palm, 5, 5, 0, 7 + rand(6)) : 0;
    for(const prop of SMALL) {
        const cells = prop.tiles.map(([i, j, id]): Stamp => [i, j, id, Boolean(prop.blocked) && j === 1 && i === 0]);
        place(cells, Math.max(...prop.tiles.map(t => t[0])) + 1, Math.max(...prop.tiles.map(t => t[1])) + 1, 1,
            prop.count[0] + rand(prop.count[1] - prop.count[0] + 1), prop.shore);
    }

    client.collisions = [...shut];
    server.collisions = serverList(server.collisions, w, base, client.collisions);
    for(const map of [client, server]) {
        if(map.blocking) { map.blocking = map === client ? [...soft] : serverList(map.blocking, w, base, [...soft]); }
    }
    if(client.plateau) { client.plateau = [...plateau]; }
    if(server.plateau) { server.plateau = [...serverPlateau]; }
    client.coast = {row: SHORE, left: COAST.left, right: COAST.right, off};
    client.beach = server.beach = {pier: pier.x, moved: parts.length, palms};
    return client.beach!;
}

// Im Bereich des Strands gilt die neue Liste, ausserhalb bleibt die des Servers.
function serverList(old: number[], w: number, base: number, next: number[]): number[] {
    const beach = (i: number) => i % w < WIDTH && i >= 250 * w && i < base * w;
    return old.filter(i => !beach(i)).concat(next.filter(beach));
}

// Alle zu Fuss (auch durch Tueren) vom Dorfplatz aus erreichbaren Felder.
function reach(map: GameMap): Set<number> {
    const w = map.width, shut = new Set(map.collisions);
    const doors = new Map(map.doors.map(d => [d.y * w + d.x, d.ty * w + d.tx]));
    let start = Stretch.y(map.stretch, 38, 210) * w + 38;
    while(shut.has(start)) { start += 1; }
    const seen = new Set([start]), queue = [start];
    for(let n = 0; n < queue.length; n += 1) {
        const i = queue[n]!, next = [i - 1, i + 1, i - w, i + w].filter(j => j >= 0 && j < w * map.height && !shut.has(j));
        if(doors.has(i)) { next.push(doors.get(i)!); }
        for(const j of next) { if(!seen.has(j)) { seen.add(j); queue.push(j); } }
    }
    return seen;
}

// Freie, aber abgeschnittene Felder am Strand (Felskuppen zaehlen auch auf der Originalkarte dazu).
function cutOff(server: ServerMap): number {
    const seen = reach(server), shut = new Set(server.collisions), w = server.width;
    let lost = 0;
    for(let y = 262; y < SHORE - 1; y += 1) {
        for(let x = 6; x <= 80; x += 1) { if(!shut.has(y * w + x) && !seen.has(y * w + x)) { lost += 1; } }
    }
    return lost;
}

// Alles, was man am Strand erreichen koennen muss (Nachbarfeld genuegt: Truhen und Figuren).
function targets(client: ClientMap, server: ServerMap): Target[] {
    const w = client.width, list: Target[] = [];
    const add = (name: string, x: number, y: number) => { if(y >= 250 && x < WIDTH) { list.push({name, x, y}); } };
    client.doors.forEach((d, n) => add('Tuer ' + n, d.x, d.y));
    (server.staticChests || []).forEach((c, n) => add('Truhe ' + n, c.x, c.y));
    (server.chestAreas || []).forEach((c, n) => add('Schatzplatz ' + n, c.tx, c.ty));
    Object.entries(server.staticEntities || {}).forEach(([k, kind]) => add(kind, (Number(k) - 1) % w, Math.floor((Number(k) - 1) / w)));
    (client.checkpoints || []).forEach(c => add('Speicherpunkt ' + c.id, c.x, c.y));
    return list;
}

function unreached(client: ClientMap, server: ServerMap): Target[] {
    const seen = reach(server), w = client.width;
    return targets(client, server).filter(t => ![0, -1, 1, -w, w].some(d => seen.has(t.y * w + t.x + d)));
}

const clone = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

function apply(client: ClientMap, server: ServerMap, seed: number): Result | null {
    const before = unreached(client, server).length, cut = cutOff(server);
    for(let n = 0; n < 60; n += 1) {
        const rand = random((seed + n * 7919) % 2147483647 || 1);
        const next = {client: clone(client), server: clone(server)};
        const result = attempt(next.client, next.server, rand);
        if(!result || unreached(next.client, next.server).length > before) { continue; }
        // keine abgeschnittenen Sandflecken, und der Steg haengt am Land
        const seen = reach(next.server), w = client.width, lost = cutOff(next.server) - cut;
        const access = Math.min(...[0, 1, 2].map(i => next.client.coast!.off[(result.pier + i) * 16 + 8]!));
        if(lost > 20 || !seen.has((Math.ceil((SHORE * 16 + access - 8) / 16) - 1) * w + result.pier + 1)) { continue; }
        Object.assign(client, next.client);
        Object.assign(server, next.server);
        return Object.assign({attempts: n + 1, lost}, result);
    }
    return null;
}

const api = {apply, reach, targets, unreached, SHORE, SHIP, SEA};
module.exports = api;
export type Api = typeof api;
