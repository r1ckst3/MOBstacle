'use strict';
// Boden des Lavagebiets: helle Aschefelder auf dunkler Erde mit den Randkacheln des Originals neu kacheln.
// Laeuft als letzter Schritt, damit auch versetzte Felsen und verlaengerte Zonen saubere Uebergaenge haben.
// Aendert nur die Bodenschicht; Hindernisse, Lava, Stege und Sperren bleiben unberuehrt.
import type {ClientMap, Tile} from './types';

type Side = 'N' | 'S' | 'W' | 'E';
type Corner = 'NW' | 'NE' | 'SW' | 'SE';

// Lavagebiet samt Verlaengerung; Innenraeume rechts davon und der Rest der Welt bleiben unveraendert
const AREA = {right: 113, bottom: 90};
const DARK = [419, 420, 439, 440], PEBBLES = [1827, 1828, 1847, 1848];
const LIGHT = [1713, 1714, 1715, 1716, 1733, 1734, 1735, 1736];
const dark = new Set(DARK.concat(PEBBLES)), light = new Set(LIGHT);
// 6x6-Block der hellen Asche im Kachelblatt ohne die vollen Mittelkacheln
const isRim = (id: number) => {
    const col = (id - 1) % 20, row = Math.floor((id - 1) / 20);
    return col >= 11 && col <= 16 && row >= 82 && row <= 87 && !light.has(id);
};
const isGround = (id: number) => dark.has(id) || light.has(id) || isRim(id);

// Schluessel = Seiten, an denen dunkler Boden liegt; bei geraden Raendern [erste, mittlere ..., letzte] Kachel.
const RIM: Record<Side, [number, number, number, number]> = {N: [1653, 1654, 1655, 1656], S: [1753, 1754, 1755, 1756], W: [1672, 1692, 1712, 1732], E: [1677, 1697, 1717, 1737]};
const CORNER: Record<Corner, [number, number]> = {NW: [1652, 1673], NE: [1657, 1676], SW: [1752, 1693], SE: [1757, 1696]};
// Ecke, an die gleich die naechste Stufe anschliesst (schraeger Rand)
const STEP: Record<Corner, number> = {NW: 1674, NE: 1675, SW: 1694, SE: 1695};
const SIDES: [side: Side, dx: number, dy: number][] = [['N', 0, -1], ['S', 0, 1], ['W', -1, 0], ['E', 1, 0]];
const SMALL = 12;

const layers = (v: Tile) => ([] as number[]).concat(v);

