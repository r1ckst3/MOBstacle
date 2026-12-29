// Skelettkoenig: beugt sich, greift zu, hebt hoch und frisst; rennt durch und zertrampelt.
// Der Server (king.cts) schickt nur Wirkung und Dauer; Haltung, Arme und Staub entstehen hier.
import type {Drawn} from './renderer.js';

export type KingAct = {kind: 'grab' | 'lift' | 'trample'; from: number; until: number; dir: number;
    last?: {x: number; y: number}; dust: {x: number; y: number; from: number}[]};
export type Caught = {kind: 'prey' | 'held' | 'flat'; from: number; until: number; king?: Drawn};
// Vom Rundumschlag weggeschleudert: von (x, y) im Bogen zur neuen Stelle.
// Schild oben: dir 0 unten, 1 links, 2 rechts, 3 oben.
export type Guard = {from: number; until: number; dir: number};
export type Flung = {from: number; until: number; x: number; y: number};

type Figure = Drawn & {moveSpeed?: number; stop?(): void; disengage?(): void};
type View = {
    context: CanvasRenderingContext2D; scale: number;
    game: {currentTime: number; player?: unknown; forEachEntity(callback: (entity: Figure) => void): void};
    drawEntity(entity: Drawn): void;
};
type Point = [number, number];
type Pose = {crouch: number; lean: number; hands: [Point, Point]; open: number; jaw: number; spin?: number; armed?: boolean; guard?: number};

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const progress = (span: {from: number; until: number}, now: number) => clamp((now - span.from) / (span.until - span.from));
const LINGER = 700;

// Die Beute: wen der Koenig gerade ins Auge gefasst oder in der Faust hat.
function preyOf(view: View) {
    let found: Figure | undefined;
    view.game.forEachEntity(function(entity) {
        if(entity.caught && entity.caught.kind !== 'flat') { found = entity; }
    });
    return found;
}

function shake() {
    const canvas = document.getElementById('canvas');
    canvas?.animate?.([{transform: 'translate(0,0)'}, {transform: 'translate(3px,-4px)'}, {transform: 'translate(-3px,3px)'},
        {transform: 'translate(0,0)'}], {duration: 170, iterations: 2});
}

// Wirkung vom Server anwenden; duration 0 beendet sie.
export function effect(game: {currentTime: number; player?: unknown}, entity: Figure, kind: number, duration: number) {
    const now = game.currentTime, E = Types.Effects;
    if(kind === E.GRAB || kind === E.LIFT || kind === E.TRAMPLE) {
        const before = entity.act;
        entity.act = duration ? {kind: kind === E.GRAB ? 'grab' : kind === E.LIFT ? 'lift' : 'trample',
            from: now, until: now + duration, dir: before?.dir || (entity.flipSpriteX ? -1 : 1), dust: []} : null;
        if(kind === E.TRAMPLE && duration) { entity.moveSpeed = 115; }
    } else if(kind === E.BLOCK) {
        const ms = Math.floor(duration / 10);
        entity.guard = ms ? {from: now, until: now + ms, dir: duration % 10} : null;
    } else if(kind === E.DEFLECT) {
        entity.clang = now;
    } else if(kind === E.FLUNG) {
        entity.flung = duration ? {from: now, until: now + duration, x: entity.x, y: entity.y} : null;
        if(duration && entity === game.player) {
            entity.stop?.();
            entity.disengage?.();
        }
    } else {
        // Nach dem Fressen bleibt die Beute kurz verschwunden, bis der Tod angekommen ist.
        entity.caught = duration ? {kind: kind === E.PREY ? 'prey' : kind === E.HELD ? 'held' : 'flat',
            from: now, until: now + duration + (kind === E.HELD ? LINGER : 0)} : null;
        if(duration && kind !== E.PREY && entity === game.player) {
            entity.stop?.();
            entity.disengage?.();
        }
    }
}

// Abgelaufenes aufraeumen; true, solange neu gezeichnet werden muss.
export function update(entity: Figure, now: number) {
    if(!entity.act && !entity.caught && !entity.flung && !entity.guard) { return false; }
    if(entity.act && now >= entity.act.until) {
        if(entity.act.kind === 'trample') { entity.moveSpeed = Types.getMobStepMs(entity.kind); }
        entity.act = null;
    }
    if(entity.caught && now >= entity.caught.until) { entity.caught = null; }
    if(entity.flung && now >= entity.flung.until) { entity.flung = null; }
    if(entity.guard && now >= entity.guard.until) { entity.guard = null; }
    return true;
}


