'use strict';
// Wanduhren und Wandspiegel in einigen Wohnstuben, bei jedem Kartenbau neu verteilt. Beides haengt an der
// Rueckwand (Zeile ueber dem Boden) und sperrt nichts; die Eintraege stehen wie die Fenster in home.items.
import type {ClientMap} from './types';
import type {MapHome} from '../../shared/js/mapdata';

// Welche Spalten der Rueckwand sind fuer was frei? (Spalten in Kartenkacheln)
function columns(home: MapHome): {clock: number[]; mirror: number[]} {
    const {x, y, w} = home.room, wall = y - 1;
    const on = (name: string, col: number) => home.items.some(item => item[0] === name && item[1] === col && (item[2] === wall || item[2] === y));
    // Unter dem Spiegel muss man stehen koennen: kein Moebel auf dem Feld davor.
    const blocked = (col: number) => home.items.some(([name, i, j]) => i === col && !name.startsWith('rug') &&
        (j === y || (name.startsWith('bed_') && j + 1 === y)));
    const taken = (col: number) => on('window', col) || on('shelf', col) || on('mirror', col);
    const all = Array.from({length: w}, (_, i) => x + i).filter(col => !taken(col));
    return {
        // Der Spiegelrahmen ragt fuenf Pixel in die Nachbarfelder: dort haengt nichts anderes.
        clock: all.filter(col => !on('mirror', col - 1) && !on('mirror', col + 1)),
        mirror: all.filter(col => !blocked(col) && !taken(col - 1) && !taken(col + 1) && !on('wallclock', col - 1) && !on('wallclock', col + 1))
    };
}

// Kleiner fester Zufall (mulberry32), damit Tests wiederholbar sind.
function random(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function apply(client: ClientMap, seed: number): {mirrors: number; clocks: number} {
    // nicht in der Bar: dort haengen Flaschen, Klavier und Steckbrief an der Wand
    const homes = (client.homes || []).filter(home => !home.bar), roll = random(seed);
    const shuffled = <T,>(list: T[]) => {
        const out = list.slice();
        for(let i = out.length - 1; i > 0; i -= 1) {
            const j = Math.floor(roll() * (i + 1));
            [out[i], out[j]] = [out[j]!, out[i]!];
        }
        return out;
    };
    // Etwa die Haelfte der Stuben, nie alle.
    const share = () => Math.max(1, Math.min(homes.length - 1, Math.round(homes.length * (0.35 + roll() * 0.3))));
    const hang = (name: string, kind: 'clock' | 'mirror') => {
        let left = share(), placed = 0;
        for(const home of shuffled(homes)) {
            const free = columns(home)[kind];
            if(!left || !free.length) { continue; }
            home.items.push([name, free[Math.floor(roll() * free.length)]!, home.room.y - 1]);
            left -= 1;
            placed += 1;
        }
        return placed;
    };
    // Spiegel zuerst: sie haben weniger moegliche Plaetze.
    const mirrors = hang('mirror', 'mirror');
    return {mirrors, clocks: hang('wallclock', 'clock')};
}

const api = {apply, columns};
module.exports = api;
export type Api = typeof api;
