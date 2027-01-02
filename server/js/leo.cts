'use strict';
// Leo: Goblins haben ihm beim Baden Ruestung und Schwert geklaut. Jeder erlegte Goblin laesst mit 20 % eines
// davon fallen. Wer beides an den Strand bringt, den begleitet der gepanzerte Leo und kaempft mit.
// Es gibt nur einen Leo: unterwegs (state.knight) fehlt der Junge am Strand. Der Fortschritt gilt je Held.
import type {World, Player, Mob, Npc, Point} from '../types/game.cts';
import type {JournalEntry} from '../../shared/js/protocol';
const StateFile = require('./state-file.cts') as import('./state-file.cts').Api;
const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Formulas = require('./formulas.cts') as import('./formulas.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');
const Homeward = require('./homeward.cts') as import('./homeward.cts').Api;
const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');

type Part = 'sword' | 'armor';
type Saved = {active?: boolean; sword?: boolean; armor?: boolean; done?: boolean};
type Piece = Npc & {owner: string; part: Part; at: number; passable?: boolean};
export type Knight = Npc & {
    owner: number | null; ownerName: string; hitPoints: number; maxHitPoints: number; potions: number;
    home: Point; companion: boolean; isDead: boolean; nextStepAt?: number; nextStrikeAt?: number; hurtAt: {[id: number]: number};
};
export type Beach = {spot: Point; boy: Npc | null; knight: Knight | null; pieces: Piece[]; restUntil: number; markedAt: number};
type LeoWorld = World & {leo?: Beach | null; addEntity(entity: Npc): void; attachBrain(entity: Npc): unknown};

const NAME = 'Leo', CHANCE = 0.2, HEALTH = 1.5, POTIONS = 2,
    STEP_MS = 110, RUSH_MS = 60, RUSH_FROM = 4, STRIKE_MS = 800, HURT_MS = 1400, HELP_RADIUS = 4, LOST = 10, REST_MS = 30000, LOST_MS = 5 * 60000,
    PARASOL = 481; // Kachel des Sonnenschirms (tools/map/beach.cts)
const PARTS: {[p in Part]: {kind: 'LEOSWORD' | 'LEOARMOR'; name: string; found: string}} = {
    sword: {kind: 'LEOSWORD', name: 'Leos Schwert', found: 'Du hast Leos Schwert gefunden!'},
    armor: {kind: 'LEOARMOR', name: 'Leos Rüstung', found: 'Du hast Leos Rüstung gefunden!'}
};

const file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'leo.json');
const state: {[name: string]: Saved} = StateFile.load(file, {});
const save = () => { StateFile.save(file, state); };
(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { delete state[name]; }
    save();
}, function() { return Object.keys(state); });

let nextId = 880000000;
const key = (player: Player) => String(player.name).toLowerCase();
const record = (player: Player): Saved => state[key(player)] || {};
const say = (world: World, npc: Npc, player: Player, text: string) => world.pushToPlayer(player, new Messages.Chat(npc, text));
const announce = (world: World, player: Player, text: string) => {
    world.pushToPlayer(player, {serialize: () => [Types.Messages.ANNOUNCEMENT, text]});
};
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const gap = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const share = (knight: Knight) => Math.max(1, Math.round(100 * knight.hitPoints / knight.maxHitPoints));
const showHealth = (world: World, knight: Knight) => {
    world.pushToAdjacentGroups(knight.group, new Messages.Effect(knight, Types.Effects.CHAMPION, share(knight)));
};

function freeNear(world: World, x: number, y: number): Point {
    for(let radius = 0; radius <= 6; radius += 1) {
        for(let dy = -radius; dy <= radius; dy += 1) {
            for(let dx = -radius; dx <= radius; dx += 1) {
                if(world.isValidPosition(x + dx, y + dy) && !world.isPositionOccupied(x + dx, y + dy)) { return {x: x + dx, y: y + dy}; }
            }
        }
    }
    return {x: x, y: y};
}

function add(world: LeoWorld, kind: number, spot: Point, data: {name: string; label?: number; passable?: number}) {
    const NpcClass = require('./npc.cts') as new (id: number, kind: number, x: number, y: number, data: unknown) => Npc;
    const npc = new NpcClass(nextId++, kind, spot.x, spot.y, data);
    npc.onDuty = true; // wird hier gefuehrt, nicht vom Zufallsverhalten
    world.addEntity(npc);
    world.npcs[npc.id] = npc;
    return npc;
}
function remove(world: LeoWorld, npc: Npc) {
    delete world.npcs[npc.id];
    world.despawn(npc);
}
function show(world: World, npc: Npc) { world.pushToAdjacentGroups(npc.group, new Messages.Spawn(npc)); }