// Haltung um den Fusspunkt, nach dem Vergroessern des Riesen anzuwenden.
export function pose(view: View, entity: Drawn) {
    const now = view.game.currentTime, s = view.scale, context = view.context,
        x = (entity.x + 8) * s, y = (entity.y + 13) * s, act = entity.act;
    let angle = 0, wide = 1, high = 1, up = 0;
    if(entity.flung) { fly(view, entity, entity.flung); return; }
    if(act?.kind === 'trample') {
        const step = Math.abs(Math.sin(now / 75));
        if(act.last && act.last.x !== entity.x) { act.dir = entity.x > act.last.x ? 1 : -1; }
        angle = act.dir * 0.28;
        up = 6 * step;
        wide = 1 + 0.14 * (1 - step);
        high = 1 - 0.12 * (1 - step);
    } else if(entity.caught?.kind === 'flat') {
        wide = 1.5;
        high = 0.28;
    } else { return; }
    context.translate(x, y - up * s);
    context.rotate(angle);
    context.scale(wide, high);
    context.translate(-x, -y);
}

// Flug im Bogen: zwei Saltos, dann platt aufschlagen.
function fly(view: View, entity: Drawn, flung: Flung) {
    const s = view.scale, context = view.context, t = view.game.currentTime - flung.from,
        k = clamp(t / ((flung.until - flung.from) * 0.75)), x = (entity.x + 8) * s, y = (entity.y + 4) * s;
    context.translate((flung.x - entity.x) * (1 - k) * s, ((flung.y - entity.y) * (1 - k) - 44 * Math.sin(Math.PI * k)) * s);
    context.translate(x, y);
    if(k < 1) { context.rotate((flung.x > entity.x ? -1 : 1) * k * Math.PI * 4); }
    else {
        context.translate(0, 9 * s);
        context.scale(1.4, 0.45);
        context.translate(0, -9 * s);
    }
    context.translate(-x, -y);
}

// Die Figur beim Greifen und beim Rundumschlag, in Pixeln des Koenigsbilds (64x72).
// Fusspunkt der Vergroesserung ist dort (32, 49), siehe transformGiant.
const PAD_X = 24, PAD_Y = 16, BONE = '#ecebdb', SHADE = '#999990', EDGE = '#373737', GOLD = '#d5b030', LIGHT = '#fff074';
type Rigged = Drawn & {spin?: {from: number; until: number} | null; isDead?: boolean; sizeFactor?: number; kind?: number;
    sprite?: {image: CanvasImageSource} | null; normalSprite?: {image: CanvasImageSource} | null};
let sheet: HTMLCanvasElement | undefined;

const smooth = (v: number) => { const c = clamp(v); return c * c * (3 - 2 * c); };
const mix = (p: Point, q: Point, k: number): Point => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
const local = (king: Rigged, x: number, y: number): Point =>
    [32 + (x - king.x - 8) / (king.sizeFactor || 1), 49 + (y - king.y - 13) / (king.sizeFactor || 1)];
const world = (king: Rigged, p: Point): Point =>
    [king.x + 8 + (p[0] - 32) * (king.sizeFactor || 1), king.y + 13 + (p[1] - 49) * (king.sizeFactor || 1)];

function mouth(pose: Pose): Point { return [32 + pose.lean, 24 + pose.crouch * 12]; }

// Haltung aus Angriff und Zeit; prey ist die Stelle der Beute im Bild des Koenigs.
export function poseOf(king: Rigged, now: number, prey?: Point): Pose | null {
    const act = king.act, spin = king.spin;
    if(king.isDead || king.kind !== Types.Entities.BOSS) { return null; }
    const rest: [Point, Point] = [[19, 36], [45, 36]];
    if(act?.kind === 'grab' || act?.kind === 'lift') {
        const k = progress(act, now), spot: Point = prey || [32 + act.dir * 5, 50],
            around = (p: Point, wide: number): [Point, Point] => [[p[0] - wide, p[1]], [p[0] + wide, p[1]]];
        if(act.kind === 'grab') {
            // erst ausholen, dann langsam hinunter, am Ende schnappen die Finger zu
            const out = smooth(k / 0.4), down = smooth((k - 0.35) / 0.55), shut = smooth((k - 0.86) / 0.14),
                wide: [Point, Point] = [[11, 28], [53, 28]], there = around([spot[0], spot[1] - 2], 12 - 4.5 * shut),
                hand = (i: 0 | 1): Point => mix(mix(rest[i], wide[i], out), there[i], down);
            return {crouch: smooth(k / 0.75), lean: act.dir * 3 * down, hands: [hand(0), hand(1)], open: 1 - shut, jaw: down};
        }
        // Heben: hochreissen, ans Maul, zubeissen
        const rise = smooth(k / 0.5), pose: Pose = {crouch: 1 - smooth(k / 0.45), lean: act.dir * 3 * (1 - rise),
            hands: rest, open: 0.15, jaw: k > 0.4 && k < 0.66 ? 1 : k >= 0.66 ? Math.abs(Math.sin(now / 70)) : 0.2};
        // vor der Brust zeigen, dann zum Maul fuehren
        const from: Point = [spot[0], spot[1] - 2], at = mouth(pose),
            hold = mix(from, [at[0], at[1] + 8 - 5 * smooth((k - 0.62) / 0.2)], rise);
        pose.hands = around(hold, 7.5);
        return pose;
    }
    if(king.guard && now < king.guard.until) {
        const dir = king.guard.dir, up = smooth((now - king.guard.from) / 220), jolt = now - (king.clang ?? -1000) < 150 ? Math.sin(now / 15) : 0,
            at = ([[33, 38], [17, 34], [47, 34], [32, 12]] as Point[])[dir]!,
            holds: Point = [at[0] + jolt, at[1] + jolt], free: Point = dir === 2 ? [19, 37] : [45, 37];
        return {crouch: 0.3 * up, lean: ([0, -2, 2, 0])[dir]! * up, open: 0, jaw: 0, armed: true, guard: dir,
            hands: dir === 2 ? [free, mix([45, 37], holds, up)] : dir === 1 ? [mix([19, 37], holds, up), free] : [[19, 37], mix(free, holds, up)]};
    }
    if(spin) {
        const k = progress(spin, now);
        if(k < 0.62) {
            // Ausholen: beide Arme weit nach hinten
            const back = smooth(k / 0.62), shake = Math.sin(now / 30) * back;
            return {crouch: 0.7 * back, lean: -4 * back, open: 0, jaw: back, armed: true,
                hands: [mix(rest[0], [11 + shake, 28], back), mix(rest[1], [27 + shake, 26], back)]};
        }
        const turn = Math.PI + (k - 0.62) / 0.38 * Math.PI * 4, x = Math.cos(turn) * 19, y = Math.sin(turn) * 7;
        return {crouch: 0.35, lean: Math.cos(turn) * 2, open: 0, jaw: 1, spin: turn,
            hands: [[32 + x, 33 + y], [32 - x, 33 - y]]};
    }
    return null;
}

