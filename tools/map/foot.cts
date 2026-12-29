'use strict';
// Klippenfuss: unter schraegen Klippen schaut der Boden hervor. Grenzt dort Wiese an, liegt darunter auch Wiese und
// kein heller Sand (sonst bleiben treppenfoermige Keile zwischen Gras und Fels). Laeuft nach der Erweiterung.
import type {ClientMap, Tile} from './types';

const Ground = require('./ground.cts') as import('./ground.cts').Api;
const OPEN = require('./openings.json') as {[id: string]: number[]};   // deckende Randpunkte, siehe make-openings.cts

const SPLIT = 114;                  // ab dieser Spalte liegen Innenraeume
const GRASS = 0, SAND = 1, SMOOTH = 2, BEACH = 3, OLIVE = 5;
const MEADOWS = [GRASS, OLIVE], BARE = [SAND, SMOOTH, BEACH];
const LEAST = 3;                    // so viele Randpunkte Wiese nebenan reichen

const layers = (v: Tile) => ([] as number[]).concat(v);
const isGround = (id: number) => Ground.TYPE.has(id) || Ground.isFringe(id);
/** Klippenkachel: in der Tabelle, aber kein Bodenrand. */
const isRock = (id: number) => id in OPEN && !Ground.isFringe(id);
// Seiten: N, S, W, O; gegenueber liegt jeweils die andere
const OTHER = [1, 0, 3, 2];

// Was am Randpunkt k der Seite zu sehen ist: Bodenart, oder null fuer Fels und alles andere.
function seen(stack: number[], side: number, k: number): number | null {
    for(let n = stack.length - 1; n >= 0; n -= 1) {
        const id = stack[n]!, mask = OPEN[id];
        if(mask && !(mask[side]! & (1 << k))) { continue; }
        if(Ground.TYPE.has(id)) { return Ground.TYPE.get(id)!; }
        // Randkachel: ihre Bodenart; Fels oder anderer Aufsatz verdeckt
        return Ground.isFringe(id) ? Ground.typeOf([155, id]) : null;
    }
    return null;
}

/** Klippenfelder, deren sichtbarer Boden an Wiese grenzt, aber selbst keine ist: Feld -> Wiesenart. */
function wedges(map: ClientMap): Map<number, number> {
    const w = map.width, found = new Map<number, number>();
    const beside = [-w, w, -1, 1];
    for(let i = w; i < map.data.length - w; i += 1) {
        const stack = layers(map.data[i] || 0);
        if(i % w < 1 || i % w >= SPLIT - 1 || !stack.some(isRock)) { continue; }
        const ground = stack.filter(isGround);
        const base = ground.length ? Ground.typeOf(ground) : null;
        if(ground.length && (base === null || !BARE.includes(base))) { continue; }
        const near = new Map<number, number>();
        let bare = 0;
        beside.forEach((d, side) => {
            const other = layers(map.data[i + d] || 0);
            // nur echte Bodenfelder zaehlen, sonst wandert die Wiese die ganze Wand entlang
            if(other.some(isRock)) { return; }
            for(let k = 0; k < 16; k += 1) {
                // nur dort, wo dieses Feld den Boden zeigt
                if(stack.some(id => isRock(id) && OPEN[id]![side]! & (1 << k))) { continue; }
                const type = seen(other, OTHER[side]!, k);
                if(type === null) { continue; }
                // jeder andere Boden (auch ein Weg) zaehlt dagegen, sonst stuende dort ein einzelnes Grasfeld
                if(MEADOWS.includes(type)) { near.set(type, (near.get(type) || 0) + 1); } else { bare += 1; }
            }
        });
        const [meadow, count] = [...near].sort((a, b) => b[1] - a[1])[0] || [GRASS, 0];
        // liegt ringsum ueberwiegend anderer Boden, bleibt es, wie es ist
        if(count >= LEAST && count > bare) { found.set(i, meadow); }
    }
    return found;
}

// Passende Kachel des 2x2-Musters, vom Nachbarn abgelesen: die Zeilennummer verschiebt sich mit der Erweiterung.
function tile(map: ClientMap, i: number, type: number): number {
    const w = map.width, family = Ground.FAMILIES[type]!;
    for(const [d, flip] of [[-1, 1], [1, 1], [w, 2], [-w, 2]] as const) {
        const k = family.indexOf(layers(map.data[i + d] || 0)[0]!);
        if(k >= 0) { return family[k ^ flip]!; }
    }
    return family[i % w % 2]!;
}

function apply(map: ClientMap): number {
    const found = wedges(map);
    // erst alle Kacheln bestimmen: nur unveraenderte Nachbarn zaehlen
    const tiles = [...found].map(([i, type]) => [i, tile(map, i, type)] as const);
    for(const [i, id] of tiles) { map.data[i] = [id].concat(layers(map.data[i]!).filter(other => !isGround(other))); }
    return found.size;
}

const api = {apply, wedges};
module.exports = api;
export type Api = typeof api;
