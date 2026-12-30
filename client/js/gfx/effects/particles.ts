// Partikel auf der Grafikkarte: die CPU schreibt nur die Geburt (Ort, Tempo, Zeit) in einen Ringpuffer,
// Flugbahn, Farbe und Ende rechnet der Vertexshader. So bleibt jede Spur stehen, wo sie entstand, auch wenn
// die Quelle weiterfliegt oder verschwindet. Gezeichnet wird in ganzen Weltpixeln, alles in einem Aufruf.
import type {Effect, Emitter, Frame, Quality, Target, Toolkit} from '../types.js';
import {HEAD, Program, WORLD, done, into} from './nature-common.js';

type Kind = Emitter['kind'];

/** Hoechstzahl gleichzeitig lebender Partikel je Stufe. */
export const LIMITS: Readonly<Record<Quality, number>> = {0: 0, 1: 300, 2: 1500, 3: 5000};
const DENSITY: Readonly<Record<Quality, number>> = {0: 0, 1: 0.35, 2: 1, 3: 2.2};
const FLOATS = 8;

interface Recipe {
    /** Je Sekunde bei Staerke 1; `burst` einmalig beim ersten Erscheinen der Quelle. */
    rate: number;
    burst: number;
    life: readonly [number, number];
    /** Streuung des Ortes, Anfangstempo (x, y) und Streuung des Tempos. */
    spread: readonly [number, number];
    velocity: readonly [number, number];
    scatter: number;
    /** Anteil des Tempos der Quelle, den der Partikel mitnimmt. */
    inherit: number;
    // ab hier fuer den Shader
    gravity: number;
    drag: number;
    wind: number;
    wobble: number;
    size: readonly [number, number];
    /** 1 deckend, 0 rein additiv. */
    cover: number;
    ramp: readonly [string, string, string, string];
    /** Leuchtkraft (ueber 1 = HDR) und Anteil im Bloom. */
    shine: number;
}