// Gezeichnet wird doppelt so fein wie das Originalbild: Koordinaten in Bildpixeln, Raster in halben.
const DETAIL = 2;
type Ramp = readonly [string, string, string]; // Licht, Grundton, Schatten
const IVORY: Ramp = ['#fffee9', '#e4e0c9', '#a6a291'], BRASS: Ramp = ['#fff29a', '#dcb22f', '#8d6a18'],
    STEEL: Ramp = ['#f4f8ff', '#aab8d4', '#5f6e90'], IRON: Ramp = ['#8b8f9c', '#565a67', '#33353f'],
    BLOOD: Ramp = ['#d84038', '#98181c', '#5c0b10'], LEATHER: Ramp = ['#9a6b42', '#6c4526', '#412814'];

// Eine Flaeche Pixel fuer Pixel: dunkler Rand, Licht von links oben, Schatten rechts unten.
function shape(c: CanvasRenderingContext2D, box: [number, number, number, number], inside: (x: number, y: number) => boolean, ramp: Ramp) {
    const x0 = Math.floor(box[0] * DETAIL) - 2, y0 = Math.floor(box[1] * DETAIL) - 2,
        w = Math.ceil(box[2] * DETAIL) - x0 + 3, h = Math.ceil(box[3] * DETAIL) - y0 + 3, mask = new Uint8Array(w * h),
        at = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h ? mask[j * w + i]! : 0,
        dot = function(i: number, j: number, color: string) {
            c.fillStyle = color;
            c.fillRect((x0 + i) / DETAIL, (y0 + j) / DETAIL, 1 / DETAIL, 1 / DETAIL);
        };
    for(let j = 0; j < h; j += 1) {
        for(let i = 0; i < w; i += 1) { mask[j * w + i] = inside((x0 + i + 0.5) / DETAIL, (y0 + j + 0.5) / DETAIL) ? 1 : 0; }
    }
    for(let j = 0; j < h; j += 1) {
        for(let i = 0; i < w; i += 1) {
            if(at(i, j)) { dot(i, j, !at(i - 1, j) || !at(i, j - 1) ? ramp[0] : !at(i + 1, j) || !at(i, j + 1) || !at(i + 1, j + 1) ? ramp[2] : ramp[1]); }
            else if(at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1)) { dot(i, j, EDGE); }
        }
    }
}

// Stab von a nach b, an den Enden unterschiedlich dick (Halbmesser ra, rb).
function rod(c: CanvasRenderingContext2D, a: Point, b: Point, ra: number, rb: number, ramp: Ramp) {
    const dx = b[0] - a[0], dy = b[1] - a[1], far = dx * dx + dy * dy || 1, most = Math.max(ra, rb);
    shape(c, [Math.min(a[0], b[0]) - most, Math.min(a[1], b[1]) - most, Math.max(a[0], b[0]) + most, Math.max(a[1], b[1]) + most], function(x, y) {
        const k = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / far);
        return Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k) <= ra + (rb - ra) * k;
    }, ramp);
}

function ball(c: CanvasRenderingContext2D, p: Point, r: number, ramp: Ramp) { rod(c, p, p, r, r, ramp); }

function plate(c: CanvasRenderingContext2D, corners: Point[], ramp: Ramp) {
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    shape(c, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], function(x, y) {
        let inner = false;
        corners.forEach(function(p, i) {
            const q = corners[(i + 1) % corners.length]!;
            if(p[1] > y !== q[1] > y && x < p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])) { inner = !inner; }
        });
        return inner;
    }, ramp);
}

