// Liest je Bild aus dem Spiel ab, was die Effekte wissen muessen (docs/GRAFIK.md). Kein WebGL, kein DOM.
import Weather from '../weather.js';
import {zoneAt} from '../ambient.js';
import {BURST_MS, ball, blastRadius} from '../hexfx.js';
import {buildIndex, caveExits, isDark, isLit, isOutside} from './tiles.js';
import type {MapIndex, Spot} from './tiles.js';
import type {Emitter, Figure, Frame, Light, Shock, TileMasks} from './types.js';
import type {Game, Thing} from '../game.js';
import type {Renderer} from '../renderer.js';

export type SceneGame = Pick<Game, 'currentTime' | 'map' | 'player' | 'nightDark' | 'fireballs' | 'hexes' | 'marks' | 'blasts' | 'witchPotions' |
    'sprites' | 'forEachEntity'> & {renderer: Pick<Renderer, 'camera' | 'scale' | 'canvas' | 'sun'>};
/** Alles aus `Frame`, was ohne Grafikkarte feststeht. */
export type SceneState = Omit<Frame, 'quality' | 'reducedMotion' | 'nightDone' | 'masks' | 'background' | 'entities' | 'foreground'>;
export type MaskData = Omit<TileMasks, 'texture'> & {data: Uint8Array; version: number};

type Color = readonly [number, number, number];
/** Dauer des Zerfalls in ms; die Todesanimation des Spiels laeuft 720 ms, so lange bleibt die Figur in der Liste. */
export const DISSOLVE_MS = 700, BOSS_DISSOLVE_MS = 1500;
const HIT_MS = 150,
    HEAL_MS = 900,
    /** Kacheln ausserhalb des Bildes, die noch in der Maske liegen (Waende werfen Schatten herein). */
    MARGIN = 4,
    TORCH: Color = [1, 0.62, 0.26],
    HAND: Color = [1, 0.73, 0.35],
    FLAME: Color = [1, 0.47, 0.12],
    WINDOW: Color = [1, 0.76, 0.4],
    CAVE: Color = [0.95, 0.6, 0.34],
    CAULDRON: Color = [0.15, 1, 0.3],
    LAVA: Color = [1, 0.36, 0.08],
    LAVAGLOW: Color = [1.9, 1.05, 0.2],
    COMET: Color = [1, 0.55, 0.16],
    RED: Color = [1, 0.16, 0.16],
    GOLD: Color = [1, 0.85, 0.47],
    ICE: Color = [0.42, 0.72, 1],
    MANA: Color = [0.35, 0.67, 1],
    BOLT: Color = [0.62, 0.78, 1],
    HOLO: Color = [0.3, 0.65, 1],
    SKY: Color = [1, 0.95, 0.78],
    MOON: Color = [0.5, 0.66, 1],
    DOWN: readonly [number, number] = [0, 1],
    UP: readonly [number, number] = [0, -1],
    SWORDS: Record<string, Color | undefined> = {redsword: FLAME, bluesword: ICE, goldensword: GOLD};

const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));

/** Rechteck des gezeichneten Bildes samt Waffe, wie Renderer.drawEntity es legt. */
export function figureRect(entity: Thing, sprites: Game['sprites']): {x: number; y: number; width: number; height: number} | null {
    if(entity.frog) { return {x: entity.x + 1, y: entity.y, width: 14, height: 16}; }
    const sprite = entity.isDead && entity.lastLook ? entity.lastLook.sprite : entity.sprite;
    if(!sprite) { return null; }
    let left = sprite.offsetX, top = sprite.offsetY, right = left + sprite.width, bottom = top + sprite.height;
    const armed = entity as unknown as {hasWeapon?(): boolean; getWeaponName?(): string | null},
        name = armed.hasWeapon?.() && armed.getWeaponName ? armed.getWeaponName() : null, weapon = name ? sprites[name] : undefined;
    if(weapon) {
        left = Math.min(left, weapon.offsetX);
        top = Math.min(top, weapon.offsetY);
        right = Math.max(right, weapon.offsetX + weapon.width);
        bottom = Math.max(bottom, weapon.offsetY + weapon.height);
    }
    if(entity.flipSpriteX) { [left, right] = [16 - right, 16 - left]; }
    const size = entity.sizeFactor! > 1 ? entity.sizeFactor! : 1;
    // Riesen wachsen um den Fusspunkt (transformGiant)
    left = 8 + (left - 8) * size;
    right = 8 + (right - 8) * size;
    top = 13 + (top - 13) * size;
    bottom = 13 + (bottom - 13) * size;
    return {x: entity.x + left, y: entity.y + top, width: right - left, height: bottom - top};
}

