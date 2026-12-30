// Farbstimmung: Tag, Abend- und Morgenrot, Nacht, Regen, Hoehle und Boss. Laeuft der Effekt `light` nicht, dunkelt
// dieser hier auch die Nacht ab und laesst die Lichter Loecher hineinbrennen (wie nightfx.ts, aber in Weltpixeln).
import Shader, {BAYER} from '../shader.js';
import type {Effect, Frame, Light, Target, Toolkit} from '../types.js';

export const MAX_POOLS = 16;

const POOLS = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
uniform vec4 camera;
uniform vec4 lights[${MAX_POOLS}];
uniform vec4 tints[${MAX_POOLS}];
uniform int count;
out vec4 color;
${BAYER}
void main() {
    vec2 p = floor(camera.xy + uv * camera.zw) + 0.5;
    float closed = 1.0, grain = bayer(p);
    vec3 shine = vec3(0.0);
    for(int i = 0; i < count; i += 1) {
        float d = distance(p, lights[i].xy) / lights[i].z;
        if(d >= 1.0) { continue; }
        float t = max(0.0, (d - 0.15) / 0.85), open = t < 0.6 ? 1.0 - t * 0.5833 : (1.0 - t) * 1.625;
        closed *= 1.0 - min(1.0, open * lights[i].w);
        shine += tints[i].rgb * max(0.0, 1.0 - d * 1.25);
    }
    // Stufen je Weltpixel, dazwischen gerastert
    color = vec4(floor(shine * 28.0 + grain) / 28.0, floor((1.0 - closed) * 12.0 + grain) / 12.0);
}`;

const GRADE = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
uniform sampler2D image, pools;
uniform vec4 camera;
uniform vec4 mood;      // Nacht, Boss, drinnen, Regen
uniform vec4 day;       // Sonnenfarbe, Staerke
uniform vec2 extra;     // Gewitter, Blitz
uniform float veiled;   // 1: Nachtschleier hier zeichnen
out vec4 color;
${BAYER}
void main() {
    vec4 source = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
    vec3 c = source.rgb;
    float night = mood.x, boss = mood.y, inside = mood.z, rain = mood.w, dusk = 4.0 * night * (1.0 - night);
    if(veiled > 0.5) {
        ivec2 size = textureSize(pools, 0);
        vec4 pool = texelFetch(pools, clamp(ivec2(uv * vec2(size)), ivec2(0), size - 1), 0);
        float open = min(pool.a, 1.0), veil = mix(0.72, 0.62, uv.y) * night * (1.0 - open);
        c = mix(c, mix(vec3(0.024, 0.04, 0.19), vec3(0.07, 0.03, 0.17), uv.y), veil);
        c += pool.rgb * (0.05 + 0.4 * source.rgb);
    }
    // Tag: Sonnenfarbe; Daemmerung: warm in den Lichtern, violett in den Schatten; Nacht: kuehle Schatten
    float light = dot(c, vec3(0.3, 0.59, 0.11));
    c *= mix(vec3(1.0), day.rgb * 1.05, 0.45 * day.a);
    c *= mix(vec3(1.0), mix(vec3(0.94, 0.86, 1.06), vec3(1.12, 0.98, 0.82), smoothstep(0.1, 0.6, light)), 0.5 * dusk);
    c *= mix(vec3(1.0), mix(vec3(0.84, 0.95, 1.18), vec3(1.04, 1.0, 0.95), smoothstep(0.05, 0.5, light)), 0.6 * night);
    c *= mix(vec3(1.0), vec3(0.93, 0.97, 1.03), 0.7 * inside * (1.0 - night));
    c *= mix(vec3(1.0), vec3(0.88, 0.95, 1.04), 0.6 * rain + 0.4 * extra.x);
    // Boss: Farben ziehen sich zurueck, Rot bleibt stehen
    light = dot(c, vec3(0.3, 0.59, 0.11));
    float red = smoothstep(0.15, 0.45, c.r - max(c.g, c.b));
    c = mix(vec3(light), c, 1.0 + 0.07 * (1.0 - rain) - 0.18 * rain - 0.3 * boss * (1.0 - red));
    c *= mix(vec3(1.0), vec3(1.05, 0.93, 0.95), boss);
    // Kontrast um ein mittleres Grau
    c = max(vec3(0.0), (c - 0.4) * (1.0 + 0.05 + 0.07 * boss + 0.03 * inside) + 0.4);
    // Rand abdunkeln, in Weltpixeln gerastert
    vec2 q = uv - 0.5;
    float edge = smoothstep(0.32, 0.98, dot(q, q) * 2.0 + abs(q.x * q.y) * 1.5), grain = bayer(floor(camera.xy + uv * camera.zw));
    float shade = edge * (0.12 + 0.1 * night + 0.14 * inside + 0.26 * boss);
    c *= 1.0 - floor(shade * 40.0 + grain) / 40.0;
    c += vec3(0.05, 0.06, 0.08) * extra.y;
    // Helligkeiten ueber 0.9 weich auslaufen lassen, statt sie abzuschneiden
    vec3 over = max(c - 0.9, 0.0);
    color = vec4(min(c, 0.9) + 0.1 * (1.0 - exp(-over / 0.1)), source.a);
}`;

