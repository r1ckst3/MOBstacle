// Besiegte Gegner zerfallen Weltpixel fuer Weltpixel: gluehender Rand, einzelne Pixel steigen als Funken auf.
import type {Effect, Frame, Target, Toolkit} from '../types.js';
import {FIGURE_HEAD, FigurePainter, MAX_FIGURES, onScreen} from './fight.js';
import type {Margin, Spot} from './fight.js';

const MARGIN: Margin = {side: 3, top: 12, bottom: 0},
    /** Zerfallen mehr zugleich, bleiben die teuren aufsteigenden Funken weg. */
    MAX_SPARKS = 12,
    SAMPLERS = ['uInput', 'uEntities', 'uBackground', 'uForeground', 'uMasks'] as const;

// vInfo: Fortschritt, Zufall je Figur, Art (1 Boss, 2 Hologramm), Funken an
const FRAGMENT = FIGURE_HEAD + `
uniform sampler2D uBackground;
uniform sampler2D uForeground;
uniform sampler2D uMasks;
uniform vec4 uMaskArea;

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031 + vInfo.y);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Wann der Weltpixel zerfaellt (0 zuerst, 1 zuletzt): zusammenhaengende Flecken mit rauem Rand, eher von oben nach unten.
float moment(vec2 cell) {
    vec2 q = cell - floor(vRect.xy);
    bool boss = abs(vInfo.z - 1.0) < 0.5;
    float patches = noise(q / (boss ? 8.0 : 5.0) + 7.0), grain = hash(boss ? floor(q / 2.0) : q);
    return clamp((patches - 0.12) * 0.72 + grain * 0.24 + q.y / vRect.w * 0.18, 0.0, 1.0);
}
// Von hell ueber die Glutfarbe zu dunkel; Bosse gluehen violett.
vec3 ember(float heat) {
    vec3 hot = abs(vInfo.z - 1.0) < 0.5 ? vec3(1.15, 0.86, 1.35) : vec3(1.3, 0.96, 0.46),
         mid = abs(vInfo.z - 1.0) < 0.5 ? vec3(0.8, 0.34, 1.12) : vec3(1.15, 0.52, 0.12),
         low = abs(vInfo.z - 1.0) < 0.5 ? vec3(0.33, 0.1, 0.52) : vec3(0.52, 0.14, 0.06);
    if(vInfo.z > 1.5) { hot = vec3(0.85, 1.15, 1.35); mid = vec3(0.3, 0.7, 1.2); low = vec3(0.07, 0.2, 0.55); }
    return heat > 0.5 ? mix(mid, hot, heat * 2.0 - 1.0) : mix(low, mid, heat * 2.0);
}
bool solid(vec2 cell) { return entity(cell).a > 0.97; }

// Funke, der von einem zerfallenen Pixel weiter unten hierher gestiegen ist; Hitze 0 = keiner.
float spark(vec2 cell, float progress) {
    bool boss = abs(vInfo.z - 1.0) < 0.5;
    float life = boss ? 0.4 : 0.34;
    for(int k = 1; k <= 12; k += 1) {
        vec2 from = cell + vec2(floor(sin(float(k) * 0.55 + vInfo.y * 6.0) * 1.8 + 0.5), k);
        float age = progress - moment(from);
        if(age <= 0.0 || age > life) { continue; }
        float pick = hash(from + 41.0);
        if(pick > (boss ? 0.6 : 0.5)) { continue; }
        if(int(age * mix(16.0, 42.0, pick * 2.0)) != k) { continue; }
        if(solid(from) && owned(from)) { return 1.0 - age / life; }
    }
    return 0.0;
}

void main() {
    vec2 cell = floor(vWorld), uv = (vWorld - uCamera.xy) / uCamera.zw;
    vec4 front = texelFetch(uForeground, ivec2(uv * vec2(textureSize(uForeground, 0))), 0);
    if(front.a > 0.97) { discard; }
    // Bei 0.82 ist die Figur ganz weg, danach verglimmen nur noch die Funken.
    float progress = vInfo.x / 0.82, width = (abs(vInfo.z - 1.0) < 0.5 ? 0.17 : 0.13) * min(1.0, vInfo.x * 8.0);
    vec4 self = entity(cell);
    // Vergroesserte Bosse liegen nicht im Raster: ihr Umriss kann einen Weltpixel anschneiden.
    self.a = max(self.a, texelFetch(uEntities, ivec2(uv * vec2(textureSize(uEntities, 0))), 0).a);
    bool own = owned(cell), gone = false;
    vec3 light = vec3(0.0);
    float cover = 0.0, char_ = 0.0;

    if(own && self.a > 0.97) {
        float left = moment(cell) - progress;
        if(left > width * 2.0) { discard; }
        // Ueber Wasser und Lava liegt das bewegte Bild in derselben Ebene, darunter waere ein Loch.
        vec2 tile = floor((cell + 0.5) / 16.0) - uMaskArea.xy;
        if(all(greaterThanEqual(tile, vec2(0.0))) && all(lessThan(tile, uMaskArea.zw)) &&
           max(texelFetch(uMasks, ivec2(tile), 0).r, texelFetch(uMasks, ivec2(tile), 0).g) > 0.5) { discard; }
        if(lettering(cell)) { discard; }
        gone = left <= 0.0;
        if(!gone) {
            // Erst verkohlt der Pixel, dann glueht er auf: so ist der Rand auch auf hellem Boden zu sehen.
            float heat = 1.0 - left / width;
            char_ = clamp(heat + 1.0, 0.0, 1.0) * 0.4;
            light = ember(max(heat, 0.0));
            cover = smoothstep(0.0, 0.35, heat);
        }
    }
    if(vInfo.w > 0.5 && (gone || self.a <= 0.97)) {
        float heat = spark(cell, progress);
        if(heat > 0.0) { light = ember(heat * 0.85); cover = min(1.0, heat * 2.5) * smoothstep(1.0, 0.85, vInfo.x); }
    }
    cover *= 1.0 - front.a;
    if(uGlow) {
        if(cover <= 0.0) { discard; }
        color = vec4(light * cover * 0.3, 0.0);
        return;
    }
    vec4 old = texelFetch(uInput, ivec2(uv * vec2(textureSize(uInput, 0))), 0);
    vec3 result = old.rgb;
    // Der weiche Schatten unter den Fuessen verschwindet mit.
    float open = gone ? 1.0 : own && self.a > 0.02 && self.a <= 0.97 && cell.y > vRect.y + vRect.w * 0.6 ? smoothstep(0.1, 0.9, progress) : 0.0;
    if(open <= 0.0 && cover <= 0.0 && char_ <= 0.0) { discard; }
    result *= 1.0 - char_ * (1.0 - front.a);
    if(open > 0.0) {
        vec3 ground = texelFetch(uBackground, ivec2(uv * vec2(textureSize(uBackground, 0))), 0).rgb;
        result = mix(result, ground * (1.0 - front.a) + front.rgb, open);
    }
    color = vec4(mix(result, light, cover), old.a);
}`;

