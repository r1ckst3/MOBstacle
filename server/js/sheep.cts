'use strict';
import type {World, Player, Npc, Point} from '../types/game.cts';
import type {JournalEntry} from '../../shared/js/protocol';
type Pen = import('../../shared/js/mapdata').SheepPen;
type Sheep = Npc & {name: string; spot: Point; penned: boolean; leader: string | null; at: number; passable: boolean; sheepQuest: boolean; origin?: Point | null};
export type Flock = {farmer: Npc; sheep: Sheep[]; until: number};
type Farmer = Npc & {sheepQuest: boolean; at: number; goal: Point | null};
type SheepWorld = World & {flock?: Flock | null; sheepFarmer?: Farmer | null; sheepAt?: number; sheepMarkedAt?: number; sheepSignAt?: number;
    addEntity(entity: Npc): void};
type Saved = {round: number; active: boolean; nextAt: number; food: {[name: string]: boolean};
    penned: {[sheep: string]: string}; owed?: {[name: string]: number}};   // owed: noch abzuholende Schafe
// Wanderquest: ein Bauer bleibt immer am Gehege, seine drei Schafe muessen mit Futter heimgelockt werden.
const StateFile = require('./state-file.cts') as import('./state-file.cts').Api;
const Homeward = require('./homeward.cts') as import('./homeward.cts').Api;
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var SHEEP = [{name: 'Cosmo', kind: 'BLACKSHEEP'}, {name: 'Wanda', kind: 'BLACKSHEEP'}, {name: 'Wolly', kind: 'SHEEP'}],
    FARMER = 'Schafhirte Jan',
    ACHIEVEMENT = 29,
    POTIONS = 3,
    FIRST_MS = [2 * 60000, 6 * 60000] as const,
    AGAIN_MS = [10 * 60000, 30 * 60000] as const,
    THANKS_MS = 45000,
    FOLLOW_MS = 90,
    SEARCH = 200,
    WANDER_MS = [2500, 5500] as const,
    ROAM = 5,
    HEAR = 40,
    NEAR_PEN = 4,
    PAUSE_MS = [4000, 11000] as const,
    STROLL_MS = 500,
    GREET = 3,
    STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const Steps = require('./steps.cts') as import('./steps.cts').Api;

var file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'sheep.json');
var state: Saved = {round: 0, active: false, nextAt: 0, food: {}, penned: {}};
Object.assign(state, StateFile.load(file, {}));
// Obergrenze fuer offene Auftraege (server/js/quest-limit.cts): ab MAX kein neues Schaf-Futter.
var questFull = function(world: World, player: Player) { return (require('./quest-limit.cts') as import('./quest-limit.cts').Api).full(world, player); };
var save = function() { StateFile.save(file, state); };

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { delete state.food[name]; if(state.owed) { delete state.owed[name]; } }
    save();
});

var nextId = 850000000;
var key = function(name: string) { return String(name).toLowerCase(); };
var gap = function(a: Point, b: Point) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
var between = function(range: readonly [number, number]) { return range[0] + Utils.random(range[1] - range[0]); };
var players = function(world: World) { return Object.keys(world.players).map(function(id: string) { return world.players[id]!; }); };
var inside = function(pen: Pen, p: Point) { return p.x > pen.x && p.x < pen.x + pen.w - 1 && p.y > pen.y && p.y < pen.y + pen.h - 1; };
var penGap = function(pen: Pen, p: Point) {
    return Math.max(0, pen.x - p.x, p.x - (pen.x + pen.w - 1)) + Math.max(0, pen.y - p.y, p.y - (pen.y + pen.h - 1));
};

function say(world: World, npc: Npc, player: Player, text: string) { world.pushToPlayer(player, new Messages.Chat(npc, text)); }
function announce(world: World, player: Player, text: string) {
    world.pushToPlayer(player, {serialize: function() { return [Types.Messages.ANNOUNCEMENT, text]; }});
}

