'use strict';
// Lavagebiet bei jedem Aufbau neu verteilen: Felsen, Krater, tote Baeume, Hoehleneingaenge und Stege.
// Das Drachentor (x 71) und die Randfelsen bleiben. Ergebnis wird auf Erreichbarkeit geprueft.
import type {ClientMap, ServerMap, GameMap, Tile, Rand, Cluster} from './types';

type Cell = [x: number, y: number];
type Moved = {objects: number; doors: number; bridges: number};
type List = 'collisions' | 'blocking';

const {random} = require('./cave.cts') as import('./cave.cts').Api;
const {isGround} = require('./ash.cts') as import('./ash.cts').Api;

const AREA = {left: 1, right: 110, top: 5, bottom: 54};
const GATE = {left: 62, right: 80, top: 0, bottom: 25};
const BRIDGE = [7, 8, 9, 10];
// brauner Boden: nur darauf wird umgestellt, Lava und die dunkle Insel bleiben
const BROWN = new Set([419, 420, 439, 440, 1713, 1714, 1715, 1716, 1733, 1734, 1735, 1736, 1827, 1828, 1847, 1848]);

function lists(map: GameMap): List[] {
    return (['collisions', 'blocking'] as const).filter(name => map[name]);
}

function build(client: ClientMap, server: ServerMap, rand: Rand): Moved {
    const w = client.width, at = (x: number, y: number) => y * w + x;
    const blocked = new Set(client.collisions), high = new Set(client.high || []);
    const extra = new Set(client.blocking || []);
    const layers = (i: number) => ([] as number[]).concat(client.data[i]!);
    const inArea = (x: number, y: number) => x >= AREA.left && x <= AREA.right && y >= AREA.top && y <= AREA.bottom;
    const statics = () => new Set(Object.keys(server.staticEntities || {}).map(k => Number(k) - 1));
    const doors = client.doors;
    const zones = (client.checkpoints || []);
    const moved = {objects: 0, doors: 0, bridges: 0};

    // Bausteine: zusammenhaengende Hindernisse (Felsen, Baumstaemme und -kronen), die nicht zum Rand gehoeren,
    // samt den angrenzenden Kantenkacheln und Toren.
    // auch die hellen Felskanten (1200-1519) gehoeren zum Baustein, sonst bleiben Reste liegen
    const solid = (i: number): boolean => blocked.has(i) || high.has(client.data[i] as number) || layers(i).some(id => high.has(id)) ||
        layers(i).slice(1).some(id => id >= 1200 && id < 1520);
    const seen = new Set<number>(), parts: Cluster[] = [], claimed = new Set<number>();
    for(let y = AREA.top; y <= AREA.bottom; y += 1) {
        for(let x = AREA.left; x <= AREA.right; x += 1) {
            if(seen.has(at(x, y)) || !solid(at(x, y))) { continue; }
            const cells: Cell[] = [[x, y]];
            let edge = false, bridge = false;
            seen.add(at(x, y));
            for(let n = 0; n < cells.length; n += 1) {
                const [cx, cy] = cells[n]!;
                bridge = bridge || layers(at(cx, cy)).some(id => BRIDGE.includes(id));
                for(let dy = -1; dy <= 1; dy += 1) {
                    for(let dx = -1; dx <= 1; dx += 1) {
                        const nx = cx + dx, ny = cy + dy;
                        if(!inArea(nx, ny)) { edge = edge || solid(at(nx, ny)); continue; }
                        if(!seen.has(at(nx, ny)) && solid(at(nx, ny))) { seen.add(at(nx, ny)); cells.push([nx, ny]); }
                    }
                }
            }
            // Lavapfuetzen (bewegte Kacheln) und alles auf der dunklen Insel bleiben
            const lava = cells.some(c => layers(at(c[0], c[1])).some(id => client.animated && client.animated[id]));
            const onBrown = cells.some(c => ([[-2, 0], [2, 0], [0, 2], [0, -2]] as Cell[]).some(d => BROWN.has(layers(at(c[0] + d[0], c[1] + d[1]))[0]!)));
            if(edge || bridge || lava || !onBrown || cells.length > 120) { continue; }
            const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
            const box = {x: Math.min(...xs) - 1, y: Math.min(...ys) - 1} as Cluster['box'];
            box.w = Math.max(...xs) - box.x + 2;
            box.h = Math.max(...ys) - box.y + 2;
            const gate = box.x <= GATE.right && box.x + box.w > GATE.left && box.y <= GATE.bottom;
            if(gate || box.w > 22 || box.h > 16) { continue; }
            const all: Cell[] = [];
            for(let by = box.y; by < box.y + box.h; by += 1) {
                for(let bx = box.x; bx < box.x + box.w; bx += 1) {
                    const i = at(bx, by);
                    const own = cells.some(c => c[0] === bx && c[1] === by);
                    const rim = !own && layers(i).slice(1).some(id => !isGround(id)) && !solid(i) &&
                        cells.some(c => Math.abs(c[0] - bx) <= 1 && Math.abs(c[1] - by) <= 1);
                    if((own || rim || doors.some(d => d.x === bx && d.y === by)) && !claimed.has(i)) { claimed.add(i); all.push([bx, by]); }
                }
            }
            parts.push({cells: all, box});
        }
    }

    const free = (x: number, y: number): boolean => {
        const i = at(x, y);
        return inArea(x, y) && !(client.plateau || []).includes(i) && BROWN.has(layers(i)[0]!) && !blocked.has(i) && !extra.has(i) && !solid(i) && !occupied.has(i) && !(x >= GATE.left && x <= GATE.right && y <= GATE.bottom) &&
            !doors.some(d => d.x === x && d.y === y) &&
            !zones.some(z => x >= z.x - 1 && x <= z.x + z.w && y >= z.y - 1 && y <= z.y + z.h);
    };

    // Hoehleneingaenge zuerst, solange noch Platz ist, dann die grossen Brocken.
    const hasDoor = (p: Cluster) => p.cells.some(c => doors.some(d => d.x === c[0] && d.y === c[1]));
    parts.sort((a, b) => (+hasDoor(b) - +hasDoor(a)) || b.cells.length - a.cells.length);
    const occupied = new Set(([] as number[]).concat(...parts.map(p => p.cells.map(c => at(c[0], c[1])))));
    for(const part of parts) {
        const {box, cells} = part, taken = statics();
        // Was im Baustein steht (Truhe, Monster), zieht mit um.
        const inside = (x: number, y: number) => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;
        let target: {dx: number; dy: number} | null = null;
        for(let tries = 0; tries < 4000 && !target; tries += 1) {
            const tx = AREA.left + rand(AREA.right - AREA.left - box.w), ty = AREA.top + rand(AREA.bottom - AREA.top - box.h);
            if(Math.abs(tx - box.x) + Math.abs(ty - box.y) < 6) { continue; }
            let ok = true;
            for(let j = 0; j < box.h && ok; j += 1) {
                for(let i = 0; i < box.w && ok; i += 1) { ok = free(tx + i, ty + j) && !taken.has(at(tx + i, ty + j)); }
            }
            if(ok) { target = {dx: tx - box.x, dy: ty - box.y}; }
        }
        if(!target) { continue; }
        const {dx, dy} = target;
        const stored = cells.map(([x, y]) => {
            const i = at(x, y), value = client.data[i]!;
            return {x, y, i, array: Array.isArray(value), value, flags: lists(client).map(name => client[name]!.includes(i))};
        });
        const ground = stored.find(c => c.array);
        // Der Boden samt seinen Randkacheln bleibt liegen, nur das Objekt darueber zieht um.
        const soil = (value: number[]): Tile => { const own = [value[0]!].concat(value.slice(1).filter(isGround)); return own.length === 1 ? own[0]! : own; };
        for(const c of stored) {
            client.data[c.i] = c.array ? soil(c.value as number[]) : (ground ? (ground.value as number[])[0]! : 440);
        }
        for(const c of stored) {
            const to = at(c.x + dx, c.y + dy);
            client.data[to] = c.array ? ([] as number[]).concat(client.data[to]!, (c.value as number[]).slice(1).filter(id => !isGround(id))) : c.value;
            occupied.delete(c.i);
        }
        for(const c of stored) {
            occupied.add(at(c.x + dx, c.y + dy));
        }
        for(const map of [client, server]) {
            if(!map.plateau) { continue; }
            const set = new Set(map.plateau), add: number[] = [];
            for(let by = box.y; by < box.y + box.h; by += 1) {
                for(let bx = box.x; bx < box.x + box.w; bx += 1) {
                    if(set.delete(at(bx, by))) { add.push(at(bx + dx, by + dy)); }
                }
            }
            map.plateau = [...set, ...add];
        }
        const shift = new Map(stored.map(c => [c.i, at(c.x + dx, c.y + dy)]));
        for(const map of [client, server]) {
            for(const name of lists(map)) {
                const set = new Set(map[name]), add: number[] = [];
                shift.forEach((to, from) => { if(set.delete(from)) { add.push(to); } });
                map[name] = [...set, ...add];
            }
        }
        shift.forEach((to, from) => {
            blocked.delete(from);
            extra.delete(from);
        });
        client.collisions.forEach(i => blocked.add(i));
        (client.blocking || []).forEach(i => extra.add(i));
        // Tore samt Gegenstellen mitnehmen.
        for(const map of [client, server]) {
            const own = map.doors.filter(d => inside(d.x, d.y));
            for(const door of own) {
                for(const other of map.doors) {
                    if(Math.abs(other.tx - door.x) <= 1 && Math.abs(other.ty - door.y) <= 2) {
                        other.tx += dx;
                        other.ty += dy;
                    }
                }
            }
            for(const door of own) {
                door.x += dx;
                door.y += dy;
                if(map === client) { moved.doors += 1; }
            }
            ((map as ServerMap).staticChests || []).filter(c => inside(c.x, c.y)).forEach(c => { c.x += dx; c.y += dy; });
        }
        const entities = Object.entries(server.staticEntities || {}).filter(([k]) => inside((Number(k) - 1) % w, Math.floor((Number(k) - 1) / w)));
        entities.forEach(([k]) => { delete server.staticEntities[k]; });
        entities.forEach(([k, kind]) => { server.staticEntities[Number(k) + dy * w + dx] = kind; });
        moved.objects += 1;
    }
    moveBridges(client, server, rand, moved);
    return moved;
}

