'use strict';
// Laeuft vor allen anderen Schritten auf den Ausgangskoordinaten: das Teleporter-Paar am Dorf wird zur
// glatten Felswand, die Regenbogenkatze und der Oktopus verschwinden.
import type {ClientMap, ServerMap} from './types';

// [x, y, alte Kachel, Wandkachel] - die Wandkacheln sind die der geraden Klippe daneben.
const WALL: [x: number, y: number, from: number, to: number][] = [
    [77, 235, 1442, 1055], [76, 236, 1463, 1074], [77, 236, 1721, 1075], [78, 236, 1464, 1077],
    [76, 237, 1483, 1094], [77, 237, 1741, 1095], [78, 237, 1484, 1097],
    [82, 232, 1441, 1055], [81, 233, 1461, 1074], [82, 233, 1501, 1075], [83, 233, 1462, 1076],
    [81, 234, 1481, 1094], [82, 234, 1521, 1095], [83, 234, 1482, 1096]
];
const PORTALS: [x: number, y: number][] = [[77, 237], [82, 234]];

function apply(client: ClientMap, server: ServerMap): void {
    const width = client.width, gone = (d: {x: number; y: number}) => PORTALS.some(([x, y]) => d.x === x && d.y === y);
    for(const [x, y, from, to] of WALL) {
        const i = y * width + x, tiles = ([] as number[]).concat(client.data[i]!);
        const swapped = tiles.map(id => id === from ? to : id);
        client.data[i] = swapped.length === 1 ? swapped[0]! : swapped;
    }
    client.doors = client.doors.filter(d => !gone(d));
    server.doors = server.doors.filter(d => !gone(d));
    const shut = PORTALS.map(([x, y]) => y * width + x);
    client.collisions = client.collisions.concat(shut.filter(i => !client.collisions.includes(i)));
    server.collisions = server.collisions.concat(shut.filter(i => !server.collisions.includes(i)));
    const entities = server.staticEntities || {};
    Object.keys(entities).map(Number).filter(key => entities[key] === 'nyan' || entities[key] === 'octocat').forEach(key => { delete entities[key]; });
}

const api = {apply, WALL, PORTALS};
module.exports = api;
export type Api = typeof api;
