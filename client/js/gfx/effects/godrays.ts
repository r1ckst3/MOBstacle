// Lichtstrahlen: nachts Kegel aus Fenstern und Hoehlen, tags schraege Sonnenbahnen, die Kronen und Daecher aussparen.
// Gerechnet in Weltpixeln (gestuft und gerastert), dann in einem Zug auf das Bild gelegt.
import type {Effect, Frame, Target, Toolkit} from '../types.js';
import {BAYER, HEAD, Pass, choose, plain, release, sampler} from './light.js';

const MAX_BEAMS = 12;

const RAYS = HEAD + `
uniform sampler2D foreground;
uniform vec2 size;
uniform vec4 beams[${MAX_BEAMS}];
uniform vec4 ways[${MAX_BEAMS}];
uniform vec4 tint[${MAX_BEAMS}];
uniform int beamCount, taps;
uniform float time, sun;
uniform vec2 sunWay;
uniform vec3 sunColor;
` + BAYER + `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wave(float x) {
    float i = floor(x), f = x - i;
    return mix(hash(vec2(i, 7.)), hash(vec2(i + 1., 7.)), f * f * (3. - 2. * f));
}
void main() {
    vec2 p = origin + floor(uv * size) + .5;
    vec3 sum = vec3(0.);
    // Staub: je Feld ein Weltpixel, der langsam nach unten treibt
    vec2 drift = p - vec2(sin(time * .3) * 3., time * 4.), field = floor(drift / 11.), spot = floor(vec2(hash(field), hash(field + 31.)) * 11.);
    float mote = all(equal(floor(drift - field * 11.), spot)) ? step(.55, hash(field + 5.)) : 0.;
    for(int i = 0; i < beamCount; i += 1) {
        vec2 away = p - beams[i].xy, way = ways[i].xy;
        float along = dot(away, way), reach = beams[i].z;
        if(along <= 0. || along >= reach) { continue; }
        float across = dot(away, vec2(-way.y, way.x)), wide = ways[i].z + along * .38, side = abs(across) / wide;
        if(side >= 1.) { continue; }
        float streak = .65 + .35 * wave(across / wide * 3. + ways[i].w + time * .12),
            power = (1. - smoothstep(.45, 1., side)) * pow(1. - along / reach, 1.4) * smoothstep(0., 5., along) * streak;
        sum += tint[i].rgb * power * (1. + mote * 1.6);
    }
    if(sun > 0.) {
        float at = dot(p, vec2(sunWay.y, -sunWay.x)), open = 0., bands;
        bands = smoothstep(.45, .95, wave(at / 34. + time * .02) * .65 + wave(at / 13. - time * .03 + 40.) * .35);
        if(bands > 0.) {
            // gegen das Licht zurueck: Kronen und Daecher halten die Bahn auf
            for(int i = 0; i < taps; i += 1) {
                vec2 q = p - sunWay * (float(i) + bayer(p)) * 72. / float(taps);
                open += 1. - textureLod(foreground, (q - camera.xy) / camera.zw, 0.).a;
            }
            open /= float(taps);
            sum += sunColor * sun * bands * open * open * (1. - smoothstep(0., .85, uv.y)) * (1. + mote);
        }
    }
    color = vec4(floor(sum * 36. + bayer(p)) / 36., 1.);
}`;

const LAY = HEAD + `
uniform sampler2D scene, rays;
uniform vec2 size;
uniform float share;
void main() {
    vec4 image = textureLod(scene, uv, 0.);
    vec3 ray = texelFetch(rays, ivec2(clamp(floor(uv * camera.zw + camera.xy - origin), vec2(0.), size - 1.)), 0).rgb;
    // weich aufhellen: helle Stellen und Schrift laufen nicht zu
    color = share > 0. ? vec4(ray * share, 0.) : vec4(image.rgb + ray * max(vec3(.15), 1. - .75 * image.rgb), image.a);
}`;