// ---- Platz am Strand ------------------------------------------------------

// Der Sonnenschirm, der dem Wasser am naechsten steht (steht nur in der Browserkarte; Zimmer haben diese Kachel nicht).
function findParasol(map: {width: number; data: (number | number[])[]}): Point | null {
    for(let i = map.data.length - 1; i >= 0; i -= 1) {
        const x = i % map.width;
        if(x < 112 && ([] as number[]).concat(map.data[i]!).includes(PARASOL)) { return {x: x, y: Math.floor(i / map.width)}; }
    }
    return null;
}

function parasol(): Point | null {
    try {
        return findParasol(JSON.parse(fs.readFileSync((require('./client-map.cts') as import('./client-map.cts').Api).file(), 'utf8')));
    } catch(error) { return null; /* ohne Karte (Tests) gilt der Ersatzplatz */ }
}

// Vom Dorfplatz aus zu Fuss erreichbare Felder, auch durch Tueren (der Strand liegt hinter Durchgaengen).
function reach(world: World, from: Point): Set<string> {
    const seen = new Set([from.x + ',' + from.y]), queue: Point[] = [from], doors = (world.map && world.map.doors) || [];
    for(let i = 0; i < queue.length && i < 200000; i += 1) {
        const tile = queue[i]!;
        const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(s => ({x: tile.x + s[0]!, y: tile.y + s[1]!}));
        for(const d of doors) { if(d.x === tile.x && d.y === tile.y) { next.push({x: d.tx, y: d.ty}); } }
        for(const p of next) {
            const id = p.x + ',' + p.y;
            if(!seen.has(id) && world.isValidPosition(p.x, p.y)) { seen.add(id); queue.push(p); }
        }
    }
    return seen;
}

function place(world: LeoWorld, shade: Point | null): Point {
    const square = freeNear(world, 38, Stretch.y(world.map && world.map.stretch, 38, 210));
    const seen = reach(world, square);
    const fine = (p: Point) => world.isValidPosition(p.x, p.y) && !world.isPositionOccupied(p.x, p.y) && seen.has(p.x + ',' + p.y);
    if(shade) {
        for(const [dx, dy] of [[2, 1], [-1, 1], [2, 2], [-1, 2], [0, 2], [1, 2], [2, 0], [-1, 0], [3, 1], [-2, 1]]) {
            const p = {x: shade.x + dx!, y: shade.y + dy!};
            if(fine(p)) { return p; }
        }
    }
    // kein Schirm: irgendwo an der Wasserlinie
    const x = 40;
    for(let dx = 0; dx < 30; dx += 1) {
        for(let y = ((world.map && world.map.height) || 420); y > 250; y -= 1) {
            const p = {x: x - dx, y: y};
            if(fine(p)) { return p; }
        }
    }
    return square;
}

function bathe(world: LeoWorld) {
    const beach = world.leo!;
    const boy = add(world, Types.Entities.LEOBEACH, freeNear(world, beach.spot.x, beach.spot.y), {name: NAME, label: 1});
    beach.boy = boy;
    show(world, boy);
}

function spawn(base: World, shade: Point | null = parasol()) {
    const world = base as LeoWorld;
    world.leo = {spot: {x: 0, y: 0}, boy: null, knight: null, pieces: [], restUntil: 0, markedAt: 0};
    world.leo.spot = place(world, shade);
    bathe(world);
}

// ---- Begleiter ------------------------------------------------------------

function follow(world: LeoWorld, knight: Knight, player: Player) {
    knight.owner = player.id;
    knight.ownerName = player.name;
    knight.homeward = null;
    knight.potions = POTIONS;
    knight.maxHitPoints = knight.hitPoints = Math.round(HEALTH * player.maxHitPoints);
    showHealth(world, knight);
}

// Aus dem Jungen am Strand wird der Ritter an derselben Stelle.
function dress(world: LeoWorld, player: Player) {
    const beach = world.leo!, boy = beach.boy!;
    const spot = {x: boy.x, y: boy.y};
    remove(world, boy);
    beach.boy = null;
    const knight = add(world, Types.Entities.LEO, spot, {name: NAME, label: 1}) as Knight;
    knight.home = beach.spot;
    knight.companion = true;
    knight.isDead = false;
    knight.hurtAt = {};
    world.attachBrain(knight);
    beach.knight = knight;
    show(world, knight);
    follow(world, knight, player);
    return knight;
}

