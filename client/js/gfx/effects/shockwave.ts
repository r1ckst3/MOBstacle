// Schockwellen: ein Ring laeuft nach aussen und verschiebt den Boden um ganze Weltpixel. Figuren, Namen und Zahlen
// bewegen sich hoechstens um einen Weltpixel, damit sie lesbar bleiben.
import type {Effect, Frame, Shock, Target, Toolkit} from '../types.js';
import {bindTexture, copy, drawTwice} from './fight.js';

export const MAX_SHOCKS = 8;
/** Breite des Rings hinter der Front in Weltpixeln. */
const TRAIL = 18, LEAD = 5;

const VERTEX = `#version 300 es
precision highp float;
uniform vec4 uCamera;
uniform vec4 uArea;
out vec2 vWorld;
void main() {
    vWorld = mix(uArea.xy, uArea.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1));
    gl_Position = vec4((vWorld - uCamera.xy) / uCamera.zw * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vWorld;
uniform vec4 uCamera;
uniform bool uGlow;
uniform bool uBend;
uniform int uCount;
uniform vec4 uShock[${MAX_SHOCKS}];   // Mitte, Radius der Front, Kraft
uniform vec3 uTone[${MAX_SHOCKS}];
uniform sampler2D uInput;
uniform sampler2D uEntities;
out vec4 color;

vec4 pick(sampler2D image, vec2 world) {
    ivec2 size = textureSize(image, 0);
    return texelFetch(image, clamp(ivec2((world - uCamera.xy) / uCamera.zw * vec2(size)), ivec2(0), size - 1), 0);
}

void main() {
    vec2 cell = floor(vWorld) + 0.5, shift = vec2(0.0);
    vec3 light = vec3(0.0);
    // Feines 2x2-Raster statt eines weichen Verlaufs.
    float relief = 0.0, grid = mod(cell.x - 0.5 + 2.0 * mod(cell.y - 0.5, 2.0), 4.0) / 4.0;
    for(int i = 0; i < uCount; i += 1) {
        vec4 shock = uShock[i];
        vec2 away = cell - shock.xy;
        float d = length(away), behind = shock.z - d;
        if(behind > ${TRAIL}.0 || behind < -${LEAD}.0) { continue; }
        // Kamm vorn, flaches Tal dahinter.
        float wave = behind < 0.0 ? 1.0 + behind / ${LEAD}.0 : cos(behind / ${TRAIL}.0 * 4.712) * (1.0 - behind / ${TRAIL}.0);
        shift -= away / max(d, 1.0) * wave * shock.w * 7.0;
        relief += wave * shock.w * (0.45 + 0.55 * dot(away / max(d, 1.0), vec2(-0.35, -0.94)));
        float crest = behind >= 0.0 && behind < 7.0 ? (1.0 - behind / 7.0 > grid ? 0.18 : 0.04) : 0.0;
        light += uTone[i] * crest * shock.w;
    }
    // Auch viele Wellen zugleich hellen das Bild nur wenig auf.
    float peak = max(light.r, max(light.g, light.b));
    light *= 0.18 / max(0.18, peak);
    if(uGlow) {
        if(peak <= 0.01) { discard; }
        color = vec4(light * 0.4, 0.0);
        return;
    }
    vec2 bend = uBend ? floor(clamp(shift, -8.0, 8.0) + 0.5) : vec2(0.0);
    if(bend == vec2(0.0) && peak <= 0.01 && abs(relief) < 0.05) { discard; }
    bool figure = pick(uEntities, cell).a > 0.6;
    if(bend != vec2(0.0) && (figure || pick(uEntities, cell + bend).a > 0.6)) {
        bend = clamp(floor(shift * 0.25 + 0.5), -1.0, 1.0);
    }
    if(figure) { light *= 0.3; }
    vec4 old = pick(uInput, vWorld + bend);
    // Beleuchtete und abgewandte Seite der Welle, in Stufen: sichtbar auch auf glattem Boden.
    float shade = uBend && !figure ? floor(clamp(relief, -1.0, 1.0) * 5.0 + grid) / 5.0 * 0.26 : 0.0;
    color = vec4(old.rgb * (1.0 + shade) + light, old.a);
}`;

