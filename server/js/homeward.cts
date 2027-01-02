'use strict';
import type {World, Npc, Point} from '../types/game.cts';
// Heimweg: stirbt, wem jemand folgt, laeuft der Begleiter zu Fuss an seinen urspruenglichen Platz zurueck.
const STEP_MS = 220,
    MAX_TILES = 200000;
const Steps = require('./steps.cts') as import('./steps.cts').Api;

// Breitensuche ueber die ganze Karte, ohne Tueren: alle Schritte bis zum Ziel; null = kein Weg.
function path(world: World, from: Point, to: Point): Point[] | null {
    const doors = new Set(((world.map && world.map.doors) || []).map(function(d) { return d.x + ',' + d.y; }));
    const queue: {x: number; y: number; prev: number}[] = [{x: from.x, y: from.y, prev: -1}],
        seen = new Set([from.x + ',' + from.y]);
    for(let i = 0; i < queue.length && i < MAX_TILES; i += 1) {
        const tile = queue[i]!;
        if(tile.x === to.x && tile.y === to.y) {
            const way: Point[] = [];
            for(let t = tile; t.prev >= 0; t = queue[t.prev]!) { way.push({x: t.x, y: t.y}); }
            return way.reverse();
        }
        const walkable = function(x: number, y: number) { return !doors.has(x + ',' + y) && world.isValidPosition(x, y); };
        for(const d of Steps.AROUND) {
            const x = tile.x + d[0], y = tile.y + d[1], key = x + ',' + y;
            if(seen.has(key) || !walkable(x, y) || !Steps.open(tile, d, walkable)) { continue; }
            seen.add(key);
            queue.push({x: x, y: y, prev: i});
        }
    }
    return null;
}

// Schickt die Figur los; false = zu Fuss nicht erreichbar, der Aufrufer entscheidet.
function send(world: World, npc: Npc, home: Point) {
    const way = path(world, npc, home);
    npc.homeward = way && way.length ? {path: way, at: 0} : null;
    return way !== null;
}

// Ein Schritt je Takt; false = nicht (mehr) unterwegs.
function step(world: World, npc: Npc, now: number) {
    const way = npc.homeward;
    if(!way) { return false; }
    // angesprochen bleibt er kurz stehen: der Schritt wird dann nicht verbraucht
    if(now >= way.at && world.moveBrainEntity(npc, way.path[0]!.x, way.path[0]!.y)) {
        way.path.shift();
        way.at = now + STEP_MS;
        if(!way.path.length) { npc.homeward = null; }
    }
    return true;
}

const api = {path: path, send: send, step: step};
module.exports = api;
export type Api = typeof api;