var doorCache = new WeakMap<object, Set<string>>();
// Zu Fuss: Schafe gehen durch keine Tuer.
function walkable(world: World, x: number, y: number) {
    var doors = doorCache.get(world.map);
    if(!doors) {
        doors = new Set((world.map.doors || []).map(function(d) { return d.x + ',' + d.y; }));
        doorCache.set(world.map, doors);
    }
    return world.isValidPosition(x, y) && !doors.has(x + ',' + y);
}

// Breitensuche: erster Schritt zum naechsten Feld, das goal erfuellt; null = kein Weg.
function step(world: World, from: Point, goal: (p: Point) => boolean, limit: number): Point | null {
    if(goal(from)) { return from; }
    var queue: {x: number; y: number; steps: number; first: Point | null}[] = [{x: from.x, y: from.y, steps: 0, first: null}],
        seen = new Set([from.x + ',' + from.y]);
    for(var i = 0; i < queue.length; i += 1) {
        var tile = queue[i]!;
        if(tile.steps >= limit) { continue; }
        for(var j = 0; j < Steps.AROUND.length; j += 1) {
            var d = Steps.AROUND[j]!, x = tile.x + d[0], y = tile.y + d[1];
            if(seen.has(x + ',' + y) || !walkable(world, x, y) || !Steps.open(tile, d, function(i, k) { return walkable(world, i, k); })) { continue; }
            seen.add(x + ',' + y);
            var first = tile.first || {x: x, y: y};
            if(goal({x: x, y: y})) { return first; }
            queue.push({x: x, y: y, steps: tile.steps + 1, first: first});
        }
    }
    return null;
}

// Alle vom Bauern aus zu Fuss erreichbaren Felder.
function reachable(world: World, from: Point) {
    var seen = new Set([from.x + ',' + from.y]), queue: Point[] = [from];
    for(var i = 0; i < queue.length; i += 1) {
        for(var j = 0; j < 4; j += 1) {
            var x = queue[i]!.x + STEPS[j]![0], y = queue[i]!.y + STEPS[j]![1];
            if(!seen.has(x + ',' + y) && walkable(world, x, y)) { seen.add(x + ',' + y); queue.push({x: x, y: y}); }
        }
    }
    return seen;
}

// Zufaelliger Platz am Strand, im Wald oder im Oedland.
function hide(world: SheepWorld, pen: Pen, reach: Set<string>, others: Point[]) {
    for(var attempt = 0; attempt < 600 && pen.grounds.length; attempt += 1) {
        var area = pen.grounds[Utils.random(pen.grounds.length)]!,
            p = {x: area.x + Utils.random(area.w), y: area.y + Utils.random(area.h)};
        var open = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(function(d) { return reach.has((p.x + d[0]!) + ',' + (p.y + d[1]!)); });
        if(open && !(world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(p.x, p.y)) &&
           others.every(function(o) { return gap(o, p) > 8; })) { return p; }
    }
    return pen.farmer;
}

function add(world: SheepWorld, kind: string, spot: Point, data: {name: string; label: number; passable?: number}) {
    var NpcClass = require('./npc.cts') as new (id: number, kind: number, x: number, y: number, data: unknown) => Npc;
    var npc = new NpcClass(nextId++, Types.Entities[kind as keyof typeof Types.Entities], spot.x, spot.y, data);
    world.addEntity(npc);
    world.npcs[npc.id] = npc;
    return npc;
}

function freeInPen(world: SheepWorld, pen: Pen, flock: Sheep[], self: Sheep | null) {
    return function(p: Point) {
        return inside(pen, p) && flock.every(function(s) { return s === self || s.x !== p.x || s.y !== p.y; });
    };
}

// Der Bauer ist immer da, auch zwischen zwei Runden.
function farmerAt(world: SheepWorld, pen: Pen, now: number) {
    if(world.sheepFarmer) { return world.sheepFarmer; }
    var farmer = add(world, 'VILLAGER', pen.farmer, {name: FARMER, label: 1}) as Farmer;
    farmer.sheepQuest = true;
    farmer.at = now + between(PAUSE_MS);
    farmer.goal = null;
    world.sheepFarmer = farmer;
    return farmer;
}