/** Die wichtigsten Lichter, die ins Bild reichen: grosse, helle, nahe zuerst. */
export function pickPools(frame: Pick<Frame, 'lights' | 'camera'>, limit: number): Light[] {
    const c = frame.camera, x = c.x + c.width / 2, y = c.y + c.height / 2,
        weight = (light: Light) => light.intensity * light.radius / (60 + Math.hypot(light.x - x, light.y - y));
    return frame.lights.filter(light => light.x + light.radius > c.x && light.y + light.radius > c.y && light.x - light.radius < c.x + c.width &&
        light.y - light.radius < c.y + c.height).sort((a, b) => weight(b) - weight(a)).slice(0, limit);
}

export default function grade(): Effect {
    let kit: Toolkit, pools: Shader, final: Shader;
    const places = new Float32Array(MAX_POOLS * 4), tints = new Float32Array(MAX_POOLS * 4);
    return {
        id: 'grade',
        label: 'Tag, Nacht und Boss-Stimmung',
        stage: 'post',
        minQuality: 1,
        init(tools) {
            kit = tools;
            pools = new Shader(kit, POOLS);
            final = new Shader(kit, GRADE);
        },
        draw(frame: Frame, input: Target, output: Target) {
            const gl = kit.gl, c = frame.camera, camera = [c.x, c.y, c.width, c.height], veiled = !frame.nightDone && frame.night > 0,
                map = kit.target('grade-pools', 1 / frame.scale), {weather, sun} = frame;
            if(veiled) {
                const chosen = pickPools(frame, frame.quality === 1 ? 10 : MAX_POOLS);
                chosen.forEach((light, i) => {
                    const beat = light.flicker && !frame.reducedMotion ? 1 + 0.025 * Math.sin(frame.time * 5.1 + light.x) + 0.012 * Math.sin(frame.time * 11.3 + light.y) : 1,
                        power = Math.min(1.2, light.intensity);
                    places.set([light.x, light.y, light.radius * beat, power], i * 4);
                    tints.set([light.color[0] * power * frame.night * 0.55, light.color[1] * power * frame.night * 0.55, light.color[2] * power * frame.night * 0.55, 0], i * 4);
                });
                pools.prepare(map, {}, {camera});
                gl.uniform4fv(pools.at('lights'), places);
                gl.uniform4fv(pools.at('tints'), tints);
                gl.uniform1i(pools.at('count'), chosen.length);
                kit.drawFullscreen();
            }
            final.run(output, {image: input.texture, pools: map.texture}, {
                camera, mood: [frame.cave ? 0 : frame.night, frame.boss, frame.indoors ? 1 : 0, weather.rain], day: [...sun.color, sun.strength],
                extra: [weather.storm, frame.reducedMotion ? 0 : weather.flash], veiled: veiled ? 1 : 0
            });
            return true;
        },
        dispose() { [pools, final].forEach(shader => shader?.dispose()); }
    };
}