function pixel(c: CanvasRenderingContext2D, x: number, y: number, color: string, w = 1, h = 1) {
    c.fillStyle = color;
    c.fillRect(Math.round(x * DETAIL) / DETAIL, Math.round(y * DETAIL) / DETAIL, w / DETAIL, h / DETAIL);
}

// Knochen mit Gelenkkoepfen.
function bone(c: CanvasRenderingContext2D, from: Point, to: Point, r: number) {
    rod(c, from, to, r, r * 0.8, IVORY);
    ball(c, from, r * 1.35, IVORY);
    ball(c, to, r * 1.15, IVORY);
}

// Zwei Glieder: wo liegt das Gelenk, damit die Hand (der Fuss) das Ziel trifft; side: nach welcher Seite es knickt.
export function joint(from: Point, to: Point, upper: number, lower: number, side: number): Point {
    const dx = to[0] - from[0], dy = to[1] - from[1], far = Math.hypot(dx, dy) || 0.001,
        stretch = Math.max(1, far / (upper + lower - 0.5)), u = upper * stretch, l = lower * stretch,
        along = (u * u - l * l + far * far) / (2 * far), out = Math.sqrt(Math.max(0, u * u - along * along)),
        flip = (-dy / far) * side >= 0 ? 1 : -1;
    return [from[0] + dx / far * along - dy / far * out * flip, from[1] + dy / far * along + dx / far * out * flip];
}

function shoulder(pose: Pose, side: number): Point { return [32 + pose.lean + side * 7, 25.5 + pose.crouch * 9]; }

const UPPER = 9, LOWER = 9.5;

// Unterarm (Elle und Speiche) mit Armschiene und Klauenhand.
function hand(c: CanvasRenderingContext2D, pose: Pose, i: 0 | 1) {
    const side = i ? 1 : -1, at = pose.hands[i], from = shoulder(pose, side), elbow = joint(from, at, UPPER, LOWER, side),
        angle = pose.spin !== undefined ? Math.atan2(at[1] - from[1], at[0] - from[0]) : Math.PI / 2 + side * (0.25 + 0.85 * (1 - pose.open)),
        len = Math.hypot(at[0] - elbow[0], at[1] - elbow[1]) || 1,
        nx = -(at[1] - elbow[1]) / len, ny = (at[0] - elbow[0]) / len,
        beside = (p: Point, d: number): Point => [p[0] + nx * d, p[1] + ny * d];
    [-1, 1].forEach(function(split) { rod(c, beside(elbow, split * 0.55), beside(at, split * 0.65), 0.35, 0.3, IVORY); });
    ball(c, elbow, 0.9, IVORY);
    const cuff = mix(elbow, at, 0.6), end = mix(elbow, at, 0.84);
    rod(c, cuff, end, 1.2, 1, IRON);
    [cuff, end].forEach(function(p, rim) { rod(c, beside(p, -1.2 + rim * 0.2), beside(p, 1.2 - rim * 0.2), 0.3, 0.3, BRASS); });
    const gem = mix(cuff, end, 0.5);
    pixel(c, gem[0], gem[1], BLOOD[0]);
    for(let finger = -1.5; finger <= 1.5; finger += 1) {
        const spread = angle + finger * (0.24 + 0.34 * pose.open),
            base: Point = [at[0] + Math.cos(spread) * 1.6, at[1] + Math.sin(spread) * 1.6],
            knuckle: Point = [at[0] + Math.cos(spread) * 4.4, at[1] + Math.sin(spread) * 4.4],
            curl = spread + side * (1 - pose.open) * 1.1 - finger * 0.18,
            joint2: Point = [knuckle[0] + Math.cos(curl) * 2.6, knuckle[1] + Math.sin(curl) * 2.6],
            tip: Point = [joint2[0] + Math.cos(curl + side * 0.45) * 2.2, joint2[1] + Math.sin(curl + side * 0.45) * 2.2];
        rod(c, base, knuckle, 0.45, 0.35, IVORY);
        rod(c, knuckle, joint2, 0.4, 0.35, IVORY);
        rod(c, joint2, tip, 0.35, 0.05, BRASS);
    }
    ball(c, at, 1, IVORY);
}

// Zwei Finger quer ueber die Beute, damit sie sichtbar in der Faust steckt.
function grip(c: CanvasRenderingContext2D, pose: Pose) {
    const middle = mix(pose.hands[0], pose.hands[1], 0.5);
    ([0, 1] as const).forEach(function(i) {
        const side = i ? 1 : -1, from: Point = [pose.hands[i][0], pose.hands[i][1] + 2],
            half: Point = [(from[0] + middle[0]) / 2, middle[1] + 3 + i * 2], tip: Point = [middle[0] + side, middle[1] + 2 + i * 2];
        rod(c, from, half, 0.8, 0.65, IVORY);
        rod(c, half, tip, 0.65, 0.2, IVORY);
        ball(c, half, 0.9, IVORY);
    });
}

