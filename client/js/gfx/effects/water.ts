// Wasser: spiegelt, was oberhalb des Ufers steht (gedaempft, wellig), dazu Glitzern und Lichtstreifen unter Lampen.
import type {Effect, Frame, Toolkit} from '../types.js';
import {HEAD, Presence, Program, SCREEN, WORLD, done, into, worldTarget} from './nature-common.js';

const LIGHTS = 12, FIGURES = 32;

// Wasser an seinem Farbton erkennen, nur in der Naehe von Wasserkacheln: der Rand folgt der gezeichneten
// Uferlinie, Steine, Seerosen, Schaum und Figuren fallen heraus.
const MASK = HEAD + WORLD + `
uniform sampler2D image;
out vec4 color;
void main() {
    vec2 p = base + floor(gl_FragCoord.xy) + 0.5;
    color = vec4(0.0);
    if(soft(p).r < 0.02) { return; }
    vec3 c = at(image, p).rgb;
    float r = c.r / max(c.b, 0.001), g = c.g / max(c.b, 0.001);
    color.r = c.b > 0.12 && r > 0.2 && r < 0.56 && g > 0.62 && g < 0.88 ? 1.0 : 0.0;
}`;

// duenne Schaum- und Wellenlinien schliessen, damit sie nicht als Ufer gelten
const CLOSE = HEAD + `
uniform sampler2D field;
out vec4 color;
float water(ivec2 p) { return texelFetch(field, clamp(p, ivec2(0), textureSize(field, 0) - 1), 0).r; }
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    float up = 0.0, down = 0.0;
    for(int i = 1; i <= 3; i++) { up = max(up, water(p - ivec2(0, i))); down = max(down, water(p + ivec2(0, i))); }
    float own = water(p);
    color = vec4(own, max(own, min(up, down)), 0.0, 1.0);
}`;

// Abstand zum Ufer darueber in zwei Schritten: erst bis 8, dann in Achterspruengen bis 64 Pixel
const NEAR = HEAD + `
uniform sampler2D field;
out vec4 color;
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    float n = 0.0;
    for(int i = 0; i < 8 && p.y - i >= 0; i++) {
        if(texelFetch(field, p - ivec2(0, i), 0).g < 0.5) { break; }
        n += 1.0;
    }
    color = vec4(n / 255.0, 0.0, 0.0, 1.0);
}`;
const FAR = HEAD + `
uniform sampler2D field;
out vec4 color;
void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    float n = 0.0;
    for(int i = 0; i < 8; i++) {
        int y = p.y - int(n);
        if(y < 0) { n = 255.0; break; }   // Ufer liegt ausserhalb des Bildes
        float more = round(texelFetch(field, ivec2(p.x, y), 0).r * 255.0);
        n += more;
        if(more < 8.0) { break; }
    }
    color = vec4(n / 255.0, 0.0, 0.0, 1.0);
}`;

