// Lava: zaehe, langsam wandernde Glut auf der Flaeche und Hitzeflimmern in der Luft darueber.
import type {Effect, Toolkit} from '../types.js';
import {HEAD, Presence, Program, SCREEN, SHIFT, WORLD, done, into, worldTarget} from './nature-common.js';

// rg Verschiebung, b Glut 0..1, a Lava
const FIELD = HEAD + WORLD + SHIFT + `
uniform sampler2D image, entities;
uniform float still;
out vec4 color;

// Gluehende Farbe statt Kachelgrenze: so folgt der Rand der gezeichneten Uferlinie
bool molten(vec2 p) {
    vec3 c = at(image, p).rgb;
    return soft(p).g > 0.02 && c.r > 0.35 && c.b < c.r * 0.22 && c.g > c.r * 0.2 && c.g < c.r * 0.8;
}
float smoothNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
    vec2 p = base + floor(gl_FragCoord.xy) + 0.5, shift = vec2(0.0);
    color = vec4(pack(shift), 0.0, 0.0);
    float heat = soft(p + vec2(0.0, 6.0)).g * 0.5 + soft(p + vec2(0.0, 18.0)).g * 0.35 + soft(p + vec2(0.0, 30.0)).g * 0.25;
    if(heat < 0.02 && soft(p).g < 0.02) { return; }
    if(at(entities, p).a > 0.6 && !molten(p)) { return; }  // Figuren und Namen bleiben lesbar

    if(molten(p)) {
        // zwei gegenlaeufige Rauschfelder: Adern, die sich langsam verschieben
        float a = smoothNoise(p * vec2(0.055, 0.085) + vec2(time * 0.10, -time * 0.05));
        float b = smoothNoise(p * vec2(0.11, 0.16) - vec2(time * 0.07, time * 0.12) + 40.0);
        float vein = 1.0 - abs(a + b - 1.0) * 2.6;
        color.b = floor(clamp(vein, 0.0, 1.0) * 4.0 + 0.5) / 4.0;
        color.a = 1.0;
        shift = round(vec2(sin(p.y * 0.21 + time * 1.1 + a * 5.0), cos(p.x * 0.17 - time * 0.8 + b * 5.0)) * 1.7 * (1.0 - still));
        if(!molten(p + shift)) { shift = vec2(0.0); }
    } else {
        float wave = sin(p.y * 0.62 + time * 5.2) * 0.6 + sin(p.y * 0.27 + p.x * 0.05 + time * 3.1) * 0.5;
        shift.x = clamp(round(wave * heat * 1.3 * (1.0 - still)), -1.0, 1.0);
        if(at(entities, p + shift).a > 0.6 || !inside(p + shift)) { shift = vec2(0.0); }
    }
    color.rg = pack(shift);
}`;

const APPLY = HEAD + WORLD + SCREEN + SHIFT + `
uniform sampler2D image, field;
out vec4 color;
void main() {
    vec4 f = texelFetch(field, cellHere(field), 0);
    ivec2 size = textureSize(image, 0);
    ivec2 from = ivec2(gl_FragCoord.xy) + ivec2(round(unpack(f.rg) * vec2(size) / camera.zw));
    color = texelFetch(image, clamp(from, ivec2(0), size - 1), 0);
    // dunklere Kruste zwischen den Adern, helle Adern duerfen ueber 1 gehen
    if(f.a > 0.5) { color.rgb = color.rgb * mix(vec3(0.86, 0.68, 0.7), vec3(1.12, 1.12, 1.0), f.b) + vec3(0.10, 0.07, 0.02) * step(0.9, f.b); }
}`;

const GLOW = HEAD + WORLD + SCREEN + `
uniform sampler2D field;
out vec4 color;
void main() {
    vec4 f = texelFetch(field, cellHere(field), 0);
    if(f.a < 0.5) { discard; }
    color = vec4(vec3(1.0, 0.36, 0.05) * (0.05 + 0.16 * f.b * f.b), 0.0);  // gedimmte Glut, damit Lava nicht blendet
}`;

export default function lava(): Effect {
    let kit: Toolkit, field: Program, apply: Program, shine: Program, presence: Presence;
    return {
        id: 'lava',
        label: 'Lava und Hitzeflimmern',
        stage: 'warp',
        minQuality: 2,
        init(tools) {
            kit = tools;
            field = new Program(kit, kit.fullscreen, FIELD);
            apply = new Program(kit, kit.fullscreen, APPLY);
            shine = new Program(kit, kit.fullscreen, GLOW);
            presence = new Presence(kit, 1);
        },
        draw(frame, input, output, glow) {
            const gl = kit.gl;
            if(!presence.check(frame)) { return false; }

            const target = worldTarget(kit, 'lava-field', frame);
            into(gl, target);
            field.use();
            field.world(frame);
            field.texture('image', input.texture);
            field.texture('entities', frame.entities);
            field.set('still', frame.reducedMotion ? 1 : 0);
            kit.drawFullscreen();

            into(gl, output);
            apply.use();
            apply.world(frame);
            apply.texture('image', input.texture);
            apply.texture('field', target.texture);
            kit.drawFullscreen();

            into(gl, glow);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            shine.use();
            shine.world(frame);
            shine.texture('field', target.texture);
            kit.drawFullscreen();
            done(gl);
            return true;
        },
        dispose() {
            field.dispose();
            apply.dispose();
            shine.dispose();
            presence.dispose();
        }
    };
}
