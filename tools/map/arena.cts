'use strict';
// Kellerarena unter der Taverne: neue Zeilen ganz unten (nach der Streckung, damit nichts mehr verschoben wird),
// eine Treppe in der Ecke der Taverne (Spalte W-1, Zeile H-2) und eine zurueck. Gezeichnet wird alles im
// Browser (client/js/arenaart.ts); hier stehen nur Ort, Sperren und Tore.
import type {ClientMap, ServerMap} from './types';
import type {MapArena, MapDoor} from '../../shared/js/mapdata';

const VOID = 4, FLOOR = 1487, LEFT = 20, MARGIN = 6;
// Innenraum der Arena in Feldern und der Zaun darin (beides relativ zum Raum)
const W = 15, H = 12, RING = {x: 3, y: 2, w: 9, h: 7};
const BOOKIE = {x: 7, y: 9}, EXIT = {x: W - 1, y: H - 1};
// Zuschauer: Feld, Figur, Blickrichtung zum Ring. Ohne Figur: freier Stuhl.
const SEATS: MapArena['seats'] = [
    [3, 0, 'villager', 'down'], [5, 0, 'villagegirl', 'down'], [7, 0, '', 'down'], [8, 0, 'priest', 'down'], [11, 0, 'forestnpc', 'down'],
    [1, 2, 'beachnpc', 'right'], [1, 4, '', 'right'], [1, 6, 'desertnpc', 'right'], [1, 8, 'villager', 'right'],
    [13, 3, 'coder', 'left'], [13, 5, 'villagegirl', 'left'], [13, 7, '', 'left'],
    [2, 10, 'lavanpc', 'up'], [4, 10, '', 'up'], [10, 10, 'scientist', 'up'], [12, 10, '', 'up']
];

function apply(client: ClientMap, server: ServerMap): MapArena | null {
    const bar = (client.homes || []).find(home => home.bar);
    if(!bar) { return null; }
    const width = client.width, base = client.height, height = base + H + 2 * MARGIN, at = (x: number, y: number) => y * width + x;
    const room = {x: LEFT, y: base + MARGIN, w: W, h: H};
    const stairs = {x: bar.room.x + bar.room.w - 1, y: bar.room.y + bar.room.h - 2};
    const exit = {x: room.x + EXIT.x, y: room.y + EXIT.y};
    // Hinein nur von unten: links steht das Gelaender, oben liegt das Treppenloch.
    const rails = [{x: stairs.x - 1, y: stairs.y}, {x: stairs.x, y: stairs.y - 1}];
    // Was in der Ecke stand, weicht der Treppe.
    bar.items = bar.items.filter(([name, x, y]) => name === 'floor' || ![stairs, ...rails].some(spot => spot.x === x && spot.y === y));
    const other = (server.homes || []).find(home => home.bar);
    if(other) { other.items = bar.items; }

    const shut = new Set<number>();
    for(let i = width * base; i < width * height; i += 1) { client.data[i] = VOID; shut.add(i); }
    for(let y = 0; y < H; y += 1) {
        for(let x = 0; x < W; x += 1) {
            const inRing = x >= RING.x && x < RING.x + RING.w && y >= RING.y && y < RING.y + RING.h;
            const taken = inRing || (y === BOOKIE.y && (x === BOOKIE.x || x === BOOKIE.x - 1)) || SEATS.some(seat => seat[0] === x && seat[1] === y);
            // Bodenkachel darunter (der Browser uebermalt sie): begehbare Felder duerfen keine leere Kachel haben
            client.data[at(room.x + x, room.y + y)] = FLOOR;
            if(!taken) { shut.delete(at(room.x + x, room.y + y)); }
        }
    }
    const arena: MapArena = {
        top: base, room, ring: {x: room.x + RING.x, y: room.y + RING.y, w: RING.w, h: RING.h}, stairs, exit,
        bookie: {x: room.x + BOOKIE.x, y: room.y + BOOKIE.y},
        seats: SEATS.map(([x, y, who, facing]) => [room.x + x, room.y + y, who, facing])
    };
    // Ankunft jeweils neben der Treppe, nie auf ihr
    const doors: MapDoor[] = [
        {x: stairs.x, y: stairs.y, p: 0, to: 'l', tx: exit.x - 1, ty: exit.y},
        {x: exit.x, y: exit.y, p: 0, to: 'd', tx: stairs.x, ty: stairs.y + 1}
    ];
    for(const map of [client, server]) {
        map.height = height;
        const set = new Set(map.collisions);
        set.delete(at(stairs.x, stairs.y));
        shut.forEach(i => set.add(i));
        rails.forEach(spot => set.add(at(spot.x, spot.y)));
        map.collisions = [...set];
        if(map.blocking) { map.blocking = map.blocking.filter(i => i !== at(stairs.x, stairs.y)); }
        map.doors = map.doors.concat(doors);
        map.arena = arena;
    }
    client.musicAreas = (client.musicAreas || []).concat({x: 0, y: base, w: width, h: height - base, id: 'village'});
    return arena;
}

const api = {apply, W, H, RING, SEATS};
module.exports = api;
export type Api = typeof api;
