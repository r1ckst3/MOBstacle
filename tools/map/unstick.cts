'use strict';
// Letzter Kartenschritt: Monster, Figuren und Gegenstaende, die durch Tagesvarianten oder neu
// gesetzte Bausteine in einer Wand stehen, auf das naechste freie, erreichbare Feld setzen.
// Was schon auf der Originalkarte in einer Wand steht (Gespenster ueber der Lava, Wachen), bleibt.
import type {ClientMap, ServerMap} from './types';

function apply(client: ClientMap, server: ServerMap, originalClient: ClientMap, originalServer?: ServerMap): number {
    const w = client.width, shut = new Set(client.collisions.concat(client.blocking || []));
    const before = originalServer ? new Set(originalClient.collisions.concat(originalClient.blocking || [])) : new Set();
    const entities = server.staticEntities || {};
    const stuck = Object.keys(entities).map(Number).filter(key => shut.has(key - 1) &&
        !(before.has(key - 1) && originalServer!.staticEntities[key] === entities[key]));
    if(!stuck.length) { return 0; }
    // vom Dorfplatz aus zu Fuss und durch Tueren erreichbar
    const doors = new Map(client.doors.map(d => [d.y * w + d.x, d.ty * w + d.tx]));
    let start = 210 * w + 38;
    while(shut.has(start)) { start += 1; }
    const seen = new Set([start]), queue = [start];
    for(let n = 0; n < queue.length; n += 1) {
        const i = queue[n]!, next = [i - 1, i + 1, i - w, i + w];
        if(doors.has(i)) { next.push(doors.get(i)!); }
        for(const j of next) { if(j >= 0 && j < w * client.height && !shut.has(j) && !seen.has(j)) { seen.add(j); queue.push(j); } }
    }
    const free = (x: number, y: number) => x >= 0 && x < w && seen.has(y * w + x) && !doors.has(y * w + x) && !entities[y * w + x + 1];
    let moved = 0;
    for(const key of stuck) {
        const x = (key - 1) % w, y = Math.floor((key - 1) / w);
        let target: number | null = null;
        for(let r = 1; r <= 12 && target === null; r += 1) {
            for(let dy = -r; dy <= r && target === null; dy += 1) {
                for(let dx = -r; dx <= r; dx += 1) {
                    if(Math.max(Math.abs(dx), Math.abs(dy)) === r && free(x + dx, y + dy)) { target = (y + dy) * w + x + dx + 1; break; }
                }
            }
        }
        if(target === null) { continue; }
        entities[target] = entities[key]!;
        delete entities[key];
        moved += 1;
    }
    return moved;
}

// Holzstapel (Kachel 25 mit Spitze 5 darueber): im Original ist nur das untere Feld fest, Schafe und
// Figuren stehen dann scheinbar auf dem Stapel. Die Spitze wird mit gesperrt.
function woodpiles(client: ClientMap, server: ServerMap): number {
    const w = client.width, shut = new Set(client.collisions);
    const tips: number[] = [];
    client.data.forEach((value, i) => {
        if(!shut.has(i) && ([] as number[]).concat(value).includes(5) && ([] as number[]).concat(client.data[i + w] || 0).includes(25)) { tips.push(i); }
    });
    for(const map of [client, server]) { map.collisions = map.collisions.concat(tips); }
    return tips.length;
}

const api = {apply, woodpiles};
module.exports = api;
export type Api = typeof api;
