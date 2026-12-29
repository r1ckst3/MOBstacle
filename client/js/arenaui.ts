// Kellerarena im Browser: zeichnet Raum, Zuschauer und Kaempfer, spielt den vom Server gerechneten Kampf ab und
// zeigt das Wettfenster. Die Figuren sind reine Anzeige und keine Spielobjekte.
import GameClient from './gameclient.js';
import type {GameClient as Client} from './gameclient.js';
import type {Game} from './game.js';
import Renderer from './renderer.js';
import type {Renderer as Drawing, Drawn} from './renderer.js';
import Flame from './flame.js';
import {floor, fence, stairsDown, booth, exclamation} from './arenaart.js';
import type {Paint} from './arenaart.js';
import type {MapArena} from '../../shared/js/mapdata.js';
import type {ArenaView, ArenaPairing, ArenaFighter, ArenaFrame, ArenaSide} from '../../shared/js/protocol.js';

type State = Extract<ArenaView, {kind: 'state'}>;
type Fight = {id: number; start: number; frames: ArenaFrame[]; done: number};
type Span = {from: number; until: number};
/** So viel von einer Figur, wie die Effekte des Renderers brauchen. */
type Figure = {x: number; y: number; proc?: (Span & {kind: number}) | null; ice?: Span | null; slash?: Span | null;
    flame?: InstanceType<typeof Flame> | null; hp: number; face: Facing; striking: number; moving: boolean};
type Facing = 'up' | 'down' | 'left' | 'right';
type Shot = {from: number; to: number; at: number; color: string};

const TICK_MS = 500, COLORS = ['#3d8bff', '#ff4a3d'] as const, SIDES = ['Blau', 'Rot'] as const;
const SHOTS: Record<string, string> = {fire: '#ff8a1e', ice: '#9adcff', bolt: '#fff27a'};

let client: Client | null = null, game: Game | null = null;
let state: State | null = null, since = 0, fight: Fight | null = null;
let figures: Figure[] = [], figuresFor = 0, shots: Shot[] = [];
let stake = 10, open = false, notice = '', noticeUntil = 0, timer = 0, walking = 0;

// --- Figuren ---
const shown = (): ArenaPairing | null => !state ? null : state.phase === 'bet' || !state.running ? state.open : state.running;

function line(pairing: ArenaPairing) {
    if(figuresFor === pairing.id && figures.length) { return; }
    figuresFor = pairing.id;
    shots = [];
    figures = pairing.team.map((f, i): Figure => ({x: f.side ? 88 : 8, y: i % 2 ? 54 : 10, hp: f.hp,
        face: f.side ? 'left' : 'right', striking: 0, moving: false}));
}

function sound(name: string) { game?.audioManager?.playSound(name); }

// Ein Ereignis des Kampfes; quiet: nachholen, wenn man mitten in einen Kampf kommt
function happen(event: ArenaFrame['e'][number], quiet: boolean) {
    const [from, kind, to, life] = event, target = figures[to]!, actor = figures[from]!;
    target.hp = life;
    if(quiet || !game) { return; }
    const now = game.currentTime, span = (ms: number) => ({from: now, until: now + ms});
    if(kind === 'heal') { actor.proc = {kind: -1, ...span(900)}; sound('drink'); return; }
    actor.striking = now + 420;
    if(SHOTS[kind]) { shots.push({from, to, at: now, color: SHOTS[kind]!}); }
    if(kind === 'miss') { sound('swing'); return; }
    if(kind === 'fire') { target.flame = new Flame(now, 1400); sound('fireball'); }
    else if(kind === 'ice') { target.ice = span(1500); sound('ice'); }
    else if(kind === 'bolt') { target.proc = {kind: Types.Effects.ZAP, ...span(700)}; sound('bolt'); }
    else if(kind === 'spikes') { target.proc = {kind: Types.Effects.SPIKES, ...span(600)}; sound('hit2'); }
    else if(kind === 'poison') { target.proc = {kind: Types.Effects.POISON, ...span(1400)}; sound('hit1'); }
    else {
        target.slash = span(260);
        if(kind === 'whirl') { actor.slash = span(500); actor.striking = now + 700; sound('spin'); }
        else { sound(to % 2 ? 'hit1' : 'hit2'); }
    }
}

