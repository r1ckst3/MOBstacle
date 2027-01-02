'use strict';
// Licht unter Tage: welche Hoehlen dunkel sind (client.dark), und wo in ihnen Fackeln und Kerzenstaender stehen.
// In gewoehnlichen Hoehlen nur selten und zufaellig, bei Endgegnern mehrere. Haeuser bleiben hell.
import type {ClientMap, ServerMap, Tile} from './types';
import type {Rect} from '../../shared/js/mapdata';

const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');
const {random} = require('./cave.cts') as import('./cave.cts').Api;
const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');

/** Eine Wandfackel sind zwei Kacheln: die Flamme (TORCH) und darunter der Halter (HOLDER). */
const VOID = 4, TORCH = 1747, HOLDER = 1767, STAND = 2, CANDLES = 1956, SPLIT = 112, MARGIN = 4,
    /** Obere mittlere Kachel des Throns (885..887, 905..907). */
    THRONE = 886;
/** Untere Wandkacheln, an denen eine Fackel haengen kann. */
const FACE = new Set([552, 553, 572, 573, 1358, 1359]);
/** Waende, die es nur in Hoehlen gibt (dazu Lava- und Wuestenkammern), und die der Haeuser. */
const CAVE_WALL = new Set([...FACE, 1379, 1181, 1224, 1227]), HOUSE_WALL = new Set([1467, 1468]);
/** Start der Riesen-Suche wie in server/js/giant.cts. */
const START = {x: 16, y: 230};

const layers = (cell: Tile | undefined): number[] => ([] as number[]).concat(cell ?? []);

/** Liegt hier Boden (nicht leer, nicht die schwarze Fuellkachel)? */
const ground = (cell: Tile | undefined) => { const first = layers(cell)[0]; return Boolean(first) && first !== VOID; };

/** Zusammenhaengende Hoehlenboeden in der Haeuserspalte (x >= 112, ueber der Zufallshoehle). */
function caves(client: ClientMap, shut: Set<number>, top: number): number[][] {
    const width = client.width, seen = new Set<number>(), found: number[][] = [];
    const floor = (i: number) => i % width >= SPLIT && i >= 0 && i < width * top && !shut.has(i) && ground(client.data[i]);
    for(let start = 0; start < width * top; start += 1) {
        if(seen.has(start) || !floor(start)) { continue; }
        const cells = [start];
        seen.add(start);
        let cave = false, house = false;
        for(let n = 0; n < cells.length; n += 1) {
            const i = cells[n]!;
            for(const id of layers(client.data[i - width])) {
                cave = cave || CAVE_WALL.has(id);
                house = house || HOUSE_WALL.has(id);
            }
            for(const j of [i - 1, i + 1, i - width, i + width]) {
                if(!seen.has(j) && floor(j)) { seen.add(j); cells.push(j); }
            }
        }
        if(cave && !house) { found.push(cells); }
    }
    return found;
}

function bounds(cells: number[], width: number): Rect {
    const xs = cells.map(i => i % width), ys = cells.map(i => Math.floor(i / width)),
        x = Math.min(...xs) - MARGIN, y = Math.min(...ys) - MARGIN;
    return {x, y, w: Math.max(...xs) + MARGIN + 1 - x, h: Math.max(...ys) + MARGIN + 1 - y};
}

const within = (area: Rect, x: number, y: number) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h;

/** Wo ein Riese stehen kann: je Art der fernste Spawn (die Lage im Revier ist Zufall, darum alle moeglichen). */
function bossSpots(server: ServerMap, width: number, top: number): Rect[] {
    const byKind = new Map<string, {area: Rect; near: number; far: number}[]>(), kings: Rect[] = [];
    const start = Stretch.point(server.stretch, START);
    const distance = (x: number, y: number) => Math.abs(x - start.x) + Math.abs(y - start.y);
    const add = (kind: string, area: Rect) => {
        const id = Types.getKindFromString(kind);
        if(id === Types.Entities.BOSS) { kings.push(area); return; }
        if(id === undefined || !Types.isMob(id) || area.y >= top) { return; }
        const corners = [area.x, area.x + area.w - 1].flatMap(x => [area.y, area.y + area.h - 1].map(y => distance(x, y)));
        if(!byKind.has(kind)) { byKind.set(kind, []); }
        byKind.get(kind)!.push({area, near: Math.min(...corners), far: Math.max(...corners)});
    };
    for(const area of server.roamingAreas || []) { add(area.type, {x: area.x, y: area.y, w: area.width, h: area.height}); }
    for(const [key, kind] of Object.entries(server.staticEntities || {})) {
        const i = Number(key) - 1;
        add(kind, {x: i % width, y: Math.floor(i / width), w: 1, h: 1});
    }
    const giants = [...byKind.values()].flatMap(list => {
        const sure = Math.max(...list.map(spot => spot.near));
        return list.filter(spot => spot.far >= sure).map(spot => spot.area);
    });
    return kings.concat(giants);
}