export default class Scene {
    readonly masks: MaskData = {originX: 0, originY: 0, width: 0, height: 0, data: new Uint8Array(0), version: 0};
    private readonly game: SceneGame;
    private index: MapIndex | null = null;
    private indexed: unknown = null;
    private maskKey = '';
    private lastTime = -1;
    private boss = 0;
    private indoors = false;
    private cave = false;
    private snowing = false;

    constructor(game: SceneGame) { this.game = game; }

    /** Kartenauswertung; neu, sobald das Spiel andere Kartendaten hat. */
    private tiles(): MapIndex {
        const map = this.game.map;
        if(!this.index || this.indexed !== map.data) {
            this.index = buildIndex(map);
            this.indexed = map.data;
            this.maskKey = '';
        }
        return this.index;
    }

    /** `time`: Sekunden seit Start, laeuft nur vorwaerts. */
    read(time: number): SceneState {
        const game = this.game, {camera: view, scale, canvas} = game.renderer, now = game.currentTime, wall = Date.now(), index = this.tiles(),
            camera = {x: view.x, y: view.y, width: canvas.width / scale, height: canvas.height / scale},
            dt = this.lastTime < 0 ? 0 : clamp(time - this.lastTime, 0, 0.1), outdoorNight = clamp(game.nightDark || 0),
            lights: Light[] = [], emitters: Emitter[] = [], figures: Figure[] = [], shocks: Shock[] = [];
        this.lastTime = time;
        if(game.player) { this.indoors = !isOutside(game.map, game.player.gridX, game.player.gridY); }
        const lit = Boolean(game.player) && isLit(game.map, game.player!.gridX, game.player!.gridY);
        if(game.player) { this.cave = lit || isDark(game.map, game.player.gridX, game.player.gridY); }
        this.snowing = Boolean(game.player) && zoneAt(game.map, game.player!.gridX, game.player!.gridY) === 'snow';
        // In Hoehlen ist es immer Nacht; wie hell der Tag draussen ist, sieht man nur an den Ausgaengen.
        const night = this.cave ? 1 : outdoorNight, weather = this.weather(wall, night);

        function near(x: number, y: number, reach: number) {
            return x > camera.x - reach && y > camera.y - reach && x < camera.x + camera.width + reach && y < camera.y + camera.height + reach;
        }
        function light(kind: Light['kind'], x: number, y: number, radius: number, color: Color, intensity: number, flicker = true, direction: Light['direction'] = null) {
            if(intensity > 0.01 && near(x, y, radius)) { lights.push({x, y, radius, color, intensity, kind, flicker, direction}); }
        }
        function emit(kind: Emitter['kind'], id: string, x: number, y: number, strength: number, vx = 0, vy = 0) {
            if(strength > 0.01 && near(x, y, 32)) { emitters.push({id, kind, x, y, vx, vy, strength}); }
        }
        function shock(x: number, y: number, since: number, lasts: number, radius: number, strength: number, color: Color) {
            if(since >= 0 && since < lasts && near(x, y, radius)) { shocks.push({x, y, age: since / lasts, radius, strength, color}); }
        }

        this.readMap(index, night, light, emit);
        if(this.cave) {
            for(const exit of caveExits(game.map)) {
                const color = !exit.day ? CAVE : outdoorNight > 0.5 ? MOON : SKY, power = exit.day ? 1.2 : 0.45;
                light('window', exit.x, exit.y, exit.day ? 46 : 30, color, power, false);
                light('cave', exit.x, exit.y, exit.day ? 72 : 40, color, power, false, exit.up ? UP : DOWN);
            }
        }
        const boss = this.readFigures(now, night, near, figures, light, emit, shock);
        this.boss = dt ? this.boss + clamp(boss - this.boss, -dt * 0.8, dt * 0.8) : boss;

        // Komet: faellt 0.7 s schraeg herab, danach brennen neun Felder (Renderer.drawComets, drawMarks)
        for(const mark of game.marks) {
            const x = mark.x * 16 + 8, y = mark.y * 16 + 8, left = mark.impact - now, id = 'mark:' + mark.from + ':' + mark.x + ',' + mark.y;
            if(left > 0) {
                light('spell', x, y, 40, RED, 0.8);
                if(left < 700) {
                    const height = left / 700 * 170;
                    light('comet', x + height * 0.45, y - height, 70, COMET, 1.2);
                    emit('comet', id, x + height * 0.45, y - height, 1, -109, 243);
                }
                continue;
            }
            const rest = clamp((mark.until - now) / 700);
            light('fire', x, y, 76, FLAME, 1.1 * rest);
            emit('explosion', id + ':hit', x, y, -left < 400 ? 1 : 0);
            emit('fire', id + ':fire', x, y + 4, rest);
            shock(x, y, -left, 650, 84, 1, COMET);
        }
        for(const hex of game.hexes || []) {
            const id = 'hex:' + hex.from + ':' + hex.x + ',' + hex.y, grow = 0.6 + hex.level * 0.3;
            if(now < hex.impact) {
                const at = ball(hex, now);
                light('spell', at.x, at.y, 40 + hex.level * 18, FLAME, 1.2);
                if(at.flying) { emit('fireball', id, at.x, at.y, Math.min(1, grow)); }
                continue;
            }
            const x = hex.tx * 16 + 8, y = hex.ty * 16 + 8, age = now - hex.impact, rest = clamp((BURST_MS - age) / BURST_MS);
            light('fire', x, y, blastRadius(hex.level) * 3, FLAME, 1.5 * rest);
            emit('explosion', id, x, y, age < 350 ? Math.min(1, grow) : 0);
            shock(x, y, age, 550, blastRadius(hex.level) * 2, 0.4 + hex.level * 0.2, FLAME);
        }
        for(const ball of game.fireballs) {
            const flown = (now - ball.startedAt) / ball.msPerTile, part = Math.min(ball.length, Math.max(0, flown)), over = (flown - ball.length) * ball.msPerTile,
                x = (ball.x + ball.step[0] * part) * 16 + 8, y = (ball.y + ball.step[1] * part) * 16 + 6, bolt = ball.spell === 'bolt', ice = ball.spell === 'ice',
                color = bolt ? BOLT : ice ? ICE : FLAME, speed = over > 0 ? 0 : 16000 / ball.msPerTile, fade = over > 0 ? clamp(1 - over / 120) : 1,
                id = 'ball:' + ball.startedAt + ':' + ball.x + ',' + ball.y + ':' + ball.step.join();
            light('spell', x, y, bolt ? 70 : 56, color, 1.1 * fade);
            emit(bolt ? 'lightning' : ice ? 'ice' : 'fireball', id, x, y, fade, ball.step[0] * speed, ball.step[1] * speed);
            // Der Einschlag selbst ist nur 120 ms in der Liste, der Ring ist deshalb klein und kurz.
            shock(x, y, over, 120, 14, 0.25, color);
        }
        (game.blasts || []).forEach(blast => {
            const x = blast.x * 16 + 8, y = blast.y * 16 + 8, age = wall - blast.at, rest = clamp((blast.ms - age) / 700), color = blast.ice ? ICE : FLAME,
                id = 'blast:' + blast.at + ':' + blast.x + ',' + blast.y;
            if(age < 0 || age > blast.ms) { return; }
            light(blast.ice ? 'spell' : 'fire', x, y, 64, color, (age < 320 ? 1.4 : 0.9) * rest, !blast.ice);
            emit(blast.ice ? 'ice' : 'explosion', id, x, y, age < 400 ? 1 : 0);
            if(!blast.ice) { emit('fire', id + ':fire', x, y + 6, rest); }
            shock(x, y, age, 550, 56, 0.8, color);
        });
        (game.witchPotions || []).forEach(potion => {
            const age = wall - potion.at - potion.ms;
            emit('splash', 'potion:' + potion.at + ':' + potion.tx + ',' + potion.ty, potion.tx * 16 + 8, potion.ty * 16 + 10, age >= 0 && age < 300 ? 1 : 0);
        });
        if(weather.flash > 0) {
            light('lightning', camera.x + Weather.strike(wall).x * camera.width, camera.y + camera.height * 0.35, 220, BOLT, weather.flash * 0.7, false);
        }
        this.rainDrops(weather, time, camera, emit);
        this.updateMasks(index);
        // Boss-Saal: nur Zauber leuchten; Flammen und Lava werfen weder Schein noch Schatten
        const shining = lit ? lights.filter(l => l.kind === 'spell' || l.kind === 'comet' || l.kind === 'lightning') : lights;

        return {time, dt, camera, scale, night, cave: this.cave, hall: lit, indoors: this.indoors, boss: lit ? 0 : this.boss, weather, lights: shining, emitters, figures, shocks, sun: this.sun(night, weather)};
    }

