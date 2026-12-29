// Leuchten: nur Feuer, Lava und was die Effekte nach `glow` schreiben. Heller Sand, Wege oder Schrift bleiben ruhig.
import Shader from '../shader.js';
import type {Effect, Frame, Target, Toolkit} from '../types.js';

// Feuerfarben erkennen (viel Rot, kaum Blau) und alles, was ueber 1 hinausgeht.
const PICK = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image, glow;
uniform vec2 texel;
uniform float amount;
out vec4 color;
vec3 pick(vec2 at) {
    vec3 c = texture(image, at).rgb;
    float fire = smoothstep(0.5, 0.8, c.r - c.b) * smoothstep(0.78, 1.0, c.r) * smoothstep(0.15, 0.4, c.g);
    return min(c, 1.0) * fire * amount + clamp(c - 1.0, 0.0, 2.0) * 0.5;
}
void main() {
    vec3 sum = pick(uv + texel * vec2(-0.5, -0.5)) + pick(uv + texel * vec2(0.5, -0.5)) + pick(uv + texel * vec2(-0.5, 0.5)) + pick(uv + texel * vec2(0.5, 0.5));
    color = vec4(sum * 0.25 + min(texture(glow, uv).rgb, 4.0), 1.0);
}`;

const DOWN = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
uniform vec2 texel;
out vec4 color;
void main() {
    vec3 sum = texture(image, uv).rgb * 4.0;
    sum += texture(image, uv - texel).rgb + texture(image, uv + texel).rgb;
    sum += texture(image, uv + vec2(texel.x, -texel.y)).rgb + texture(image, uv + vec2(-texel.x, texel.y)).rgb;
    color = vec4(sum / 8.0, 1.0);
}`;

const UP = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
uniform vec2 texel;
uniform float gain;
out vec4 color;
void main() {
    vec2 t = texel * 0.5;
    vec3 sum = texture(image, uv + vec2(-t.x * 2.0, 0.0)).rgb + texture(image, uv + vec2(t.x * 2.0, 0.0)).rgb +
        texture(image, uv + vec2(0.0, -t.y * 2.0)).rgb + texture(image, uv + vec2(0.0, t.y * 2.0)).rgb;
    sum += 2.0 * (texture(image, uv - t).rgb + texture(image, uv + t).rgb + texture(image, uv + vec2(t.x, -t.y)).rgb + texture(image, uv + vec2(-t.x, t.y)).rgb);
    color = vec4(sum / 12.0 * gain, 0.0);
}`;

// Das Bild selbst wird Pixel fuer Pixel uebernommen; helle Stellen laufen durch das Leuchten nicht zu.
const LAY = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image, bloom;
uniform float strength;
out vec4 color;
void main() {
    vec4 c = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
    vec3 light = texture(bloom, uv).rgb * strength;
    // Schein nur dort, wo es dunkler ist: Lava und Feuer selbst behalten Farbton und Zeichnung
    color = vec4(c.rgb + light * (1.0 - 0.85 * min(1.0, max(c.r, max(c.g, c.b)))), c.a);
}`;

export default function bloom(): Effect {
    let kit: Toolkit, pick: Shader, down: Shader, up: Shader, lay: Shader;
    return {
        id: 'bloom',
        label: 'Leuchten',
        stage: 'post',
        minQuality: 1,
        init(tools) {
            kit = tools;
            pick = new Shader(kit, PICK);
            down = new Shader(kit, DOWN);
            up = new Shader(kit, UP);
            lay = new Shader(kit, LAY);
        },
        draw(frame: Frame, input: Target, output: Target, glow: Target) {
            const gl = kit.gl, first = frame.quality === 1 ? 0.25 : 0.5, count = frame.quality === 1 ? 3 : frame.quality === 2 ? 4 : 5,
                levels = Array.from({length: count}, (_, n) => kit.target('bloom-' + n, first / 2 ** n));
            pick.run(levels[0]!, {image: input.texture, glow: glow.texture},
                {texel: [1 / levels[0]!.width, 1 / levels[0]!.height], amount: 0.22 + 0.4 * Math.max(frame.night, frame.indoors ? 0.5 : 0)});
            for(let n = 1; n < count; n += 1) {
                const from = levels[n - 1]!;
                down.run(levels[n]!, {image: from.texture}, {texel: [1 / from.width, 1 / from.height]});
            }
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            for(let n = count - 1; n > 0; n -= 1) {
                const from = levels[n]!;
                up.run(levels[n - 1]!, {image: from.texture}, {texel: [1 / from.width, 1 / from.height], gain: 0.7});
            }
            gl.disable(gl.BLEND);
            lay.run(output, {image: input.texture, bloom: levels[0]!.texture}, {strength: 0.6});
            return true;
        },
        dispose() { [pick, down, up, lay].forEach(shader => shader?.dispose()); }
    };
}
