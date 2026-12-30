'use strict';
// Kartenbau bei jedem Serverstart: aus tools/map/original werden client/maps und server/maps neu gebaut.
import type {ClientMap, ServerMap, GameMap, Tile} from './types';

type Change = {remove: number[]; add: number[]};
type Patches = {[index: string]: object};
/** Aufbau von tools/map/variants/*.json. */
type Variant = {
    data: {[index: string]: Tile};
    collisions: Change; blocking: Change; plateau: Change;
    doors: Patches; checkpoints: Patches; chestAreas: Patches; staticChests: Patches; roamingAreas: Patches;
    staticEntities: [from: number, to: number][];
};

const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'), crypto = require('crypto') as typeof import('crypto');
const REGIONS = ['dorf', 'wald', 'oedland', 'vulkan'], ALTERNATIVES = 5;
const root = path.join(__dirname, '../..'), original = path.join(__dirname, 'original');
const FILES = {client: 'client/maps/world_client.json', server: 'server/maps/world_server.json'};

function pick(region: string, day: number): number {
    const roll = (value: string, size: number) => crypto.createHash('sha256').update(region + value).digest().readUInt32BE(0) % size;
    const round = Math.floor(day / ALTERNATIVES), order = (seed: number) => {
        const list = Array.from({length: ALTERNATIVES}, (_, i) => i + 1);
        for(let i = list.length - 1; i > 0; i -= 1) {
            const j = roll(seed + ':' + i, i + 1);
            [list[i], list[j]] = [list[j]!, list[i]!];
        }
        return list;
    };
    const today = order(round);
    if(today[0] === order(round - 1)[ALTERNATIVES - 1]) { [today[0], today[1]] = [today[1]!, today[0]!]; }
    return today[day - round * ALTERNATIVES]!;
}

function patchList(list: number[], change: Change): number[] {
    const removed = new Set(change.remove);
    return list.filter(index => !removed.has(index)).concat(change.add);
}

function applyVariant<T extends GameMap>(map: T, variant: Variant): T {
    // Die Listen, die nur eine der beiden Karten hat, fehlen in der anderen.
    const {data} = map as Partial<ClientMap>, {staticEntities} = map as Partial<ServerMap>;
    if(data) {
        Object.keys(variant.data).forEach(index => { data[Number(index)] = variant.data[index]!; });
    }
    (['collisions', 'blocking', 'plateau'] as const).forEach(name => {
        const lists = map as Partial<Record<typeof name, number[]>>;
        if(lists[name]) { lists[name] = patchList(lists[name], variant[name]); }
    });
    (['doors', 'checkpoints', 'chestAreas', 'staticChests', 'roamingAreas'] as const).forEach(name => {
        const lists = map as Partial<Record<typeof name, object[]>>;
        if(lists[name]) {
            Object.keys(variant[name]).forEach(index => Object.assign(lists[name]![Number(index)]!, variant[name][index]));
        }
    });
    if(staticEntities) {
        const moved = variant.staticEntities.map(([from, to]): [number, string] => [to, staticEntities[from]!]);
        variant.staticEntities.forEach(([from]) => { delete staticEntities[from]; });
        moved.forEach(([to, kind]) => { staticEntities[to] = kind; });
    }
    return map;
}

function choose(day: number, override?: string): number[] {
    const fixed = override ? override.split(',').map(Number) : null;
    return REGIONS.map((region, i) => fixed ? (fixed.length === 1 ? fixed[0] : fixed[i]) || 0 : pick(region, day));
}

function transform<T extends GameMap>(map: T, numbers: number[]): T {
    REGIONS.forEach((region, i) => {
        if(numbers[i]) {
            applyVariant(map, JSON.parse(fs.readFileSync(path.join(__dirname, 'variants', region + '_' + numbers[i] + '.json'), 'utf8')) as Variant);
        }
    });
    return map;
}