    private readMap(index: MapIndex, night: number, light: LightFn, emit: EmitFn): void {
        const map = this.game.map, spots = (list: Spot[], use: (spot: Spot, id: string) => void) => { for(const spot of list) { use(spot, spot.x + ',' + spot.y); } };
        spots(index.torches, (spot, id) => {
            light('torch', spot.x, spot.y + 4, 52, TORCH, 1);
            emit('fire', 'torch:' + id, spot.x, spot.y, 0.35);
        });
        // Kerzen: kleiner warmer Schein, ohne Funken
        spots(index.candles, spot => light('torch', spot.x, spot.y, 40, TORCH, 1));
        spots(index.fires, (spot, id) => {
            light('fire', spot.x, spot.y, 58, FLAME, 1);
            emit('fire', 'fire:' + id, spot.x, spot.y, 0.7);
        });
        spots(index.lava, (spot, id) => {
            // Im Dunkeln ist Lava selbst eine Lichtquelle: weiter Schein in Gelborange.
            light('lava', spot.x, spot.y, 48 + 36 * night, night > 0.5 ? LAVAGLOW : LAVA, 0.4 + 0.3 * night, false); // gedimmt: Lavafelder sollen nicht blenden
            emit('lava', 'lava:' + id, spot.x, spot.y, 0.5);
        });
        // Fenster und Hoehlen leuchten erst mit der Daemmerung.
        spots(index.windows, spot => light('window', spot.x, spot.y, 44, WINDOW, 0.75 * night, false, DOWN));
        spots(index.caves, spot => light('cave', spot.x, spot.y, 52, CAVE, 0.7 * night, false, DOWN));
        // Thronsaale sind dunkel; jeder Thron steht im eigenen warmen Licht, damit die Kammer sichtbar bleibt
        spots(index.thrones, (spot, id) => light('cave', spot.x, spot.y, 120, CAVE, 1, false));
        // Der Kessel der Hexe dampft gruen und laesst die sonst dunkle Kammer lesen
        const cauldron = map.witch?.cauldron;
        if(cauldron) { light('cave', cauldron.x * 16 + 8, cauldron.y * 16 + 8, 104, CAULDRON, 1.8); }
        for(const home of map.homes) {
            light('torch', (home.room.x + home.room.w / 2) * 16, (home.room.y + home.room.h / 2) * 16, 96, HAND, night, false);
            // die Laterne neben der Haustuer (Renderer.drawHomes)
            light('window', home.arch.x + 15, home.arch.y - 9, 30, WINDOW, 0.6 * night, false);
        }
        // Kellerarena: der Ring ist hell wie mit einem Feuer in der Mitte, auch nachts und in jeder Ecke
        const ring = map.arena?.ring;
        if(ring) {
            const x = (ring.x + ring.w / 2) * 16, y = (ring.y + ring.h / 2) * 16;
            light('fire', x, y, 190, FLAME, 1);
            for(const dx of [-44, 44]) { for(const dy of [-30, 30]) { light('fire', x + dx, y + dy, 80, FLAME, 1); } }
        }
        const skull = map.dragon;
        light('fire', skull.x * 16 + 8, skull.y * 16 - 30, 70, FLAME, 0.4 + 0.6 * night);
    }