// Reihenfolge = Nummer im Shader
const KINDS: readonly Kind[] = ['fire', 'fireball', 'ice', 'lightning', 'comet', 'heal', 'lava', 'splash', 'explosion', 'fireflies'];
const RECIPES: Readonly<Record<Kind, Recipe>> = {
    fire: {rate: 34, burst: 0, life: [0.45, 0.95], spread: [4, 2], velocity: [0, -26], scatter: 7, inherit: 0,
        gravity: -14, drag: 0.8, wind: 0.25, wobble: 1.4, size: [2.6, 1], cover: 0.92, ramp: ['ffe27a', 'ffa82a', 'f2581a', '8a2210'], shine: 1.1},
    fireball: {rate: 110, burst: 6, life: [0.25, 0.6], spread: [3, 3], velocity: [0, -6], scatter: 16, inherit: 0.18,
        gravity: -22, drag: 2.5, wind: 0.1, wobble: 0.8, size: [3.4, 1], cover: 0.92, ramp: ['ffeaa0', 'ffb838', 'ff6a1c', '9c2a12'], shine: 1.1},
    ice: {rate: 90, burst: 6, life: [0.35, 0.8], spread: [4, 4], velocity: [0, 2], scatter: 15, inherit: 0.12,
        gravity: 26, drag: 2, wind: 0.05, wobble: 0.4, size: [2.6, 1], cover: 0.92, ramp: ['ffffff', 'c4f0ff', '78c4ff', '3a6cd0'], shine: 1.05},
    lightning: {rate: 100, burst: 14, life: [0.12, 0.32], spread: [4, 4], velocity: [0, 0], scatter: 62, inherit: 0.1,
        gravity: 20, drag: 4, wind: 0, wobble: 2.4, size: [2, 1], cover: 0, ramp: ['ffffff', 'e4f0ff', '9cc0ff', '6a78f0'], shine: 1.1},
    comet: {rate: 260, burst: 0, life: [0.5, 1.25], spread: [6, 6], velocity: [0, -4], scatter: 18, inherit: 0.12,
        gravity: -8, drag: 1.6, wind: 0.1, wobble: 1, size: [4.4, 1], cover: 0.92, ramp: ['ffe69a', 'ffb43c', 'ea4e1c', '5e2630'], shine: 1.1},
    heal: {rate: 46, burst: 10, life: [0.7, 1.3], spread: [9, 5], velocity: [0, -20], scatter: 4, inherit: 1,
        gravity: -4, drag: 0.4, wind: 0, wobble: 2.6, size: [2, 1], cover: 0.92, ramp: ['e0ffb8', 'b4ff9a', '5ce87c', '2a9a66'], shine: 1},
    lava: {rate: 18, burst: 0, life: [0.9, 2.6], spread: [9, 6], velocity: [0, -28], scatter: 16, inherit: 0,
        gravity: -4, drag: 0.5, wind: 0.5, wobble: 2.6, size: [2, 1], cover: 0.1, ramp: ['fff0a0', 'ffa428', 'f4501a', '7c2014'], shine: 1.1},
    splash: {rate: 0, burst: 22, life: [0.3, 0.62], spread: [4, 1], velocity: [0, -58], scatter: 26, inherit: 0.25,
        gravity: 220, drag: 0.5, wind: 0.05, wobble: 0, size: [2, 1], cover: 0.9, ramp: ['f4fcff', 'cdeeff', '9cd4f4', '78b8e4'], shine: 0.9},
    explosion: {rate: 0, burst: 150, life: [0.3, 1.05], spread: [3, 3], velocity: [0, -16], scatter: 150, inherit: 0,
        gravity: 34, drag: 3.2, wind: 0.1, wobble: 0.6, size: [4.6, 1], cover: 0.92, ramp: ['fffbe0', 'ffc848', 'f05a1c', '4c2a30'], shine: 1.1},
    fireflies: {rate: 1.6, burst: 0, life: [3, 6], spread: [22, 14], velocity: [0, -2], scatter: 4, inherit: 0,
        gravity: 0, drag: 0.2, wind: 0.04, wobble: 6, size: [1, 1], cover: 0, ramp: ['d8ff8a', 'f6ffc0', 'd8ff8a', '9cd850'], shine: 1}
};

const channel = (hex: string, n: number) => parseInt(hex.slice(n * 2, n * 2 + 2), 16) / 255;
const list = (type: string, values: string[]) => `${type}[${values.length}](${values.join(', ')})`;
const f = (n: number) => n.toFixed(3);
const each = <T>(pick: (r: Recipe) => T) => KINDS.map(k => pick(RECIPES[k]));

const TABLES = `
const vec4 MOTION[${KINDS.length}] = ${list('vec4', each(r => `vec4(${f(r.gravity)}, ${f(r.drag)}, ${f(r.wind)}, ${f(r.wobble)})`))};
const vec4 LOOK[${KINDS.length}] = ${list('vec4', each(r => `vec4(${f(r.size[0])}, ${f(r.size[1])}, ${f(r.cover)}, ${f(r.shine)})`))};
const vec3 RAMP[${KINDS.length * 4}] = ${list('vec3', each(r => r.ramp.map(c => `vec3(${[0, 1, 2].map(n => f(channel(c, n))).join(', ')})`)).flat())};
`;

const PLACE = `
// Viereck aus gl_VertexID, linke obere Ecke und Kantenlaenge in ganzen Weltpixeln
void place(vec2 corner, float size) {
    vec2 at = corner + vec2(gl_VertexID & 1, gl_VertexID >> 1) * size;
    gl_Position = vec4((at - camera.xy) / camera.zw * 2.0 - 1.0, 0.0, 1.0);
}
void hide() { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); }
`;