function arm(c: CanvasRenderingContext2D, pose: Pose, i: 0 | 1) {
    const side = i ? 1 : -1, from = shoulder(pose, side), elbow = joint(from, pose.hands[i], UPPER, LOWER, side);
    // Oberarm: duenner Schaft mit knubbeligen Enden
    rod(c, from, elbow, 0.55, 0.5, IVORY);
    ball(c, from, 1.1, IVORY);
    ball(c, elbow, 0.9, IVORY);
    hand(c, pose, i);
}

// Schulterplatte mit Dorn und goldenem Rand.
function pauldron(c: CanvasRenderingContext2D, pose: Pose, side: number) {
    const p = shoulder(pose, side), x = p[0] + side, y = p[1] - 0.5;
    plate(c, [[x + side * 1.5, y - 2.5], [x + side * 6.5, y - 6], [x + side * 4, y - 0.5]], IVORY);
    plate(c, [[x - side * 3, y - 1.5], [x, y - 3.5], [x + side * 3.5, y - 2], [x + side * 4.5, y + 2.5], [x - side * 2, y + 1.5]], IRON);
    rod(c, [x - side * 2, y + 1.7], [x + side * 4.3, y + 2.7], 0.6, 0.6, BRASS);
    pixel(c, x, y - 1.5, BRASS[0], 2, 2);
}

function sword(c: CanvasRenderingContext2D, grasp: Point, dx: number, dy: number) {
    const len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len,
        on = (along: number, across: number): Point => [grasp[0] + ux * along - uy * across, grasp[1] + uy * along + ux * across];
    plate(c, [on(3, -2), on(len - 4, -2), on(len + 1, 0), on(len - 4, 2), on(3, 2)], STEEL);
    for(let d = 5; d < len - 4; d += 0.5) { const p = on(d, 0); pixel(c, p[0], p[1], STEEL[2]); }
    rod(c, on(-2.5, 0), on(2, 0), 1, 1, LEATHER);
    rod(c, on(2.6, -4), on(2.6, 4), 1, 1, BRASS);
    ball(c, on(2.6, 0), 1.3, BLOOD);
    ball(c, on(-3.5, 0), 1.3, BRASS);
}

// Wappenschild: Goldrand, rotes Feld, Totenkopf, Nieten.
function shield(c: CanvasRenderingContext2D, centre: Point, grow = 1) {
    const at = (x: number, y: number): Point => [centre[0] + x * grow, centre[1] + y * grow],
        outline = (k: number) => ([[-6, -7], [0, -8], [6, -7], [6, 0], [3.5, 5], [0, 8], [-3.5, 5], [-6, 0]] as Point[])
            .map(p => at(p[0] * k * 0.85, p[1] * k * 0.85));
    plate(c, outline(1), BRASS);
    plate(c, outline(0.72), BLOOD);
    ball(c, at(0, -1.5), 2 * grow, IVORY);
    plate(c, [at(-1.4, 0), at(1.4, 0), at(1.1, 2.8), at(-1.1, 2.8)], IVORY);
    [-1.5, 0.5].forEach(function(x) { pixel(c, centre[0] + x * grow, centre[1] - 2 * grow, EDGE, 2, 2); });
    pixel(c, centre[0] - 0.5, centre[1] + 2 * grow, EDGE, 1, 2);
    ([[-4, -5], [4, -5], [-4, -0.5], [4, -0.5], [0, 5.5]] as Point[]).forEach(function(p) { pixel(c, centre[0] + p[0] * grow, centre[1] + p[1] * grow, EDGE); });
}

// Ein Stueck des Originalbilds (Blick nach vorn), mit geglaetteten Schraegen verdoppelt (Scale2x).
const parts = new Map<string, HTMLCanvasElement>();
function fine(image: CanvasImageSource, sx: number, sy: number, w: number, h: number, shade: number) {
    const key = [sx, sy, shade].join();
    let out = parts.get(key);
    if(out) { return out; }
    const small = Object.assign(document.createElement('canvas'), {width: w, height: h}), from = small.getContext('2d')!;
    from.drawImage(image, sx, 8 * 72 + sy, w, h, 0, 0, w, h);
    const data = new Uint32Array(from.getImageData(0, 0, w, h).data.buffer);
    out = Object.assign(document.createElement('canvas'), {width: w * 2, height: h * 2});
    const to = out.getContext('2d')!, big = to.createImageData(w * 2, h * 2), pixels = new Uint32Array(big.data.buffer),
        get = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h ? data[y * w + x]! : 0;
    for(let y = 0; y < h; y += 1) {
        for(let x = 0; x < w; x += 1) {
            const p = get(x, y), up = get(x, y - 1), right = get(x + 1, y), left = get(x - 1, y), down = get(x, y + 1),
                i = y * 2 * w * 2 + x * 2;
            pixels[i] = left === up && left !== down && up !== right ? up : p;
            pixels[i + 1] = up === right && up !== left && right !== down ? right : p;
            pixels[i + w * 2] = down === left && down !== right && left !== up ? left : p;
            pixels[i + w * 2 + 1] = right === down && right !== up && down !== left ? down : p;
        }
    }
    for(let i = 0; i < big.data.length; i += 4) { for(let k = 0; k < 3; k += 1) { big.data[i + k] = big.data[i + k]! * shade; } }
    to.putImageData(big, 0, 0);
    parts.set(key, out);
    return out;
}