// Ein Feld aussen um den Zaun; der Platz vor dem Tor bleibt frei.
function beside(pen: Pen, p: Point) {
    var ring = penGap(pen, p) > 0 && p.x >= pen.x - 1 && p.x <= pen.x + pen.w && p.y >= pen.y - 1 && p.y <= pen.y + pen.h;
    return ring && !pen.gate.some(function(g) { return Math.abs(g[0]! - p.x) + Math.abs(g[1]! - p.y) === 1; });
}

// Meist steht er am Tor, ab und zu schlendert er am Zaun entlang. Wer herankommt, fuer den bleibt er stehen.
function stroll(world: SheepWorld, pen: Pen, farmer: Farmer, now: number) {
    if(now < farmer.at) { return; }
    if(players(world).some(function(p) { return gap(p, farmer) <= GREET; })) { farmer.at = now + STROLL_MS; return; }
    if(!farmer.goal) {
        var spots: Point[] = [pen.farmer];
        if(farmer.x === pen.farmer.x && farmer.y === pen.farmer.y) {
            for(var y = pen.y - 1; y <= pen.y + pen.h; y += 1) {
                for(var x = pen.x - 1; x <= pen.x + pen.w; x += 1) { if(beside(pen, {x: x, y: y})) { spots.push({x: x, y: y}); } }
            }
        }
        farmer.goal = spots[Utils.random(spots.length)]!;
    }
    var goal = farmer.goal, queue: {p: Point; first: Point | null}[] = [{p: farmer, first: null}], seen = new Set([farmer.x + ',' + farmer.y]);
    var next: Point | null = null;
    for(var i = 0; i < queue.length && !next; i += 1) {
        for(var j = 0; j < Steps.AROUND.length; j += 1) {
            var d = Steps.AROUND[j]!, p = {x: queue[i]!.p.x + d[0], y: queue[i]!.p.y + d[1]};
            if(seen.has(p.x + ',' + p.y) || !beside(pen, p) || !walkable(world, p.x, p.y) ||
               !Steps.open(queue[i]!.p, d, function(x, y) { return walkable(world, x, y); })) { continue; }
            seen.add(p.x + ',' + p.y);
            var first = queue[i]!.first || p;
            if(p.x === goal.x && p.y === goal.y) { next = first; break; }
            queue.push({p: p, first: first});
        }
    }
    if(next) { world.moveBrainEntity(farmer, next.x, next.y); }
    if(!next || (farmer.x === goal.x && farmer.y === goal.y)) {
        farmer.goal = null;
        farmer.at = now + between(PAUSE_MS);
    } else { farmer.at = now + STROLL_MS; }
}

function appear(world: SheepWorld, now: number) {
    var pen = world.map.sheepPen;
    if(!pen || world.flock) { return false; }
    if(!state.active) {
        state.round += 1;
        state.active = true;
        state.food = {};
        state.penned = {};
        save();
    }
    var reach = reachable(world, pen.farmer), flock: Sheep[] = [];
    var farmer = farmerAt(world, pen, now);
    SHEEP.forEach(function(entry) {
        var penned = Boolean(state.penned[entry.name]), spot = pen!.farmer;
        if(penned) {
            for(var x = pen!.x + 1; x < pen!.x + pen!.w - 1 && spot === pen!.farmer; x += 1) {
                if(freeInPen(world, pen!, flock, null)({x: x, y: pen!.y + 1})) { spot = {x: x, y: pen!.y + 1}; }
            }
        } else {
            spot = hide(world, pen!, reach, flock);
        }
        var npc = add(world, entry.kind, spot, {name: entry.name, label: 1, passable: 1}) as Sheep;
        npc.name = entry.name;
        npc.spot = {x: spot.x, y: spot.y};
        npc.penned = penned;
        npc.leader = null;
        npc.at = now + between(WANDER_MS);
        npc.passable = true;
        npc.sheepQuest = true;
        flock.push(npc);
    });
    // Neustart waehrend des Dankes: complete() lief schon, nur die Frist fehlt.
    world.flock = {farmer: farmer, sheep: flock, until: flock.every(function(s) { return s.penned; }) ? now + THANKS_MS : 0};
    players(world).forEach(function(player) { tell(world, player); });
    return true;
}