function advance(pairing: ArenaPairing) {
    line(pairing);
    if(!fight || fight.id !== pairing.id || !state || state.phase === 'bet') { return; }
    const at = (performance.now() - fight.start) / TICK_MS, last = fight.frames.length - 1;
    const index = Math.min(last, Math.floor(at)), part = Math.min(1, at - index), next = Math.min(last, index + 1);
    // Treffer in der Mitte der halben Sekunde
    const due = Math.min(last, part >= 0.5 ? index + 1 : index);
    while(fight.done < due) {
        fight.done += 1;
        for(const event of fight.frames[fight.done]!.e) { happen(event, at - fight.done > 1.5); }
    }
    figures.forEach((figure, i) => {
        const a = fight!.frames[index]!.p[i]!, b = fight!.frames[next]!.p[i]!;
        const dx = b[0]! - a[0]!, dy = b[1]! - a[1]!;
        figure.x = a[0]! + dx * part;
        figure.y = a[1]! + dy * part;
        figure.moving = Math.abs(dx) + Math.abs(dy) > 2 && at < last;
        // zum naechsten lebenden Gegner schauen
        const foes = figures.filter((other, n) => pairing.team[n]!.side !== pairing.team[i]!.side && other.hp > 0);
        const foe = foes.sort((m, n) => Math.hypot(m.x - a[0]!, m.y - a[1]!) - Math.hypot(n.x - a[0]!, n.y - a[1]!))[0];
        if(foe) {
            const gx = foe.x - a[0]!, gy = foe.y - a[1]!;
            figure.face = Math.abs(gx) >= Math.abs(gy) ? (gx < 0 ? 'left' : 'right') : gy < 0 ? 'up' : 'down';
        }
    });
}

// --- Zeichnen ---
function painter(renderer: Drawing): Paint {
    const s = renderer.scale, context = renderer.context;
    return (x, y, w, h, color) => { context.fillStyle = color; context.fillRect(Math.round(x * s), Math.round(y * s), w * s, h * s); };
}

function sprite(renderer: Drawing, name: string, x: number, y: number, face: Facing, action: 'idle' | 'walk' | 'atk', weapon?: string) {
    const current = renderer.game as unknown as Game, art = current.sprites[name];
    if(!art || !art.isLoaded) { return; }
    const side = face === 'left' || face === 'right' ? 'right' : face;
    const key = [action + '_' + side, 'walk_' + side, 'idle_' + side, 'idle_down'].find(k => art.animationData[k])!;
    const context = renderer.context, s = renderer.scale, os = 1, ds = s;
    context.save();
    context.translate(Math.round(x) * s, Math.round(y) * s);
    if(face === 'left') { context.translate(16 * s, 0); context.scale(-1, 1); }
    for(const part of [art, weapon ? current.sprites[weapon] : null]) {
        const animation = part && part.isLoaded && part.animationData[key];
        if(!part || !animation) { continue; }
        const frame = Math.floor(Date.now() / (action === 'atk' ? 90 : action === 'walk' ? 110 : 500)) % animation.length;
        context.drawImage(part.image, frame * part.width * os, animation.row * part.height * os, part.width * os, part.height * os,
            part.offsetX * s, part.offsetY * s, part.width * os * ds, part.height * os * ds);
    }
    context.restore();
}

function ringUnder(renderer: Drawing, x: number, y: number, color: string) {
    const context = renderer.context, s = renderer.scale;
    context.save();
    context.beginPath();
    context.ellipse((x + 8) * s, (y + 13) * s, 11 * s, 5 * s, 0, 0, Math.PI * 2);
    context.fillStyle = color + '66';
    context.fill();
    context.lineWidth = 2 * s;
    context.strokeStyle = color;
    context.stroke();
    context.restore();
}