// zurueck in die Badehose
function undress(world: LeoWorld) {
    const beach = world.leo!;
    if(beach.knight) { remove(world, beach.knight); }
    beach.knight = null;
    bathe(world);
}

// Spruenge (Tueren, weit abgehaengt) gehen nicht Schritt fuer Schritt.
function warp(world: LeoWorld, knight: Knight, x: number, y: number) {
    const spot = freeNear(world, x, y);
    world.pushToAdjacentGroups(knight.group, new Messages.Destroy(knight));
    knight.setPosition(spot.x, spot.y);
    world.handleEntityGroupMembership(knight);
    show(world, knight);
    showHealth(world, knight);
}

function fall(world: LeoWorld, owner: Player, now: number) {
    const beach = world.leo!;
    announce(world, owner, 'Leo wurde niedergestreckt. Er erholt sich am Strand.');
    remove(world, beach.knight!);
    beach.knight = null;
    beach.restUntil = now + REST_MS;
}

/** Schaden an Leo; vor dem letzten Treffer trinkt er einen seiner zwei Heiltraenke (wirkt wie beim Helden). */
function hurt(world: LeoWorld, owner: Player, damage: number, now: number) {
    const knight = world.leo!.knight!;
    knight.hitPoints -= damage;
    if(knight.hitPoints <= 0) {
        if(knight.potions <= 0) { fall(world, owner, now); return; }
        knight.potions -= 1;
        knight.hitPoints = Math.min(knight.maxHitPoints, Types.Potions.HEAL);
        announce(world, owner, 'Leo trinkt einen Heiltrank! (Noch ' + knight.potions + ')');
    }
    showHealth(world, knight);
}

// Feind: wer den Herrn oder Leo angreift, sonst das naechste Monster in der Naehe.
function enemy(world: World, knight: Knight, owner: Player): Mob | null {
    let best: Mob | null = null, score = Infinity;
    for(const id of Object.keys(world.mobs)) {
        const mob = world.mobs[id as unknown as number]!;
        if(mob.poultry || mob.isDead || mob.hitPoints <= 0) { continue; }
        const near = distance(mob, knight);
        if(mob.target !== owner.id && distance(mob, owner) > HELP_RADIUS && near > 1) { continue; }
        if(near < score && distance(mob, owner) <= LOST) {
            score = near;
            best = mob;
        }
    }
    return best;
}

// Herr weg: gefallen laeuft er zu Fuss zum Strand, abgemeldet ist er gleich wieder dort.
function leave(world: LeoWorld, owner: Player | null) {
    const knight = world.leo!.knight!;
    const died = owner ? owner.isDead : Boolean(world.fallen && world.fallen.has(knight.ownerName));
    knight.owner = null;
    if(died) {
        if(owner) { announce(world, owner, 'Du bist gefallen. Leo läuft zurück zum Strand.'); }
        if(Homeward.send(world, knight, knight.home)) { return; }
    }
    undress(world);
}

function fight(world: LeoWorld, owner: Player, now: number) {
    const knight = world.leo!.knight!;
    const max = Math.round(HEALTH * owner.maxHitPoints);
    if(max !== knight.maxHitPoints) {
        knight.hitPoints = Math.max(1, Math.round(knight.hitPoints * max / knight.maxHitPoints));
        knight.maxHitPoints = max;
        showHealth(world, knight);
    }
    // Monster neben Leo schlagen zu
    for(const id of Object.keys(world.mobs)) {
        const other = world.mobs[id as unknown as number]!;
        if(other.poultry || other.isDead || distance(knight, other) !== 1 || now < (knight.hurtAt[other.id] || 0) ||
           other.frozenUntil > now || other.panicUntil > now) { continue; }
        knight.hurtAt[other.id] = now + HURT_MS;
        world.pushToAdjacentGroups(knight.group, new Messages.Effect(knight, Types.Effects.SLASH, 220));
        hurt(world, owner, Math.max(1, Formulas.dmg(other.weaponLevel, owner.armorLevel)), now);
        if(!world.leo!.knight) { return; }
    }
    const mob = enemy(world, knight, owner);
    if(!mob || distance(knight, mob) !== 1 || now < (knight.nextStrikeAt || 0)) { return; }
    knight.nextStrikeAt = now + STRIKE_MS;
    const damage = Math.max(8, Formulas.dmg(owner.weaponLevel + 1, mob.armorLevel)),
        toward = mob.x > knight.x ? Types.Orientations.RIGHT : mob.x < knight.x ? Types.Orientations.LEFT :
            mob.y > knight.y ? Types.Orientations.DOWN : Types.Orientations.UP;
    world.pushToAdjacentGroups(knight.group, new Messages.Effect(knight, Types.Effects.STRIKE, toward));
    world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.SLASH, 220));
    if((require('./king.cts') as import('./king.cts').Api).deflects(world, mob, knight as unknown as Parameters<import('./king.cts').Api['deflects']>[2])) { return; }
    mob.receiveDamage(damage, owner.id);
    world.handleMobHate(mob.id, owner.id, 1);
    world.handleHurtEntity(mob, owner, damage);
}