function apply(client: ClientMap): number {
    const w = client.width, h = client.height, kind = new Map<number, boolean>();
    client.data.forEach((value, i) => {
        const ids = layers(value);
        if(i % w <= AREA.right && i < (AREA.bottom + 1) * w && isGround(ids[0]!)) { kind.set(i, ids.some(id => light.has(id) || isRim(id))); }
    });
    // true = hell, false = dunkel, undefined = etwas anderes (Klippe, Lava): dort braucht es keinen Rand
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? undefined : kind.get(y * w + x));
    const each = (action: (i: number, x: number, y: number) => void) => { for(const i of [...kind.keys()]) { action(i, i % w, Math.floor(i / w)); } };

    // Zu kleine Flecken und Loecher schliessen.
    const melt = (type: boolean) => {
        const seen = new Set<number>();
        each((start) => {
            if(seen.has(start) || kind.get(start) !== type) { return; }
            const cells = [start];
            let open = false;
            seen.add(start);
            for(let n = 0; n < cells.length; n += 1) {
                const x = cells[n]! % w, y = Math.floor(cells[n]! / w);
                for(const [, dx, dy] of SIDES) {
                    const j = (y + dy) * w + x + dx, other = at(x + dx, y + dy);
                    if(other === undefined) { open = true; }
                    if(other === type && !seen.has(j)) { seen.add(j); cells.push(j); }
                }
            }
            if(cells.length < (open ? SMALL / 2 : SMALL)) { cells.forEach(i => kind.set(i, !type)); }
        });
    };
    // Jedes Feld gehoert zu einem 2x2-Block seiner Farbe, sonst gibt es keine passende Randkachel (Balken, Zacken).
    const thick = (x: number, y: number, type: boolean) => ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as [number, number][]).some(([dx, dy]) =>
        ([[0, 0], [1, 0], [0, 1], [1, 1]] as [number, number][]).every(([a, b]) => at(x + dx + a, y + dy + b) !== !type));
    const thin = (type: boolean) => {
        let changed = 0;
        each((i, x, y) => {
            if(kind.get(i) === type && !thick(x, y, type)) { kind.set(i, !type); changed += 1; }
        });
        return changed;
    };
    // Rechtwinklige Ecken mit langen Schenkeln abschraegen, je laenger die Schenkel, desto groesser.
    const bevel = (type: boolean) => {
        const cut: number[] = [];
        each((i, x, y) => {
            if(kind.get(i) !== type) { return; }
            for(const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as [number, number][]) {
                const leg = (ax: number, ay: number, ox: number, oy: number) => {
                    let n = 0;
                    while(n < 7 && at(x + ax * n, y + ay * n) === type && at(x + ax * n + ox, y + ay * n + oy) === !type) { n += 1; }
                    return n;
                };
                const size = Math.floor(Math.min(leg(dx, 0, 0, -dy), leg(0, dy, -dx, 0)) / 2);
                for(let a = 0; a < size; a += 1) {
                    for(let b = 0; a + b < size; b += 1) { if(at(x + dx * a, y + dy * b) === type) { cut.push((y + dy * b) * w + x + dx * a); } }
                }
            }
        });
        cut.forEach(i => kind.set(i, !type));
    };
    bevel(true);
    bevel(false);
    for(let pass = 0; pass < 6; pass += 1) {
        melt(false);
        melt(true);
        // dunkle Engstellen zuerst, hell zuletzt: helle Felder muessen am Ende immer kachelbar sein
        if(!(thin(false) + thin(true))) { break; }
    }
    while(thin(true)) { /* bis nichts Duennes mehr uebrig ist */ }

    const edges = (x: number, y: number) => SIDES.filter(([, dx, dy]) => at(x + dx, y + dy) === false).map(s => s[0]).join('');
    const straight = (x: number, y: number, key: Side) => {
        const [dx, dy] = (key === 'N' || key === 'S' ? [1, 0] : [0, 1]) as [number, number], same = (n: number) => at(x + dx * n, y + dy * n) === true && edges(x + dx * n, y + dy * n) === key;
        if(!same(-1)) { return RIM[key][0]; }
        if(!same(1)) { return RIM[key][3]; }
        return RIM[key][(x * dx + y * dy) % 4]!;
    };
    const corner = (x: number, y: number, key: Corner) => {
        const dx = key[1] === 'W' ? 1 : -1, dy = key[0] === 'N' ? 1 : -1;
        const step = at(x + dx, y - dy) !== false || at(x - dx, y + dy) !== false;
        return step ? STEP[key] : CORNER[key][(x + y) % 2]!;
    };
    let rims = 0;
    each((i, x, y) => {
        const old = layers(client.data[i]!), rest = old.slice(1).filter(id => !isGround(id)), key = kind.get(i) ? edges(x, y) : '';
        const soil = old.find(id => dark.has(id)) || DARK[(y % 2) * 2 + x % 2]!;
        let ground = [soil];
        if(kind.get(i)) {
            const tile = RIM[key as Side] ? straight(x, y, key as Side) : CORNER[key as Corner] ? corner(x, y, key as Corner) : 0;
            ground = tile ? [soil, tile] : [old.find(id => light.has(id)) || LIGHT[(y % 2) * 4 + x % 4]!];
            rims += tile ? 1 : 0;
        }
        const value = ground.concat(rest);
        client.data[i] = value.length === 1 ? value[0]! : value;
    });
    return rims;
}

const api = {apply, isGround, isRim, dark, light};
module.exports = api;
export type Api = typeof api;
