'use strict';
// Zaunstuecke, die frei in der Landschaft stehen, weichen einem Baum oder Felsen. Gelaender ueber Klippen und
// Hoehleneingaengen bleiben. Laeuft vor der Erweiterung der Zonen (stretch.js).
import type {ClientMap, ServerMap, Tile} from './types';

const Ground = require('./ground.cts') as import('./ground.cts').Api;
const Scenery = require('./scenery.cts') as import('./scenery.cts').Api;
const Stretching = require('./stretch.cts') as import('./stretch.cts').Api;

const SPLIT = 114;       // ab dieser Spalte liegen Innenraeume
const RAIL = 2;          // so viele Zeilen darunter darf die Kante eines Gelaenders liegen
// Ersatz (erste Kachel im Blatt): kahler Baum, Laubbaum, heller und gruener Findling, Stein
const TREES = [617, 213], ROCKS = [757, 18], STONE = 98;

const layers = (v: Tile) => ([] as number[]).concat(v);
const pack = (list: number[]): Tile => (list.length === 1 ? list[0]! : list);
const isFence = (id: number) => id >= 736 && id <= 740;
const isEdge = (id: number) => Boolean(Scenery.rock(id)) || Scenery.isGate(id);

/** Zaunreihen draussen, die keine Kante sichern. */
function lone(map: ClientMap): number[][] {
    const w = map.width, has = (i: number, test: (id: number) => boolean) => layers(map.data[i] || 0).some(test);
    const runs: number[][] = [];
    for(let i = 0; i < map.data.length; i += 1) {
        if(i % w >= SPLIT || !has(i, isFence) || (i % w && has(i - 1, isFence))) { continue; }
        const run = [i];
        while((run[run.length - 1]! + 1) % w < SPLIT && has(run[run.length - 1]! + 1, isFence)) { run.push(run[run.length - 1]! + 1); }
        if(!run.some(j => Array.from({length: RAIL}, (_, n) => j + (n + 1) * w).some(k => has(k, isEdge)))) { runs.push(run); }
    }
    return runs;
}

function apply(client: ClientMap, server: ServerMap): number {
    const runs = lone(client);
    if(!runs.length) { return 0; }
    const w = client.width, fence = new Set(runs.flat());
    // Zaunkacheln weg, der Boden darunter bleibt
    for(const i of fence) {
        const rest = layers(client.data[i]!).filter(id => !isFence(id));
        client.data[i] = rest.length ? pack(rest) : Ground.FAMILIES[0]![(Math.floor(i / w) % 2) * 2 + i % w % 2]!;
    }
    for(const map of [client, server]) {
        map.collisions = map.collisions.filter(i => !fence.has(i));
        if(map.blocking) { map.blocking = map.blocking.filter(i => !fence.has(i)); }
    }
    const things = Scenery.objects(Stretching.reader(client), [], SPLIT, Math.floor(client.data.length / w));
    const shut = new Set(client.collisions.concat(client.blocking || []));
    // Dort darf nichts Festes hin: Monster und Figuren, Tore, Truhen, Speicherpunkte, das Gehege
    const kept = new Set<number>(Object.keys(server.staticEntities).map(key => Number(key) - 1));
    const keep = (x: number, y: number, wide = 1, tall = 1) => {
        for(let b = y; b < y + tall; b += 1) { for(let a = x; a < x + wide; a += 1) { kept.add(b * w + a); } }
    };
    client.doors.forEach(d => { keep(d.x - 1, d.y - 1, 3, 3); keep(d.tx - 1, d.ty - 1, 3, 3); });
    (server.staticChests || []).forEach(c => keep(c.x, c.y));
    (server.chestAreas || []).forEach(c => keep(c.tx, c.ty));
    (client.checkpoints || []).forEach(c => keep(c.x, c.y, c.w, c.h));
    const pen = client.sheepPen;
    if(pen) { keep(pen.x - 1, pen.y - 1, pen.w + 2, pen.h + 2); }

    const place = (id: number, left: number, top: number): boolean => {
        const o = things.find(t => t.id === id);
        if(!o || left < 1 || left + o.w >= SPLIT) { return false; }
        const at = o.cells.map(c => (top + c.dy) * w + left + c.dx), own = new Set(at);
        const fits = o.cells.every((c, n) => {
            const i = at[n]!, type = client.data[i] === undefined ? null : Ground.typeOf(client.data[i]!);
            if(type === null || Ground.DIRT.includes(type) || type === Ground.DARK || shut.has(i) || (o.on && !o.on.includes(type))) { return false; }
            // Felsbrocken mit eingebackenem Boden: nur auf voller Flaeche
            if(!c.shut) { return true; }
            // rundum bleibt begehbar: nichts wird abgeschlossen
            return !kept.has(i) && [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].every(d => own.has(i + d) || !shut.has(i + d));
        });
        if(!fits) { return false; }
        o.cells.forEach((c, n) => {
            const i = at[n]!;
            client.data[i] = pack(layers(client.data[i]!).concat(c.over));
            if(c.shut) {
                shut.add(i);
                client.collisions.push(i);
                server.collisions.push(i);
            }
        });
        return true;
    };

    for(const run of runs) {
        const x = run[0]! % w, y = Math.floor(run[0]! / w);
        // abwechselnd Baum oder Fels zuerst; die Spalte aendert sich durch die Erweiterung nicht
        const order = x % 2 ? [...ROCKS, ...TREES] : [...TREES, ...ROCKS];
        const fill = (id: number) => {
            const o = things.find(t => t.id === id);
            if(!o) { return false; }
            const middle = x + ((run.length - o.w) >> 1);
            // der Fuss steht dort, wo der Zaun stand, sonst dicht daneben
            return [0, 1, -1, 2].some(dy => [0, -1, 1, -2, 2].some(dx => place(id, middle + dx, y - o.h + 2 + dy)));
        };
        if(!order.some(fill)) { [x, x + run.length - 1].forEach(a => place(STONE, a, y)); }
    }
    return runs.length;
}

const api = {apply, lone};
module.exports = api;
export type Api = typeof api;