function apply(client: ClientMap, server: ServerMap, seed: number): {dark: Rect[]; torches: number; stands: number; lit: number} {
    const rand = random(seed), width = client.width, top = server.cave!.top,
        shut = new Set(client.collisions), busy = new Set<number>();
    const at = (x: number, y: number) => y * width + x;
    for(const key of Object.keys(server.staticEntities || {})) { busy.add(Number(key) - 1); }
    for(const chest of server.staticChests || []) { busy.add(at(chest.x, chest.y)); }
    // Schatzplaetze und Speicherpunkte bleiben frei
    for(const chest of server.chestAreas || []) { busy.add(at(chest.tx, chest.ty)); }
    for(const point of client.checkpoints || []) {
        for(let y = point.y; y < point.y + point.h; y += 1) { for(let x = point.x; x < point.x + point.w; x += 1) { busy.add(at(x, y)); } }
    }
    const doors = client.doors.flatMap(d => [{x: d.x, y: d.y}, {x: d.tx, y: d.ty}]);
    const floor = (i: number) => !shut.has(i) && ground(client.data[i]);
    const has = (i: number, id: number) => layers(client.data[i]).includes(id);
    const put = (i: number, id: number) => { client.data[i] = layers(client.data[i]).concat(id); };
    const take = (i: number, ids: number[]) => {
        const rest = layers(client.data[i]).filter(id => !ids.includes(id));
        client.data[i] = rest.length === 1 ? rest[0]! : rest;
    };
    let torches = 0, stands = 0;

    // Fackel ueber dem Bodenfeld i, wenn dort eine gerade Wand steht
    const wall = (i: number) => {
        const up = i - width, face = layers(client.data[up]);
        return floor(i) && !floor(up) && !floor(up - width) && !floor(up - 1) && !floor(up + 1) &&
            FACE.has(face[0]!) && ![...face, ...layers(client.data[up - width])].some(id => id >= 1740 && id <= 1770);
    };
    // Staender nur mit ringsum freiem Boden: so schneidet er nie einen Weg ab
    const room = (i: number) => {
        const x = i % width, y = Math.floor(i / width);
        for(let dy = -1; dy <= 1; dy += 1) {
            for(let dx = -1; dx <= 1; dx += 1) {
                const j = at(x + dx, y + dy);
                if(!floor(j) || busy.has(j) || layers(client.data[j]).length > 1) { return false; }
            }
        }
        return !doors.some(d => Math.abs(d.x - x) <= 2 && Math.abs(d.y - y) <= 2);
    };
    // In engen Abschnitten steht kein Staender im Weg: ringsum zwei Felder Boden
    const wide = (i: number) => {
        for(let dy = -2; dy <= 2; dy += 1) {
            for(let dx = -2; dx <= 2; dx += 1) { if((dx || dy) && !floor(i + dy * width + dx)) { return false; } }
        }
        return true;
    };
    const stand = (i: number) => {
        put(i, STAND);
        put(i - width, CANDLES);
        shut.add(i);
        stands += 1;
    };
    const unstand = (i: number) => {
        take(i, [STAND]);
        take(i - width, [CANDLES]);
        shut.delete(i);
    };
    /** Bis zu `count` Lichter an zufaelligen passenden Stellen, mit Abstand zueinander. */
    const spread = (cells: number[], fits: (i: number) => boolean, place: (i: number) => void, count: number, gap: number, taken: number[]) => {
        const open = cells.filter(fits);
        while(count > 0 && open.length) {
            const i = open.splice(rand(open.length), 1)[0]!,
                close = taken.some(j => Math.abs(i % width - j % width) + Math.abs(Math.floor(i / width) - Math.floor(j / width)) < gap);
            if(!close && fits(i)) { place(i); taken.push(i); count -= 1; }
        }
    };
    const torch = (i: number) => { put(i - 2 * width, TORCH); put(i - width, HOLDER); torches += 1; };

    // Zufallshoehle: die vielen Fackeln und Kerzen bleiben nur im Saal des Endgegners, sonst jede vierte.
    const boss = server.cave!.rooms.find(r => r.boss)!, hall: Rect = {x: boss.x - 1, y: boss.y - 3, w: boss.w + 2, h: boss.h + 4},
        // Die gewollten Kerzenstaender der Hexenkammer ueberstehen das Ausduennen.
        witch = server.witch, keep = new Set<number>();
    if(witch) {
        const room = witch.room;
        for(let i = width * top; i < client.data.length; i += 1) {
            const x = i % width, y = Math.floor(i / width);
            if(x >= room.x - 1 && x < room.x + room.w + 1 && y >= room.y - 1 && y < room.y + room.h + 1) { keep.add(i); }
        }
    }
    for(let i = width * top; i < client.data.length; i += 1) {
        const x = i % width, y = Math.floor(i / width);
        if(within(hall, x, y)) { continue; }
        // nur blosse Flammen ausduennen: zweiteilige Fackeln der alten Karte bleiben ganz
        if(has(i, TORCH) && !has(i + width, HOLDER) && rand(4)) { take(i, [TORCH]); }
        if(!keep.has(i) && has(i, STAND) && has(i - width, CANDLES) && (rand(4) || !wide(i))) { unstand(i); }
    }
    // Der Hoehlenbau haengt nur die Flamme an die Wand: eine Reihe hoeher, darunter der Halter.
    for(let i = width * top; i < client.data.length; i += 1) {
        if(has(i, TORCH) && !has(i + width, HOLDER)) {
            take(i, [TORCH]);
            put(i - width, TORCH);
            put(i, HOLDER);
        }
    }

    const found = caves(client, shut, top), bosses = bossSpots(server, width, top);
    let lit = 0;
    // Boss-Saele: im Spiel gleichmaessig hell (client.lit), ohne Schatten und Lavaschein
    const bright: Rect[] = [{x: hall.x - 3, y: hall.y - 3, w: hall.w + 6, h: hall.h + 7}];
    // Im Thronsaal immer auch Fackeln an der Wand (kommt der Gang von oben, bleiben oft nur die Ecken).
    const hallCells: number[] = [], hung: number[] = [];
    for(let y = hall.y; y < hall.y + hall.h; y += 1) {
        for(let x = hall.x; x < hall.x + hall.w; x += 1) {
            if(has(at(x, y - 2), TORCH)) { hung.push(at(x, y)); }
            hallCells.push(at(x, y));
        }
    }
    spread(hallCells, wall, torch, 4 - hung.length, 3, hung);
    for(const cells of found) {
        const area = bounds(cells, width), here = cells.filter(i => bosses.some(b =>
            i % width >= b.x && i % width < b.x + b.w && Math.floor(i / width) >= b.y && Math.floor(i / width) < b.y + b.h));
        // Die Fackeln der alten Karte bleiben; `taken` sind die Bodenfelder darunter.
        const taken: number[] = [];
        for(let y = area.y; y < area.y + area.h; y += 1) {
            for(let x = area.x; x < area.x + area.w; x += 1) { if(has(at(x, y), TORCH)) { taken.push(at(x, y + 2)); } }
        }
        const old = taken.length;
        // Thronkammern (Skelettkoenig) behalten nur die beiden Staender neben dem Thron, keine Zufallsstaender.
        const throned = cells.some(i => has(i, THRONE));
        if(here.length) {
            lit += 1;
            spread(cells, wall, torch, Math.max(3, Math.round(cells.length / 25)) - old, 4, taken);
            // keine Staender im Raum: der Saal ist ohnehin hell
            bright.push(area);
        } else {
            // eher selten: etwa jede zweite Hoehle eine Fackel je 70 Felder, jede vierte ein Kerzenstaender
            if(rand(2) && !old) { spread(cells, wall, torch, Math.max(1, Math.round(cells.length / 70)), 9, taken); }
            if(!rand(4) && !throned) { spread(cells, i => wide(i) && room(i), stand, 1, 9, taken); }
        }
    }

    // In den Boss-Saelen fallen alle Staender weg; die neben dem Thron kommen gleich wieder.
    for(const area of bright) {
        for(let y = area.y; y < area.y + area.h; y += 1) {
            for(let x = area.x; x < area.x + area.w; x += 1) {
                if(has(at(x, y), STAND) && has(at(x, y - 1), CANDLES)) { unstand(at(x, y)); }
            }
        }
    }
    client.lit = bright;
    // Jeder Thron bekommt links und rechts einen Kerzenstaender.
    for(let i = 0; i < client.data.length; i += 1) {
        if(!has(i, THRONE)) { continue; }
        for(const side of [i + width - 2, i + width + 2]) {
            if(floor(side) && !busy.has(side) && !has(side, STAND)) { stand(side); }
        }
    }
    const solid = [...shut].filter(j => !client.collisions.includes(j)), open = new Set(client.collisions.filter(j => !shut.has(j)));
    for(const map of [client, server]) {
        map.collisions = map.collisions.filter(j => !open.has(j)).concat(solid);
    }
    client.animated = {...client.animated, [CANDLES]: {l: 3}};
    client.dark = found.map(cells => bounds(cells, width)).concat({x: 0, y: top, w: width, h: server.cave!.rooms.reduce((low, r) => Math.max(low, r.y + r.h), top) + MARGIN - top});
    return {dark: client.dark, torches, stands, lit};
}

const api = {apply, caves, bossSpots};
module.exports = api;
export type Api = typeof api;