function fighters(renderer: Drawing, arena: MapArena) {
    const pairing = shown();
    if(!pairing) { return; }
    advance(pairing);
    const paint = painter(renderer), now = renderer.game.currentTime;
    const ox = (arena.ring.x + 1) * 16, oy = (arena.ring.y + 1) * 16;
    const order = figures.map((_, i) => i).sort((a, b) => figures[a]!.y - figures[b]!.y);
    for(const i of order) {
        const figure = figures[i]!, data: ArenaFighter = pairing.team[i]!, x = ox + figure.x, y = oy + figure.y;
        const dead = figure.hp <= 0, color = COLORS[data.side];
        const context = renderer.context;
        context.save();
        if(dead) { context.globalAlpha = 0.35; }
        ringUnder(renderer, x, y, color);
        const over = state!.phase === 'result' && !dead;
        sprite(renderer, data.sprite, x, y - (over ? Math.round(Math.abs(Math.sin(now / 140 + i)) * 4) : 0), dead ? 'down' : figure.face,
            !dead && figure.striking > now ? 'atk' : !dead && figure.moving ? 'walk' : 'idle', data.weapon);
        // die Effekte des Renderers kennen nur Lage und Zeit
        const effect = {...figure, x, y} as unknown as Drawn;
        if(figure.proc && now < figure.proc.until) { renderer.drawProc(effect); }
        if(figure.ice && now < figure.ice.until) { renderer.drawIce(effect); }
        if(figure.slash && now < figure.slash.until) { renderer.drawSlash(effect); }
        if(figure.flame) {
            if(figure.flame.update(now), figure.flame.isOver(now)) { figure.flame = null; }
            else { figure.flame.draw(renderer.context, effect, renderer.scale, now); }
        }
        context.restore();
        // Lebensbalken in Teamfarbe samt Wimpel
        paint(x - 3, y - 17, 22, 5, '#111014');
        paint(x - 2, y - 16, Math.ceil(20 * figure.hp / data.hp), 3, color);
        paint(x + 5, y - 23, 6, 4, color);
        paint(x + 7, y - 19, 2, 2, color);
    }
    shots = shots.filter(shot => now - shot.at < 260);
    for(const shot of shots) {
        const a = figures[shot.from]!, b = figures[shot.to]!, t = (now - shot.at) / 260;
        const x = ox + a.x + 8 + (b.x - a.x) * t, y = oy + a.y + 2 + (b.y - a.y) * t;
        paint(x - 3, y - 2, 6, 4, shot.color); paint(x - 2, y - 3, 4, 6, shot.color); paint(x - 1, y - 1, 2, 2, '#ffffff');
    }
}

Renderer.prototype.drawArena = function(this: Drawing, above: boolean) {
    const current = this.game as unknown as Game, map = current.map, arena = map?.arena, camera = this.camera;
    game = current;
    if(!arena || !map) { return; }
    const near = (x: number, y: number, w: number, h: number) =>
        x < camera.gridX + camera.gridW + 3 && x + w > camera.gridX - 3 && y < camera.gridY + camera.gridH + 4 && y + h > camera.gridY - 3;
    const paint = painter(this), room = arena.room;
    if(!above && near(arena.stairs.x, arena.stairs.y, 1, 1)) { stairsDown(paint, arena.stairs.x * 16, arena.stairs.y * 16); }
    if(!near(room.x, room.y, room.w, room.h)) { return; }
    const bookie = {x: arena.bookie.x * 16, y: arena.bookie.y * 16};
    if(!above) {
        floor(paint, arena);
        for(const [x, y, who, facing] of arena.seats) {
            // sitzend: etwas tiefer, die Beine verschwinden im Stuhl
            if(who) { sprite(this, who, x * 16, y * 16 - 2, facing, 'idle'); }
        }
        // der Wettstand steht hinter den Figuren, die davor vorbeigehen
        booth(paint, bookie.x, bookie.y);
        fence(paint, arena, false);
        fighters(this, arena);
        fence(paint, arena, true);
        return;
    }
    // ausserhalb des Rings ist es dunkler, der Ring ist beleuchtet
    const context = this.context, s = this.scale, ring = arena.ring;
    context.save();
    context.fillStyle = 'rgba(12, 6, 24, .42)';
    context.beginPath();
    context.rect((room.x * 16 - 8) * s, (room.y * 16 - 32) * s, (room.w * 16 + 16) * s, (room.h * 16 + 40) * s);
    context.rect(ring.x * 16 * s, (ring.y * 16 - 16) * s, ring.w * 16 * s, (ring.h * 16 + 16) * s);
    context.fill('evenodd');
    const cx = (ring.x + ring.w / 2) * 16 * s, cy = (ring.y + ring.h / 2) * 16 * s;
    const glow = context.createRadialGradient(cx, cy, 0, cx, cy, ring.w * 10 * s);
    glow.addColorStop(0, 'rgba(255, 214, 130, .20)');
    glow.addColorStop(1, 'rgba(255, 214, 130, 0)');
    context.fillStyle = glow;
    context.fillRect(cx - ring.w * 10 * s, cy - ring.w * 10 * s, ring.w * 20 * s, ring.w * 20 * s);
    context.restore();
    sprite(this, 'desertnpc', bookie.x, bookie.y, 'down', 'idle');
    exclamation(paint, bookie.x, bookie.y - 30 + Math.round(Math.sin(Date.now() / 250) * 2));
};