const SPARK_VERTEX = HEAD + WORLD + TABLES + PLACE + `
layout(location = 0) in vec4 origin;   // Ort, Tempo
layout(location = 1) in vec4 birth;    // Zeit, Dauer, Art, Zufall
uniform float clock, breeze, dark;
flat out vec4 tone;
void main() {
    float age = clock - birth.x, turn = age / birth.y;
    if(turn < 0.0 || turn >= 1.0) { hide(); return; }
    int kind = int(birth.z);
    vec4 motion = MOTION[kind], look = LOOK[kind];
    float path = (1.0 - exp(-motion.y * age)) / motion.y;
    vec2 p = origin.xy + origin.zw * path + vec2(breeze * motion.z * age * turn, 0.5 * motion.x * age * age);
    p.x += sin(age * (4.0 + birth.w * 5.0) + birth.w * 40.0) * motion.w * min(1.0, age * 3.0);
    float size = max(1.0, round(mix(look.x * (0.6 + 0.6 * birth.w), look.y, turn)));
    vec3 c = RAMP[kind * 4 + min(3, int(turn * 4.0))] * look.w;
    float fade = 1.0 - smoothstep(0.7, 1.0, turn) * 0.7;
    if(kind == 7) { c *= mix(1.0, 0.45, dark); }                                      // Wassertropfen leuchten nicht
    if(kind == 9) { fade = smoothstep(0.0, 0.2, turn) * smoothstep(1.0, 0.7, turn) * (0.55 + 0.45 * sin(age * 3.0 + birth.w * 9.0)); }
    tone = vec4(c * fade, look.z * fade);
    place(floor(p - size * 0.5 + 0.5), size);
}`;
const SPARK_FRAGMENT = HEAD + `
flat in vec4 tone;
uniform float gain;
out vec4 color;
void main() { color = vec4(tone.rgb * gain, tone.a); }`;

// Gluehwuermchen brauchen keine Quelle: je Weltfeld hoechstens eines, nur wo die Maske Pflanzen zeigt
const CELL = 24;
const FLY_VERTEX = HEAD + WORLD + PLACE + `
uniform float dark, part;
uniform vec4 cells;   // erstes Feld, Felder je Zeile
flat out vec4 tone;
out vec2 spot;
// auch die Kacheln rund um eine Pflanze zaehlen
bool leafy(vec2 p) {
    float near = 0.0;
    for(int i = 0; i < 9; i++) { near = max(near, tileOf(p + vec2(i % 3 - 1, i / 3 - 1) * 16.0).b); }
    return near > 0.5;
}
void main() {
    vec2 cell = cells.xy + vec2(gl_InstanceID % int(cells.z), gl_InstanceID / int(cells.z));
    float seed = hash(cell + 3.0), other = hash(cell + 71.0);
    vec2 home = (cell + vec2(other, hash(cell + 29.0))) * ${CELL}.0;
    if(seed > part || !leafy(home)) { hide(); return; }
    float t = time * (0.5 + other * 0.5) + seed * 200.0;
    vec2 p = floor(home + vec2(sin(t * 0.61) * 9.0 + sin(t * 1.7) * 3.0, cos(t * 0.47) * 6.0 + sin(t * 1.3) * 3.0));
    float blink = smoothstep(0.15, 0.9, sin(t * 1.9 + other * 6.0) * 0.5 + 0.5);
    tone = vec4(vec3(0.84, 1.0, 0.5) * blink * dark, 0.0);
    spot = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 3.0;
    if(blink * dark < 0.02) { hide(); return; }
    place(p - 1.0, 3.0);
}`;
const FLY_FRAGMENT = HEAD + `
flat in vec4 tone;
in vec2 spot;
uniform float gain;
out vec4 color;
void main() {
    vec2 d = abs(floor(spot) - 1.0);
    color = vec4(tone.rgb * gain * (d.x + d.y < 0.5 ? 1.0 : d.x + d.y < 1.5 ? 0.3 : 0.1), 0.0);
}`;

interface Source {
    x: number;
    y: number;
    /** Angefangener Partikel. */
    rest: number;
    seen: number;
    random: number;
}

function random(source: Source) {
    source.random = (Math.imul(source.random, 1664525) + 1013904223) >>> 0;
    return source.random / 4294967296;
}

