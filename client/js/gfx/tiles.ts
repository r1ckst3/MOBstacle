// Welche Kacheln Wasser, Lava, Pflanze, Feuer oder Fenster sind (Nummern wie in den Kartendaten, 20 Spalten im Blatt).
// Einmal je Karte ausgewertet; danach wird nur noch der sichtbare Ausschnitt kopiert.
import type {GameMap} from '../map.js';

export type IndexedMap = Pick<GameMap, 'width' | 'height' | 'data' | 'grid' | 'doors' | 'homes' | 'coast' | 'outdoor'>;
export interface Spot {x: number; y: number}
export interface MapIndex {
    width: number;
    height: number;
    /** Je Kachel vier Bytes: Wasser, Lava, Pflanze (oder 64 fuer Fels), undurchsichtig. */
    mask: Uint8Array;
    torches: Spot[];
    fires: Spot[];
    candles: Spot[];
    windows: Spot[];
    caves: Spot[];
    /** Mitten zusammenhaengender Lavaflecken, hoechstens eine je 5x5 Kacheln. */
    lava: Spot[];
    /** Sitze jeder Thronkachel-Reihe (Thronkammern der Endgegner). */
    thrones: Spot[];
}

/** Der Thron des Skelettkoenigs (Karten-Tile 886, tools/map/throne.cts): jede solche Kachel traegt Licht. */
const THRONE = 886;

// FLAT: gesperrt, aber ohne etwas Stehendes (Gelaender und Schatten neben einem Steg): spiegelt sich nicht
const FULL = 255, FLAT = 192, SHORE = 128, ROCK = 64;

function ids(...parts: (number | [from: number, until: number])[]): Set<number> {
    const set = new Set<number>();
    for(const part of parts) {
        if(typeof part === 'number') { set.add(part); continue; }
        for(let id = part[0]; id <= part[1]; id += 1) { set.add(id); }
    }
    return set;
}

const WATER = ids(406, 429, 430, 431, 467, 468, 469, 628, 630, [706, 709], [726, 729], [748, 749], [1001, 1004], [1021, 1024],
        [1041, 1044], [1061, 1064], 1800, [1801, 1819], 1820, [1921, 1935]),
    WATER_EDGE = ids([407, 411], [427, 428], [447, 451], [470, 471], [611, 613], 631, 633, 649, 669, [651, 653], [688, 690]),
    LAVA = ids(1181, [1401, 1417], [1421, 1435], [1257, 1260], 1280, [1291, 1294], [1311, 1314], [1331, 1334]),
    // Baum- und Palmenkronen, Grasbueschel, Blumen; Staemme bleiben stehen
    PLANT = ids([213, 216], [233, 236], [253, 256], 312, [606, 608], [626, 627], [646, 647], [1821, 1823], [1841, 1843], [1861, 1863]),
    BRIDGE_SIDE = ids(7, 10),
    TORCH = ids([1747, 1749]),
    FIRE = ids([241, 243]),
    CANDLES = 1956,
    // Fensterkachel der drei Haustypen -> Unterkante der Scheibe in der Kachel
    WINDOW = new Map<number, readonly [number, number]>([[86, [1.5, 6]], [166, [2, 9]], [169, [13, 9]], [287, [7.5, 16]], [345, [10, 17]],
        [349, [5, 17]], [1555, [15.5, 8]], [1614, [2, 9]], [1617, [13, 9]]]);

/** Klippenkachel (Bereiche wie `rock` in tools/map/scenery.cts): steht aufrecht, auch wenn sie im Wasser steht. */
function isRock(id: number): boolean {
    const col = (id - 1) % 20, row = Math.floor((id - 1) / 20);
    return (row >= 61 && row <= 69 && col <= 9) || (row >= 55 && row <= 60 && col >= 6) || (row >= 50 && row <= 53 && (col === 6 || col === 7)) ||
        (row >= 47 && row <= 49 && col >= 6 && col <= 9) || (row >= 46 && row <= 54 && col >= 10);
}


/**
 * Astkacheln der toten Baeume -> Hoehe ihrer Oberkante ueber dem festen Stamm in Weltpixeln. Steht (unter 128) im
 * Pflanzen-Kanal der Maske; fuer den Wind.
 */
export const DEAD = new Map<number, number>(([[48, [618, 619, 795]], [32, [637, 638, 639, 640, 814, 815, 816, 1678, 1679, 1680]],
    [16, [657, 658, 659, 660, 834, 835, 836, 1698, 1699, 1700]]] as const).flatMap(([height, tiles]) => tiles.map(id => [id, height] as const)));

/** Dunkler Boden mit gluehendem Rand, liegt als zweite Kachel ueber der Lava (wie in tools/map/ground.js). */
const isLavaShore = (id: number) => id > 1280 && id <= 1400 && (id - 1) % 20 >= 14;