function write(relative: string, content: string): void {
    const target = path.join(root, relative);
    fs.writeFileSync(target + '.tmp', content);
    fs.renameSync(target + '.tmp', target);
}

function run(): void {
    fs.mkdirSync(original, {recursive: true});
    Object.values(FILES).forEach(file => {
        const backup = path.join(original, path.basename(file));
        if(!fs.existsSync(backup)) { fs.copyFileSync(path.join(root, file), backup); }
    });
    const read = (file: string) => fs.readFileSync(path.join(original, path.basename(file)), 'utf8');
    // Neue Insel: alten Stand archivieren und je Welt eine andere Kartenmischung.
    const voyage = (require('../../server/js/voyage.cts') as import('../../server/js/voyage.cts').Api).archive();
    const numbers = choose((require('../../server/daily/gameday.cts') as import('../../server/daily/gameday.cts').Api)() + (voyage.world - 1) * 7, process.env.BQ_MAP);
    const server = JSON.stringify(transform(JSON.parse(read(FILES.server)) as ServerMap, numbers));
    const clientMap = transform(JSON.parse(read(FILES.client)) as ClientMap, numbers);
    const serverMap = JSON.parse(server) as ServerMap;
    build(clientMap, serverMap, JSON.parse(read(FILES.client)) as ClientMap, Number(process.env.BQ_CAVE_SEED), JSON.parse(read(FILES.server)) as ServerMap);
    clientMap.voyage = voyage.world;
    const client = JSON.stringify(clientMap);
    write(FILES.server, JSON.stringify(serverMap));
    write(FILES.client, client);
    console.log('Map of the day: ' + REGIONS.map((region, i) => region + ' ' + numbers[i]).join(', '));
}

