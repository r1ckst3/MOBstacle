'use strict';
// Der alte Holzfaeller: leiht seine Axt, drei Staemme im Wald zerhacken, das Holz einsammeln.
// Die Axt ist waehrend der Aufgabe nur geliehen: gespeichert bleibt die eigene Waffe (player.questWeapon).
import type {World, Player, Npc, Point} from '../types/game.cts';
import type {JournalEntry} from '../../shared/js/protocol';
const StateFile = require('./state-file.cts') as import('./state-file.cts').Api;
const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

type Saved = {active?: boolean; chopped?: number; wood?: number; done?: boolean};
type Log = Npc & {hits: number; lastHit: number};
type Piece = Npc & {owner: string; at: number; passable: boolean};
export type Camp = {man: Npc; logs: Log[]; pieces: Piece[]; waiting: number[]; markedAt: number};
type CampWorld = World & {camp?: Camp | null; addEntity(entity: Npc): void};

const NAME = 'Holzfäller Stefan', LOG_NAME = 'Baumstamm';
const LOGS = 3, HITS = 5, HIT_MS = 500, PIECES = 2, NEEDED = LOGS * PIECES, GOLD = 30,
    REGROW_MS = 30000, LOST_MS = 5 * 60000;

const file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'wood.json');
const state: {[name: string]: Saved} = StateFile.load(file, {});
const save = () => { StateFile.save(file, state); };
(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { delete state[name]; }
    save();
}, function() { return Object.keys(state); });

let nextId = 870000000;
const key = (player: Player) => String(player.name).toLowerCase();
const record = (player: Player): Saved => state[key(player)] || {};
const say = (world: World, npc: Npc, player: Player, text: string) => world.pushToPlayer(player, new Messages.Chat(npc, text));
const announce = (world: World, player: Player, text: string) => {
    world.pushToPlayer(player, {serialize: () => [Types.Messages.ANNOUNCEMENT, text]});
};
const gap = (a: Point, b: Point) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function add(world: CampWorld, kind: number, spot: Point, data: {name: string; label?: number; passable?: number}) {
    const NpcClass = require('./npc.cts') as new (id: number, kind: number, x: number, y: number, data: unknown) => Npc;
    const npc = new NpcClass(nextId++, kind, spot.x, spot.y, data);
    npc.onDuty = true;
    world.addEntity(npc);
    world.npcs[npc.id] = npc;
    return npc;
}
function remove(world: CampWorld, npc: Npc) {
    delete world.npcs[npc.id];
    world.despawn(npc);
}
function show(world: CampWorld, npc: Npc) { world.pushToAdjacentGroups(npc.group, new Messages.Spawn(npc)); }

// Das Waldgebiet der Karte (wie bei den Schafen).
function forest(world: World) {
    return world.map && world.map.sheepPen && world.map.sheepPen.grounds.find(a => a.id === 'forest');
}

// Liegt der Platz unter Kronen, Daechern oder dem Hexenhaus? Geprueft wird auch die Nachbarschaft, dorthin faellt das Holz.
function covered(world: CampWorld, spot: Point): boolean {
    const w = world as CampWorld & {questArt?: {width: number; data: (number | number[])[]; high?: number[];
        witch?: {house: Point}} | null; woodHigh?: Set<number>};
    if(w.questArt === undefined) {
        try { w.questArt = JSON.parse(fs.readFileSync((require('./client-map.cts') as import('./client-map.cts').Api).file(), 'utf8')); }
        catch(e) { w.questArt = null; }
    }
    const art = w.questArt;
    if(!art || art.width !== world.map.width) { return false; }
    const house = art.witch && art.witch.house, size = require('../../tools/map/witch.cts') as {W: number; H: number};
    if(house && spot.x >= house.x - 1 && spot.x <= house.x + size.W && spot.y >= house.y - 1 && spot.y <= house.y + size.H + 1) { return true; }
    const high = w.woodHigh || (w.woodHigh = new Set(art.high || []));
    for(let y = spot.y - 2; y <= spot.y + 1; y += 1) {
        for(let x = spot.x - 1; x <= spot.x + 1; x += 1) {
            if(([] as number[]).concat(art.data[y * art.width + x] || 0).some(id => high.has(id))) { return true; }
        }
    }
    return false;
}