    /** Liefert, wie nah ein Boss ist (0..1). */
    private readFigures(now: number, night: number, near: (x: number, y: number, reach: number) => boolean, figures: Figure[], light: LightFn, emit: EmitFn, shock: ShockFn): number {
        const game = this.game, player = game.player;
        let closest = 0;
        game.forEachEntity(entity => {
            const x = entity.x + 8, y = entity.y + 6, name = entity.itemKind, kind = entity.kind;
            if(!near(x, y, 120)) { return; }
            if(!Types.isPlayer(kind) && !Types.isMob(kind) && !Types.isNpc(kind)) {
                if(name === 'manapotion') { light('spell', x, y, 22, MANA, 0.7, false); }
                else if(name && /^item-(ring|amulet)|^(ring|amulet)-/.test(name)) { light('spell', x, y, 26, GOLD, 0.7); }
                return;
            }
            const boss = Boolean(entity.boss) || kind === Types.Entities.BOSS, rect = entity.isLoaded ? figureRect(entity, game.sprites) : null;
            if(entity.isDead && entity.diedAt === undefined) { entity.diedAt = now; }
            const dissolve = entity.isDead ? clamp((now - entity.diedAt!) / (boss ? BOSS_DISSOLVE_MS : DISSOLVE_MS)) : 0;
            // Unsichtbare fehlen hier: kein Spiegelbild im Wasser, kein Schatten im Fackellicht.
            if(rect && !(entity.unseenUntil! > now)) {
                figures.push({id: entity.id, ...rect, foot: entity.y + 14, dissolve, holo: entity.hologram, kind: boss ? 'boss' : Types.isPlayer(kind) ? 'player' : Types.isNpc(kind) ? 'npc' : 'mob',
                    hit: entity.hitAt === undefined ? 0 : clamp(1 - (now - entity.hitAt) / HIT_MS)});
            }
            if(boss && !entity.isDead && player) {
                closest = Math.max(closest, clamp(1 - (Math.hypot(entity.x - player.x, entity.y - player.y) / 16 - 8) / 5));
            }
            if(entity.hologram && !entity.isDead) { light('spell', x, y, 40, HOLO, 0.8, false); }
            if(entity.flame) {
                const size = clamp((entity.flame.endsAt - now) / 400);
                light('fire', x, y, 58, FLAME, size);
                emit('fire', 'burn:' + entity.id, x, entity.y + 12, size);
            }
            if(entity.isDead) { return; }
            // Getragene Lichter wie bisher in nightfx.ts; am Tag traegt niemand eine Fackel.
            if(entity === player) { light('torch', x, y, 84, HAND, night); }
            else if(kind === Types.Entities.WARRIOR) { light('torch', x, y, 60, HAND, night, false); }
            else if(kind === Types.Entities.GUARD) { light('torch', x, y, 46, HAND, night); }
            else if(kind === Types.Entities.CHAMPION) { light('torch', x, y, 48, GOLD, night); }
            if(entity.fist) { light('spell', x + 13, y - 20, 56, RED, 1); }
            if(entity.ice) { light('spell', x, y, 34, ICE, 0.8, false); }
            const weapon = (entity as unknown as {getWeaponName?(): string | null}).getWeaponName?.(), blade = entity.weaponTint === '#ff3a1e' ? FLAME :
                entity.weaponTint === '#2f8fff' ? ICE : weapon ? SWORDS[weapon] : undefined;
            if(blade) { light('sword', x + (entity.flipSpriteX ? -7 : 7), y, 30, blade, 0.6); }
            if(entity.healAt !== undefined && now - entity.healAt < HEAL_MS) {
                emit('heal', 'heal:' + entity.id + ':' + entity.healAt, x, entity.y + 12, 1 - (now - entity.healAt) / HEAL_MS);
            }
            // Rundumschlag: bei zwei Dritteln der Drehung kommt der Hieb (Renderer.transformGiant)
            if(entity.spin) {
                const hit = entity.spin.from + (entity.spin.until - entity.spin.from) * 2 / 3;
                shock(x, entity.y + 13, now - hit, entity.spin.until - hit, 44, 0.8, GOLD);
            }
        });
        return closest;
    }

