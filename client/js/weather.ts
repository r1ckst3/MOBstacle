import nextFrame from './frames.js';
import Sfx from './sfx.js';
import {ASH, BLIZZARD, EMBERS, FLAKES, fade, fall, zoneAt} from './ambient.js';
import type {ZoneMap} from './ambient.js';

// Wetter aus der Uhrzeit berechnet, damit alle Spieler dasselbe sehen.
const SLOT_MS = 4 * 60000,
    FADE_MS = 20000,
    STRIKE_MS = 8000,
    GUST_SEED = 0xfb5ee7b1;

function hash(n: number) {
    let t = (n + 0x6d2b79f5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Selten Regen (12 %), nachts noch seltener Gewitter (8 % der Nachtbloecke).
function forecast(now: number, night?: boolean): Sky {
    const slot = Math.floor(now / SLOT_MS), roll = hash(slot), inside = now - slot * SLOT_MS,
        kind: Sky['kind'] = night && roll < 0.08 ? 'storm' : roll >= 0.08 && roll < 0.2 ? 'rain' : null;
    return {kind: kind, strength: kind ? Math.min(1, inside / FADE_MS, (SLOT_MS - inside) / FADE_MS) : 0};
}

// Blitz in diesem Zeitfenster: Zeitpunkt, Lage und Verzoegerung des Donners.
function strike(now: number) {
    const n = Math.floor(now / STRIKE_MS);
    return {id: n, at: n * STRIKE_MS + hash(n * 3 + 1) * (STRIKE_MS - 3000), x: 0.1 + hash(n * 3 + 2) * 0.8, delay: 400 + hash(n * 3 + 3) * 1600};
}

function start(game: WeatherGame) {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d')!;
    let last = 0, heard = 0, shown = 0, lava = 0, snow = 0;
    // eigene Ebene: laeuft in jedem Bild und bleibt auch ueber der Grafik-Ebene sichtbar
    const air = document.createElement('canvas'), airContext = air.getContext('2d')!;
    air.id = 'bq-ambient';
    air.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    air.setAttribute('aria-hidden', 'true');
    canvas.id = 'bq-weather';
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    canvas.setAttribute('aria-hidden', 'true');

    // Funken, Asche und Flocken, solange man in der Gegend ist.
    function ambient(now: number) {
        const renderer = game.renderer!, player = game.player!, source = renderer.canvas || document.getElementById('entities') as HTMLCanvasElement,
            width = Math.ceil(source.width / renderer.scale), height = Math.ceil(source.height / renderer.scale),
            zone = zoneAt(game.map, player.gridX, player.gridY), passed = Math.min(100, now - shown);
        shown = now;
        // drinnen sofort weg, draussen weich ueber die Grenze
        const inside = player.gridX >= 112 || player.gridY >= (game.map && game.map.outdoor || 314);
        lava = inside ? 0 : fade(lava, zone === 'lava', passed);
        snow = inside ? 0 : fade(snow, zone === 'snow', passed);
        // ueber der Grafik-Ebene (falls an), sonst ueber den hohen Kacheln
        const anchor = document.getElementById('gfx') || document.getElementById('foreground');
        if(anchor && anchor.nextSibling !== air) { anchor.parentNode!.insertBefore(air, anchor.nextSibling); }
        if(air.width !== width || air.height !== height) {
            air.width = width;
            air.height = height;
        }
        airContext.clearRect(0, 0, width, height);
        fall(airContext, ASH, lava * 0.85, width, height, renderer.camera, now);
        fall(airContext, EMBERS, lava, width, height, renderer.camera, now);
        fall(airContext, FLAKES, snow * 0.95, width, height, renderer.camera, now);
    }

    function sound() { return !game.audioManager || game.audioManager.enabled; }

    function bolt(x: number, height: number, seed: number) {
        const points: [number, number][] = [[x, 0]];
        let y = 0, n = 0;
        while(y < height) {
            n += 1;
            y += 8 + hash(seed + n) * 10;
            x += (hash(seed + n * 7) - 0.5) * 22;
            points.push([x, y]);
        }
        ([[5, 'rgba(120,160,255,.4)'], [2, '#dcebff'], [1, '#ffffff']] as const).forEach(function(line) {
            context.lineWidth = line[0];
            context.strokeStyle = line[1];
            context.beginPath();
            context.moveTo(points[0]![0], points[0]![1]);
            points.forEach(function(p) { context.lineTo(p[0], p[1]); });
            context.stroke();
        });
    }

    function frame() {
        const now = Date.now();
        nextFrame(frame);
        if(!game.started || !game.renderer || !game.player) { return; }
        ambient(now);
        if(now - last < 40) { return; }
        last = now;
        const night = (game.nightDark || 0) > 0.6,
            sky: Sky = window.MobstacleWeather ? {kind: window.MobstacleWeather, strength: 1} : forecast(now, night),
            // Haeuser und Hoehlen liegen rechts bzw. unterhalb der Oberwelt.
            outside = game.player.gridX < 112 && game.player.gridY < (game.map && game.map.outdoor || 314),
            renderer = game.renderer, camera = renderer.camera, scale = renderer.scale,
            source = renderer.canvas || document.getElementById('entities') as HTMLCanvasElement,
            width = Math.ceil(source.width / scale), height = Math.ceil(source.height / scale),
            strength = outside ? sky.strength : 0, foreground = document.getElementById('foreground');
        let i;

        // Im Schneegebiet heult statt des Regens der Sturm.
        Sfx.rain(sound() && sky.kind ? sky.strength * (outside ? 1 : 0.25) * (snow > 0.5 ? 0.22 : sky.kind === 'storm' ? 0.16 : 0.09) : 0, snow > 0.5);
        if(!canvas.parentNode && foreground) { foreground.parentNode!.insertBefore(canvas, foreground); }
        if(canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        context.clearRect(0, 0, width, height);
        if(!strength) { return; }

        // Schneesturm: weisser Schleier und quer treibende Flocken, kein Blitz und kein Donner.
        if(snow > 0) {
            context.fillStyle = 'rgba(205,220,240,' + 0.2 * strength * snow + ')';
            context.fillRect(0, 0, width, height);
            fall(context, BLIZZARD, strength * snow, width, height, camera, now, 2);
            if(snow >= 1) { return; }
        }

        const storm = sky.kind === 'storm', wet = strength * (1 - snow);
        context.fillStyle = 'rgba(30,40,70,' + (storm ? 0.3 : 0.18) * wet + ')';
        context.fillRect(0, 0, width, height);

        // Regen: schraege Striche, an die Welt geheftet, mit Spritzern.
        context.strokeStyle = 'rgba(175,205,255,' + 0.55 * wet + ')';
        context.lineWidth = 1;
        context.beginPath();
        const drops = Math.round(width * height / (storm ? 650 : 1100)), slant = storm ? 3 : 1;
        for(i = 0; i < drops; i += 1) {
            const speed = 0.28 + hash(i) * 0.14,
                y = ((hash(i + 5000) * height + now * speed - camera.y) % (height + 16) + height + 16) % (height + 16) - 8,
                x = ((hash(i + 9000) * width - now * speed * slant * 0.2 - camera.x) % width + width) % width;
            context.moveTo(x, y);
            context.lineTo(x - slant, y + 6);
        }
        context.stroke();
        context.fillStyle = 'rgba(200,225,255,' + 0.6 * wet + ')';
        for(i = 0; i < drops / 5; i += 1) {
            const turn = Math.floor(now / 140) + i;
            context.fillRect(Math.floor(hash(turn * 31 + i) * width), Math.floor(hash(turn * 17 + i * 3) * height), 2, 1);
        }

        if(storm && !snow) {
            const s = strike(now), age = now - s.at;
            if(age >= 0 && age < 450) {
                context.fillStyle = 'rgba(225,235,255,' + (age < 90 || (age > 160 && age < 230) ? 0.6 : 0.25 * (1 - age / 450)) + ')';
                context.fillRect(0, 0, width, height);
                if(age < 260) { bolt(s.x * width, height * 0.75, s.id * 100); }
            }
            if(age >= s.delay && age < s.delay + 500 && heard !== s.id && sound()) {
                heard = s.id;
                Sfx.play('thunder');
            }
        }
    }
    nextFrame(frame);
}

interface Sky {
    kind: 'storm' | 'rain' | null;
    strength: number;
}
interface WeatherGame {
    started: boolean;
    nightDark?: number;
    audioManager?: {enabled: boolean} | null;
    player?: {gridX: number; gridY: number} | null;
    map?: ZoneMap | null;
    renderer?: {camera: {x: number; y: number}; scale: number; canvas?: HTMLCanvasElement} | null;
}

export default {start: start, forecast: forecast, strike: strike};