// ---- Fundstuecke ----------------------------------------------------------

/** Erlegter Goblin: jeder Beteiligte, dem noch etwas fehlt, hat 20 % auf eines der fehlenden Stuecke. */
function onKill(base: World, killer: Player | null, mob: Mob, now = Date.now()) {
    const world = base as LeoWorld, beach = world.leo;
    if(!beach || mob.kind !== Types.Entities.GOBLIN || mob.summoned) { return; }
    const ids = new Set((killer ? [killer.id] : []).concat((mob.hatelist || []).map(e => e.id)));
    ids.forEach(function(id: number) {
        const player = world.players[id];
        if(!player || !record(player).active) { return; }
        const saved = record(player), owner = key(player);
        const missing = (Object.keys(PARTS) as Part[]).filter(part => !saved[part] && !beach.pieces.some(p => p.owner === owner && p.part === part));
        if(!missing.length || Math.random() >= CHANCE) { return; }
        const part = missing[Utils.random(missing.length)]!;
        const piece = add(world, Types.Entities[PARTS[part].kind], {x: mob.x, y: mob.y}, {name: PARTS[part].name, passable: 1}) as Piece;
        piece.passable = true; // auch fuer den Server: man laeuft drueber, um es aufzuheben
        piece.owner = owner;
        piece.part = part;
        piece.at = now;
        beach.pieces.push(piece);
        show(world, piece);
        announce(world, player, 'Der Goblin hat etwas fallen lassen!');
    });
}

function collect(world: LeoWorld, player: Player, piece: Piece) {
    const beach = world.leo!, saved = state[key(player)];
    if(piece.owner !== key(player) || !saved || !saved.active) { return; }
    beach.pieces.splice(beach.pieces.indexOf(piece), 1);
    remove(world, piece);
    saved[piece.part] = true;
    save();
    announce(world, player, PARTS[piece.part].found);
    if(saved.sword && saved.armor) { announce(world, player, 'Beides beisammen. Bring es Leo an den Strand!'); }
}

// ---- Gespraech ------------------------------------------------------------