// --- Fenster ---
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
    const node = document.createElement(tag);
    if(className) { node.className = className; }
    if(text !== undefined) { node.textContent = text; }
    return node;
}

function button(text: string, action: () => void, className = '') {
    const node = element('button', 'bq-arena-button ' + className, text);
    node.type = 'button';
    node.addEventListener('click', event => { event.stopPropagation(); action(); });
    return node;
}

function root(id: string) {
    let node = document.getElementById(id);
    if(node) { return node; }
    node = element('div');
    node.id = id;
    if(id === 'bq-arena') {
        node.setAttribute('role', 'dialog');
        // Eingaben auf dem Fenster duerfen das Spiel nicht steuern
        ['click', 'mousedown', 'pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'contextmenu'].forEach(type => {
            node!.addEventListener(type, event => { event.stopPropagation(); });
        });
    }
    document.body.appendChild(node);
    if(id === 'bq-arena') {
        window.addEventListener('keydown', event => { if(open && event.key === 'Escape') { event.stopPropagation(); close(); } }, true);
    }
    return node;
}

const seconds = () => state ? Math.max(0, Math.ceil((state.left - (performance.now() - since)) / 1000)) : 0;
function status() {
    if(!state) { return ''; }
    if(performance.now() < noticeUntil) { return notice; }
    if(state.phase === 'bet') { return 'Kampf beginnt in ' + seconds() + ' s'; }
    return state.phase === 'fight' ? 'Der Kampf läuft!' : 'Kampf vorbei';
}

// Zeile oben im Bild: nur Anzeige, nimmt keine Tipps an
function hud() {
    const node = root('bq-arena-hud'), text = status();
    node.className = state && !open ? 'open' : '';
    if(node.textContent !== text) { node.textContent = text; }
    const line = document.querySelector('#bq-arena .bq-arena-status');
    if(line && line.textContent !== text) { line.textContent = text; }
}

function team(pairing: ArenaPairing, side: ArenaSide) {
    const box = element('div', 'bq-arena-team ' + (side ? 'side1' : 'side0'));
    box.appendChild(element('div', 'bq-arena-color', 'Team ' + SIDES[side]));
    for(const fighter of pairing.team.filter(f => f.side === side)) {
        const row = element('div', 'bq-arena-fighter');
        row.appendChild(element('span', '', fighter.name));
        row.appendChild(element('span', 'bq-arena-hp', fighter.hp + ' LP'));
        box.appendChild(row);
    }
    box.appendChild(element('div', 'bq-arena-odds', 'Gewinn ×' + pairing.odds[side].toFixed(2)));
    box.appendChild(element('div', 'bq-arena-pot', 'Einsätze: ' + pairing.stakes[side] + ' Gold'));
    return box;
}

function close() {
    open = false;
    const node = document.getElementById('bq-arena');
    if(node) { node.className = ''; node.textContent = ''; }
}

