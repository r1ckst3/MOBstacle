'use strict';
// Hexenhaus: zufaellig im Wald (Lichtung wird freigeraeumt), Innenraum neben der Zufallshoehle.
import type {ClientMap, ServerMap} from './types';
import type {ServerWitch, MapDoor} from '../../shared/js/mapdata';

type Spot = {x: number; y: number; clear: Set<number>};

const {random, sampler, maskKey} = require('./cave.cts') as import('./cave.cts').Api;

const AREA = {left: 6, right: 74, top: 146, bottom: 172}, W = 7, H = 9, DOOR = {dx: 3, dy: 8};
const GROUND = new Set([155, 156, 175, 176, 158, 159, 160, 15, 16, 35, 36, 459, 460, 479, 480]);
const ROOM = {x: 128, row: 10, w: 11, h: 8};

function apply(client: ClientMap, server: ServerMap, seed: number): ServerWitch | null {
    const rand = random(seed), width = client.width, at = (x: number, y: number) => y * width + x;
    const blocked = new Set(client.collisions), high = new Set(client.high || []);
    const layers = (i: number) => ([] as number[]).concat(client.data[i]!);
    const solid = (i: number) => blocked.has(i) || layers(i).some(id => high.has(id));

    // Baum, Fels oder Zelt als Ganzes (mit Ecken); Klippen sind zu gross und bleiben.
    const component = (start: number) => {
        const cells = [start], seen = new Set(cells);
        for(let n = 0; n < cells.length && cells.length <= 40; n += 1) {
            for(const d of [-1, 1, -width, width, -width - 1, -width + 1, width - 1, width + 1]) {
                const i = cells[n]! + d;
                if(!seen.has(i) && solid(i)) { seen.add(i); cells.push(i); }
            }
        }
        return cells.length <= 40 ? cells : null;
    };
    const spots: Spot[] = [];
    // Ersatzplatz, falls nirgends sauber Platz ist: die Stelle abseits der Tueren, an der am wenigsten weichen muss.
    let fallback: Spot | null = null;
    for(let y = AREA.top; y <= AREA.bottom; y += 1) {
        for(let x = AREA.left; x <= AREA.right; x += 1) {
            const clear = new Set<number>();
            let ok = true;
            for(let j = 0; j < H + 2 && ok; j += 1) {
                for(let i = -1; i <= W && ok; i += 1) {
                    const cell = at(x + i, y + j);
                    if(!GROUND.has(layers(cell)[0]!) || client.doors.some(d => Math.abs(d.x - x - i) < 3 && Math.abs(d.y - y - j) < 3)) { ok = false; }
                    else if(solid(cell) && !clear.has(cell)) {
                        const whole = component(cell);
                        if(whole) { whole.forEach(c => clear.add(c)); } else { ok = false; }
                    }
                }
            }
            // das Haus darf kein Monstergebiet zubauen
            ok = ok && (server.roamingAreas || []).every(a => Math.max(0, Math.min(a.x + a.width, x + W) - Math.max(a.x, x)) *
                Math.max(0, Math.min(a.y + a.height, y + H) - Math.max(a.y, y + 2)) <= a.width * a.height / 4);
            if(ok) { spots.push({x, y, clear}); continue; }
            if(spots.length || client.doors.some(d => d.x > x - 4 && d.x < x + W + 3 && d.y > y - 3 && d.y < y + H + 4)) { continue; }
            const forced = new Set<number>();
            for(let j = 0; j < H + 2; j += 1) {
                for(let i = -1; i <= W; i += 1) {
                    const cell = at(x + i, y + j);
                    if(!GROUND.has(layers(cell)[0]!) || solid(cell)) { forced.add(cell); }
                }
            }
            if(!fallback || forced.size < fallback.clear.size) { fallback = {x, y, clear: forced}; }
        }
    }
    if(!spots.length && fallback) { spots.push(fallback); }
    if(!spots.length) { return null; }
    // unter den Stellen, fuer die am wenigsten weichen muss, zufaellig waehlen
    spots.sort((a, b) => a.clear.size - b.clear.size);
    const spot = spots[rand(Math.min(spots.length, Math.max(40, spots.length >> 2)))]!;

    for(const cell of spot.clear) {
        const first = layers(cell)[0]!;
        client.data[cell] = GROUND.has(first) ? first : [155, 156, 175, 176][rand(4)]!;
    }
    const door = {x: spot.x + DOOR.dx, y: spot.y + DOOR.dy};
    const walls: number[] = [];
    for(let j = 2; j < H; j += 1) {
        for(let i = 0; i < W; i += 1) { if(spot.x + i !== door.x || spot.y + j !== door.y) { walls.push(at(spot.x + i, spot.y + j)); } }
    }

    // Innenraum in der freien Spalte rechts neben der Zufallshoehle.
    const top = server.cave!.top + ROOM.row, floor = new Set<number>(), tileFor = sampler(client);
    for(let j = 0; j < ROOM.h; j += 1) {
        const inset = Math.max(0, 2 - j, 2 - (ROOM.h - 1 - j));
        for(let i = inset; i < ROOM.w - inset; i += 1) { floor.add(at(ROOM.x + i, top + j)); }
    }
    const inner: number[] = [];
    for(let y = top - 6; y < top + ROOM.h + 5; y += 1) {
        for(let x = ROOM.x - 4; x < ROOM.x + ROOM.w + 4; x += 1) {
            const i = at(x, y);
            client.data[i] = tileFor(maskKey((dx, dy) => floor.has(at(x + dx, y + dy))));
            if(!floor.has(i)) { inner.push(i); }
        }
    }
    const cx = ROOM.x + (ROOM.w >> 1), exit = {x: cx, y: top + ROOM.h};
    // Nebel-Ausgang wie in den Hoehlen
    for(let j = 0; j < 4; j += 1) {
        for(let i = 0; i < 3; i += 1) { client.data[at(exit.x - 1 + i, exit.y - 2 + j)] = client.data[at(126 + i, 200 + j)]!; }
    }
    floor.add(at(exit.x, exit.y - 1));
    floor.add(at(exit.x, exit.y));
    const add = (x: number, y: number, id: number) => { client.data[at(x, y)] = layers(at(x, y)).concat(id); };
    for(const dx of [-3, 3]) { add(cx + dx, top - 1, 1747); }
    // zwei Kerzenstaender (Fuss und Krone darueber), an denen man nicht vorbeilaeuft
    const candles = [ROOM.x + 2, ROOM.x + ROOM.w - 3];
    for(const x of candles) { add(x, top + 1, 2); add(x, top, 1956); }
    add(ROOM.x + 1, top + 4, 25);
    add(ROOM.x + ROOM.w - 2, top + 4, 883);
    add(ROOM.x + 2, top + ROOM.h - 2, 1728);
    const cauldron = {x: cx + 2, y: top + 2};
    const shut = new Set(inner.filter(i => !floor.has(i)).concat(at(cauldron.x, cauldron.y), at(ROOM.x + 1, top + 4), candles.map(x => at(x, top + 1)), walls));

    const doors: MapDoor[] = [
        {x: door.x, y: door.y, p: 0, to: 'u', tx: exit.x, ty: exit.y - 2},
        {x: exit.x, y: exit.y, p: 0, to: 'd', tx: door.x, ty: door.y + 1}
    ];
    for(const map of [client, server]) {
        const set = new Set(map.collisions);
        spot.clear.forEach(i => set.delete(i));
        floor.forEach(i => set.delete(i));
        shut.forEach(i => set.add(i));
        map.collisions = [...set];
        if(map.blocking) { map.blocking = map.blocking.filter(i => !spot.clear.has(i)); }
        map.doors = map.doors.concat(doors);
    }
    server.roamingAreas = server.roamingAreas.concat({id: 9500, x: cx - 2, y: top + 1, width: 4, height: 3, type: 'witch', nb: 1});
    server.witch = {house: {x: spot.x, y: spot.y}, door, room: {x: ROOM.x, y: top, w: ROOM.w, h: ROOM.h}, exit, cauldron: {...cauldron}};
    client.witch = {house: {x: spot.x, y: spot.y}, cauldron};
    return server.witch;
}

const api = {apply, W, H};
module.exports = api;
export type Api = typeof api;