function tell(world: SheepWorld, player: Player) {
    var told = player as Player & {sheepTold?: number};
    if(told.sheepTold === state.round || !player.name) { return; }
    told.sheepTold = state.round;
    announce(world, player, 'Ein Schafhirte am Dorfrand hat seine Schafe Cosmo, Wanda und Wolly verloren!');
}

function vanish(world: SheepWorld) {
    var flock = world.flock!;
    flock.sheep.forEach(function(npc) {
        world.pushToAdjacentGroups(npc.group, new Messages.Destroy(npc));
        delete world.npcs[npc.id];
        world.removeEntity(npc);
    });
    world.flock = null;
}

function arrive(world: SheepWorld, sheep: Sheep, now: number) {
    state.penned[sheep.name] = sheep.leader!;
    sheep.penned = true;
    sheep.leader = null;
    sheep.at = now + between(WANDER_MS);
    save();
    var missing = SHEEP.filter(function(s) { return !state.penned[s.name]; }).length;
    if(missing) {
        players(world).forEach(function(player) {
            if(state.food[key(player.name)]) {
                announce(world, player, sheep.name + ' ist wieder im Gehege. Noch ' + missing + (missing === 1 ? ' Schaf fehlt.' : ' Schafe fehlen.'));
            }
        });
    } else { complete(world, now); }
}

const GOLD = 100;   // je gebrachtem Schaf, abzuholen beim Bauern

function complete(world: SheepWorld, now: number) {
    var helpers = Array.from(new Set(Object.values(state.penned))),
        Progress = require('./progress.cts') as import('./progress.cts').Api;
    var owed = state.owed || (state.owed = {});
    helpers.forEach(function(name) {
        var player = players(world).filter(function(p) { return p.name === name; })[0];
        owed[key(name)] = (owed[key(name)] || 0) + Object.values(state.penned).filter(function(n) { return n === name; }).length;
        Progress.unlock(player || {name: name} as Player, ACHIEVEMENT);
    });
    save();
    players(world).forEach(function(player) {
        announce(world, player, 'Alle Schafe sind wieder zu Hause! Danke an ' + helpers.join(' und ') + '. Für jedes gebrachte Schaf gibt es ' + GOLD + ' Gold. Die Belohnung wartet beim Schafhirten.');
    });
    world.flock!.until = now + THANKS_MS;
}

// Die Belohnung wartet beim Bauern, auch ueber Runden und Abmeldungen hinweg.
function collect(world: World, player: Player, npc: Npc) {
    var name = key(player.name), sheep = state.owed && state.owed[name];
    if(!sheep) { return false; }
    delete state.owed![name];
    save();
    say(world, npc, player, 'Tausend Dank fürs Heimbringen! Hier ist deine Belohnung.');
    announce(world as SheepWorld, player, 'Du erhältst ' + GOLD * sheep + ' Gold.');
    (require('./gold.cts') as import('./gold.cts').Api).add(player, GOLD * sheep);
    player.potions = Math.min(Types.Potions.MAX, (player.potions || 0) + POTIONS);
    player.send([Types.Messages.POTIONS, player.potions]);
    return true;
}

