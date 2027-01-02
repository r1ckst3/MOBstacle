// Licht der HD-2D-Ebene, siehe docs/GRAFIK.md. Alles rechnet in Weltpixeln und wird erst zuletzt auf Bildgroesse gebracht.
//  Stufe 1: Nacht und Lichter wie in nightfx.ts, gestuft und gerastert.
//  Stufe 2: dazu Normalen aus Helligkeit und Silhouette, Lichtrand an Figuren.
//  Stufe 3: dazu Schatten per Strahlverfolgung (je Licht eine Zeile Abstaende) und Radiance Cascades.
// Die Bildfarben sind die des Canvas (nicht linearisiert), damit die Nacht genau so dunkel ist wie bisher.
import {HALL_VEIL} from '../tiles.js';
import type {Effect, Figure, Frame, Light, TileMasks, Toolkit} from '../types.js';

export const MAX_LIGHTS = 32;
const MAX_FIGURES = 24,
    RAYS = 768,
    CASCADES = 3,
    /** Weltpixel je Texel der Radiance Cascades (entspricht etwa einem Viertel der Bildgroesse). */
    PROBE = 2,
    /** Raster, an dem die Sonden in der Welt haengen, damit nichts schwimmt, wenn die Kamera laeuft. */
    SNAP = PROBE << CASCADES;