    private weather(wall: number, night: number): Frame['weather'] {
        const outside = !this.indoors, forced = window.MobstacleWeather,
            sky = forced ? {kind: forced, strength: 1} : Weather.forecast(wall, night > 0.6), strength = outside ? sky.strength : 0,
            storm = sky.kind === 'storm' ? strength : 0, rain = sky.kind ? strength : 0, gust = Math.sin(wall / 4100) * 0.5 + Math.sin(wall / 1700) * 0.3;
        let flash = 0;
        // Schneesturm: kein Blitz, dafuer mehr Wind
        if(storm && !this.snowing) {
            const age = wall - Weather.strike(wall).at;
            flash = age >= 0 && age < 450 ? (1 - age / 450) * storm : 0;
        }
        // Der Regen faellt nach links, also weht auch der Wind dorthin.
        return {rain, storm, fog: rain * 0.35, wind: outside ? -(10 + 18 * rain + 34 * storm + (this.snowing ? 40 * rain : 0)) * (1 + gust * 0.5) : 0, flash};
    }

    // Regentropfen platschen auf sichtbares Wasser: je Zeitfenster eine neue Stelle.
    private rainDrops(weather: Frame['weather'], time: number, camera: Frame['camera'], emit: EmitFn): void {
        if(!weather.rain || !this.index || this.snowing) { return; }
        const {width, height, mask} = this.index;
        for(let slot = 0; slot < 8; slot += 1) {
            const turn = Math.floor(time / 0.4 + slot / 8), seed = Math.abs(Math.sin(turn * 12.9898 + slot * 78.233) * 43758.5453) % 1, other = seed * 977 % 1,
                x = Math.floor(camera.x + seed * camera.width), y = Math.floor(camera.y + other * camera.height), tx = Math.floor(x / 16), ty = Math.floor(y / 16);
            if(tx >= 0 && ty >= 0 && tx < width && ty < height && mask[(ty * width + tx) * 4] === 255) {
                emit('splash', 'drop:' + slot + ':' + turn, x, y, 0.25 * weather.rain);
            }
        }
    }

