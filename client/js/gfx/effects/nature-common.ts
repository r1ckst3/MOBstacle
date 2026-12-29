// Gemeinsames fuer Wasser, Lava, Wind und Partikel (docs/GRAFIK.md).
//
// Bildlage: Zeile 0 jeder Textur und jedes Ziels ist oben; clip-space y = -1 ist also der obere Rand.
// Gerechnet wird in ganzen Weltpixeln: die teuren Schritte laufen in Zielen mit einem Texel je Weltpixel
// (`worldTarget`), nur der letzte Schritt schreibt in voller Aufloesung.
import type {Frame, Target, Toolkit} from '../types.js';

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

/** GLSL: Bezug zwischen Bild, Weltpixeln und Kachelmasken. Passt zu `setWorld`. */
export const WORLD = `
uniform vec4 camera;      // Ecke und Groesse in Weltpixeln
uniform vec2 base;        // Weltpixel des Texels 0,0 im Weltziel
uniform float time;
uniform sampler2D masks;
uniform vec2 maskOrigin;  // Kachel des ersten Texels

vec4 tileAt(ivec2 t) {
    ivec2 size = textureSize(masks, 0);
    return any(lessThan(t, ivec2(0))) || any(greaterThanEqual(t, size)) ? vec4(0.0) : texelFetch(masks, t, 0);
}
vec4 tileOf(vec2 world) { return tileAt(ivec2(floor(world / 16.0 - maskOrigin))); }
// Kachelmaske weich ueber die Kachelgrenze gezogen: Kachelmitte 1, Rand 0.5, halbe Kachel weiter 0
vec4 soft(vec2 world) {
    vec2 g = world / 16.0 - maskOrigin - 0.5, f = fract(g);
    ivec2 i = ivec2(floor(g));
    return mix(mix(tileAt(i), tileAt(i + ivec2(1, 0)), f.x), mix(tileAt(i + ivec2(0, 1)), tileAt(i + ivec2(1, 1)), f.x), f.y);
}
// Farbe eines Bildes in der Mitte des Weltpixels
vec4 at(sampler2D image, vec2 world) {
    ivec2 size = textureSize(image, 0);
    return texelFetch(image, clamp(ivec2((floor(world) + 0.5 - camera.xy) / camera.zw * vec2(size)), ivec2(0), size - 1), 0);
}
bool inside(vec2 world) { return all(greaterThanEqual(world, camera.xy)) && all(lessThan(world, camera.xy + camera.zw)); }
float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
`;

/** Bildfuellender Zusatz: Weltpixel und zugehoeriges Texel im Weltziel. */
export const SCREEN = `
in vec2 uv;
vec2 worldHere() { return floor(camera.xy + uv * camera.zw); }
ivec2 cellHere(sampler2D field) { return clamp(ivec2(worldHere() - base), ivec2(0), textureSize(field, 0) - 1); }
`;

/** Verschiebungen stehen als (n + 128) / 255 im Ziel, damit auch RGBA8 reicht. */
export const SHIFT = `
vec2 pack(vec2 shift) { return (shift + 128.0) / 255.0; }
vec2 unpack(vec2 stored) { return round(stored * 255.0) - 128.0; }
`;

export class Program {
    readonly handle: WebGLProgram;
    private readonly gl: WebGL2RenderingContext;
    private readonly places = new Map<string, WebGLUniformLocation | null>();
    private units = 0;

    constructor(kit: Toolkit, vertex: string, fragment: string) {
        this.gl = kit.gl;
        this.handle = kit.program(vertex, fragment);
    }

    use() {
        this.units = 0;
        this.gl.useProgram(this.handle);
    }

    place(name: string) {
        let place = this.places.get(name);
        if(place === undefined) {
            place = this.gl.getUniformLocation(this.handle, name);
            this.places.set(name, place);
        }
        return place;
    }

    set(name: string, ...v: number[]) {
        const gl = this.gl, place = this.place(name);
        if(v.length === 1) { gl.uniform1f(place, v[0]!); }
        else if(v.length === 2) { gl.uniform2f(place, v[0]!, v[1]!); }
        else if(v.length === 3) { gl.uniform3f(place, v[0]!, v[1]!, v[2]!); }
        else { gl.uniform4f(place, v[0]!, v[1]!, v[2]!, v[3]!); }
    }

    texture(name: string, texture: WebGLTexture) {
        const gl = this.gl;
        gl.activeTexture(gl.TEXTURE0 + this.units);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(this.place(name), this.units);
        this.units += 1;
    }

    world(frame: Frame) {
        const c = frame.camera;
        this.set('camera', c.x, c.y, c.width, c.height);
        this.set('base', Math.floor(c.x), Math.floor(c.y));
        this.set('time', frame.reducedMotion ? 0 : frame.time);
        this.set('maskOrigin', frame.masks.originX, frame.masks.originY);
        this.texture('masks', frame.masks.texture);
    }

    dispose() { this.gl.deleteProgram(this.handle); }
}

export function worldTarget(kit: Toolkit, name: string, frame: Frame) { return kit.target(name, 1 / frame.scale); }

/** Ziel binden, Mischen und Tests aus. */
export function into(gl: WebGL2RenderingContext, target: Target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
}

/** Zustand fuer den naechsten Effekt aufraeumen. */
export function done(gl: WebGL2RenderingContext) {
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
}

const PROBE = HEAD + `
uniform sampler2D masks;
uniform vec4 channel;
out vec4 color;
void main() {
    ivec2 t = ivec2(gl_FragCoord.xy);
    if(any(greaterThanEqual(t, textureSize(masks, 0))) || dot(texelFetch(masks, t, 0), channel) < 0.05) { discard; }
    color = vec4(1.0);
}`;

/**
 * Fragt die Grafikkarte, ob ein Maskenkanal im Ausschnitt ueberhaupt vorkommt (Occlusion Query, ohne zu warten).
 * Die Antwort ist ein bis zwei Bilder alt; bis zur ersten gilt "vorhanden".
 */
export class Presence {
    private readonly program: Program;
    private readonly query: WebGLQuery;
    private pending = false;
    private seen = true;
    private readonly kit: Toolkit;
    private readonly channel: 0 | 1 | 2;

    constructor(kit: Toolkit, channel: 0 | 1 | 2) {
        this.kit = kit;
        this.channel = channel;
        this.program = new Program(kit, kit.fullscreen, PROBE);
        this.query = kit.gl.createQuery()!;
    }

    check(frame: Frame) {
        const gl = this.kit.gl;
        if(this.pending && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
            this.seen = Boolean(gl.getQueryParameter(this.query, gl.QUERY_RESULT));
            this.pending = false;
        }
        if(!this.pending) {
            into(gl, this.kit.target('nature-probe', 0.25));
            gl.viewport(0, 0, frame.masks.width, frame.masks.height);
            this.program.use();
            this.program.texture('masks', frame.masks.texture);
            this.program.set('channel', ...[0, 1, 2, 3].map(n => n === this.channel ? 1 : 0));
            gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, this.query);
            this.kit.drawFullscreen();
            gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
            this.pending = true;
        }
        return this.seen;
    }

    dispose() {
        this.program.dispose();
        this.kit.gl.deleteQuery(this.query);
    }
}