// Rumpf und Schaedel stammen aus dem Originalbild, Beine, Arme, Ruestung und Waffen sind fein gezeichnet.
function paint(c: CanvasRenderingContext2D, image: CanvasImageSource, pose: Pose) {
    const drop = pose.crouch * 9, head = pose.crouch * 12, x = Math.round(pose.lean),
        part = function(sx: number, sy: number, w: number, h: number, dx: number, dy: number, shade: number) {
            c.drawImage(fine(image, sx, sy, w, h, shade), Math.round(dx), Math.round(dy), w, h);
        },
        turning = pose.spin !== undefined, behind = (i: 0 | 1) => turning && pose.hands[i][1] < 33,
        swing = function(i: 0 | 1) {
            const at = pose.hands[i], dx = at[0] - 32, dy = (at[1] - 33) * 0.6, len = Math.hypot(dx, dy) || 1;
            if(i === 0) { sword(c, at, dx / len * 19, dy / len * 19); }
            else { shield(c, [at[0] + dx / len * 3, at[1] + dy / len * 2]); }
        },
        // der Arm mit dem Schild (links nur, wenn er nach links deckt)
        guarding = pose.guard === undefined ? -1 : pose.guard === 1 ? 0 : 1,
        cover = function() {
            const i = guarding as 0 | 1;
            arm(c, pose, i);
            shield(c, pose.hands[i], 1.5);
        };
    // beim Greifen legt er Schwert und Schild ab, beide Haende sind frei
    const armed = turning || pose.armed || pose.crouch === 0 && pose.jaw === 0;
    if(!armed) {
        sword(c, [6, 34], 1, 18);
        shield(c, [56, 45]);
    }
    if(turning) { ([0, 1] as const).forEach(function(i) { if(behind(i)) { arm(c, pose, i); swing(i); } }); }
    if(pose.guard === 3) { cover(); }
    [-1, 1].forEach(function(side) {
        const hip: Point = [32 + x + side * 3, 39 + drop], foot: Point = [32 + side * (4 + 2 * pose.crouch), 49.5],
            knee = joint(hip, foot, 6, 6, side);
        bone(c, hip, knee, 1.4);
        bone(c, knee, foot, 1.1);
        // Beinschiene und Kniebuckel
        rod(c, mix(knee, foot, 0.25), mix(knee, foot, 0.8), 1.9, 1.3, IRON);
        rod(c, mix(knee, foot, 0.8), mix(knee, foot, 0.82), 1.5, 1.5, BRASS);
        ball(c, knee, 1.9, BRASS);
        [0, 1.8, 3.4].forEach(function(toe, n) { rod(c, foot, [foot[0] + side * toe, foot[1] + (n === 2 ? 0.8 : 1.6)], 0.9, 0.35, IVORY); });
    });
    // Rippen etwas dunkler, damit sich die Arme davor abheben
    part(27, 29, 11, 11, 27 + x, 29 + drop, 0.78);
    // Guertel mit Schurz
    plate(c, [[28 + x, 38 + drop], [37 + x, 38 + drop], [34.5 + x, 45 + drop * 0.4], [32.5 + x, 43 + drop * 0.6], [30.5 + x, 45 + drop * 0.4]], BLOOD);
    rod(c, [28 + x, 38.5 + drop], [37 + x, 38.5 + drop], 1, 1, LEATHER);
    ball(c, [32.5 + x, 38.5 + drop], 1.4, BRASS);
    part(22, 14, 21, 15, 22 + x, 14 + head, 1);
    // Risse im Schaedel
    ([[28, 19], [28.5, 19.5], [29, 20.5], [28.5, 21], [36, 21.5], [36.5, 21]] as Point[]).forEach(function(p) { pixel(c, p[0] + x, p[1] + head, IVORY[2]); });
    if(pose.jaw > 0.05) {
        const gape = 1 + pose.jaw * 3.5, top = 25 + head, left = 28.5 + x, wide = 8;
        plate(c, [[left, top], [left + wide, top], [left + wide - 1, top + gape + 1], [left + 1, top + gape + 1]], BLOOD);
        for(let tooth = 0.5; tooth < wide - 1; tooth += 1.5) {
            pixel(c, left + tooth, top, IVORY[0], 2, 2);
            pixel(c, left + tooth + 0.5, top + gape, IVORY[1], 1, 2);
        }
        rod(c, [left + 0.5, top + gape + 2], [left + wide - 0.5, top + gape + 2], 1, 1, IVORY);
    }
    [-1, 1].forEach(function(side) { pauldron(c, pose, side); });
    ([0, 1] as const).forEach(function(i) {
        if(behind(i) || i === guarding) { return; }
        arm(c, pose, i);
        if(guarding >= 0) { sword(c, pose.hands[i], i ? 3 : -3, 17); } else if(armed) { swing(i); }
    });
    if(guarding >= 0 && pose.guard !== 3) { cover(); }
}