function journal(world: World, player: Player): JournalEntry[] {
    var flock = (world as SheepWorld).flock, name = key(player.name), owed = state.owed && state.owed[name], list: JournalEntry[] = [];
    var ask = 'Meine drei Schafe sind weggelaufen! Hier hast du Futter, um sie anzulocken. Bitte bring sie mir zurück!';
    var reward = 'Belohnung: ' + GOLD + ' Gold je gebrachtem Schaf';
    if(owed) { list.push(['Die verlorenen Schafe', ask, 'Fortschritt: 3/3', reward, 'Schafhirte', 1]); }
    if(flock && !flock.until && state.food[name]) {
        list.push(['Die verlorenen Schafe', ask, 'Fortschritt: ' + Object.keys(state.penned).length + '/3', reward, 'Schafhirte', 0]);
    }
    return list;
}

function talk(world: World, player: Player, npc: Npc) {
    var w = world as SheepWorld, flock = w.flock;
    if(!(npc as Sheep).sheepQuest || !player.name) { return false; }
    if((npc === w.sheepFarmer || flock && npc === flock.farmer) && collect(world, player, npc)) { return true; }
    if(!flock) {
        say(world, npc, player, 'Ruhig heute. Cosmo, Wanda und Wolly sind draußen auf der Weide.');
        return true;
    }
    var name = key(player.name);
    if(npc === flock.farmer) {
        var missing = SHEEP.filter(function(s) { return !state.penned[s.name]; }).map(function(s) { return s.name; });
        if(!missing.length) { say(world, npc, player, 'Alle drei sind wieder da. Tausend Dank!'); }
        else if(!state.food[name] && questFull(world, player)) { say(world, npc, player, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!'); }
        else if(!state.food[name]) {
            state.food[name] = true;
            save();
            say(world, npc, player, 'Meine drei Schafe sind weggelaufen! Hier hast du Futter, um sie anzulocken. Bitte bring sie mir zurück!');
            announce(world, player, 'Du hast Schaffutter bekommen. Tippe ein Schaf an, dann folgt es dir.');
        } else {
            say(world, npc, player, 'Es fehlt noch: ' + missing.join(', ') + '. Führ sie durchs Tor ins Gehege.');
        }
        return true;
    }
    var sheep = npc as Sheep;
    if(sheep.penned) { say(world, npc, player, 'Määäh!'); }
    else if(!state.food[name]) { say(world, npc, player, 'Mäh!'); }
    else if(sheep.leader && sheep.leader !== player.name && leaderOf(w, sheep) && gap(sheep, leaderOf(w, sheep)!) <= 12) {
        say(world, npc, player, 'Mäh! (Es läuft gerade ' + sheep.leader + ' nach.)');
    } else {
        // wo es vor dem ersten Mitnehmen stand: dorthin laeuft es, wenn der Fuehrende stirbt
        sheep.origin = sheep.origin || {x: sheep.spot.x, y: sheep.spot.y};
        sheep.homeward = null;
        sheep.leader = player.name;
        sheep.at = 0;
        say(world, npc, player, 'Määäh! (' + sheep.name + ' folgt dir.)');
    }
    return true;
}

function leaderOf(world: SheepWorld, sheep: Sheep) {
    return players(world).filter(function(p) { return p.name === sheep.leader && !p.isDead; })[0];
}

function move(world: SheepWorld, sheep: Sheep, to: Point) {
    world.moveBrainEntity(sheep, to.x, to.y);
}

function goHome(world: SheepWorld, sheep: Sheep) {
    sheep.leader = null;
    if(sheep.origin && Homeward.send(world, sheep, sheep.origin)) { sheep.spot = sheep.origin; }
    sheep.origin = null;
}

function follow(world: SheepWorld, pen: Pen, sheep: Sheep, now: number) {
    var leader = leaderOf(world, sheep), flock = world.flock!.sheep;
    sheep.at = now + FOLLOW_MS;
    if(!leader) {
        // nur abgemeldet: stehen bleiben und warten; gestorben: zurueck an den alten Platz
        if(players(world).some(function(p) { return p.name === sheep.leader && p.isDead; })) { goHome(world, sheep); }
        return;
    }
    var next: Point | null = null;
    if(penGap(pen, leader) <= NEAR_PEN && penGap(pen, sheep) <= 3 * NEAR_PEN) {
        next = step(world, sheep, freeInPen(world, pen, flock, sheep), SEARCH);
    }
    if(!next) {
        var target = leader;
        next = step(world, sheep, function(p) {
            var d = gap(p, target);
            return d >= 1 && d <= 2 && flock.every(function(s) { return s === sheep || s.x !== p.x || s.y !== p.y; });
        }, SEARCH);
    }
    if(!next) { sheep.at = now + 600; return; }
    if(next.x !== sheep.x || next.y !== sheep.y) { move(world, sheep, next); }
    sheep.spot = {x: sheep.x, y: sheep.y};
    if(inside(pen, sheep)) { arrive(world, sheep, now); }
}

function wander(world: SheepWorld, pen: Pen, sheep: Sheep, now: number) {
    sheep.at = now + between(WANDER_MS);
    // wer daneben steht, soll das Schaf antippen koennen
    if(!sheep.penned && players(world).some(function(p) { return gap(p, sheep) <= 2; })) { return; }
    var d = Steps.AROUND[Utils.random(8)]!, to = {x: sheep.x + d[0], y: sheep.y + d[1]};
    if(!Steps.open(sheep, d, function(x, y) { return walkable(world, x, y); })) { return; }
    if(sheep.penned) {
        if(!freeInPen(world, pen, world.flock!.sheep, sheep)(to)) { return; }
    } else if(!walkable(world, to.x, to.y) || inside(pen, to) || gap(to, sheep.spot) > ROAM) { return; }
    move(world, sheep, to);
}

// Ausrufezeichen je Spieler: nur wer noch kein Futter hat.
function mark(world: SheepWorld) {
    var flock = world.flock, farmer = world.sheepFarmer!;
    players(world).forEach(function(player) {
        if(flock) { tell(world, player); }
        ((flock ? flock.sheep : []) as Npc[]).concat(farmer).forEach(function(npc) {
            if(Math.abs(npc.x - player.x) < HEAR && Math.abs(npc.y - player.y) < HEAR) {
                var name = key(player.name);
                var sign = npc === farmer && ((state.owed && state.owed[name]) || flock && !flock.until && !state.food[name] && !questFull(world, player)) ? 1 : 0;
                world.pushToPlayer(player, new Messages.Effect(npc, Types.Effects.SIGN, sign));
            }
        });
    });
}

function tick(world: World, now: number) {
    var w = world as SheepWorld, pen = w.map && w.map.sheepPen;
    if(!pen || now - (w.sheepAt || 0) < 50) { return; }
    w.sheepAt = now;
    stroll(w, pen, farmerAt(w, pen, now), now);
    if(now - (w.sheepSignAt || 0) >= 1500) {
        w.sheepSignAt = now;
        mark(w);
    }
    var flock = w.flock;
    if(!flock) {
        if(state.active) { appear(w, now); return; }
        if(!state.nextAt || (!w.sheepMarkedAt && state.nextAt < now)) {
            state.nextAt = now + between(FIRST_MS);
            save();
        }
        w.sheepMarkedAt = w.sheepMarkedAt || now;
        if(now >= state.nextAt) { appear(w, now); }
        return;
    }
    if(flock.until && now >= flock.until) {
        vanish(w);
        state.active = false;
        state.food = {};
        state.penned = {};
        state.nextAt = now + between(AGAIN_MS);
        save();
        return;
    }
    flock.sheep.forEach(function(sheep) {
        if(!sheep.leader && Homeward.step(w, sheep, now)) { return; }
        if(now < sheep.at) { return; }
        if(sheep.leader) { follow(w, pen!, sheep, now); }
        else { wander(w, pen!, sheep, now); }
    });
}

const api = {journal: journal, tick: tick, talk: talk, appear: appear, state: function() { return state; }};
module.exports = api;
export type Api = typeof api;