// Alles, was bei jedem Start neu in die Karte kommt.
function build(clientMap: ClientMap, serverMap: ServerMap, originalClient: ClientMap, caveSeed?: number, originalServer?: ServerMap): void {
    // Mit festem Seed (Tests) ist alles davon Abhaengige wiederholbar.
    const seed = () => caveSeed || crypto.randomInt(1, 2 ** 31);
    (require('./tidyaway.cts') as import('./tidyaway.cts').Api).apply(clientMap, serverMap);
    (require('./paths.cts') as import('./paths.cts').Api).apply(clientMap, originalClient, seed());
    const lava = (require('./lava.cts') as import('./lava.cts').Api).apply(clientMap, serverMap, seed());
    console.log('Lavagebiet: ' + lava.objects + ' Bausteine, ' + lava.doors + ' Tore, ' + lava.bridges + ' Stege neu verteilt');
    const cave = (require('./cave.cts') as import('./cave.cts').Api).apply(clientMap, serverMap, seed());
    const witch = (require('./witch.cts') as import('./witch.cts').Api).apply(clientMap, serverMap, seed());
    console.log('Hexenhaus: ' + (witch ? witch.house.x + ',' + witch.house.y : 'kein Platz'));
    console.log('Hoehle: ' + cave.theme + ', ' + cave.rooms.length + ' Raeume, seed ' + cave.seed);
    // In der Kiste beim Heiler liegt immer ein Heiltrank.
    (serverMap.staticChests || []).filter(c => c.x >= 147 && c.x <= 159 && c.y >= 134 && c.y <= 144)
        .forEach(c => { c.i = [(require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes')).Entities.FLASK]; });
    console.log('Hoehlen: ' + (require('../../server/js/underground.cts') as import('../../server/js/underground.cts').Api).push(serverMap) + ' Monster weiter nach hinten gesetzt');
    const beach = (require('./beach.cts') as import('./beach.cts').Api).apply(clientMap, serverMap, seed());
    console.log('Strand: ' + (beach ? beach.moved + ' Felsen, ' + beach.palms + ' Palmen, Steg bei ' + beach.pier : 'unveraendert'));
    (require('./dock.cts') as import('./dock.cts').Api).apply(clientMap, serverMap);
    console.log('Wohnhaeuser: ' + (require('./homes.cts') as import('./homes.cts').Api).apply(clientMap, serverMap).length + ' Stuben');
    const decor = (require('./decor.cts') as import('./decor.cts').Api).apply(clientMap, seed());
    console.log('Stubenschmuck: ' + decor.clocks + ' Wanduhren, ' + decor.mirrors + ' Spiegel');
    (require('./clinic.cts') as import('./clinic.cts').Api).apply(clientMap);
    (require('./unstick.cts') as import('./unstick.cts').Api).woodpiles(clientMap, serverMap);
    const pen = (require('./pen.cts') as import('./pen.cts').Api).apply(clientMap, serverMap);
    console.log('Schafgehege: ' + (pen ? pen.x + ',' + pen.y : 'kein Platz'));
    // Gleiche Sperren fuer Server und Browser (die Serverkarte hat von sich aus keine "blocking"-Liste).
    serverMap.collisions = clientMap.collisions.slice();
    serverMap.blocking = (clientMap.blocking || []).slice();
    // Animierte Blumen werden immer obenauf gezeichnet: unter Pflaster oder Tueren wird daraus schlichtes Gras.
    clientMap.data = clientMap.data.map(v => (Array.isArray(v) && v.length > 1 && v[0] === 626 ? [16].concat(v.slice(1)) : v));
    console.log('Aus Waenden geholt: ' + (require('./unstick.cts') as import('./unstick.cts').Api).apply(clientMap, serverMap, originalClient, originalServer));
    console.log('Zaeune ersetzt: ' + (require('./fences.cts') as import('./fences.cts').Api).apply(clientMap, serverMap));
    // Ganz am Ende: jede Zone um neue Landschaft erweitern (BQ_STRETCH=0 schaltet das ab).
    const stretched = process.env.BQ_STRETCH === '0' ? null : (require('./stretch.cts') as import('./stretch.cts').Api).apply(clientMap, serverMap, crypto.randomInt(1, 2 ** 31));
    console.log('Streckung: ' + (stretched ? Object.entries(stretched.rows).map(([name, rows]) => name + ' +' + rows).join(', ') + (stretched.torn ? ', Wege unterbrochen: ' + stretched.torn : '') : 'keine'));
    console.log('Klippenfuss: ' + (require('./foot.cts') as import('./foot.cts').Api).apply(clientMap) + ' Keile mit Gras gefuellt');
    console.log('Lavaboden: ' + (require('./ash.cts') as import('./ash.cts').Api).apply(clientMap) + ' Randkacheln');
    // Auch die uebrigen Blumen duerfen unter nichts liegen, sonst stehen sie als Grasfleck auf Daechern.
    clientMap.data = clientMap.data.map(v => (Array.isArray(v) && v.length > 1 && [606, 626, 646].includes(v[0]!) ? [155].concat(v.slice(1)) : v));
    console.log('Wegraender: ' + (require('./paths.cts') as import('./paths.cts').Api).smooth(clientMap) + ' harte Kanten geglaettet');
    // Nach der Streckung (Zeilen stehen fest), vor der Arena: Hoehlen verdunkeln und sparsam beleuchten.
    const light = (require('./torches.cts') as import('./torches.cts').Api).apply(clientMap, serverMap, seed());
    console.log('Hoehlenlicht: ' + light.dark.length + ' dunkle Bereiche, ' + light.torches + ' Fackeln und ' + light.stands + ' Kerzenstaender neu, ' + light.lit + ' Bosshoehlen');
    // Nach der Streckung: die Kellerarena kommt in eigene Zeilen ganz unten.
    (require('./arena.cts') as import('./arena.cts').Api).apply(clientMap, serverMap);
}

const api = {REGIONS, ALTERNATIVES, pick, choose, transform, build, run};
module.exports = api;
export type Api = typeof api;
if(require.main === module) { run(); }