class GodRays implements Effect {
    readonly id = 'godrays';
    readonly label = 'Lichtstrahlen';
    readonly stage = 'add' as const;
    readonly minQuality = 2 as const;
    private kit: Toolkit | null = null;
    private near!: WebGLSampler;
    private rays!: Pass;
    private lay!: Pass;
    private readonly beams = new Float32Array(MAX_BEAMS * 4);
    private readonly ways = new Float32Array(MAX_BEAMS * 4);
    private readonly tint = new Float32Array(MAX_BEAMS * 4);

    init(kit: Toolkit): void {
        this.kit = kit;
        this.near = sampler(kit.gl, kit.gl.NEAREST);
        this.rays = new Pass(kit, RAYS);
        this.lay = new Pass(kit, LAY);
    }

    draw(frame: Frame, input: Target, output: Target, glow: Target): boolean {
        const kit = this.kit;
        if(!kit || frame.quality < 2) { return false; }
        const camera = frame.camera, sun = frame.indoors ? 0 : frame.sun.strength * (1 - frame.night) * 0.34;
        let count = 0;
        if(frame.night > 0.02) {
            const sources = frame.lights.filter(light => light.direction && (light.kind === 'window' || light.kind === 'cave'));
            for(const {light, weight} of choose({...frame, lights: sources}, MAX_BEAMS)) {
                const [x, y] = light.direction!, length = Math.hypot(x, y) || 1, cave = light.kind === 'cave',
                    power = (cave ? 0.42 : 0.6) * frame.night * light.intensity * weight;
                this.beams.set([light.x, light.y, light.radius * (cave ? 1.25 : 1.1), 0], count * 4);
                this.ways.set([x / length, y / length, cave ? 11 : 5, (light.x * 0.37 + light.y * 0.11) % 50], count * 4);
                this.tint.set([light.color[0] * power, light.color[1] * power, light.color[2] * power, 0], count * 4);
                count += 1;
            }
        }
        if(!count && sun <= 0.005) { return false; }

        const gl = kit.gl, target = kit.target('godrays', 1 / frame.scale), rays = this.rays, lay = this.lay, near = this.near,
            originX = Math.floor(camera.x), originY = Math.floor(camera.y), width = target.width, height = target.height,
            // Sonnenbahnen fallen im Bild immer von oben, seitlich geneigt nach dem Sonnenstand
            lean = Math.max(-0.9, Math.min(0.9, frame.sun.direction[0])), slant = Math.abs(lean) < 0.3 ? (lean < 0 ? -0.3 : 0.3) : lean,
            size = Math.hypot(slant, 1);
        plain(gl);
        rays.use(target.framebuffer, width, height, {foreground: [frame.foreground, near]});
        rays.place(frame, originX, originY, width, height);
        gl.uniform4fv(rays.at('beams'), this.beams);
        gl.uniform4fv(rays.at('ways'), this.ways);
        gl.uniform4fv(rays.at('tint'), this.tint);
        gl.uniform1i(rays.at('beamCount'), count);
        gl.uniform1i(rays.at('taps'), frame.quality > 2 ? 12 : 6);
        gl.uniform1f(rays.at('time'), frame.reducedMotion ? 0 : frame.time % 3600);
        gl.uniform1f(rays.at('sun'), sun);
        gl.uniform2f(rays.at('sunWay'), slant / size, 1 / size);
        gl.uniform3fv(rays.at('sunColor'), frame.sun.color);
        kit.drawFullscreen();

        lay.use(output.framebuffer, output.width, output.height, {scene: [input.texture, near], rays: [target.texture, near]});
        lay.place(frame, originX, originY, width, height);
        gl.uniform1f(lay.at('share'), 0);
        kit.drawFullscreen();
        // nur die Kegel der Nacht duerfen in den Bloom, Sonnenbahnen wuerden das ganze Bild aufhellen
        if(count) {
            lay.use(glow.framebuffer, glow.width, glow.height, {scene: [input.texture, near], rays: [target.texture, near]});
            gl.uniform1f(lay.at('share'), 0.35);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            kit.drawFullscreen();
            gl.disable(gl.BLEND);
        }
        release(gl, 2);
        return true;
    }

    dispose(): void {
        if(!this.kit) { return; }
        this.rays.dispose();
        this.lay.dispose();
        this.kit.gl.deleteSampler(this.near);
        this.kit = null;
    }
}

export default function godrays(): Effect { return new GodRays(); }