const MIRROR = HEAD + WORLD + `
uniform sampler2D image, entities, foreground, shore, field;
uniform float rough;
uniform int count;
uniform vec4 bodies[${FIGURES}];   // Ecken der Figuren; Namen und Zahlen darueber spiegeln sich nicht
uniform float feet[${FIGURES}];
out vec4 color;

// Figuren spiegeln sich an ihrer Fusslinie und wandern so mit: geht man vom Ufer weg, rutscht das Bild mit nach oben
vec4 figure(vec2 p, float swing) {
    for(int i = 0; i < count; i++) {
        float below = p.y - feet[i];
        if(below < 0.0 || below > 48.0) { continue; }
        vec2 q = vec2(p.x + round(sin(p.y * 0.55 - time * 2.3) * swing), floor(feet[i] - below) + 0.5);
        if(!inside(q) || any(lessThan(q, bodies[i].xy)) || any(greaterThanEqual(q, bodies[i].zw))) { continue; }
        if(at(entities, q).a <= 0.6) { continue; }
        // die Ebene traegt auch Kueste und Requisiten: was neben der Figur gleich aussieht, ist Boden
        vec3 own = at(image, q).rgb;
        vec4 left = at(entities, vec2(bodies[i].x - 2.0, q.y)), right = at(entities, vec2(bodies[i].z + 2.0, q.y));
        if((left.a > 0.6 && distance(own, at(image, vec2(bodies[i].x - 2.0, q.y)).rgb) < 0.2) ||
           (right.a > 0.6 && distance(own, at(image, vec2(bodies[i].z + 2.0, q.y)).rgb) < 0.2)) { continue; }
        float strength = 0.62 * (1.0 - smoothstep(20.0, 48.0, below));
        strength *= sin(p.y * 1.9 + sin(p.x * 0.09 + time) * 2.0 - time * 1.7) > 0.72 ? 0.45 : 1.0;
        return vec4(own * vec3(0.78, 0.84, 0.92) * strength, strength);
    }
    return vec4(0.0);
}

// Fels laut Kachelnummer (gfx/tiles.ts)
bool rock(vec2 world) { float b = tileOf(world).b; return b > 0.2 && b < 0.3; }

float depthAt(ivec2 p) { return round(texelFetch(shore, clamp(p, ivec2(0), textureSize(shore, 0) - 1), 0).r * 255.0); }

void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy);
    vec2 p = base + vec2(cell) + 0.5;
    color = figure(p, 0.4 * rough);
    if(color.a > 0.0) { return; }
    float depth = depthAt(cell);
    if(depth < 1.0 || depth > 62.0) { return; }

    // zackige Uferlinie ueber Nachbarspalten gemittelt, sonst zerfaellt das Spiegelbild in Streifen
    float sum = 0.0, count = 0.0;
    for(int i = -4; i <= 4; i += 2) {
        float d = depthAt(cell + ivec2(i, 0));
        if(abs(d - depth) < 7.0) { sum += d; count += 1.0; }
    }
    float flatDepth = max(1.0, round(sum / count));

    // Stege, Pfosten und Staemme spiegeln sich nur an einem annaehernd waagrechten Ufer gegenueber. An schraegen Klippen und
    // Seitenufern laege die Spiegelachse in jeder Spalte woanders und das Bild zerfiele in Treppenstufen.
    // Gemessen wird kurz unter der eigenen Uferkante, damit das Urteil fuer die ganze Spalte gilt.
    ivec2 bank = ivec2(cell.x, cell.y - int(depth) + 5);
    float level = 0.0;
    for(int i = 2; i <= 12; i += 2) {
        for(int side = -1; side <= 1; side += 2) {
            float d = depthAt(bank + ivec2(i * side, 0));
            if(d >= 1.0 && d <= 9.0) { level += 1.0 / 12.0; }
        }
    }
    float facing = smoothstep(0.55, 0.95, level);

    float swing = (0.3 + flatDepth * 0.02) * rough;
    vec2 q = vec2(p.x + round(sin(p.y * 0.55 - time * 2.3) * swing + sin(p.y * 0.31 + p.x * 0.05 + time * 1.4) * swing * 0.6),
                  p.y - 2.0 * flatDepth + 1.0);
    if(!inside(q)) { return; }
    ivec2 source = clamp(ivec2(q - base), ivec2(0), textureSize(field, 0) - 1);
    if(texelFetch(field, source, 0).g > 0.5) { return; }

    vec3 c = at(image, q).rgb;
    vec4 tile = tileOf(q);
    // Fels, der bis ins Wasser reicht, spiegelt sich Spalte fuer Spalte an seinem Fuss, auch an schraegen Enden
    bool wall = rock(q);
    for(float y = p.y - depth - 3.0; wall && y > q.y; y -= 8.0) {
        vec2 between = vec2(q.x, y);
        if(!rock(between) && at(foreground, between).a <= 0.5) { wall = false; }
    }
    // am waagrechten Fuss voll, an schraegen Fuessen nur etwa halb
    if(wall) { facing = 0.45 + 0.55 * facing; }
    if(facing <= 0.0) { return; }
    float upright = at(foreground, q).a > 0.5 ? 1.0 : tile.a > 0.9 ? 0.85 : 0.0;
    // Wiese in einer gesperrten Kachel liegt flach: nur Fels, Holz und Mauern darin stehen
    if(at(foreground, q).a <= 0.5 && c.g > c.r * 1.25 && c.g > c.b * 1.1) { upright = 0.0; }
    // etwas durchscheinender als ein Pfosten (grosse Flaeche), zu den Enden der Wand hin auslaufend
    if(wall && !(c.g > c.r * 1.25 && c.g > c.b * 1.1)) {
        float ends = 0.0;
        for(int i = 1; i <= 3; i++) { ends += float(rock(q - vec2(float(i * 3), 0.0))) + float(rock(q + vec2(float(i * 3), 0.0))); }
        upright = 0.8 * smoothstep(2.0, 6.0, ends);
    }
    // sonst nur was am Ufer gegenueber steht: ohne Luecke vom Ufer bis zur Bildstelle (gesperrte Wiese weiter hinten zaehlt nicht)
    for(float y = p.y - flatDepth - 10.0; !wall && upright > 0.0 && y > q.y; y -= 8.0) {
        vec2 between = vec2(q.x, y);
        if(tileOf(between).a <= 0.9 && at(foreground, between).a <= 0.5) { upright = 0.0; }
    }
    // flacher Boden spiegelt sich nicht, nur seine Kante unmittelbar am Ufer
    float edge = 0.55 * max(0.0, 1.0 - flatDepth / 7.0);
    float strength = max(upright, edge) * (1.0 - smoothstep(24.0, 62.0, flatDepth)) * smoothstep(0.0, 10.0, q.y - camera.y);
    // einzelne Wellenzeilen unterbrechen das Bild
    strength *= sin(p.y * 1.9 + sin(p.x * 0.09 + time) * 2.0 - time * 1.7) > 0.72 ? (wall ? 0.7 : 0.45) : 1.0;
    strength *= 0.78 * facing;
    color = vec4(c * vec3(0.78, 0.84, 0.92) * strength, strength);
}`;