// Freier Platz im Wald: ringsum begehbar (ein Stamm sperrt so nie einen Weg), gut sichtbar und fern der anderen.
function hide(world: CampWorld, others: Point[], apart: number): Point | null {
    const area = forest(world);
    if(!area) { return null; }
    let fallback: Point | null = null;
    for(let attempt = 0; attempt < 800; attempt += 1) {
        const p = {x: area.x + Utils.random(area.w), y: area.y + Utils.random(area.h)};
        let open = !(world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(p.x, p.y));
        for(let dy = -1; dy <= 1 && open; dy += 1) {
            for(let dx = -1; dx <= 1; dx += 1) { open = open && world.isValidPosition(p.x + dx, p.y + dy); }
        }
        if(!open || covered(world, p)) { continue; }
        fallback = p;
        if(others.every(o => gap(o, p) > apart)) { return p; }
    }
    return fallback;
}

function grow(world: CampWorld) {
    const camp = world.camp!, spot = hide(world, [camp.man as Point].concat(camp.logs), 12);
    if(!spot) { return; }
    const log = add(world, Types.Entities.LOG, spot, {name: LOG_NAME}) as Log;
    log.hits = 0;
    log.lastHit = 0;
    camp.logs.push(log);
    show(world, log);
}

function spawn(base: World) {
    const world = base as CampWorld;
    const area = forest(world);
    if(!area) { return; }
    // Der Holzfaeller steht am Suedrand des Waldes, dem Dorf zugewandt.
    const south = {x: area.x + Math.floor(area.w / 2), y: area.y + area.h - 4};
    let spot: Point = south;
    search: for(let r = 0; r <= 10; r += 1) {
        for(let dy = -r; dy <= r; dy += 1) {
            for(let dx = -r; dx <= r; dx += 1) {
                const x = south.x + dx, y = south.y + dy;
                if([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(d => world.isValidPosition(x + d[0]!, y + d[1]!))) { spot = {x: x, y: y}; break search; }
            }
        }
    }
    world.camp = {man: add(world, Types.Entities.LUMBERJACK, spot, {name: NAME, label: 1}), logs: [], pieces: [], waiting: [], markedAt: 0};
    for(let i = 0; i < LOGS; i += 1) { grow(world); }
}

// ---- Axt ----------------------------------------------------------------

function wear(world: World, who: Player, kind: number) {
    const player = who as unknown as import('../types/server.cts').PlayerClass;
    const put = () => {
        player.send(player.equip(kind).serialize());
        player.broadcast(player.equip(kind));
    };
    player.equipWeapon(kind);
    put();
}

/** Beim Beitritt: laeuft die Aufgabe, haelt der Spieler wieder die geliehene Axt. */
function join(world: World, player: Player) {
    player.questWeapon = null;
    if(!record(player).active) { return; }
    player.questWeapon = player.weapon;
    wear(world, player, Types.Entities.AXE);
}

/** Waffe aufgehoben, waehrend die Axt geliehen ist: die eigene wird ggf. getauscht, die Axt bleibt in der Hand. */
function loot(world: World, player: Player, kind: number): boolean {
    if(!player.questWeapon || !Types.isWeapon(kind)) { return false; }
    if(Types.getWeaponRank(kind) > Types.getWeaponRank(player.questWeapon)) {
        player.questWeapon = kind;
        player.keepWeapon(kind);
        announce(world, player, 'Deine neue Waffe wartet, bis du die Axt zurückgibst.');
    }
    wear(world, player, Types.Entities.AXE);
    // Der Client wechselt beim Aufheben mit kurzem Blinken: danach noch einmal richtigstellen.
    setTimeout(() => { if(player.questWeapon && world.players[player.id] === player) { wear(world, player, Types.Entities.AXE); } }, 2000).unref();
    return true;
}

// ---- Gespraech, Hacken, Einsammeln --------------------------------------

function complete(world: CampWorld, player: Player, man: Npc) {
    const own = player.questWeapon || Types.Entities.SWORD1;
    const better = Types.getWeaponRank(own) > Types.getWeaponRank(Types.Entities.AXE);
    state[key(player)] = {done: true};
    save();
    player.questWeapon = null;
    if(better) {
        wear(world, player, own);
        say(world, man, player, 'Dein Holz wärmt meine alten Knochen. Du hast schon eine bessere Waffe, also nehme ich die Axt zurück.');
    } else {
        wear(world, player, Types.Entities.AXE);
        player.keepWeapon(Types.Entities.AXE);
        say(world, man, player, 'Dein Holz wärmt meine alten Knochen. Behalte die Axt, sie gehört jetzt dir!');
    }
    (require('./gold.cts') as import('./gold.cts').Api).add(player, GOLD);
    announce(world, player, 'Aufgabe erledigt: Das Holz ist gebracht. Du erhältst 30 Gold.');
}

function talkMan(world: CampWorld, player: Player, man: Npc) {
    const saved = record(player);
    if(saved.done) { say(world, man, player, 'Das Feuer brennt. Danke noch einmal!'); return; }
    if(saved.active) {
        if((saved.wood || 0) >= NEEDED) { complete(world, player, man); return; }
        say(world, man, player, 'Zerhacke drei Baumstämme im Wald und sammle das Holz ein. (' + (saved.wood || 0) + '/6)');
        return;
    }
    if((require('./quest-limit.cts') as import('./quest-limit.cts').Api).full(world, player)) {
        say(world, man, player, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!');
        return;
    }
    state[key(player)] = {active: true, chopped: 0, wood: 0};
    save();
    player.questWeapon = player.weapon;
    wear(world, player, Types.Entities.AXE);
    say(world, man, player, 'Ach, mir fehlt die Kraft zum Holzhacken. Nimm meine Axt und zerhacke drei Baumstämme, die im Wald liegen!');
}

function chop(world: CampWorld, player: Player, log: Log, now: number) {
    const saved = state[key(player)];
    if(!saved || !saved.active) { say(world, log, player, 'Ein dicker Baumstamm. Ohne Axt geht hier nichts.'); return; }
    if((saved.chopped || 0) >= LOGS) { say(world, log, player, 'Genug gehackt. Sammle das Holz ein!'); return; }
    if(now - log.lastHit < HIT_MS) { return; }
    log.lastHit = now;
    log.hits += 1;
    if(log.hits < HITS) { say(world, log, player, 'Tschak! ' + log.hits + '/5'); return; }
    const camp = world.camp!, spot = {x: log.x, y: log.y};
    camp.logs.splice(camp.logs.indexOf(log), 1);
    remove(world, log);
    camp.waiting.push(now + REGROW_MS);
    saved.chopped = (saved.chopped || 0) + 1;
    save();
    // nicht unter die Fuesse: einsammeln muss man selbst
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(d => ({x: spot.x + d[0]!, y: spot.y + d[1]!}))
        .filter(p => p.x !== player.x || p.y !== player.y).slice(0, PIECES)
        .forEach(p => drop(world, player, p, now));
}

function drop(world: CampWorld, player: Player, spot: Point, now: number) {
    const piece = add(world, Types.Entities.WOOD, spot, {name: 'Holz', passable: 1}) as Piece;
    piece.passable = true; // sonst sperrt der Server den Schritt auf das Stueck
    piece.owner = key(player);
    piece.at = now;
    world.camp!.pieces.push(piece);
    show(world, piece);
}

function collect(world: CampWorld, player: Player, piece: Piece) {
    const camp = world.camp!, saved = state[key(player)];
    if(piece.owner !== key(player) || !saved || !saved.active) { return; }
    camp.pieces.splice(camp.pieces.indexOf(piece), 1);
    remove(world, piece);
    saved.wood = Math.min(NEEDED, (saved.wood || 0) + 1);
    save();
    announce(world, player, saved.wood >= NEEDED ? 'Alles Holz beisammen. Bring es Holzfäller Stefan!' : 'Holz eingesammelt: ' + saved.wood + '/6');
}

/** NPC angesprochen (auch ein Hieb auf einen Stamm). true: gehoert zu dieser Aufgabe. */
function talk(base: World, player: Player, npc: Npc, now = Date.now()): boolean {
    const world = base as CampWorld;
    const camp = world.camp;
    if(!camp) { return false; }
    if(npc === camp.man) { if(gap(npc, player) <= 2) { talkMan(world, player, npc); } return true; }
    const log = camp.logs.find(l => l === npc);
    if(log) { if(gap(log, player) <= 1) { chop(world, player, log, now); } return true; }
    const piece = camp.pieces.find(p => p === npc);
    if(piece) { if(gap(piece, player) <= 1) { collect(world, player, piece); } return true; }
    return false;
}

function mark(player: Player) {
    const saved = record(player);
    return saved.done ? 0 : !saved.active || (saved.wood || 0) >= NEEDED ? 1 : 0;
}

function tick(base: World, now: number) {
    const world = base as CampWorld;
    const camp = world.camp;
    if(!camp) { return; }
    const players = Object.values(world.players).map(p => p!).filter(p => p && p.name && !p.isDead);
    for(const piece of camp.pieces.slice()) {
        const owner = players.find(p => key(p) === piece.owner);
        if(owner) {
            piece.at = now;
            if(owner.x === piece.x && owner.y === piece.y) { collect(world, owner, piece); }
        } else if(now - piece.at > LOST_MS) {
            camp.pieces.splice(camp.pieces.indexOf(piece), 1);
            remove(world, piece);
        }
    }
    while(camp.waiting.length && now >= camp.waiting[0]!) { camp.waiting.shift(); grow(world); }
    if(now - camp.markedAt < 1500) { return; }
    camp.markedAt = now;
    for(const player of players) {
        const saved = record(player);
        // Verlorenes Holz (Neustart, lange weg) liegt wieder beim Holzfaeller.
        if(saved.active) {
            let missing = (saved.chopped || 0) * PIECES - (saved.wood || 0) - camp.pieces.filter(p => p.owner === key(player)).length;
            for(let i = 1; missing > 0 && i <= 6; i += 1) {
                const spot = {x: camp.man.x - 3 + i, y: camp.man.y + 1};
                if(world.isValidPosition(spot.x, spot.y)) { drop(world, player, spot, now); missing -= 1; }
            }
        }
        if(Math.abs(camp.man.x - player.x) < 60 && Math.abs(camp.man.y - player.y) < 40) {
            world.pushToPlayer(player, new Messages.Effect(camp.man, Types.Effects.SIGN, mark(player)));
        }
    }
}

function journal(player: Player): JournalEntry[] {
    const saved = record(player);
    if(!saved.active) { return []; }
    const done = (saved.wood || 0) >= NEEDED;
    return [['Holz für den Holzfäller', 'Zerhacke drei Baumstämme im Wald und sammle das Holz ein.', 'Fortschritt: ' + (saved.wood || 0) + '/6',
        'Belohnung: die Axt und 30 Gold', NAME, done ? 1 : 0]];
}

const api = {spawn: spawn, talk: talk, tick: tick, journal: journal, join: join, loot: loot, mark: mark,
    HITS: HITS, HIT_MS: HIT_MS, _state: state};
module.exports = api;
export type Api = typeof api;
