'use strict';
// Heilerstube (Teil der Originalkarte): Fernseher samt Konsole und der Tisch mit dem Bildschirmgeraet kommen raus,
// dafuer Krankenbetten und Regale aus den eigenen Moebeln. Im Spiel gibt es keine Bildschirme.
import type {ClientMap} from './types';
import type {MapHome} from '../../shared/js/mapdata';

type Item = MapHome['items'][number];

// Kacheln des Kachelblatts mit Bildschirm: Tisch mit Geraet und Fernsehschrank (je 3 x 3)
const SCREENS = [1666, 1667, 1668, 1686, 1687, 1688, 1706, 1707, 1708, 1669, 1670, 1671, 1689, 1690, 1691, 1709, 1710, 1711];
const ROOM = {x: 150, y: 135, w: 9, h: 8};
// Frei bleiben der Eingang (Spalte 154), der Aufwachplatz (152,139), Heiler, Besucher und die Kiste (157,141).
const ITEMS: Item[] = [
    ['bed_red', 150, 135], ['bed_blue', 152, 135], ['bed_green', 156, 135], ['bed_red', 158, 135],
    ['bed_blue', 150, 139], ['bed_green', 158, 138],
    ['shelf', 153, 135], ['shelf', 154, 135], ['table_candle', 157, 135], ['plant', 150, 142]
];

function apply(client: ClientMap): NonNullable<ClientMap['clinic']> {
    const w = client.width, {footprint} = require('./homes.cts') as import('./homes.cts').Api;
    client.data = client.data.map(cell => {
        if(!Array.isArray(cell)) { return SCREENS.includes(cell) ? 0 : cell; }
        const rest = cell.filter(id => !SCREENS.includes(id));
        return rest.length === cell.length ? cell : rest.length === 1 ? rest[0]! : rest;
    });
    const set = new Set(client.collisions);
    for(let y = ROOM.y; y < ROOM.y + ROOM.h; y += 1) {
        for(let x = ROOM.x; x < ROOM.x + ROOM.w; x += 1) { set.delete(y * w + x); }
    }
    ITEMS.forEach(([name, x, y]) => footprint(name, x, y).forEach(([i, j]) => { set.add(j * w + i); }));
    client.collisions = [...set];
    client.clinic = {room: ROOM, items: ITEMS.map(item => item.slice() as Item), beds: []};
    return client.clinic;
}

const api = {apply, SCREENS};
module.exports = api;
export type Api = typeof api;