/** Ringpuffer der Geburten; ohne WebGL pruefbar. */
export class Births {
    readonly data: Float32Array;
    readonly limit: number;
    /** Zuletzt beschriebener Bereich: erster Platz und Anzahl (kann ueber das Ende laufen). */
    from = 0;
    fresh = 0;
    used = 0;
    private next = 0;
    private readonly sources = new Map<string, Source>();
    private readonly density: number;

    constructor(quality: Quality) {
        this.limit = LIMITS[quality];
        this.density = DENSITY[quality];
        this.data = new Float32Array(this.limit * FLOATS);
    }

    private spawn(e: Emitter, source: Source, recipe: Recipe, time: number, dt: number) {
        if(this.fresh >= this.limit) { return; }
        // Geburt irgendwo zwischen letztem und jetzigem Bild: keine Klumpen in schnellen Spuren
        const back = random(source), o = this.next * FLOATS, d = this.data, angle = random(source) * Math.PI * 2, force = Math.sqrt(random(source)) * recipe.scatter,
            [low, high] = recipe.life;
        d[o] = e.x + (source.x - e.x) * back + (random(source) - 0.5) * 2 * recipe.spread[0];
        d[o + 1] = e.y + (source.y - e.y) * back + (random(source) - 0.5) * 2 * recipe.spread[1];
        d[o + 2] = recipe.velocity[0] + Math.cos(angle) * force + e.vx * recipe.inherit;
        d[o + 3] = recipe.velocity[1] + Math.sin(angle) * force + e.vy * recipe.inherit;
        d[o + 4] = time - dt * back;
        d[o + 5] = low + (high - low) * random(source);
        d[o + 6] = KINDS.indexOf(e.kind);
        d[o + 7] = random(source);
        this.next = (this.next + 1) % this.limit;
        this.fresh += 1;
        this.used = Math.min(this.limit, this.used + 1);
    }

    update(emitters: readonly Emitter[], time: number, dt: number, calm: boolean) {
        const density = this.density * (calm ? 0.4 : 1);
        let expected = 0;
        this.from = this.next;
        this.fresh = 0;
        for(const e of emitters) {
            const r = RECIPES[e.kind];
            expected += r.rate * e.strength * density * (r.life[0] + r.life[1]) / 2;
        }
        // zu viele Quellen: alle gleichmaessig duenner, ein Rest bleibt fuer Explosionen frei
        const squeeze = expected > 0 ? Math.min(1, this.limit * 0.75 / expected) : 1;
        for(const e of emitters) {
            const recipe = RECIPES[e.kind];
            let source = this.sources.get(e.id), burst = 0;
            if(!source) {
                source = {x: e.x, y: e.y, rest: 0, seen: time, random: hashText(e.id)};
                this.sources.set(e.id, source);
                burst = Math.min(this.limit * 0.3, recipe.burst * e.strength * density);
                source.rest = random(source);
            }
            if(Math.abs(e.x - source.x) + Math.abs(e.y - source.y) > 96) { source.x = e.x; source.y = e.y; }
            source.rest += recipe.rate * e.strength * density * squeeze * dt;
            for(let i = 0; i < Math.round(burst); i += 1) { this.spawn(e, source, recipe, time, 0); }
            for(; source.rest >= 1; source.rest -= 1) { this.spawn(e, source, recipe, time, dt); }
            source.x = e.x;
            source.y = e.y;
            source.seen = time;
        }
        // eine Sekunde Nachsicht, damit eine kurz fehlende Quelle nicht noch einmal explodiert
        for(const [id, source] of this.sources) { if(time - source.seen > 1) { this.sources.delete(id); } }
    }

    alive(time: number) {
        let n = 0;
        for(let i = 0; i < this.used; i += 1) {
            const age = time - this.data[i * FLOATS + 4]!;
            if(age >= 0 && age < this.data[i * FLOATS + 5]!) { n += 1; }
        }
        return n;
    }
}

function hashText(text: string) {
    let h = 2166136261;
    for(let i = 0; i < text.length; i += 1) { h = Math.imul(h ^ text.charCodeAt(i), 16777619); }
    return h >>> 0;
}

