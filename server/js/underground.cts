'use strict';
// Unter Tage (Hoehlen) erscheinen Monster nur halb so nah: doppelter Abstand zu Spielern und Eingaengen.
const PLAYER_DISTANCE = 12,
    DOOR_DISTANCE = 10,
    HOSTILE = ['rat', 'skeleton', 'skeleton2', 'goblin', 'ogre', 'spectre', 'crab', 'bat', 'eye', 'snake', 'wizard', 'deathknight'];

type Point = { x: number; y: number };
type Door = Point & { tx?: number; ty?: number };
export type Room = { x: number; y: number; w: number; h: number; boss?: unknown };
type GameMap = { cave?: { rooms?: Room[]; top?: number } | null; doors?: Door[] | Record<string, Door> };
type World = { map?: GameMap | null; players?: Record<string, (Point & { isDead?: boolean }) | null | undefined> };
// Die Serverkarte beim Kartenbau (tools/map/apply.js); Schluessel in staticEntities: Kachelindex + 1.
type ServerMap = GameMap & { width: number; collisions?: number[]; staticEntities?: Record<number, string> };

// 'top': erste Zeile der Hoehle (bei gestreckter Karte tiefer als 314)
const under = function(x: number, y: number, top?: number): boolean { return x >= 112 || y >= (top || 314); };
const reach = function(x: number, y: number, a: number, b: number): number { return Math.max(Math.abs(x - a), Math.abs(y - b)); };

// Beim Endgegner der Zufallshoehle bleibt alles wie es ist.
function bossRoom(map: GameMap, x: number, y: number): boolean {
    return ((map.cave && map.cave.rooms) || []).some(function(room) {
        return room.boss && x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
    });
}

const applies = function(map: GameMap | null | undefined, x: number, y: number): boolean { return Boolean(map) && under(x, y, map!.cave ? map!.cave.top : undefined) && !bossRoom(map!, x, y); };

function playerNear(world: World, x: number, y: number): boolean {
    return Object.keys(world.players || {}).some(function(id) {
        const player = world.players![id];
        return player && !player.isDead && reach(player.x, player.y, x, y) < PLAYER_DISTANCE;
    });
}

// Ankunftsfelder der Tore, die unter Tage fuehren (Karte als Liste oder nach Feld sortiert).
function arrivals(map: GameMap): Point[] {
    let doors = map.doors;
    if(!Array.isArray(doors)) {
        const byTile: Record<string, Door> = doors || {};
        doors = Object.keys(byTile).map(function(key) { return byTile[key]!; });
    }
    return doors.map(function(d) { return {x: d.tx !== undefined ? d.tx : d.x, y: d.ty !== undefined ? d.ty : d.y}; })
        .filter(function(d) { return under(d.x, d.y, map.cave ? map.cave.top : undefined); });
}

function blocked(world: World, x: number, y: number): boolean {
    const map = world.map;
    if(!applies(map, x, y)) { return false; }
    return playerNear(world, x, y) || arrivals(map!).some(function(d) { return reach(d.x, d.y, x, y) < DOOR_DISTANCE; });
}

// Feste Monster beim Kartenbau nach hinten setzen: doppelt so weit vom Eingang (soweit der Raum reicht).
function push(server: ServerMap): number {
    const w = server.width, walls = new Set(server.collisions), doors = arrivals(server);
    let moved = 0;
    const far = function(x: number, y: number): number { return Math.min.apply(Math, doors.map(function(d) { return reach(d.x, d.y, x, y); })); };
    Object.keys(server.staticEntities || {}).map(Number).forEach(function(key) {
        const entities = server.staticEntities!,
            kind = entities[key]!, x = (key - 1) % w, y = Math.floor((key - 1) / w), from = far(x, y),
            goal = Math.min(DOOR_DISTANCE, from * 2 + 2);
        if(HOSTILE.indexOf(kind) < 0 || !applies(server, x, y) || from >= DOOR_DISTANCE) { return; }
        const queue = [y * w + x], seen = new Set(queue);
        let best: number | null = null, score = from;
        for(let n = 0; n < queue.length && n < 600 && score < goal; n += 1) {
            const at = queue[n]!;
            [at - 1, at + 1, at - w, at + w].forEach(function(i) {
                if(seen.has(i) || walls.has(i)) { return; }
                seen.add(i);
                queue.push(i);
                const d = far(i % w, Math.floor(i / w));
                // Erschienen wird ein Feld rechts davon (Kachelindex + 1): auch das darf keine Wand sein.
                if(d > score && !entities[i + 1] && !walls.has(i + 1)) { score = d; best = i; }
            });
        }
        if(best === null) { return; }
        delete entities[key];
        entities[best + 1] = kind;
        moved += 1;
    });
    return moved;
}

const api = {applies, blocked, playerNear, push, under};
module.exports = api;
export type Api = typeof api;
