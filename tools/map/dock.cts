'use strict';
// Steg am Suedstrand samt Laufplanke und Schiffsdeck: die Felder ueber dem Wasser werden begehbar.
// Spalte ohne zufaelligen Strand (tools/map/beach.js waehlt sie sonst).
import type {ClientMap, ServerMap} from './types';
import type {Dock} from '../../shared/js/mapdata';
const DEFAULT_X = 52, WIDTH = 3, LENGTH = 9;

function apply(client: ClientMap, server: ServerMap): Dock {
    const w = client.width, blocked = new Set(client.collisions);
    const X = client.beach ? client.beach.pier : DEFAULT_X;
    // erste Wasserreihe: von unten im Meer nach oben bis zum Strand; an einer schraegen Kueste zaehlt die noerdlichste
    const y = Math.min(...[0, 1, 2].map(i => {
        let row = 310;
        while(row > 280 && blocked.has((row - 1) * w + X + i)) { row -= 1; }
        return row;
    }));
    const cells = new Set<number>();
    for(let j = -1; j < LENGTH; j += 1) { for(let i = 0; i < WIDTH; i += 1) { cells.add((y + j) * w + X + i); } }
    // Laufplanke (2 Felder) und Deck, passend zu client/img/common/ship.png
    const deck = {x: X + WIDTH + 2, y: y + 4, w: 9, h: 3};
    for(let i = 0; i < 2; i += 1) { cells.add((deck.y + 1) * w + X + WIDTH + i); }
    for(let j = 0; j < deck.h; j += 1) { for(let i = 0; i < deck.w; i += 1) { cells.add((deck.y + j) * w + deck.x + i); } }
    for(const map of [client, server]) {
        for(const name of ['collisions', 'blocking'] as const) {
            if(map[name]) { map[name] = map[name]!.filter(i => !cells.has(i)); }
        }
    }
    // Meer auch unter der alten Kartenkante, sonst sieht man dort die Hoehlenwaende.
    const base = server.cave!.top;
    const sea = client.data[(y + 6) * w + X + 1]!;
    for(let row = y + 3; row < base + 4; row += 1) {
        for(let x = 0; x < 112; x += 1) { if(row >= base || !client.data[row * w + x]) { client.data[row * w + x] = sea; } }
    }
    client.dock = server.dock = {x: X, y: y - 1, length: LENGTH + 1, deck};
    return client.dock;
}

const api = {apply};
module.exports = api;
export type Api = typeof api;
