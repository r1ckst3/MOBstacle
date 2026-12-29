// Wind: Kronen, Buesche und Gras schwanken in ganzen Weltpixeln, bei Regen staerker, im Gewitter biegen Boeenwellen
// sie durch. Die oberen Aeste toter Baeume (DEAD in ../tiles.ts) wiegen sich leicht.
import type {Effect, Frame, Toolkit} from '../types.js';
import {HEAD, Presence, Program, SCREEN, SHIFT, WORLD, done, into, worldTarget} from './nature-common.js';

// Je Weltpixel: rg Verschiebung, b hohe Kacheln verschieben, a Boden verschieben. Bewegt wird nur, was Pflanze
// ist; Staemme (braun), Waende und Daecher bleiben stehen und werden auch nie als Quelle benutzt.
// Boden und hohe Kacheln brauchen dieselbe Verschiebung: die linke Spalte einer Krone liegt auf dem Boden.
const FIELD = HEAD + WORLD + SHIFT + `
uniform sampler2D background, foreground;
uniform float phase, lean, sway, flutter, surge, side;
out vec4 color;

bool brown(vec3 c) { return c.r > c.g * 1.06; }
bool fixedTop(vec2 p, vec4 top) { return top.a > 0.5 && (tileOf(p).b < 0.5 || brown(top.rgb)); }
// Toter Baum: Hoehe der Kachel-Oberkante ueber dem Stamm, sonst 0
float dead(vec2 p) { float b = tileOf(p).b; return b < 0.5 ? b * 255.0 : 0.0; }
// nur in seinen Kacheln zaehlt die Farbe: blaugruenes Holz, nicht der Sand, die Asche oder die Wiese darunter
bool twig(vec2 p, vec4 c) { return dead(p) > 0.0 && c.a > 0.5 && c.g > c.r * 1.15 && c.b > c.g * 0.92; }
// weiche Pflanzenmaske ohne die toten Baeume
float leaf(ivec2 t) { return step(0.5, tileAt(t).b); }
float leaves(vec2 world) {
    vec2 g = world / 16.0 - maskOrigin - 0.5, f = fract(g);
    ivec2 i = ivec2(floor(g));
    return mix(mix(leaf(i), leaf(i + ivec2(1, 0)), f.x), mix(leaf(i + ivec2(0, 1)), leaf(i + ivec2(1, 1)), f.x), f.y);
}
float gusts(vec2 p) { return 0.6 * sin(p.x * 0.031 + p.y * 0.012 - phase) + 0.4 * sin(p.x * 0.013 - p.y * 0.041 - phase * 0.63 + 1.7); }
// Boeenwelle: breite Front, die mit dem Wind ueber den Bildschirm laeuft
float front(vec2 p) { return smoothstep(-0.1, 1.0, sin(side * p.x * 0.019 + p.y * 0.007 - phase * 0.6)); }

// Aeste bewegen sich nur waagerecht und nur sie selbst: der Boden bleibt liegen
void branches(vec2 p, float height) {
    float a = clamp((height - mod(floor(p.y), 16.0)) / 40.0, 0.0, 1.0);
    float move = (lean * 0.3 + gusts(p * vec2(0.35, 1.0)) * sway * 0.65 + surge * front(p) * 0.25) * a;
    vec2 far = vec2(-side * clamp(round(move), -3.0, 3.0), 0.0), q = p + far;
    if(far.x == 0.0 || !inside(q)) { return; }
    vec4 top = at(foreground, p), over = at(foreground, q);
    // Grabstein, Fels oder Dach davor und als Quelle: bleibt stehen
    if(top.a > 0.5 && !twig(p, top) || over.a > 0.5 && !twig(q, over)) { return; }
    if(twig(q, at(background, q))) { color = vec4(pack(far), 1.0, 1.0); return; }
    if(over.a > 0.5) { color = vec4(pack(far), 1.0, 0.0); return; }
    if(twig(p, at(background, p))) {
        // der Ast steht im Boden-Bild: die Luecke mit dem naechsten Boden derselben Zeile fuellen
        for(float k = 1.0; k <= 12.0; k += 1.0) {
            vec2 r = p + vec2(k, 0.0), l = p - vec2(k, 0.0);
            if(at(foreground, r).a <= 0.5 && !twig(r, at(background, r))) { color = vec4(pack(r - p), 1.0, 1.0); return; }
            if(at(foreground, l).a <= 0.5 && !twig(l, at(background, l))) { color = vec4(pack(l - p), 1.0, 1.0); return; }
        }
    } else if(top.a > 0.5) { color = vec4(pack(far), 1.0, 0.0); }
}
bool meadow(vec2 p) {
    vec3 c = at(background, p).rgb;
    vec4 tile = tileOf(p);
    // unter Felsen ist der Boden leer; Wiese neben der Pflanze darf mit, sonst endet die Krone an der Kachelkante
    return !brown(c) && c.g > 0.02 && (tile.b > 0.5 || tile.a < 0.5 && c.g > c.r && c.g > c.b);
}

void main() {
    vec2 p = base + floor(gl_FragCoord.xy) + 0.5;
    color = vec4(pack(vec2(0.0)), 0.0, 0.0);
    // ein Ast darf bis in die Nachbarkachel schwingen
    float wood = max(dead(p), max(dead(p - vec2(3.0, 0.0)), dead(p + vec2(3.0, 0.0))));
    float here = leaves(p);
    if(here < 0.02) {
        if(wood > 0.0) { branches(p, wood); }
        return;
    }
    // hoeher ueber dem Fusspunkt schwingt mehr
    float tall = here * (0.35 + 0.35 * leaves(p + vec2(0.0, 16.0)) + 0.3 * leaves(p + vec2(0.0, 32.0)));
    float shiver = flutter * sin(p.x * 0.45 + p.y * 0.6 - phase * 4.3);
    float move = (lean + gusts(p) * sway + shiver + surge * front(p)) * tall;

    vec4 top = at(foreground, p);
    if(fixedTop(p, top)) { return; }
    vec2 far = vec2(-side * round(move), round(abs(move) * 0.3));
    for(int tries = 0; tries < 3 && far != vec2(0.0); tries++) {
        vec2 q = p + far;
        vec4 over = at(foreground, q);
        if(inside(q) && !fixedTop(q, over)) {
            bool low = meadow(q) && (top.a > 0.5 || meadow(p));
            // Krone geht weg: nur wenn daneben etwas Gruenes nachrueckt
            if(low || over.a > 0.5) { color = vec4(pack(far), 1.0, low ? 1.0 : 0.0); return; }
        }
        far = trunc(far * 0.5);   // Quelle ist Stamm oder Dach: kleinerer Schritt, sonst stehen bleiben
    }
}`;

