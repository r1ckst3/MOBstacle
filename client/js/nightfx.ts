import nextFrame from './frames.js';
import {buildIndex, caveExits, isDark, isLit, HALL_VEIL} from './gfx/tiles.js';
import type {Exit, MapIndex} from './gfx/tiles.js';
const DayCycle = window.BQDayCycle;

const TORCH = 1747,
    CANDLES = 1956,
    // Kesselglut: gruener Schein der Hexe, staerker als normale Lichter.
    CAULDRON_GLOW = '90,255,110',
    FADE_MS = 60000;

// 0 = Tag, 1 = tiefe Nacht; in der Daemmerungsminute weich dazwischen.
function darkness(now: number, value?: unknown) {
    const config = DayCycle.normalize(value),
        day = config.dayMinutes * 60000,
        total = day + config.nightMinutes * 60000,
        t = now % total;
    if(!config.enabled || t < day - FADE_MS) { return 0; }
    if(t < day) { return (t - (day - FADE_MS)) / FADE_MS; }
    return t > total - FADE_MS ? (total - t) / FADE_MS : 1;
}

function start(game: NightGame) {
    const canvas = document.createElement('canvas'),
        context = canvas.getContext('2d')!;
    let last = 0, night = 0, cave = false, indexed: unknown = null, index: MapIndex | null = null, exits: Exit[] = [];

    canvas.id = 'bq-night-fx';
    // Groesse auch ohne frisches Stylesheet richtig.
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    canvas.setAttribute('aria-hidden', 'true');

    // Licht: Loch in die Dunkelheit, danach ein farbiger Schein.
    function light(x: number, y: number, radius: number, color?: string) {
        if(radius >= 34) { game.lights!.push({x: x + game.renderer!.camera.x, y: y + game.renderer!.camera.y, radius: radius}); }
        // die Schatten des Renderers brauchen die Lichter auch dann, wenn die HD-2D-Ebene die Nacht zeichnet
        if(game.nightCovered) { return; }
        const hole = context.createRadialGradient(x, y, radius * 0.15, x, y, radius);
        hole.addColorStop(0, 'rgba(0,0,0,1)');
        hole.addColorStop(0.6, 'rgba(0,0,0,.65)');
        hole.addColorStop(1, 'rgba(0,0,0,0)');
        context.globalCompositeOperation = 'destination-out';
        context.fillStyle = hole;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        if(color) {
            const glow = context.createRadialGradient(x, y, 0, x, y, radius * 0.8);
            glow.addColorStop(0, 'rgba(' + color + ',' + 0.22 * night + ')');
            glow.addColorStop(1, 'rgba(' + color + ',0)');
            context.globalCompositeOperation = 'source-over';
            context.fillStyle = glow;
            context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        }
    }

    function draw(dark: number, now: number) {
        const renderer = game.renderer!, camera = renderer.camera, scale = renderer.scale,
            source = renderer.canvas || document.getElementById('entities') as HTMLCanvasElement,
            width = Math.ceil(source.width / scale), height = Math.ceil(source.height / scale),
            flicker = 1 + Math.sin(now / 130) * 0.04 + Math.sin(now / 47) * 0.02;
        let i;

        if(canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        context.globalCompositeOperation = 'source-over';
        context.clearRect(0, 0, width, height);
        if(game.litArea) {
            game.lights = [];
            if(!game.nightCovered) {
                context.fillStyle = 'rgba(5,4,9,' + HALL_VEIL + ')';
                context.fillRect(0, 0, width, height);
            }
            return;
        }
        if(!game.nightCovered) {
            const sky = context.createLinearGradient(0, 0, 0, height);
            sky.addColorStop(0, cave ? 'rgba(5,4,9,.72)' : 'rgba(6,10,48,' + 0.74 * dark + ')');
            sky.addColorStop(1, cave ? 'rgba(5,4,9,.72)' : 'rgba(18,8,44,' + 0.64 * dark + ')');
            context.fillStyle = sky;
            context.fillRect(0, 0, width, height);
            // Abend- und Morgenrot waehrend der Uebergaenge.
            if(dark > 0 && dark < 1) {
                context.fillStyle = 'rgba(255,120,40,' + 0.8 * dark * (1 - dark) + ')';
                context.fillRect(0, 0, width, height);
            }
        }

        game.lights = [];
        game.forEachEntity(function(entity) {
            const x = entity.x + 8 - camera.x, y = entity.y + 6 - camera.y, name = entity.itemKind;
            if(x < -90 || y < -90 || x > width + 90 || y > height + 90) { return; }
            if(entity === game.player) { light(x, y, 84 * flicker, '255,186,90'); }
            else if(entity.flame) { light(x, y, 58 * flicker, '255,120,30'); }
            else if(entity.kind === Types.Entities.WARRIOR) { light(x, y, 60, '255,186,90'); }
            else if(entity.kind === Types.Entities.GUARD) { light(x, y, 46 * flicker, '255,200,110'); }
            else if(entity.fist) { light(x, y - 16, 56 * flicker, '255,40,40'); }
            else if(entity.ice) { light(x, y, 34, '120,200,255'); }
            else if(entity.kind === Types.Entities.CHAMPION) { light(x, y, 48 * flicker, '255,210,110'); }
            else if(name === 'manapotion') { light(x, y, 22, '90,170,255'); }
            else if(name && /^item-(ring|amulet)|^(ring|amulet)-/.test(name)) { light(x, y, 26 * flicker, '255,225,120'); }
        });
        (game.marks || []).forEach(function(mark) {
            light(mark.x * 16 + 8 - camera.x, mark.y * 16 + 8 - camera.y,
                  (now < mark.impact ? 40 : 76) * flicker, now < mark.impact ? '255,40,40' : '255,140,40');
        });
        for(i = 0; i < game.fireballs.length; i += 1) {
            const ball = game.fireballs[i]!,
                flown = Math.min(ball.length, (now - ball.startedAt) / ball.msPerTile);
            light((ball.x + ball.step[0] * flown) * 16 + 8 - camera.x,
                  (ball.y + ball.step[1] * flown) * 16 + 6 - camera.y, 56, ball.spell === 'ice' || ball.spell === 'bolt' ? '90,160,255' : '255,140,40');
        }
        const skull = game.map!.dragon || {x: 71, y: 21};
        light(skull.x * 16 + 8 - camera.x, skull.y * 16 - 30 - camera.y, 70 * flicker, '255,110,20');
        (game.map!.homes || []).forEach(function(home) {
            const room = home.room, x = (room.x + room.w / 2) * 16 - camera.x, y = (room.y + room.h / 2) * 16 - camera.y;
            if(x > -120 && x < width + 120 && y > -100 && y < height + 100) { light(x, y, 96, '255,180,90'); }
        });
        const arena = game.map!.arena;
        if(arena) {
            const x = (arena.ring.x + arena.ring.w / 2) * 16 - camera.x, y = (arena.ring.y + arena.ring.h / 2) * 16 - camera.y;
            if(x > -200 && x < width + 200 && y > -170 && y < height + 170) {
                light(x, y, 190 * flicker, '255,150,40');
                for(const dx of [-44, 44]) { for(const dy of [-30, 30]) { light(x + dx, y + dy, 80 * flicker, '255,170,70'); } }
            }
        }
        // Lava ist auch eine Lichtquelle: gelboranger Schein.
        for(const pool of index!.lava) {
            const x = pool.x - camera.x, y = pool.y - camera.y;
            if(x > -100 && y > -100 && x < width + 100 && y < height + 100) { light(x, y, 78, '255,165,35'); }  // Lavaglut: rueckhalter Schein als sonst
        }
        // Jeder Thron steht im eigenen warmen Licht (wie die HD-2D-Ebene in scene.ts).
        for(const seat of index!.thrones) {
            const x = seat.x - camera.x, y = seat.y - camera.y;
            if(x > -160 && y > -160 && x < width + 160 && y < height + 160) { light(x, y, 130, '255,170,90'); }
        }
        // Der Kessel der Hexe dampft gruen: dichter, sichtbarer Gruenschein um den
        // Kessel herum, damit das Licht aussenrum gruendlich wirkt (wie scene.ts).
        const cauldron = game.map!.witch?.cauldron;
        if(cauldron && !game.nightCovered) {
            const x = cauldron.x * 16 + 8 - camera.x, y = cauldron.y * 16 + 8 - camera.y;
            if(x > -160 && y > -160 && x < width + 160 && y < height + 160) {
                const r = 104 * flicker;
                // Loch in die Dunkelheit, damit die Kammer unter dem Schein lesbar bleibt.
                const hole = context.createRadialGradient(x, y, r * 0.15, x, y, r);
                hole.addColorStop(0, 'rgba(0,0,0,1)');
                hole.addColorStop(0.6, 'rgba(0,0,0,.65)');
                hole.addColorStop(1, 'rgba(0,0,0,0)');
                context.globalCompositeOperation = 'destination-out';
                context.fillStyle = hole;
                context.fillRect(x - r, y - r, r * 2, r * 2);
                // Gruener Schein obendrauf: kraeftiger als normale Lichter (0.5 statt 0.22 Alpha).
                const glow = context.createRadialGradient(x, y, 0, x, y, r * 0.85);
                glow.addColorStop(0, 'rgba(' + CAULDRON_GLOW + ',' + 0.5 * night + ')');
                glow.addColorStop(0.55, 'rgba(' + CAULDRON_GLOW + ',' + 0.26 * night + ')');
                glow.addColorStop(1, 'rgba(' + CAULDRON_GLOW + ',0)');
                context.globalCompositeOperation = 'source-over';
                context.fillStyle = glow;
                context.fillRect(x - r, y - r, r * 2, r * 2);
            }
        }
        if(cave) {
            // Durch Ein- und Ausgaenge faellt ein Lichtschein.
            const moon = (window.MobstacleNight !== undefined ? window.MobstacleNight : darkness(now, game.map!.dayNight)) > 0.5;
            for(const exit of exits) {
                const x = exit.x - camera.x, y = exit.y - camera.y;
                if(x < -80 || y < -80 || x > width + 80 || y > height + 80) { continue; }
                const color = !exit.day ? '255,170,90' : moon ? '130,170,255' : '255,244,200', step = exit.up ? -1 : 1;
                light(x, y, exit.day ? 44 : 30, color);
                if(exit.day) {
                    // der Schein reicht ein Stueck in den Raum hinein
                    light(x, y + step * 18, 40, color);
                    light(x, y + step * 36, 30, color);
                }
            }
        }
        game.forEachVisibleTileIndex(function(index) {
            const tile = game.map!.data[index];
            if(tile === TORCH || (Array.isArray(tile) && tile.indexOf(TORCH) >= 0)) {
                light((index % game.map!.width) * 16 + 8 - camera.x,
                      Math.floor(index / game.map!.width) * 16 + 10 - camera.y, 52 * flicker, '255,150,40');
            }
            if(Array.isArray(tile) && tile.indexOf(CANDLES) >= 0) {
                light((index % game.map!.width) * 16 + 8 - camera.x,
                      Math.floor(index / game.map!.width) * 16 + 6 - camera.y, 40 * flicker, '255,170,70');
            }
        }, 2);

        if(game.nightCovered || cave) { return; }
        // Gluehwuermchen, an die Welt geheftet.
        context.globalCompositeOperation = 'lighter';
        for(i = 0; i < 26; i += 1) {
            const fx = ((i * 97 + Math.sin(now / 2300 + i) * 26 - camera.x) % width + width) % width,
                fy = ((i * 53 + Math.cos(now / 1900 + i * 2) * 18 - camera.y) % height + height) % height,
                blink = Math.max(0, Math.sin(now / 700 + i * 1.7)) * dark;
            context.fillStyle = 'rgba(190,255,120,' + 0.18 * blink + ')';
            context.fillRect(Math.round(fx) - 1, Math.round(fy) - 1, 3, 3);
            context.fillStyle = 'rgba(245,255,190,' + 0.9 * blink + ')';
            context.fillRect(Math.round(fx), Math.round(fy), 1, 1);
        }
    }

    function frame() {
        const now = Date.now();
        nextFrame(frame);
        if(now - last < 40 || !game.started || !game.renderer || !game.map || !game.map.data) { return; }
        last = now;
        const dark = window.MobstacleNight !== undefined ? window.MobstacleNight : darkness(now, game.map.dayNight),
            foreground = document.getElementById('foreground');
        if(!canvas.parentNode && foreground) {
            foreground.parentNode!.insertBefore(canvas, foreground);
        }
        game.nightDark = dark;
        if(indexed !== game.map.data) {
            indexed = game.map.data;
            index = buildIndex(game.map);
            exits = caveExits(game.map);
        }
        const player = game.player;
        const lit = game.litArea = !!player && isLit(game.map, player.gridX!, player.gridY!);
        cave = game.caveDark = !lit && !!player && isDark(game.map, player.gridX!, player.gridY!);
        night = lit || cave ? 1 : dark;
        // Am Tag nichts zeichnen: nur einmal leeren (spart Akku).
        if(night <= 0) {
            game.lights = [];
            context.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }
        draw(night, now);
    }
    nextFrame(frame);
}

interface Lit {
    x: number;
    y: number;
    gridX?: number;
    gridY?: number;
    kind?: number;
    itemKind?: string;
    flame?: unknown;
    fist?: unknown;
    ice?: unknown;
}
interface NightGame {
    started: boolean;
    nightDark?: number;
    /** Der Spieler steht in einer dunklen Hoehle. */
    caveDark?: boolean;
    /** Der Spieler steht in einem Boss-Saal: keine Nacht, keine Schatten. */
    litArea?: boolean;
    /** Die HD-2D-Ebene zeichnet die Nacht selbst (gfx/layer.ts). */
    nightCovered?: boolean;
    lights?: {x: number; y: number; radius: number}[];
    player?: Lit | null;
    renderer?: {camera: {x: number; y: number}; scale: number; canvas?: HTMLCanvasElement} | null;
    map?: Pick<import('./map.js').GameMap, 'width' | 'height' | 'data' | 'grid' | 'doors' | 'outdoor' | 'dark' | 'lit' | 'coast' | 'dayNight' | 'homes' | 'arena' | 'dragon' | 'witch'> | null;
    marks?: {x: number; y: number; impact: number}[];
    fireballs: {x: number; y: number; step: [number, number]; length: number; startedAt: number; msPerTile: number; spell?: string}[];
    forEachEntity(callback: (entity: Lit) => void): void;
    forEachVisibleTileIndex(callback: (index: number) => void, extra: number): void;
}

export default {start: start, darkness: darkness};