/** Nachtschleier aus nightfx.ts: Farbe und Deckkraft oben und unten. */
const NIGHT = `
uniform float cave, hall;
vec4 veil(float y, float night) {
    if(hall > .5) { return vec4(vec3(5., 4., 9.) / 255. * ${HALL_VEIL}, ${HALL_VEIL}); }
    if(cave > .5) { return vec4(vec3(5., 4., 9.) / 255. * .72, .72); }  // Hoehle: bleibt dunkel, aber nicht mehr russisch schwarz
    float alpha = mix(.74, .64, y) * night, dusk = .8 * night * (1. - night);
    vec3 sky = mix(vec3(6., 10., 48.), vec3(18., 8., 44.), y) / 255.;
    return vec4(vec3(1., .47, .157) * dusk + sky * alpha * (1. - dusk), dusk + alpha * (1. - dusk));
}`;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 color;
uniform vec4 camera;
uniform vec2 origin;
`;

/** Rasterschwelle 0..1 je Weltpixel (4x4). */
export const BAYER = `
float bayer(vec2 world) {
    ivec2 p = ivec2(mod(world, 4.));
    int m = p.x ^ p.y;
    return (float(((m & 1) << 3) | ((p.y & 1) << 2) | (m & 2) | ((p.y & 2) >> 1)) + .5) / 16.;
}`;

// RG Normale, B 0 Boden / .25 hohe Kachel, Name, Gegenstand / .5 Figur / 1 Rand der Figur, A Nummer der Figur, die hier Schatten wirft.
const RELIEF = HEAD + `
uniform sampler2D scene, entities, foreground;
uniform vec2 size;
uniform vec4 figures[${MAX_FIGURES}];
uniform int figureCount;
float lum(vec2 p) { return dot(textureLod(scene, (p - camera.xy) / camera.zw, 0.).rgb, vec3(.3, .59, .11)); }
float body(vec2 p) { return smoothstep(.65, .8, textureLod(entities, (p - camera.xy) / camera.zw, 0.).a); }
// Die geschwungene Kueste liegt auf der Ebene der Figuren: gleicht ein Pixel dem Boden neben dem Rechteck, gehoert er nicht zur Figur.
bool same(vec2 p, vec2 side) {
    return body(side) > .5 && distance(textureLod(scene, (p - camera.xy) / camera.zw, 0.).rgb, textureLod(scene, (side - camera.xy) / camera.zw, 0.).rgb) < .2;
}
float tall(vec2 p) { return textureLod(foreground, (p - camera.xy) / camera.zw, 0.).a; }
void main() {
    vec2 p = origin + floor(uv * size) + .5, e = vec2(1., 0.), n;
    float a = lum(p - e.xx), b = lum(p - e.yx), c = lum(p + vec2(1., -1.)), d = lum(p - e.xy), f = lum(p + e.xy),
        g = lum(p + vec2(-1., 1.)), h = lum(p + e.yx), i = lum(p + e.xx);
    n = -vec2(c + 2. * f + i - a - 2. * d - g, g + 2. * h + i - a - 2. * b - c) * .55;
    float kind = 0., number = 0.;
    if(tall(p) > .5) {
        kind = .25;
        n += .6 * vec2(tall(p - e.xy * 3.) - tall(p + e.xy * 3.), tall(p - e.yx * 3.) - tall(p + e.yx * 3.));
    }
    for(int k = 0; k < figureCount; k += 1) {
        vec4 r = figures[k];
        vec2 q = p - r.xy;
        // die obersten Pixel frei lassen: dort steht der Name
        if(q.x < 0. || q.y < 5. || q.x > r.z || q.y > r.w || body(p) < .5 || kind == .25) { continue; }
        if(same(p, vec2(r.x - 2., p.y)) || same(p, vec2(r.x + r.z + 2., p.y))) { continue; }
        float l = body(p - e.xy), o = body(p + e.xy), u = body(p - e.yx), v = body(p + e.yx);
        vec2 wide = vec2(body(p - e.xy * 3.) - body(p + e.xy * 3.), body(p - e.yx * 3.) - body(p + e.yx * 3.));
        n = n * .5 + .5 * wide + .7 * vec2(l - o, u - v);
        kind = min(min(l, o), min(u, v)) < .3 ? 1. : .5;
        if(q.y > r.w * .5) { number = float(k + 1) / 255.; }
        break;
    }
    if(kind == 0. && body(p) > .5) { kind = .25; }
    color = vec4(n / max(1., length(n)) * .5 + .5, kind, number);
}`;

// Je Licht eine Zeile, je Richtung ein Texel: Abstand zum ersten Hindernis und zu dessen Ende (Anteil am Radius).
const RAYCAST = HEAD + `
uniform sampler2D masks, relief;
uniform vec4 maskRect;
uniform vec2 size;
uniform vec4 lights[${MAX_LIGHTS}];
uniform int skip[${MAX_LIGHTS}];
bool wall(vec2 p) {
    vec2 m = (p - maskRect.xy) / maskRect.zw;
    return all(greaterThan(m, vec2(0.))) && all(lessThan(m, vec2(1.))) && textureLod(masks, m, 0.).a > .5;
}
void main() {
    int row = int(uv.y * ${MAX_LIGHTS}.);
    vec4 light = lights[row];
    float angle = uv.x * 6.2831853, stride = max(1., light.z / 110.), hit = 1., leave = 1.;
    vec2 way = vec2(cos(angle), sin(angle));
    bool inside = wall(light.xy), found = false;
    for(float r = 1.; r < light.z; r += stride) {
        vec2 p = light.xy + way * r;
        bool solid = wall(p);
        // Lichter an der Wand (Fackel, Fenster) sehen erst aus ihrer eigenen Wand heraus
        if(inside) {
            if(solid && r < 44.) { continue; }
            inside = false;
        }
        if(!solid) {
            ivec2 t = ivec2(floor(p - origin));
            if(t.x >= 0 && t.y >= 0 && t.x < int(size.x) && t.y < int(size.y)) {
                int number = int(texelFetch(relief, t, 0).a * 255. + .5);
                // wer dicht um die Flamme steht, verschluckt ihr Licht nicht
                solid = number > 0 && number != skip[row] && r > 34.;
            }
        }
        if(solid && !found) { found = true; hit = r / light.z; }
        if(!solid && found) { leave = r / light.z; break; }
    }
    color = vec4(hit, leave, 0., 1.);
}`;

// Leuchtendes (RGB vormultipliziert) und Dichte (A) je Texel fuer die Radiance Cascades.
const EMISSION = HEAD + `
uniform sampler2D masks;
uniform vec4 maskRect;
uniform vec2 size;
uniform vec4 lights[${MAX_LIGHTS}];
uniform vec4 core[${MAX_LIGHTS}];
uniform int lightCount;
void main() {
    vec2 p = origin + uv * size * ${PROBE}., m = (p - maskRect.xy) / maskRect.zw;
    vec4 tile = all(greaterThan(m, vec2(0.))) && all(lessThan(m, vec2(1.))) ? textureLod(masks, m, 0.) : vec4(0.);
    color = vec4(0., 0., 0., smoothstep(.3, .7, tile.a) * .35);
    float lava = smoothstep(.3, .7, tile.g) * .15;
    color = mix(color, vec4(vec3(1., .33, .06) * .5 * lava, lava), step(.01, lava));  // Lavaglut gedimmt, damit sie nicht blendet
    for(int i = 0; i < lightCount; i += 1) {
        float part = (1. - smoothstep(3., 5., distance(p, lights[i].xy))) * .6;
        color = mix(color, vec4(core[i].rgb, 1.), part);
    }
}`;

// Eine Kaskade: 4^(n+1) Richtungen je Sonde, Richtungen liegen als Kacheln nebeneinander.
const CASCADE = HEAD + `
uniform sampler2D scene, next;
uniform vec2 size;
uniform int level;
void main() {
    vec2 cell = floor(uv * size), tile, box;
    int side = 2 << level, count = side * side, steps = level == 0 ? 3 : level == 1 ? 8 : 16;
    float reach = 3. * float(1 << (2 * level)), start = float((1 << (2 * level)) - 1), stride = reach / float(steps), clear = 1.;
    tile = size / float(side);
    box = floor(cell / tile);
    vec2 probe = (cell - box * tile + .5) * float(side);
    int k = int(box.y) * side + int(box.x);
    float angle = (float(k) + .5) / float(count) * 6.2831853;
    vec2 way = vec2(cos(angle), sin(angle));
    vec3 sum = vec3(0.);
    for(int i = 0; i < steps; i += 1) {
        vec2 p = (probe + way * (start + (float(i) + .5) * stride)) / size;
        if(any(lessThan(p, vec2(0.))) || any(greaterThan(p, vec2(1.)))) { break; }
        vec4 s = textureLod(scene, p, float(level));
        float pass = pow(1. - min(s.a, .99), stride);
        sum += clear * s.rgb / max(s.a, .001) * (1. - pass);
        clear *= pass;
        if(clear < .02) { break; }
    }
    if(level < ${CASCADES - 1}) {
        int wide = side * 2;
        vec2 part = size / float(wide), at = clamp(probe / float(wide), vec2(.5), part - .5);
        vec3 far = vec3(0.);
        for(int j = 0; j < 4; j += 1) {
            int q = k * 4 + j;
            far += textureLod(next, (vec2(q % wide, q / wide) * part + at) / size, 0.).rgb;
        }
        sum += clear * far * .25;
    }
    color = vec4(sum, 1.);
}`;

// Lichtkarte: RGB farbiger Schein, A wie weit der Nachtschleier offen ist.
const LIGHTMAP = `
uniform vec2 size;
uniform float night, moonlight;
uniform vec4 lights[${MAX_LIGHTS}];
uniform vec4 tint[${MAX_LIGHTS}];
uniform int lightCount;
#if QUALITY > 1
uniform sampler2D relief;
#endif
#if QUALITY > 2
uniform sampler2D rays, masks, probes;
uniform vec4 maskRect, probeRect;
uniform vec2 probeSize;
uniform float cascades;
float shade(int row, vec2 away, float d, float radius, bool solid, float jitter) {
    float at = atan(away.y, away.x) / 6.2831853 * ${RAYS}., spread = mix(1., 5., d / radius) / d / 6.2831853 * ${RAYS}., sum = 0.;
    for(int i = -3; i <= 3; i += 1) {
        int x = int(floor(at + (float(i) + jitter - .5) / 3.5 * spread));
        vec2 hit = texelFetch(rays, ivec2((x + ${RAYS * 2}) % ${RAYS}, row), 0).xy * radius;
        // Waende und Haeuser bleiben selbst beleuchtet, erst dahinter wird es dunkel
        sum += smoothstep(0., 3., d - (solid ? hit.y + 1. : hit.x));
    }
    return sum / 7.;
}
#endif
` + BAYER + `
void main() {
    vec2 p = origin + floor(uv * size) + .5;
    float veiled = 1., grain = bayer(p), edge = 0., cover = 1.;
    vec3 glow = vec3(0.);
    vec2 n = vec2(0.);
#if QUALITY > 1
    vec4 r = texelFetch(relief, ivec2(uv * size), 0);
    n = r.xy * 2. - 1.;
    edge = step(.9, r.z);
    // Mond von links oben: Form und Lichtrand bleiben auch ohne Fackel lesbar
    float moon = max(0., dot(n, vec2(-.55, -.83)));
    glow += vec3(.3, .42, .75) * moonlight * moon * (.14 + .3 * edge);
#endif
#if QUALITY > 2
    // Kronen, Daecher und Figuren stehen ueber dem Boden und bekommen nur wenig Schatten ab
    cover = r.z > .1 ? .3 : 1.;
    vec2 m = (p - maskRect.xy) / maskRect.zw;
    bool solid = textureLod(masks, m, 0.).a > .5;
#endif
    for(int i = 0; i < lightCount; i += 1) {
        vec2 away = p - lights[i].xy;
        float radius = lights[i].z, d = length(away);
        if(d >= radius) { continue; }
        float t = max(0., (d / radius - .15) / .85), lit = 1., open;
        open = (t < .6 ? 1. - t * .5833 : (1. - t) * 1.625) * lights[i].w;
#if QUALITY > 2
        if(d > 3.) { lit = 1. - shade(i, away, d, radius, solid, grain) * cover * tint[i].w; }
#endif
        float facing = dot(n, -away / max(d, 10.));
        veiled *= 1. - clamp(open * (1. - .85 * (1. - lit)) * (1. + .3 * min(facing, 0.)), 0., 1.);
        glow += tint[i].rgb * lit * (max(0., 1. - d / (radius * .8)) * GLOW
            + open * max(facing, 0.) * (.35 + 1.3 * edge));
    }
#if QUALITY > 2
    if(cascades > 0.) {
        vec2 at = clamp((p - probeRect.xy) / ${PROBE * 2}., vec2(.5), probeSize * .5 - .5);
        vec3 sum = vec3(0.);
        for(int k = 0; k < 4; k += 1) { sum += textureLod(probes, (vec2(k & 1, k >> 1) * probeSize * .5 + at) / probeSize, 0.).rgb; }
        glow += sum * .25 * cascades;
    }
#endif
    // Stufen je Weltpixel gerastert
    color = vec4(floor(glow * 44. + grain) / 44., floor((1. - veiled) * 18. + grain) / 18.);
}`;

const COMPOSE = `
uniform sampler2D scene, lightmap;
uniform vec2 size;
uniform float night;
#if QUALITY > 1
uniform sampler2D relief;
uniform vec2 sunFrom;
uniform vec3 sunColor;
#endif
` + NIGHT + `
void main() {
    vec4 image = textureLod(scene, uv, 0.);
    ivec2 cell = ivec2(clamp(floor(uv * camera.zw + camera.xy - origin), vec2(0.), size - 1.));
    vec4 light = texelFetch(lightmap, cell, 0), dark = veil(uv.y, night) * (1. - min(light.a, 1.));
    vec3 paint = image.rgb, albedo = image.rgb;
#if QUALITY > 1
    vec4 r = texelFetch(relief, cell, 0);
    float edge = step(.9, r.z), sun = dot(r.xy * 2. - 1., sunFrom);
    // der dunkle Umriss der Figuren nimmt das Licht an, sonst waere kein Rand zu sehen
    albedo = mix(albedo, vec3(.6), edge * .6);
    paint = paint * (1. + .22 * sun) + sunColor * edge * max(sun, 0.) * .16;
#endif
    vec3 lit = paint * (1. - dark.a) + dark.rgb + light.rgb * (.12 + .75 * albedo);
    float peak = max(lit.r, max(lit.g, lit.b)), top = max(.8, max(paint.r, max(paint.g, paint.b)));
    // nur das hinzugekommene Licht begrenzen; was von sich aus hell ist, bleibt wie gemalt
    if(peak > top) { lit *= (top + (1. - exp((top - peak) * 2.)) * .16) / peak; }
    color = vec4(lit, image.a);
}`;

const quality = (level: number, source: string) => HEAD + '#define QUALITY ' + level + '\n#define GLOW ' + (level > 2 ? '.26' : '.32') + '\n' + source;

/** Programm mit gemerkten Uniform-Orten; Texturen bekommen der Reihe nach ihre Einheit. */
export class Pass {
    readonly program: WebGLProgram;
    private readonly gl: WebGL2RenderingContext;
    private readonly places = new Map<string, WebGLUniformLocation | null>();

    constructor(kit: Toolkit, fragment: string) {
        this.gl = kit.gl;
        this.program = kit.program(kit.fullscreen, fragment);
    }

    at(name: string): WebGLUniformLocation | null {
        let place = this.places.get(name);
        if(place === undefined) {
            place = this.gl.getUniformLocation(this.program, name);
            this.places.set(name, place);
        }
        return place;
    }

    use(framebuffer: WebGLFramebuffer, width: number, height: number, textures: Record<string, [WebGLTexture, WebGLSampler]>): void {
        const gl = this.gl;
        let unit = 0;
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.viewport(0, 0, width, height);
        gl.useProgram(this.program);
        for(const name in textures) {
            const [texture, sampler] = textures[name]!;
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.bindSampler(unit, sampler);
            gl.uniform1i(this.at(name), unit);
            unit += 1;
        }
    }

    place(frame: Frame, originX: number, originY: number, width: number, height: number): void {
        const camera = frame.camera;
        this.gl.uniform4f(this.at('camera'), camera.x, camera.y, camera.width, camera.height);
        this.gl.uniform2f(this.at('origin'), originX, originY);
        this.gl.uniform2f(this.at('size'), width, height);
    }

    dispose(): void { this.gl.deleteProgram(this.program); }
}

/** Eigene Filter, damit die Einstellungen der gemeinsamen Texturen unberuehrt bleiben. */
export function sampler(gl: WebGL2RenderingContext, filter: number, small = filter): WebGLSampler {
    const made = gl.createSampler()!;
    gl.samplerParameteri(made, gl.TEXTURE_MIN_FILTER, small);
    gl.samplerParameteri(made, gl.TEXTURE_MAG_FILTER, filter);
    gl.samplerParameteri(made, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.samplerParameteri(made, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
}

/** Hinterlaesst den Zustand so, wie ihn ein anderer Effekt erwartet. */
export function release(gl: WebGL2RenderingContext, units: number): void {
    for(let unit = 0; unit < units; unit += 1) { gl.bindSampler(unit, null); }
    gl.activeTexture(gl.TEXTURE0);
}

export function plain(gl: WebGL2RenderingContext): void {
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
}

interface Own {texture: WebGLTexture; framebuffer: WebGLFramebuffer}

export interface Chosen {light: Light; weight: number}

/** Die wichtigsten sichtbaren Lichter; die letzten werden weich ausgeblendet, damit beim Wechsel nichts springt. */
export function choose(frame: Frame, limit: number): Chosen[] {
    const camera = frame.camera, middleX = camera.x + camera.width / 2, middleY = camera.y + camera.height / 2, found: {light: Light; score: number}[] = [];
    for(const light of frame.lights) {
        const x = Math.max(camera.x - light.x, 0, light.x - camera.x - camera.width),
            y = Math.max(camera.y - light.y, 0, light.y - camera.y - camera.height);
        if(light.intensity <= 0 || light.radius <= 0 || x * x + y * y >= light.radius * light.radius) { continue; }
        found.push({light, score: light.radius * light.intensity / (60 + Math.hypot(light.x - middleX, light.y - middleY))});
    }
    found.sort((a, b) => b.score - a.score);
    const cut = found[limit]?.score ?? 0;
    return found.slice(0, limit).map(({light, score}) => ({light, weight: cut ? Math.min(1, (score - cut) / (cut * 0.25)) : 1}));
}

/** Rechteck der Kachelmasken in Weltpixeln. */
export const maskRect = (masks: TileMasks): [number, number, number, number] => [masks.originX * 16, masks.originY * 16, masks.width * 16, masks.height * 16];

const holds = (figure: Figure, light: Light) => light.x >= figure.x && light.y >= figure.y &&
    light.x <= figure.x + figure.width && light.y <= figure.y + figure.height;

class LightEffect implements Effect {
    readonly id = 'light';
    readonly label = 'Licht und Schatten';
    readonly stage = 'light' as const;
    readonly minQuality = 1 as const;
    private kit: Toolkit | null = null;
    private near!: WebGLSampler;
    private smooth!: WebGLSampler;
    private steps!: WebGLSampler;
    private readonly passes = new Map<string, Pass>();
    private rays: Own | null = null;
    private emission: Own | null = null;
    private cascades: Own[] = [];
    private probeWidth = 0;
    private probeHeight = 0;
    private float = false;
    private readonly place = new Float32Array(MAX_LIGHTS * 4);
    private readonly tint = new Float32Array(MAX_LIGHTS * 4);
    private readonly core = new Float32Array(MAX_LIGHTS * 4);
    private readonly skip = new Int32Array(MAX_LIGHTS);
    private readonly bodies = new Float32Array(MAX_FIGURES * 4);

    init(kit: Toolkit): void {
        this.kit = kit;
        this.near = sampler(kit.gl, kit.gl.NEAREST);
        this.smooth = sampler(kit.gl, kit.gl.LINEAR);
        this.steps = sampler(kit.gl, kit.gl.LINEAR, kit.gl.LINEAR_MIPMAP_NEAREST);
        this.float = !!kit.gl.getExtension('EXT_color_buffer_float');
        // Stufe 1 sofort, damit ein Fehler schon hier auffaellt; der Rest erst, wenn die Stufe ihn braucht
        this.pass('map1');
        this.pass('compose1');
    }

    private pass(name: string): Pass {
        let pass = this.passes.get(name);
        if(!pass) {
            const level = Number(name.slice(-1)),
                source = name === 'relief' ? RELIEF : name === 'raycast' ? RAYCAST : name === 'emission' ? EMISSION :
                    name === 'cascade' ? CASCADE : quality(level, name.startsWith('map') ? LIGHTMAP : COMPOSE);
            pass = new Pass(this.kit!, source);
            this.passes.set(name, pass);
        }
        return pass;
    }

    private own(width: number, height: number, format: number, mips = false): Own {
        const gl = this.kit!.gl, texture = gl.createTexture()!, framebuffer = gl.createFramebuffer()!;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, mips ? CASCADES : 1, format, width, height);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        return {texture, framebuffer};
    }

    private drop(own: Own | null): void {
        if(!own) { return; }
        this.kit!.gl.deleteTexture(own.texture);
        this.kit!.gl.deleteFramebuffer(own.framebuffer);
    }

    /** Fuellt die Uniform-Felder; liefert die Zahl der Lichter. */
    private gather(frame: Frame, figures: readonly Figure[]): number {
        const chosen = choose(frame, MAX_LIGHTS), day = 0.3 + 0.7 * frame.night;
        chosen.forEach(({light, weight}, i) => {
            const beat = light.flicker && !frame.reducedMotion ?
                    1 + Math.sin(frame.time * 5.1 + light.x * 0.13) * 0.025 + Math.sin(frame.time * 11.3 + light.y * 0.17) * 0.012 : 1,
                // Fenster und Hoehlen leuchten vor allem durch ihren Strahl (godrays.ts), nicht als runder Fleck
                power = light.intensity * weight * (light.direction ? 0.5 : 1);
            this.place.set([light.x, light.y, light.radius * beat, Math.min(1.2, power)], i * 4);
            // Fenster und Hoehlen sind Flaechen, ihr Schatten waere nur stoerend hart
            // Lava faerbt ihre Umgebung im Dunkeln gelborange, uebertreibt den Schein aber nicht
            const warm = light.kind === 'lava' ? day * (1 + frame.night) : day;
            this.tint.set([light.color[0] * power * warm, light.color[1] * power * warm, light.color[2] * power * warm,
                // Lavaglut bleibt hinter den Randfelsen zurueck, wie jedes andere Licht auch
                weight * (light.kind === 'lava' ? 0.6 : light.kind === 'window' || light.kind === 'cave' ? 0.5 : 0.95)], i * 4);
            // Wer das Licht selbst traegt, wirft darin keinen Schatten
            this.skip[i] = figures.findIndex(figure => holds(figure, light)) + 1;
            // Getragenes Licht und Fenster strahlen in den Kaskaden schwaecher, sonst ueberstrahlt der Kern Gesicht und Wand
            const core = light.radius * 0.03 * (this.skip[i] || light.direction ? 0.3 : 1);
            for(let part = 0; part < 3; part += 1) { this.core[i * 4 + part] = this.tint[i * 4 + part]! * core; }
        });
        return chosen.length;
    }

    private uniforms(pass: Pass, count: number): void {
        const gl = this.kit!.gl;
        gl.uniform4fv(pass.at('lights'), this.place);
        gl.uniform4fv(pass.at('tint'), this.tint);
        gl.uniform1i(pass.at('lightCount'), count);
    }

    private raycast(frame: Frame, relief: WebGLTexture, originX: number, originY: number, width: number, height: number, count: number): void {
        const kit = this.kit!, gl = kit.gl, pass = this.pass('raycast');
        this.rays ||= this.own(RAYS, MAX_LIGHTS, gl.RGBA8);
        pass.use(this.rays.framebuffer, RAYS, MAX_LIGHTS, {masks: [frame.masks.texture, this.smooth], relief: [relief, this.near]});
        pass.place(frame, originX, originY, width, height);
        this.uniforms(pass, count);
        gl.uniform4fv(pass.at('maskRect'), maskRect(frame.masks));
        gl.uniform1iv(pass.at('skip'), this.skip);
        // unbenutzte Zeilen gar nicht erst rechnen
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, RAYS, count);
        kit.drawFullscreen();
        gl.disable(gl.SCISSOR_TEST);
    }

    private radiance(frame: Frame, count: number): [number, number] {
        const kit = this.kit!, gl = kit.gl, camera = frame.camera,
            x = Math.floor(camera.x / SNAP) * SNAP, y = Math.floor(camera.y / SNAP) * SNAP,
            width = (Math.ceil(camera.width / SNAP) + 1) * SNAP / PROBE, height = (Math.ceil(camera.height / SNAP) + 1) * SNAP / PROBE;
        if(width !== this.probeWidth || height !== this.probeHeight) {
            this.drop(this.emission);
            this.cascades.forEach(own => this.drop(own));
            this.emission = this.own(width, height, gl.RGBA16F, true);
            this.cascades = Array.from({length: CASCADES}, () => this.own(width, height, gl.RGBA16F));
            this.probeWidth = width;
            this.probeHeight = height;
        }
        const glow = this.pass('emission'), cascade = this.pass('cascade');
        glow.use(this.emission!.framebuffer, width, height, {masks: [frame.masks.texture, this.smooth]});
        glow.place(frame, x, y, width, height);
        this.uniforms(glow, count);
        gl.uniform4fv(glow.at('maskRect'), maskRect(frame.masks));
        gl.uniform4fv(glow.at('core'), this.core);
        kit.drawFullscreen();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.emission!.texture);
        gl.generateMipmap(gl.TEXTURE_2D);
        for(let level = CASCADES - 1; level >= 0; level -= 1) {
            // die fernste Kaskade hat keine naechste; irgendeine andere Textur, nur nie das eigene Ziel
            cascade.use(this.cascades[level]!.framebuffer, width, height, {
                scene: [this.emission!.texture, this.steps],
                next: [this.cascades[(level + 1) % CASCADES]!.texture, this.smooth]
            });
            cascade.place(frame, x, y, width, height);
            gl.uniform1i(cascade.at('level'), level);
            kit.drawFullscreen();
        }
        return [x, y];
    }

    draw(frame: Frame, input: {texture: WebGLTexture}, output: {framebuffer: WebGLFramebuffer; width: number; height: number}): boolean {
        const kit = this.kit, level = frame.quality, camera = frame.camera;
        if(!kit || level < 1) { return false; }
        const figures = frame.figures.filter(figure => figure.dissolve <= 0 && figure.x < camera.x + camera.width && figure.y < camera.y + camera.height &&
                figure.x + figure.width > camera.x && figure.y + figure.height > camera.y).slice(0, MAX_FIGURES),
            count = this.gather(frame, figures), sun = frame.sun;
        if(frame.night <= 0 && !count && (level < 2 || sun.strength <= 0)) { return false; }

        const gl = kit.gl, map = kit.target('light-map', 1 / frame.scale), originX = Math.floor(camera.x), originY = Math.floor(camera.y),
            width = map.width, height = map.height, near = this.near, textures: Record<string, [WebGLTexture, WebGLSampler]> = {};
        let relief: WebGLTexture | null = null, probes: [number, number] | null = null;
        plain(gl);

        if(level > 1) {
            const target = kit.target('light-relief', 1 / frame.scale), pass = this.pass('relief');
            relief = target.texture;
            figures.forEach((figure, i) => this.bodies.set([figure.x, figure.y, figure.width, figure.height], i * 4));
            pass.use(target.framebuffer, width, height,
                     {scene: [input.texture, near], entities: [frame.entities, near], foreground: [frame.foreground, near]});
            pass.place(frame, originX, originY, width, height);
            gl.uniform4fv(pass.at('figures'), this.bodies);
            gl.uniform1i(pass.at('figureCount'), figures.length);
            kit.drawFullscreen();
            textures.relief = [relief, near];
        }
        if(level > 2) {
            if(count) { this.raycast(frame, relief!, originX, originY, width, height, count); }
            this.rays ||= this.own(RAYS, MAX_LIGHTS, gl.RGBA8);
            // ohne Fliesskomma-Ziele waeren die Kaskaden nur Streifen
            if(this.float) { probes = this.radiance(frame, count); }
            textures.rays = [this.rays.texture, near];
            textures.masks = [frame.masks.texture, this.smooth];
            textures.probes = [probes ? this.cascades[0]!.texture : this.rays.texture, this.smooth];
        }

        const lit = this.pass('map' + level);
        lit.use(map.framebuffer, width, height, textures);
        lit.place(frame, originX, originY, width, height);
        this.uniforms(lit, count);
        gl.uniform1f(lit.at('night'), frame.night);
        gl.uniform1f(lit.at('moonlight'), frame.cave ? 0 : frame.night);
        if(level > 2) {
            gl.uniform4fv(lit.at('maskRect'), maskRect(frame.masks));
            gl.uniform4f(lit.at('probeRect'), probes ? probes[0] : 0, probes ? probes[1] : 0, 0, 0);
            gl.uniform2f(lit.at('probeSize'), this.probeWidth, this.probeHeight);
            gl.uniform1f(lit.at('cascades'), probes ? 0.15 + 0.6 * frame.night : 0);
        }
        kit.drawFullscreen();

        const compose = this.pass('compose' + Math.min(level, 2)), final: Record<string, [WebGLTexture, WebGLSampler]> = {
            scene: [input.texture, near], lightmap: [map.texture, near]
        };
        if(relief) { final.relief = [relief, near]; }
        compose.use(output.framebuffer, output.width, output.height, final);
        compose.place(frame, originX, originY, width, height);
        gl.uniform1f(compose.at('night'), frame.night);
        gl.uniform1f(compose.at('cave'), frame.cave ? 1 : 0);
        gl.uniform1f(compose.at('hall'), frame.hall ? 1 : 0);
        if(relief) {
            const power = sun.strength / (Math.hypot(sun.direction[0], sun.direction[1]) || 1);
            gl.uniform2f(compose.at('sunFrom'), -sun.direction[0] * power, -sun.direction[1] * power);
            gl.uniform3fv(compose.at('sunColor'), sun.color);
        }
        kit.drawFullscreen();
        release(gl, 5);
        return true;
    }

    dispose(): void {
        const kit = this.kit;
        if(!kit) { return; }
        this.passes.forEach(pass => pass.dispose());
        this.passes.clear();
        [this.rays, this.emission, ...this.cascades].forEach(own => this.drop(own));
        this.rays = this.emission = null;
        this.cascades = [];
        this.probeWidth = this.probeHeight = 0;
        kit.gl.deleteSampler(this.near);
        kit.gl.deleteSampler(this.smooth);
        kit.gl.deleteSampler(this.steps);
        this.kit = null;
    }
}

export default function light(): Effect { return new LightEffect(); }