// Das gezeichnete Bild an Ort und Stelle des Koenigs legen, hart vergroessert.
function place(view: View, king: Rigged, draw: (c: CanvasRenderingContext2D) => void) {
    sheet = sheet || Object.assign(document.createElement('canvas'), {width: (64 + 2 * PAD_X) * DETAIL, height: (72 + 2 * PAD_Y) * DETAIL});
    const c = sheet.getContext('2d')!, s = view.scale, context = view.context;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, sheet.width, sheet.height);
    c.scale(DETAIL, DETAIL);
    c.translate(PAD_X, PAD_Y);
    c.imageSmoothingEnabled = false;
    draw(c);
    context.save();
    context.imageSmoothingEnabled = false;
    context.drawImage(sheet, (king.x + 8 - 32 - PAD_X) * s, (king.y + 13 - 49 - PAD_Y) * s, sheet.width / DETAIL * s, sheet.height / DETAIL * s);
    context.restore();
}

function preySpot(view: View, king: Rigged) {
    const prey = preyOf(view);
    if(!prey) { return undefined; }
    const at = local(king, prey.x + 8, prey.y + 10);
    // Laeuft die Beute weg, greifen die Arme nicht beliebig lang hinterher.
    return [Math.max(20, Math.min(44, at[0])), Math.max(40, Math.min(53, at[1]))] as Point;
}

// Ersetzt beim Greifen und beim Rundumschlag das Bild des Koenigs; der Kontext ist schon vergroessert.
export function body(view: View, entity: Drawn) {
    const king = entity as Rigged, image = (king.normalSprite || king.sprite)?.image;
    const pose = image && poseOf(king, view.game.currentTime, preySpot(view, king));
    if(!pose) { return false; }
    place(view, king, function(c) { paint(c, image!, pose); });
    return true;
}

// Staub, Zielmarke, die zupackenden Haende und die hochgehobene Beute liegen ueber allen Figuren.
export function draw(view: View) {
    const now = view.game.currentTime, s = view.scale, context = view.context;
    let king: Figure | undefined, prey: Figure | undefined;
    view.game.forEachEntity(function(entity) {
        if(entity.act) {
            if(entity.act.kind === 'trample') { dust(view, entity, entity.act); }
            else { king = entity; }
        }
        if(entity.caught?.kind === 'prey' || entity.caught?.kind === 'held') { prey = entity; }
        if(entity.flung) { landing(view, entity, entity.flung); }
        if((entity as Rigged).spin) { slash(view, entity as Rigged); }
        if(entity.guard) { barrier(view, entity as Rigged, entity.guard); }
        if(entity.caught?.kind === 'flat') {
            for(let i = 0; i < 3; i += 1) {
                const turn = now / 180 + i * 2.1;
                context.fillStyle = '#ffe36a';
                context.fillRect(Math.round(entity.x + 7 + Math.cos(turn) * 10) * s, Math.round(entity.y - 2 + Math.sin(turn) * 3) * s, 3 * s, 3 * s);
            }
        }
    });
    if(!king || !prey || !prey.caught) { return; }
    const big = king as Rigged, caught = prey.caught, spot = preySpot(view, big), pose = poseOf(big, now, spot);
    if(!pose) { return; }
    const grow = big.sizeFactor || 1,
        // Figur um den Fusspunkt vergroessert: die Haende liegen genau auf denen darunter.
        over = function(part: (c: CanvasRenderingContext2D) => void) {
            const x = (big.x + 8) * s, y = (big.y + 13) * s;
            context.save();
            context.translate(x, y);
            context.scale(grow, grow);
            context.translate(-x, -y);
            place(view, big, part);
            context.restore();
        };
    context.save();
    if(caught.kind === 'prey') {
        context.strokeStyle = 'rgba(255, 50, 40, ' + (0.55 + 0.4 * Math.sin(now / 90)) + ')';
        context.lineWidth = 2 * s;
        context.beginPath();
        context.ellipse((prey.x + 8) * s, (prey.y + 13) * s, 13 * s, 6 * s, 0, 0, Math.PI * 2);
        context.stroke();
        if(progress(king.act!, now) > 0.6) { over(function(c) { hand(c, pose, 0); hand(c, pose, 1); }); }
        if(progress(king.act!, now) > 0.9) {
            // die Beute nicht unter den Pranken verlieren
            view.drawEntity(prey);
            over(function(c) { grip(c, pose); });
        }
    } else {
        const total = progress({from: caught.from, until: caught.until - LINGER}, now),
            size = 1 - clamp((total - 0.68) / 0.3),
            at = world(big, mix(pose.hands[0], pose.hands[1], 0.5)),
            x = at[0] + Math.sin(now / 45) * 1.5, y = at[1], spotX = prey.x + 8, spotY = prey.y + 4;
        over(function(c) { hand(c, pose, 0); hand(c, pose, 1); });
        if(size > 0) {
            context.save();
            context.translate(x * s, y * s);
            context.rotate(Math.sin(now / 60) * 0.35);
            context.scale(size, size);
            context.translate(-spotX * s, -spotY * s);
            prey.lifted = true;
            view.drawEntity(prey);
            prey.lifted = false;
            context.restore();
            over(function(c) { grip(c, pose); });
        }
        if(total > 0.66 && total < 1) {
            const bite = world(big, mouth(pose));
            for(let i = 0; i < 14; i += 1) {
                const flight = (now / 260 + i / 14) % 1, angle = i * 0.45 + 0.1;
                context.fillStyle = i % 3 ? '#a3161c' : '#e8e0c8';
                context.fillRect(Math.round(bite[0] + Math.cos(angle) * 26 * flight) * s, Math.round(bite[1] + Math.sin(angle) * 10 * flight + 30 * flight * flight) * s, 2 * s, 2 * s);
            }
        }
    }
    context.restore();
}