/** Radius der Front: schnell heraus, am Ende langsam. */
export function front(shock: Shock): number {
    const rest = 1 - Math.max(0, Math.min(1, shock.age));
    return shock.radius * (1 - rest * rest);
}

/** Kraft: voll am Anfang, 0 am Ende. */
export function force(shock: Shock): number {
    const rest = 1 - Math.max(0, Math.min(1, shock.age));
    return Math.max(0, Math.min(1.2, shock.strength)) * Math.pow(rest, 0.8) * Math.min(1, shock.age * 12 + 0.25);
}

export default function shockwave(): Effect {
    let gl: WebGL2RenderingContext, program: WebGLProgram | null = null, array: WebGLVertexArrayObject | null = null;
    const places: Record<string, WebGLUniformLocation | null> = {},
        shapes = new Float32Array(MAX_SHOCKS * 4), tones = new Float32Array(MAX_SHOCKS * 3);

    return {
        id: 'shockwave',
        label: 'Schockwellen',
        stage: 'add',
        minQuality: 2,

        init(kit: Toolkit): void {
            gl = kit.gl;
            program = kit.program(VERTEX, FRAGMENT);
            array = gl.createVertexArray();
            for(const name of ['uCamera', 'uArea', 'uGlow', 'uBend', 'uCount', 'uShock', 'uTone', 'uInput', 'uEntities']) {
                places[name] = gl.getUniformLocation(program, name);
            }
            gl.useProgram(program);
            gl.uniform1i(places['uInput']!, 0);
            gl.uniform1i(places['uEntities']!, 1);
        },

        draw(frame: Frame, input: Target, output: Target, glow: Target): boolean {
            if(!program) { return false; }
            const camera = frame.camera, right = camera.x + camera.width, bottom = camera.y + camera.height;
            let count = 0, x0 = right, y0 = bottom, x1 = camera.x, y1 = camera.y;
            for(const shock of frame.shocks) {
                const radius = front(shock), power = force(shock), reach = radius + LEAD + 1;
                if(power < 0.02 || shock.age >= 1 || shock.x + reach <= camera.x || shock.x - reach >= right ||
                   shock.y + reach <= camera.y || shock.y - reach >= bottom) { continue; }
                shapes.set([shock.x, shock.y, radius, power], count * 4);
                tones.set(shock.color, count * 3);
                x0 = Math.min(x0, shock.x - reach);
                y0 = Math.min(y0, shock.y - reach);
                x1 = Math.max(x1, shock.x + reach);
                y1 = Math.max(y1, shock.y + reach);
                count += 1;
                if(count === MAX_SHOCKS) { break; }
            }
            if(!count) { return false; }
            copy(gl, input, output);
            gl.useProgram(program);
            gl.bindVertexArray(array);
            gl.uniform4f(places['uCamera']!, camera.x, camera.y, camera.width, camera.height);
            gl.uniform4f(places['uArea']!, Math.max(x0, camera.x), Math.max(y0, camera.y), Math.min(x1, right), Math.min(y1, bottom));
            gl.uniform1i(places['uBend']!, frame.reducedMotion ? 0 : 1);
            gl.uniform1i(places['uCount']!, count);
            gl.uniform4fv(places['uShock']!, shapes);
            gl.uniform3fv(places['uTone']!, tones);
            bindTexture(gl, 0, input.texture);
            bindTexture(gl, 1, frame.entities);
            drawTwice(gl, places['uGlow']!, output, glow, () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4));
            gl.bindVertexArray(null);
            return true;
        },

        dispose(): void {
            if(program) {
                gl.deleteProgram(program);
                gl.deleteVertexArray(array);
            }
            program = null;
            array = null;
        }
    };
}