// Senkrechte Stege (linke Kante = Kachel 7) an eine andere Stelle eines Grabens legen.
function moveBridges(client: ClientMap, server: ServerMap, rand: Rand, moved: Moved): void {
    const w = client.width, at = (x: number, y: number) => y * w + x;
    const layers = (i: number) => ([] as number[]).concat(client.data[i]!);
    const has = (x: number, y: number, id: number) => layers(at(x, y)).includes(id);
    const spans: {x: number; y: number; h: number; w: number}[] = [];
    for(let x = AREA.left; x <= AREA.right; x += 1) {
        for(let y = AREA.top; y <= AREA.bottom; y += 1) {
            if(!has(x, y, 7) || has(x, y - 1, 7)) { continue; }
            let bottom = y;
            while(has(x, bottom + 1, 7)) { bottom += 1; }
            let width = 1;
            while(BRIDGE.some(id => has(x + width, y, id))) { width += 1; }
            if(bottom - y >= 3) { spans.push({x, y, h: bottom - y + 1, w: width}); }
        }
    }
    // die Stege ganz im Suedosten fuehren zu einer Truhe
    for(const span of spans.filter(s => s.x < 100)) {
        const shut = new Set(client.collisions);
        const taken = [];
        // Zielstellen: ein Graben, der in allen Spalten gleich liegt, mit Land an beiden Ufern.
        const spots: {x: number; y: number; h: number}[] = [];
        for(let x = AREA.left + 1; x + span.w < AREA.right; x += 1) {
            if(Math.abs(x - span.x) <= span.w + 2 || (x + span.w > GATE.left && x < GATE.right && span.y <= GATE.bottom)) { continue; }
            for(let y = Math.max(AREA.top + 1, span.y - 6); y <= span.y + 6; y += 1) {
                if(shut.has(at(x, y - 1)) || !shut.has(at(x, y))) { continue; }
                let end = y;
                while(end < AREA.bottom && shut.has(at(x, end + 1))) { end += 1; }
                const h = end - y + 1;
                if(h < 4 || h > span.h + 2) { continue; }
                let ok = true;
                for(let i = 0; i < span.w && ok; i += 1) {
                    for(let j = -1; j <= h && ok; j += 1) {
                        const cell = at(x + i, y + j);
                        ok = shut.has(cell) === (j >= 0 && j < h) && !layers(cell).some(id => BRIDGE.includes(id));
                    }
                }
                if(ok) { spots.push({x, y, h}); }
            }
        }
        if(!spots.length) { continue; }
        const spot = spots[rand(spots.length)]!;
        const row = Array.from({length: span.w}, (_, i) => layers(at(span.x + i, span.y + (span.h >> 1))).filter(id => BRIDGE.includes(id)));
        // alte Stelle: Gelaende der linken Nachbarspalte wiederherstellen
        const old = Array.from({length: span.h}, (_, j) => ({data: client.data[at(span.x - 1, span.y + j)]!, shut: shut.has(at(span.x - 1, span.y + j))}));
        for(const map of [client, server]) {
            for(const name of lists(map)) {
                const set = new Set(map[name]);
                for(let i = 0; i < span.w; i += 1) {
                    old.forEach((o, j) => set[o.shut ? 'add' : 'delete'](at(span.x + i, span.y + j)));
                    // die Randspalten (7, 10) sind wie im Original fest, sonst liefe man neben dem Steg ueber die Lava
                    if(row[i]!.includes(7) || row[i]!.includes(10)) { continue; }
                    for(let j = 0; j < spot.h; j += 1) { set.delete(at(spot.x + i, spot.y + j)); }
                }
                map[name] = [...set];
            }
        }
        old.forEach((o, j) => { for(let i = 0; i < span.w; i += 1) { client.data[at(span.x + i, span.y + j)] = o.data; } });
        for(let j = 0; j < spot.h; j += 1) {
            for(let i = 0; i < span.w; i += 1) {
                const cell = at(spot.x + i, spot.y + j);
                client.data[cell] = row[i]!.length ? layers(cell).concat(row[i]!) : client.data[cell]!;
            }
        }
        moved.bridges += 1;
    }
}