// Leuchtende Bahn der Klinge beim Rundumschlag.
function slash(view: View, king: Rigged) {
    const pose = poseOf(king, view.game.currentTime);
    if(!pose || pose.spin === undefined) { return; }
    const s = view.scale, context = view.context, grow = king.sizeFactor || 1,
        centre = world(king, [32, 33]);
    context.save();
    context.lineCap = 'round';
    for(let i = 0; i < 6; i += 1) {
        context.strokeStyle = 'rgba(255, 240, 170, ' + (0.7 - i * 0.11) + ')';
        context.lineWidth = (6 - i) * s;
        context.beginPath();
        context.ellipse(centre[0] * s, centre[1] * s, 38 * grow * s, 15 * grow * s, 0, pose.spin + Math.PI - (i + 1) * 0.32, pose.spin + Math.PI - i * 0.32);
        context.stroke();
    }
    context.restore();
}

// Schimmernder Bogen: von dieser Seite geht nichts durch.
function barrier(view: View, king: Rigged, guard: Guard) {
    const now = view.game.currentTime, s = view.scale, context = view.context, grow = king.sizeFactor || 1,
        centre = world(king, [32, 34]), facing = ([0.5, 1, 0, 1.5])[guard.dir]! * Math.PI,
        hit = now - (king.clang ?? -1000) < 250;
    context.save();
    context.lineCap = 'round';
    context.strokeStyle = hit ? 'rgba(255, 255, 255, .95)' : 'rgba(150, 200, 255, ' + (0.45 + 0.2 * Math.sin(now / 120)) + ')';
    context.lineWidth = (hit ? 4 : 2) * s;
    context.beginPath();
    context.ellipse(centre[0] * s, centre[1] * s, 27 * grow * s, 20 * grow * s, 0, facing - 1.1, facing + 1.1);
    context.stroke();
    if(hit) {
        const x = centre[0] + Math.cos(facing) * 27 * grow, y = centre[1] + Math.sin(facing) * 20 * grow, fly = (now - king.clang!) / 250;
        for(let i = 0; i < 8; i += 1) {
            context.fillStyle = i % 2 ? '#fff6b0' : '#ffffff';
            context.fillRect(Math.round(x + Math.cos(i * 0.8) * 22 * fly) * s, Math.round(y + Math.sin(i * 0.8) * 22 * fly) * s, 2 * s, 2 * s);
        }
    }
    context.restore();
}

// Staubwolke, wo der Weggeschleuderte aufschlaegt.
function landing(view: View, entity: Figure, flung: Flung) {
    const s = view.scale, context = view.context,
        age = ((view.game.currentTime - flung.from) / (flung.until - flung.from) - 0.75) * 4;
    if(age < 0 || age >= 1) { return; }
    context.fillStyle = 'rgba(222, 200, 160, ' + 0.85 * (1 - age) + ')';
    [-1, 1].forEach(function(side) {
        context.beginPath();
        context.arc((entity.x + 8 + side * (8 + 14 * age)) * s, (entity.y + 13 - 4 * age) * s, (4 + 5 * age) * s, 0, Math.PI * 2);
        context.fill();
    });
}

// Jeder Schritt wirbelt Staub auf und laesst den Boden beben.
function dust(view: View, king: Figure, act: KingAct) {
    const now = view.game.currentTime, s = view.scale, context = view.context;
    if(!act.last || Math.abs(king.x - act.last.x) + Math.abs(king.y - act.last.y) >= 14) {
        if(act.last) {
            act.dust.push({x: king.x + 8, y: king.y + 13, from: now});
            if(act.dust.length % 2) { shake(); }
        }
        act.last = {x: king.x, y: king.y};
    }
    act.dust.forEach(function(puff) {
        const age = (now - puff.from) / 600;
        if(age >= 1) { return; }
        context.fillStyle = 'rgba(222, 200, 160, ' + 0.9 * (1 - age) + ')';
        [-1, 1].forEach(function(side) {
            context.beginPath();
            context.arc((puff.x + side * (8 + 20 * age)) * s, (puff.y - 6 * age) * s, (7 + 10 * age) * s, 0, Math.PI * 2);
            context.fill();
        });
    });
}