const GLINT = HEAD + WORLD + `
uniform sampler2D field;
uniform vec3 sky;
uniform float amount;
uniform int count;
uniform vec4 lamps[${LIGHTS}];
uniform vec3 tones[${LIGHTS}];
out vec4 color;

// kurze waagrechte Striche, je Feld einer, der langsam aufleuchtet und vergeht
float dash(vec2 p, vec2 size, float speed, float part) {
    vec2 row = vec2(0.0, floor(p.y / size.y));
    row.x = floor((p.x + hash(vec2(row.y, 3.0)) * size.x) / size.x);
    vec2 local = vec2(p.x + hash(vec2(row.y, 3.0)) * size.x, p.y) - row * size;
    float seed = hash(row + 17.0);
    if(seed > part) { return 0.0; }
    float turn = time * speed + seed * 91.0, blink = max(0.0, sin(turn * 6.2832));
    float where = hash(row + floor(turn) * 7.0 + 5.0), width = 1.0 + floor(blink * 2.6);
    vec2 spot = floor(vec2(where * (size.x - 3.0), hash(row + 9.0) * size.y));
    return local.y >= spot.y && local.y < spot.y + 1.0 && local.x >= spot.x && local.x < spot.x + width ? blink * blink * blink : 0.0;
}

void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy);
    vec2 p = base + vec2(cell);
    color = vec4(0.0);
    if(texelFetch(field, cell, 0).r < 0.5) { return; }
    vec3 lit = sky * dash(p, vec2(13.0, 5.0), 0.23, amount);
    // Lampen ziehen einen schmalen, zerteilten Streifen nach unten
    float ripple = max(dash(p, vec2(5.0, 2.0), 0.55, 0.8), 0.35 * step(0.55, sin(p.y * 1.6 - time * 2.1 + sin(p.x * 0.3 + time) * 1.2)));
    if(ripple > 0.0) {
        for(int i = 0; i < count; i++) {
            vec2 d = p - lamps[i].xy;
            float reach = lamps[i].z * 1.6;
            if(d.y < 0.0 || d.y > reach || abs(d.x) > 24.0) { continue; }
            float wide = 2.5 + d.y * 0.07;
            lit += tones[i] * lamps[i].w * exp(-d.x * d.x / (wide * wide)) * (1.0 - d.y / reach) * ripple;
        }
    }
    color = vec4(lit, 1.0);
}`;

const APPLY = HEAD + WORLD + SCREEN + `
uniform sampler2D image, field, mirror, glint;
out vec4 color;
void main() {
    ivec2 cell = cellHere(field);
    color = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
    if(texelFetch(field, cell, 0).r < 0.5) { return; }
    vec4 m = texelFetch(mirror, cell, 0);
    color.rgb = color.rgb * (1.0 - m.a) + m.rgb + texelFetch(glint, cell, 0).rgb;
}`;

const GLOW = HEAD + WORLD + SCREEN + `
uniform sampler2D glint;
out vec4 color;
void main() { color = vec4(texelFetch(glint, cellHere(glint), 0).rgb * 0.6, 0.0); }`;