    private sun(night: number, weather: Frame['weather']): Frame['sun'] {
        const sun = this.game.renderer.sun(), size = Math.hypot(sun.lean, sun.length) || 1, low = clamp(Math.abs(sun.lean) / 1.3),
            strength = this.indoors ? 0 : (1 - night) * (1 - Math.min(1, weather.rain * 1.4));
        // mittags fast weiss, morgens und abends golden
        return {direction: [sun.lean / size, sun.length / size], strength, color: [1, 0.96 - 0.18 * low * low, 0.88 - 0.4 * low * low]};
    }

    private updateMasks(index: MapIndex): void {
        const view = this.game.renderer.camera, originX = view.gridX - MARGIN, originY = view.gridY - MARGIN,
            width = view.gridW + 1 + MARGIN * 2, height = view.gridH + 1 + MARGIN * 2, key = [originX, originY, width, height].join(), masks = this.masks;
        if(key === this.maskKey) { return; }
        this.maskKey = key;
        if(masks.data.length !== width * height * 4) { masks.data = new Uint8Array(width * height * 4); } else { masks.data.fill(0); }
        const from = Math.max(0, originX), until = Math.min(index.width, originX + width);
        for(let y = Math.max(0, originY); y < Math.min(index.height, originY + height) && until > from; y += 1) {
            masks.data.set(index.mask.subarray((y * index.width + from) * 4, (y * index.width + until) * 4), ((y - originY) * width + from - originX) * 4);
        }
        masks.originX = originX;
        masks.originY = originY;
        masks.width = width;
        masks.height = height;
        masks.version += 1;
    }
}

type LightFn = (kind: Light['kind'], x: number, y: number, radius: number, color: Color, intensity: number, flicker?: boolean, direction?: Light['direction']) => void;
type EmitFn = (kind: Emitter['kind'], id: string, x: number, y: number, strength: number, vx?: number, vy?: number) => void;
type ShockFn = (x: number, y: number, since: number, lasts: number, radius: number, strength: number, color: Color) => void;