// Boden und Kronen verschieben sich, die Figurenebene dazwischen bleibt unberuehrt: schwingt eine Krone zur
// Seite, kommt die Figur dahinter unverzerrt zum Vorschein.
const APPLY = HEAD + WORLD + SCREEN + SHIFT + `
uniform sampler2D image, field, background, entities, foreground;
out vec4 color;
vec4 take(sampler2D layer, vec2 shift) {
    ivec2 size = textureSize(layer, 0);
    return texelFetch(layer, clamp(ivec2((uv + shift / camera.zw) * vec2(size)), ivec2(0), size - 1), 0);
}
vec3 stack(vec3 low, vec4 middle, vec4 top) { return (low * (1.0 - middle.a) + middle.rgb) * (1.0 - top.a) + top.rgb; }
void main() {
    vec4 f = texelFetch(field, cellHere(field), 0);
    vec2 shift = unpack(f.rg);
    color = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
    if(f.b < 0.5) { return; }
    vec4 middle = take(entities, vec2(0.0));
    vec3 was = stack(take(background, vec2(0.0)).rgb, middle, take(foreground, vec2(0.0)));
    vec3 now = stack(take(background, shift * step(0.5, f.a)).rgb, middle, take(foreground, shift));
    color.rgb = max(color.rgb + now - was, 0.0);   // was andere Effekte schon veraendert haben, bleibt erhalten
}`;

/** Staerke 0..1 aus Wetter und gemeldetem Wind (60 Weltpixel je Sekunde gelten als frische Brise). */
export function windForce(weather: Frame['weather']) {
    return Math.min(1, 0.22 + 0.33 * weather.rain + 0.6 * weather.storm + Math.min(0.25, Math.abs(weather.wind) / 240));
}

export default function wind(): Effect {
    let kit: Toolkit, field: Program, apply: Program, presence: Presence, phase = 0;
    return {
        id: 'wind',
        label: 'Wind in Bäumen und Gras',
        stage: 'warp',
        minQuality: 2,
        init(tools) {
            kit = tools;
            field = new Program(kit, kit.fullscreen, FIELD);
            apply = new Program(kit, kit.fullscreen, APPLY);
            presence = new Presence(kit, 2);
        },
        draw(frame, input, output) {
            const gl = kit.gl, force = windForce(frame.weather);
            // aufsummiert statt time * Tempo: ein Wetterwechsel laesst die Kronen nicht springen
            phase = (phase + frame.dt * (0.9 + 3.6 * force)) % (Math.PI * 2000);
            if(frame.reducedMotion || frame.indoors || !presence.check(frame)) { return false; }

            const target = worldTarget(kit, 'wind-field', frame);
            into(gl, target);
            field.use();
            field.world(frame);
            field.texture('background', frame.background);
            field.texture('foreground', frame.foreground);
            field.set('phase', phase);
            field.set('lean', Math.max(0, force - 0.3) * 2.4);
            field.set('sway', 0.9 + 1.9 * force);
            field.set('flutter', Math.max(0, force - 0.4) * 1.1);
            field.set('surge', 3.8 * frame.weather.storm + 1.2 * frame.weather.rain * (1 - frame.weather.storm));
            field.set('side', frame.weather.wind < 0 ? -1 : 1);
            kit.drawFullscreen();

            into(gl, output);
            apply.use();
            apply.world(frame);
            apply.texture('image', input.texture);
            apply.texture('field', target.texture);
            apply.texture('background', frame.background);
            apply.texture('entities', frame.entities);
            apply.texture('foreground', frame.foreground);
            kit.drawFullscreen();
            done(gl);
            return true;
        },
        dispose() {
            field.dispose();
            apply.dispose();
            presence.dispose();
        }
    };
}