function render() {
    if(!open || !state || !state.open) { return; }
    const node = root('bq-arena'), pairing = state.open, panel = element('div', 'bq-arena-panel');
    node.className = 'open';
    node.textContent = '';
    const head = element('div', 'bq-arena-head');
    head.appendChild(element('span', 'bq-arena-title', 'Wetten'));
    head.appendChild(element('span', 'bq-arena-gold', 'Gold: ' + state.gold));
    head.appendChild(button('Schließen', close, 'bq-arena-close'));
    panel.appendChild(head);
    panel.appendChild(element('div', 'bq-arena-status', status()));
    if(state.running) {
        panel.appendChild(element('div', 'bq-arena-note', 'Du wettest auf den nächsten Kampf.'));
        if(state.running.mine) {
            panel.appendChild(element('div', 'bq-arena-note', 'Laufende Wette: ' + state.running.mine.stake + ' Gold auf ' + SIDES[state.running.mine.side]));
        }
    }
    const teams = element('div', 'bq-arena-teams');
    teams.appendChild(team(pairing, 0));
    teams.appendChild(team(pairing, 1));
    panel.appendChild(teams);
    if(pairing.mine) {
        panel.appendChild(element('div', 'bq-arena-note', 'Deine Wette: ' + pairing.mine.stake + ' Gold auf ' + SIDES[pairing.mine.side]));
    } else if(state.gold < 10) {
        panel.appendChild(element('div', 'bq-arena-note', 'Du brauchst mindestens 10 Gold zum Wetten.'));
    } else {
        const max = Math.min(100, state.gold), row = element('div', 'bq-arena-stake'), value = element('span', 'bq-arena-value'),
            slider = element('input');
        stake = Math.max(10, Math.min(max, stake));
        slider.type = 'range';
        slider.min = '10';
        slider.max = String(max);
        slider.value = String(stake);
        slider.setAttribute('aria-label', 'Einsatz');
        const set = (amount: number) => {
            stake = Math.max(10, Math.min(max, amount));
            slider.value = String(stake);
            value.textContent = stake + ' Gold';
        };
        set(stake);
        slider.addEventListener('input', () => set(Number(slider.value)));
        row.appendChild(button('−', () => set(stake - 5)));
        row.appendChild(slider);
        row.appendChild(button('+', () => set(stake + 5)));
        row.appendChild(value);
        panel.appendChild(row);
        const actions = element('div', 'bq-arena-actions');
        for(const side of [0, 1] as const) {
            actions.appendChild(button(side ? 'Auf Rot' : 'Auf Blau', () => {
                actions.querySelectorAll('button').forEach(b => { b.disabled = true; });
                client?.sendMessage([Types.Messages.ARENA, 'bet', pairing.id + ':' + side + ':' + stake]);
            }, 'side' + side));
        }
        panel.appendChild(actions);
    }
    node.appendChild(panel);
}

function leave() {
    close();
    state = null;
    fight = null;
    figures = [];
    window.clearInterval(timer);
    timer = 0;
    hud();
}

function receive(view: ArenaView) {
    if(view.kind === 'leave') { leave(); return; }
    if(view.kind === 'fight') {
        fight = {id: view.id, start: performance.now() - view.elapsed, frames: view.frames, done: 0};
        figuresFor = 0;
        // Gong nur zum Beginn und nur fuer Zuschauer (nur sie bekommen die Nachricht)
        if(view.elapsed < 1000) {
            sound('gong');
        }
        return;
    }
    if(view.kind === 'result') {
        notice = (view.winner === null ? 'Unentschieden!' : view.winner ? 'Team Rot gewinnt!' : 'Team Blau gewinnt!');
        if(view.stake) {
            notice += ' ' + (view.winner === null ? 'Einsatz zurück.' : view.back ? 'Du bekommst ' + view.back + ' Gold.' : 'Wette verloren.');
        }
        noticeUntil = performance.now() + 7000;
        hud();
        return;
    }
    state = view;
    since = performance.now();
    if(!timer) { timer = window.setInterval(hud, 250); }
    render();
    hud();
}

GameClient.prototype.receiveArena = function(this: Client, data) {
    client = this;
    receive(data[1]);
};

// true: der Tipp galt dem Wettstand
function tap(current: Game): boolean {
    window.clearInterval(walking);
    const arena = current.map?.arena;
    if(!arena || !current.started || !current.player || current.player.isDead || !current.client) { return false; }
    const pos = current.getMouseGridPosition(), spot = arena.bookie;
    if(Math.abs(pos.x - spot.x) > 1 || pos.y > spot.y || pos.y < spot.y - 2) { return false; }
    client = current.client;
    const near = () => Math.max(Math.abs(current.player!.gridX - spot.x), Math.abs(current.player!.gridY - spot.y)) <= 2;
    const show = () => { open = true; render(); client!.sendMessage([Types.Messages.ARENA, 'look', '']); };
    if(near()) { show(); return true; }
    current.makePlayerGoTo(spot.x, spot.y + 1);
    let tries = 0;
    walking = window.setInterval(() => {
        tries += 1;
        const player = current.player;
        if(player && !player.isMoving() && near()) { window.clearInterval(walking); show(); }
        else if(tries > 60 || !player || player.isDead || (tries > 5 && !player.isMoving())) { window.clearInterval(walking); }
    }, 150);
    return true;
}

export default {tap, close};
