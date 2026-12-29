// Treffer: kurzer Lichtrand auf der Figur und ein sanftes Nachleuchten. Das Spiel faerbt die ganze Figur in den
// ersten 75 ms schon rot (sprite.ts); solange bleibt die Flaeche hier unberuehrt, nur der Rand leuchtet.
import type {Effect, Figure, Frame, Target, Toolkit} from '../types.js';
import {FIGURE_HEAD, FigurePainter, MAX_FIGURES, onScreen} from './fight.js';
import type {Margin, Spot} from './fight.js';

const MARGIN: Margin = {side: 0, top: 0, bottom: 0},
    /** Hoechstens drei volle Blitze je Sekunde und Figur, schnellere Treffer nur schwach. */
    PAUSE = 0.34;

// vInfo: Staerke des Randes, Staerke der Flaeche, Boss, Spieler
const FRAGMENT = FIGURE_HEAD + `
float open(vec2 cell) { return entity(cell).a < 0.97 ? 1.0 : 0.0; }

void main() {
    vec2 cell = floor(vWorld), uv = (vWorld - uCamera.xy) / uCamera.zw;
    if(entity(cell).a < 0.97 || !owned(cell)) { discard; }
    // Licht von oben: Oberkante hell, Seiten mittel, Unterkante kaum.
    float rim = max(open(cell - vec2(0, 1)), max(0.75 * max(open(cell - vec2(1, 0)), open(cell + vec2(1, 0))), 0.3 * open(cell + vec2(0, 1))));
    if(vInfo.z > 0.5) { rim = max(rim, 0.55 * open(cell - vec2(0, 2))); }
    float edge = rim * vInfo.x;
    if(edge <= 0.004 && (uGlow || vInfo.y <= 0.004)) { discard; }
    if(lettering(cell)) { discard; }
    vec3 tone = vInfo.w > 0.5 ? vec3(1.0, 0.73, 0.62) : vec3(1.0, 0.93, 0.8);
    if(uGlow) {
        color = vec4(tone * edge * 0.18, 0.0);
        return;
    }
    vec4 old = texelFetch(uInput, ivec2(uv * vec2(textureSize(uInput, 0))), 0);
    color = vec4(old.rgb * (1.0 + 0.12 * vInfo.y) + tone * (0.5 * edge + 0.05 * vInfo.y), old.a);
}`;

function smooth(low: number, high: number, value: number): number {
    const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
}

/** Viele Treffer zugleich: jeder einzelne leuchtet schwaecher, die Summe waechst kaum. */
export function crowdGain(count: number): number {
    return count <= 2 ? 1 : Math.max(0.2, 2 / count);
}

export default function hitflash(): Effect {
    let painter: FigurePainter | null = null;
    const memory = new Map<number, {start: number; seen: number; hit: number; gain: number}>();

    function gainOf(figure: Figure, time: number): number {
        let known = memory.get(figure.id);
        if(!known || time - known.seen > 0.05 || time < known.seen || figure.hit > known.hit + 0.2) {
            const gain = known && time >= known.start && time - known.start < PAUSE ? 0.35 : 1;
            known = {start: time, seen: time, hit: figure.hit, gain};
            memory.set(figure.id, known);
        }
        known.seen = time;
        known.hit = figure.hit;
        return known.gain;
    }

    return {
        id: 'hitflash',
        label: 'Treffer-Blitz',
        stage: 'add',
        minQuality: 1,

        init(kit: Toolkit): void {
            painter = new FigurePainter(kit, FRAGMENT, MARGIN, ['uInput', 'uEntities']);
        },

        draw(frame: Frame, input: Target, output: Target, glow: Target): boolean {
            if(!painter) { return false; }
            // Zerfaellt die Figur schon, uebernimmt dissolve.
            const hits = frame.figures.filter(figure => figure.hit > 0.01 && figure.dissolve < 0.15 && onScreen(frame, figure, MARGIN));
            if(!hits.length) { return false; }
            if(memory.size > 128) {
                memory.forEach((known, id) => { if(Math.abs(frame.time - known.seen) > 1) { memory.delete(id); } });
            }
            const crowd = crowdGain(hits.length) * (frame.reducedMotion ? 0.5 : 1);
            const spots = hits.map((figure): Spot => {
                const hit = Math.min(1, figure.hit), gain = crowd * gainOf(figure, frame.time);
                return {figure, info: [hit * gain, hit * (1 - smooth(0.4, 0.6, hit)) * 2 * gain, figure.kind === 'boss' ? 1 : 0, figure.kind === 'player' ? 1 : 0]};
            }).sort((a, b) => b.info[0] - a.info[0]).slice(0, MAX_FIGURES);
            const chosen = new Set(spots.map(spot => spot.figure));
            painter.draw(frame, spots, frame.figures.filter(figure => !chosen.has(figure)), [input.texture, frame.entities], input, output, glow);
            return true;
        },

        dispose(): void {
            painter?.dispose();
            painter = null;
            memory.clear();
        }
    };
}