export default function particles(): Effect {
    let kit: Toolkit, sparks: Program, flies: Program, vao: WebGLVertexArrayObject, empty: WebGLVertexArrayObject, buffer: WebGLBuffer;
    let births: Births | null = null, quality: Quality = 0, start = 0, last = 0;

    function upload(b: Births) {
        const gl = kit.gl, first = Math.min(b.fresh, b.limit - b.from), bytes = FLOATS * 4;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        if(first) { gl.bufferSubData(gl.ARRAY_BUFFER, b.from * bytes, b.data, b.from * FLOATS, first * FLOATS); }
        if(b.fresh > first) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, (b.fresh - first) * FLOATS); }
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    return {
        id: 'particles',
        label: 'Funken, Zauber und Glühwürmchen',
        stage: 'add',
        minQuality: 1,
        init(tools) {
            const gl = tools.gl;
            kit = tools;
            births = null;
            sparks = new Program(kit, SPARK_VERTEX, SPARK_FRAGMENT);
            flies = new Program(kit, FLY_VERTEX, FLY_FRAGMENT);
            buffer = gl.createBuffer()!;
            vao = gl.createVertexArray()!;
            empty = gl.createVertexArray()!;
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            for(const place of [0, 1]) {
                gl.enableVertexAttribArray(place);
                gl.vertexAttribPointer(place, 4, gl.FLOAT, false, FLOATS * 4, place * 16);
                gl.vertexAttribDivisor(place, 1);
            }
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
        },
        draw(frame: Frame, input: Target, output: Target, glow: Target) {
            const gl = kit.gl, c = frame.camera, now = frame.time;
            if(!births || quality !== frame.quality || now < last) {
                quality = frame.quality;
                births = new Births(quality);
                start = now;
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, births.data.byteLength, gl.DYNAMIC_DRAW);
                gl.bindBuffer(gl.ARRAY_BUFFER, null);
            }
            last = now;
            // Zeit ab dem Anlegen: float32 bleibt so auch nach Stunden fein genug
            births.update(frame.emitters, now - start, frame.dt, frame.reducedMotion);
            upload(births);

            const wet = Math.min(1, (frame.weather.rain + frame.weather.storm) * 3),
                dark = frame.indoors ? 0 : Math.max(0, (frame.night - 0.35) / 0.65) * (1 - wet),
                swarm = dark > 0.02 && !frame.emitters.some(e => e.kind === 'fireflies'),
                left = Math.floor(c.x / CELL) - 1, top = Math.floor(c.y / CELL) - 1,
                across = Math.ceil(c.width / CELL) + 3, down = Math.ceil(c.height / CELL) + 3,
                live = births.alive(now - start) > 0;
            if(!live && !swarm) { return false; }

            gl.disable(gl.SCISSOR_TEST);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, input.framebuffer);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, output.framebuffer);
            gl.blitFramebuffer(0, 0, input.width, input.height, 0, 0, output.width, output.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

            for(const target of [output, glow]) {
                const gain = target === glow ? 0.7 : 1;
                into(gl, target);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
                if(live) {
                    sparks.use();
                    sparks.world(frame);
                    sparks.set('clock', now - start);
                    sparks.set('breeze', frame.weather.wind);
                    sparks.set('dark', frame.night);
                    sparks.set('gain', gain);
                    gl.bindVertexArray(vao);
                    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, births.used);
                }
                if(swarm) {
                    flies.use();
                    flies.world(frame);
                    flies.set('dark', dark);
                    flies.set('part', quality === 1 ? 0.15 : quality === 2 ? 0.35 : 0.6);
                    flies.set('cells', left, top, across, 0);
                    flies.set('gain', gain);
                    gl.bindVertexArray(empty);
                    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, across * down);
                }
            }
            gl.bindVertexArray(null);
            done(gl);
            return true;
        },
        dispose() {
            sparks.dispose();
            flies.dispose();
            kit.gl.deleteBuffer(buffer);
            kit.gl.deleteVertexArray(vao);
            kit.gl.deleteVertexArray(empty);
            births = null;
        }
    };
}