function talkBoy(world: LeoWorld, player: Player, boy: Npc) {
    const saved = record(player);
    if(saved.done) {
        say(world, boy, player, 'Da bist du ja! Warte, ich ziehe meine Rüstung an. Ich komme mit!');
        dress(world, player);
        return;
    }
    if(saved.active) {
        if(saved.sword && saved.armor) {
            state[key(player)] = {done: true};
            save();
            say(world, boy, player, 'Meine Rüstung und mein Schwert! Danke! Jetzt weiche ich dir nicht mehr von der Seite.');
            announce(world, player, 'Aufgabe erledigt: Leo kämpft jetzt an deiner Seite.');
            dress(world, player);
            return;
        }
        say(world, boy, player, saved.sword ? 'Mein Schwert hast du schon! Die Goblins haben noch meine Rüstung.' :
            saved.armor ? 'Meine Rüstung hast du schon! Die Goblins haben noch mein Schwert.' :
                'Die Goblins haben noch meine Rüstung und mein Schwert.');
        return;
    }
    if((require('./quest-limit.cts') as import('./quest-limit.cts').Api).full(world, player)) {
        say(world, boy, player, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!');
        return;
    }
    state[key(player)] = {active: true};
    save();
    say(world, boy, player, 'Hilfe! Beim Baden haben Goblins meine Rüstung und mein Schwert geklaut. Findest du sie?');
}

function talkKnight(world: LeoWorld, player: Player, knight: Knight) {
    if(knight.owner === player.id) { say(world, knight, player, 'Ich bin bei dir. Geh voran!'); return; }
    if(knight.owner !== null) { say(world, knight, player, 'Ich kämpfe gerade an der Seite eines anderen Helden.'); return; }
    if(!record(player).done) { say(world, knight, player, 'Ich bin auf dem Weg zurück zum Strand.'); return; }
    say(world, knight, player, 'Schön, dich zu sehen! Ich komme wieder mit.');
    follow(world, knight, player);
}

/** NPC angesprochen. true: gehoert zu Leo. */
function talk(base: World, player: Player, npc: Npc): boolean {
    const world = base as LeoWorld, beach = world.leo;
    if(!beach) { return false; }
    if(npc === beach.boy) { if(gap(npc, player) <= 2) { talkBoy(world, player, npc); } return true; }
    if(npc === beach.knight) { if(gap(npc, player) <= 2) { talkKnight(world, player, beach.knight); } return true; }
    const piece = beach.pieces.find(p => p === npc);
    if(piece) { if(gap(piece, player) <= 1) { collect(world, player, piece); } return true; }
    return false;
}

function mark(world: World, player: Player) {
    const saved = record(player);
    if(saved.done) { return 0; }
    if(saved.active) { return saved.sword && saved.armor ? 1 : 0; }
    return (require('./quest-limit.cts') as import('./quest-limit.cts').Api).full(world, player) ? 0 : 1;
}

function journal(player: Player): JournalEntry[] {
    const saved = record(player);
    if(!saved.active) { return []; }
    const found = (saved.sword ? 1 : 0) + (saved.armor ? 1 : 0);
    return [['Leo und die Goblins', 'Goblins haben Leos Rüstung und Schwert geklaut. Finde beides und bring es an den Strand.',
        'Fortschritt: ' + found + '/2', 'Belohnung: Leo kämpft an deiner Seite', NAME, found === 2 ? 1 : 0]];
}

// ---- Takt -----------------------------------------------------------------

/** Laufen und Aufsammeln im schnellen Takt, damit Leo dem Helden auch schraeg auf den Fersen bleibt. */
function run(base: World, now: number) {
    const world = base as LeoWorld, beach = world.leo;
    if(!beach) { return; }
    for(const piece of beach.pieces.slice()) {
        for(const player of Object.values(world.players)) {
            if(player && !player.isDead && player.x === piece.x && player.y === piece.y) { collect(world, player, piece); }
        }
    }
    const knight = beach.knight;
    if(!knight) { return; }
    if(knight.owner === null) {
        if(!Homeward.step(world, knight, now)) { undress(world); }
        return;
    }
    const owner = world.players[knight.owner];
    if(!owner || owner.isDead) { return; }
    if(distance(knight, owner) > LOST) { warp(world, knight, owner.x, owner.y); return; }
    if(now < (knight.nextStepAt || 0)) { return; }
    const brain = world.brains[knight.id];
    if(!brain) { return; }
    const mob = enemy(world, knight, owner);
    if(mob ? distance(knight, mob) === 1 : distance(knight, owner) <= 2) { return; }
    knight.nextStepAt = now + (distance(knight, owner) > RUSH_FROM ? RUSH_MS : STEP_MS); // zurueckgefallen: aufholen
    const goal = mob || owner;
    brain.stepToward(goal.x, goal.y);
}

function tick(base: World, now: number) {
    const world = base as LeoWorld, beach = world.leo;
    if(!beach) { return; }
    const players = Object.values(world.players).map(p => p!).filter(p => p && p.name && !p.isDead);
    const knight = beach.knight;
    if(knight && knight.owner !== null) {
        const owner = world.players[knight.owner] || null;
        if(!owner || owner.isDead) { leave(world, owner); }
        else { fight(world, owner, now); }
    }
    if(!beach.boy && !beach.knight && now >= beach.restUntil) { bathe(world); }
    // nicht abgeholte Stuecke eines laengst abgemeldeten Helden verschwinden (der Goblin laesst es neu fallen)
    for(const piece of beach.pieces.slice()) {
        if(players.some(p => key(p) === piece.owner)) { piece.at = now; }
        else if(now - piece.at > LOST_MS) {
            beach.pieces.splice(beach.pieces.indexOf(piece), 1);
            remove(world, piece);
        }
    }
    if(now - beach.markedAt < 1500) { return; }
    beach.markedAt = now;
    const npc: Npc | null = beach.boy || beach.knight;
    if(!npc) { return; }
    for(const player of players) {
        if(Math.abs(npc.x - player.x) < 60 && Math.abs(npc.y - player.y) < 40) {
            world.pushToPlayer(player, new Messages.Effect(npc, Types.Effects.SIGN, beach.boy ? mark(world, player) : 0));
        }
    }
}

const api = {spawn: spawn, talk: talk, tick: tick, run: run, onKill: onKill, journal: journal, mark: mark, hurt: hurt,
    share: share, findParasol: findParasol, _state: state, CHANCE: CHANCE};
module.exports = api;
export type Api = typeof api;
