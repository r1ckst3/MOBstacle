// Was in manchen Gegenden dauernd vom Himmel faellt: Funken und Asche im Lavagebiet, Flocken im Schneegebiet,
// und dort statt Regen oder Gewitter ein Schneesturm. Ganze Weltpixel, an die Welt geheftet, auch ohne Grafikstufe.
// Die Gegend kommt aus den Musikgebieten der Karte: 'lavaland' und (fuer das kommende Schneegebiet) 'snow'.

export type Zone = 'lava' | 'snow' | null;
export interface ZoneMap {
    musicAreas?: readonly {x: number; y: number; w: number; h: number; id: string}[];
    outdoor?: number;
}
interface Camera {x: number; y: number}
type Paint = Pick<CanvasRenderingContext2D, 'fillStyle' | 'globalAlpha' | 'fillRect'>;

/** Ein- und Ausblenden beim Betreten und Verlassen. */
const FADE_MS = 1500;

export function zoneAt(map: ZoneMap | null | undefined, x: number, y: number): Zone {
    // Haeuser und Hoehlen liegen rechts bzw. unterhalb der Oberwelt: dort faellt nichts.
    if(x >= 112 || y >= (map?.outdoor || 314)) { return null; }
    if(window.MobstacleZone) { return window.MobstacleZone; }
    const area = map?.musicAreas?.find(a => (a.id === 'lavaland' || a.id === 'snow') && x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h);
    return area ? (area.id === 'snow' ? 'snow' : 'lava') : null;
}

export function fade(level: number, wanted: boolean, ms: number) {
    return Math.max(0, Math.min(1, level + (wanted ? ms : -ms) / FADE_MS));
}

function hash(n: number) {
    let t = (n + 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const wrap = (v: number, size: number) => ((v % size) + size) % size;

interface Fall {
    /** Ein Teilchen je so viele Weltpixel Bildflaeche. */
    area: number;
    /** Fallen und Treiben in Weltpixeln je Sekunde, seitliches Pendeln in Weltpixeln. */
    speed: readonly [number, number];
    drift: number;
    sway: number;
    colors: readonly string[];
    /** Anteil der 2x2 grossen Teilchen. */
    big: number;
    /** 0..1: wie stark die Helligkeit flackert. */
    flicker: number;
    seed: number;
}

export const ASH: Fall = {area: 1100, speed: [7, 16], drift: -3, sway: 5, colors: ['#b4aeac', '#8b8684', '#6a6665', '#d0cac6'], big: 0.22, flicker: 0, seed: 11000};
export const EMBERS: Fall = {area: 1200, speed: [11, 28], drift: -4, sway: 7, colors: ['#ffd25a', '#ff9a24', '#ff5a14', '#fff0a8'], big: 0.14, flicker: 0.7, seed: 23000};
export const FLAKES: Fall = {area: 750, speed: [9, 22], drift: -4, sway: 6, colors: ['#ffffff', '#eef6ff', '#cfe2f8'], big: 0.2, flicker: 0, seed: 37000};
export const BLIZZARD: Fall = {area: 170, speed: [55, 110], drift: -150, sway: 4, colors: ['#ffffff', '#e8f2ff', '#c4d8f0'], big: 0.25, flicker: 0, seed: 51000};

/** Zeichnet ein fallendes Feld mit Deckkraft `level`; `streak` zieht jedes Teilchen als Spur gegen den Wind. */
export function fall(context: Paint, kind: Fall, level: number, width: number, height: number, camera: Camera, now: number, streak = 0) {
    if(level <= 0) { return; }
    const count = Math.round(width * height / kind.area), t = now / 1000, w = width + 16, h = height + 16;
    for(let i = 0; i < count; i += 1) {
        const n = kind.seed + i * 7, pace = hash(n), speed = kind.speed[0] + pace * (kind.speed[1] - kind.speed[0]),
            x = Math.floor(wrap(hash(n + 1) * w + t * kind.drift * (0.6 + pace) + Math.sin(t * (0.6 + pace) + hash(n + 2) * 7) * kind.sway - camera.x, w)) - 8,
            y = Math.floor(wrap(hash(n + 3) * h + t * speed - camera.y, h)) - 8,
            size = hash(n + 4) < kind.big ? 2 : 1;
        context.fillStyle = kind.colors[Math.floor(hash(n + 5) * kind.colors.length)]!;
        context.globalAlpha = level * (1 - kind.flicker * (0.5 + 0.5 * Math.sin(t * (4 + pace * 9) + n)));
        context.fillRect(x, y, size, size);
        for(let s = 1; s <= streak; s += 1) {
            context.globalAlpha = level * (1 - s / (streak + 1)) * 0.7;
            context.fillRect(x + s * 2, y - s, size, 1);
        }
    }
    context.globalAlpha = 1;
}

export default {zoneAt: zoneAt, fade: fade, fall: fall, ASH: ASH, EMBERS: EMBERS, FLAKES: FLAKES, BLIZZARD: BLIZZARD};