export default function dissolve(): Effect {
    let painter: FigurePainter | null = null, area: WebGLUniformLocation | null = null, gl: WebGL2RenderingContext;

    return {
        id: 'dissolve',
        label: 'Gegner zerfallen',
        stage: 'warp',
        minQuality: 1,

        init(kit: Toolkit): void {
            gl = kit.gl;
            painter = new FigurePainter(kit, FRAGMENT, MARGIN, SAMPLERS);
            area = painter.uniform('uMaskArea');
        },

        draw(frame: Frame, input: Target, output: Target, glow: Target): boolean {
            if(!painter) { return false; }
            const spots: Spot[] = [], sparks = !frame.reducedMotion && frame.figures.filter(figure => figure.dissolve > 0).length <= MAX_SPARKS ? 1 : 0;
            for(const figure of frame.figures) {
                if(figure.dissolve > 0 && onScreen(frame, figure, MARGIN)) {
                    const boss = figure.kind === 'boss' ? 1 : 0;
                    spots.push({figure, info: [Math.min(1, figure.dissolve), Math.abs(figure.id * 0.6180339) % 1, figure.holo ? 2 : boss, sparks]});
                    if(spots.length === MAX_FIGURES) { break; }
                }
            }
            if(!spots.length) { return false; }
            const masks = frame.masks;
            painter.use();
            gl.uniform4f(area, masks.originX, masks.originY, masks.width, masks.height);
            painter.draw(frame, spots, frame.figures.filter(figure => !(figure.dissolve > 0)),
                [input.texture, frame.entities, frame.background, frame.foreground, masks.texture], input, output, glow);
            return true;
        },

        dispose(): void {
            painter?.dispose();
            painter = null;
        }
    };
}