// Von den Rastplaetzen aus erreichbare Felder.
function reachable(client: ClientMap): Set<number> {
    const w = client.width, blocked = new Set(client.collisions), high = new Set(client.plateau || []), seen = new Set<number>(), queue: number[] = [];
    const push = (i: number) => {
        if(i >= 0 && i < w * client.height && !seen.has(i) && !blocked.has(i)) { seen.add(i); queue.push(i); }
    };
    (client.checkpoints || []).forEach(c => push(c.y * w + c.x));
    for(let n = 0; n < queue.length; n += 1) {
        const i = queue[n]!;
        [i - 1, i + 1, i - w, i + w].forEach(j => { if(high.has(j) === high.has(i)) { push(j); } });
        // Tore verbinden Gebiete
        client.doors.forEach(d => { if(d.y * w + d.x === i) { push(d.ty * w + d.tx); } });
    }
    return seen;
}

const goals = (client: ClientMap, server: ServerMap): number[] => {
    const w = client.width;
    return client.doors.map(d => d.y * w + d.x).concat((server.staticChests || []).map(c => c.y * w + c.x));
};

function apply(client: ClientMap, server: ServerMap, seed: number): Moved {
    const before = reachable(client), had = goals(client, server).map(i => before.has(i));
    for(let attempt = 0; attempt < 8; attempt += 1) {
        const c = JSON.parse(JSON.stringify(client)) as ClientMap, s = JSON.parse(JSON.stringify(server)) as ServerMap;
        const moved = build(c, s, random(seed + attempt * 7919)), now = reachable(c);
        if(goals(c, s).every((i, n) => !had[n] || now.has(i)) && now.size > before.size * 0.97) {
            Object.assign(client, c);
            Object.assign(server, s);
            return moved;
        }
    }
    return {objects: 0, doors: 0, bridges: 0};
}

const api = {apply, reachable, goals};
module.exports = api;
export type Api = typeof api;