export function buildIndex(map: IndexedMap): MapIndex {
    const {width, height} = map, mask = new Uint8Array(width * height * 4),
        index: MapIndex = {width, height, mask, torches: [], fires: [], candles: [], windows: [], caves: [], lava: [], thrones: []},
        pools = new Map<string, {x: number; y: number; n: number}>();

    for(let i = 0; i < width * height; i += 1) {
        const cell = map.data[i];
        if(!cell) { continue; }
        const x = i % width, y = (i - x) / width, layers = Array.isArray(cell) ? cell : [cell];
        let water = 0, lava = 0, plant = 0;
        for(const id of layers) {
            if(id === THRONE && !index.thrones.some(t => Math.abs((t.x - 8) / 16 - x) < 4 && Math.abs((t.y - 8) / 16 - y) < 4)) { index.thrones.push({x: x * 16 + 8, y: y * 16 + 8}); }
            // die oberste Kachel entscheidet: Ufer macht aus Lava eine Randkachel, Steg oder Klippe verdecken sie
            if(WATER.has(id)) { water = FULL; lava = 0; }
            else if(LAVA.has(id)) { lava = FULL; water = 0; }
            else if(WATER_EDGE.has(id)) { water = SHORE; lava = 0; }
            else if(lava) { lava = isLavaShore(id) ? SHORE : 0; }
            plant = Math.max(plant, PLANT.has(id) ? FULL : DEAD.get(id) ?? 0);
            if(TORCH.has(id)) { index.torches.push({x: x * 16 + 8, y: y * 16 + 6}); }
            if(FIRE.has(id)) { index.fires.push({x: x * 16 + 8, y: y * 16 + 9}); }
            if(id === CANDLES) { index.candles.push({x: x * 16 + 8, y: y * 16 + 6}); }
            const pane = WINDOW.get(id);
            if(pane) { index.windows.push({x: x * 16 + pane[0], y: y * 16 + pane[1]}); }
        }
        const o = i * 4;
        mask[o] = water;
        mask[o + 1] = lava;
        mask[o + 2] = plant || (layers.some(isRock) ? ROCK : 0);
        mask[o + 3] = map.grid?.[y]?.[x] === 1 && !water && !lava ? (layers.some(id => BRIDGE_SIDE.has(id)) ? FLAT : FULL) : 0;
        if(lava === FULL) {
            const key = Math.floor(x / 5) + ',' + Math.floor(y / 5), pool = pools.get(key);
            if(pool) { pool.x += x; pool.y += y; pool.n += 1; } else { pools.set(key, {x, y, n: 1}); }
        }
    }
    for(const pool of pools.values()) {
        // auch schmale Stroeme leuchten
        if(pool.n >= 2) { index.lava.push({x: pool.x / pool.n * 16 + 8, y: pool.y / pool.n * 16 + 8}); }
    }
    shapeCoast(map, mask);
    findCaves(map, index);
    return index;
}

// Der Renderer verschiebt das Suedufer je Pixelspalte (drawCoast): die Maske folgt der gezeichneten Linie.
function shapeCoast(map: IndexedMap, mask: Uint8Array): void {
    const coast = map.coast;
    if(!coast) { return; }
    for(let x = Math.max(0, coast.left); x <= Math.min(map.width - 1, coast.right); x += 1) {
        const shore = (coast.row - 1) * 16 + (coast.off[x * 16 + 8] || 0) + 14, from = Math.max(0, Math.floor(shore / 16) - 2);
        for(let y = from; y < Math.min(map.height, coast.row + 4); y += 1) {
            const deep = Math.max(0, Math.min(16, (y + 1) * 16 - shore)), o = (y * map.width + x) * 4;
            mask[o] = deep >= 14 ? FULL : deep >= 4 ? SHORE : 0;
            if(deep >= 4) { mask[o + 3] = 0; }
        }
    }
}

// Tore der Oberwelt, die in den Berg fuehren. Haustueren haben Fenster in der Naehe.
function findCaves(map: IndexedMap, index: MapIndex): void {
    for(const key of Object.keys(map.doors)) {
        const i = Number(key) - 1, x = i % map.width, y = Math.floor(i / map.width), to = map.doors[key]!;
        if(!isOutside(map, x, y) || isOutside(map, to.x, to.y)) { continue; }
        const px = x * 16 + 8, py = y * 16 + 8,
            house = index.windows.some(w => Math.abs(w.x - px) < 80 && Math.abs(w.y - py) < 100) ||
                map.homes.some(home => Math.abs(home.arch.x - px) < 24 && Math.abs(home.arch.y - py) < 40);
        if(!house) { index.caves.push({x: px, y: py}); }
    }
}

/** Deckkraft des duennen Schleiers im Boss-Saal: zwischen taghell (0) und Hoehle (0.72). */
export const HALL_VEIL = 0.2;

/** Boss-Saal (tools/map/torches.cts): gleichmaessig beleuchtet, ohne Schatten. */
export function isLit(map: {lit?: readonly {x: number; y: number; w: number; h: number}[] | null}, x: number, y: number): boolean {
    return (map.lit || []).some(area => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h);
}

/** Liegt das Feld in einer dunklen Hoehle (tools/map/torches.cts)? */
export function isDark(map: {dark?: readonly {x: number; y: number; w: number; h: number}[] | null}, x: number, y: number): boolean {
    return (map.dark || []).some(area => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h);
}

/** Lichtschein an einem Ein- oder Ausgang einer Hoehle, in Weltpixeln. `day`: fuehrt ins Freie; `up`: er faellt nach oben ein. */
export interface Exit {x: number; y: number; day: boolean; up: boolean}

export function caveExits(map: Pick<GameMap, 'width' | 'grid' | 'doors' | 'outdoor' | 'dark'>): Exit[] {
    return Object.keys(map.doors).flatMap(key => {
        const i = Number(key) - 1, x = i % map.width, y = Math.floor(i / map.width), to = map.doors[key]!;
        if(!isDark(map, x, y)) { return []; }
        return [{x: x * 16 + 8, y: y * 16 + 8, day: isOutside(map, to.x, to.y), up: map.grid?.[y - 1]?.[x] !== 1}];
    });
}

/** Haeuser und Hoehlen liegen rechts bzw. unterhalb der Oberwelt (wie in weather.ts). */
export function isOutside(map: {outdoor?: number}, x: number, y: number): boolean {
    return x < 112 && y < (map.outdoor || 314);
}