export default function water(): Effect {
    let kit: Toolkit, presence: Presence, programs: Record<'mask' | 'close' | 'near' | 'far' | 'mirror' | 'glint' | 'apply' | 'glow', Program>;
    const lamps = new Float32Array(LIGHTS * 4), tones = new Float32Array(LIGHTS * 3), bodies = new Float32Array(FIGURES * 4), feet = new Float32Array(FIGURES);

    // die hellsten Lichter, deren Streifen ins Bild reicht; nur nachts
    function pickLamps(frame: Frame) {
        const c = frame.camera;
        const picked = frame.night < 0.05 ? [] : frame.lights
            .filter(l => l.kind !== 'lightning' && l.kind !== 'lava' && l.x > c.x - 24 && l.x < c.x + c.width + 24 &&
                         l.y > c.y - l.radius * 1.6 && l.y < c.y + c.height)
            .sort((a, b) => b.intensity * b.radius - a.intensity * a.radius)
            .slice(0, LIGHTS);
        picked.forEach((l, i) => {
            lamps.set([l.x, l.y, l.radius, l.intensity * frame.night * 1.4], i * 4);
            tones.set(l.color, i * 3);
        });
        return picked.length;
    }

    function pickFigures(frame: Frame) {
        const c = frame.camera;
        const picked = frame.figures.filter(b => b.x + b.width > c.x && b.x < c.x + c.width && b.y + b.height > c.y && b.y < c.y + c.height)
            .slice(0, FIGURES);
        picked.forEach((b, i) => {
            bodies.set([b.x, b.y, b.x + b.width, b.y + b.height], i * 4);
            feet[i] = b.foot;
        });
        return picked.length;
    }

    return {
        id: 'water',
        label: 'Spiegelndes Wasser',
        stage: 'warp',
        minQuality: 2,
        init(tools) {
            kit = tools;
            const make = (fragment: string) => new Program(kit, kit.fullscreen, fragment);
            programs = {mask: make(MASK), close: make(CLOSE), near: make(NEAR), far: make(FAR), mirror: make(MIRROR),
                glint: make(GLINT), apply: make(APPLY), glow: make(GLOW)};
            presence = new Presence(kit, 0);
        },
        draw(frame, input, output, glow) {
            const gl = kit.gl;
            if(!presence.check(frame)) { return false; }
            const a = worldTarget(kit, 'water-a', frame), b = worldTarget(kit, 'water-b', frame), c = worldTarget(kit, 'water-c', frame),
                mirror = worldTarget(kit, 'water-mirror', frame), {rain, storm, flash} = frame.weather;

            into(gl, a);
            programs.mask.use();
            programs.mask.world(frame);
            programs.mask.texture('image', input.texture);
            kit.drawFullscreen();

            into(gl, b);
            programs.close.use();
            programs.close.texture('field', a.texture);
            kit.drawFullscreen();

            into(gl, a);
            programs.near.use();
            programs.near.texture('field', b.texture);
            kit.drawFullscreen();

            into(gl, c);
            programs.far.use();
            programs.far.texture('field', a.texture);
            kit.drawFullscreen();

            into(gl, mirror);
            programs.mirror.use();
            programs.mirror.world(frame);
            programs.mirror.texture('image', input.texture);
            programs.mirror.texture('entities', frame.entities);
            programs.mirror.texture('foreground', frame.foreground);
            programs.mirror.texture('shore', c.texture);
            programs.mirror.texture('field', b.texture);
            programs.mirror.set('rough', frame.reducedMotion ? 0 : 1 + rain * 0.6 + storm * 0.8);
            const visible = pickFigures(frame);
            gl.uniform1i(programs.mirror.place('count'), visible);
            if(visible) {
                gl.uniform4fv(programs.mirror.place('bodies'), bodies);
                gl.uniform1fv(programs.mirror.place('feet'), feet);
            }
            kit.drawFullscreen();

            // Glitzern: tags Sonne, nachts Mond, bei Regen kaum; ohne Bewegung nur das Spiegelbild
            into(gl, a);
            programs.glint.use();
            programs.glint.world(frame);
            programs.glint.texture('field', b.texture);
            const sun = frame.sun.strength * 0.75, moon = (frame.cave ? 0 : frame.night) * (1 - Math.min(1, rain + storm)) * 0.6;
            programs.glint.set('sky', sun * frame.sun.color[0] + moon * 0.6 + flash * 0.4, sun * frame.sun.color[1] + moon * 0.78 + flash * 0.45,
                sun * frame.sun.color[2] + moon + flash * 0.5);
            programs.glint.set('amount', frame.reducedMotion ? 0 : frame.quality === 3 ? 0.55 : 0.35);
            const count = frame.reducedMotion ? 0 : pickLamps(frame);
            gl.uniform1i(programs.glint.place('count'), count);
            if(count) {
                gl.uniform4fv(programs.glint.place('lamps'), lamps);
                gl.uniform3fv(programs.glint.place('tones'), tones);
            }
            kit.drawFullscreen();

            into(gl, output);
            programs.apply.use();
            programs.apply.world(frame);
            programs.apply.texture('image', input.texture);
            programs.apply.texture('field', b.texture);
            programs.apply.texture('mirror', mirror.texture);
            programs.apply.texture('glint', a.texture);
            kit.drawFullscreen();

            if(!frame.reducedMotion) {
                into(gl, glow);
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.ONE, gl.ONE);
                programs.glow.use();
                programs.glow.world(frame);
                programs.glow.texture('glint', a.texture);
                kit.drawFullscreen();
            }
            done(gl);
            return true;
        },
        dispose() {
            Object.values(programs).forEach(p => p.dispose());
            presence.dispose();
        }
    };
}
