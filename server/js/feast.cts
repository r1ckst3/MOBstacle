'use strict';
import type {World, Npc, Player, Point, Champion} from '../types/game.cts';
import type {ServerMessage} from '../../shared/js/protocol';
// path/at: Weg zum Steg (path[0] = Tanzplatz) und wie weit die Figur darauf ist
type Dancer = {npc: Npc; spot: Point; from: Point; onDuty: boolean | undefined; brain: {stepToward(x: number, y: number): boolean};
    path: Point[]; at: number; blocked: number};
export type Feast = {phase: 'gather' | 'dance' | 'march' | 'pier' | 'return'; until: number; at: number; beats: number; dancers: Dancer[];
    arrived: boolean; seen: number; musicAt: number};
// Siegesfest: faellt der Skelettkoenig, tanzen die Dorfbewohner in der Dorfmitte, bis der Kronentraeger
// heruntergekommen ist, begleiten ihn zum Steg und kehren dann heim.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Brain = (require('./brain.cts') as import('./brain.cts').Api).Brain,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var CENTRE = {x: 38, y: 210},
    AREA = {x: 30, y: 40},
    GATHER_MS = 14000,
    DANCE_MS = 16000,            // ohne Kronentraeger (niemand, auf den man warten koennte)
    ARRIVE = 10,                 // so nah an der Dorfmitte gilt er als angekommen
    ENCORE_MS = 5000,            // danach wird noch so lange getanzt
    CAP_MS = 10 * 60000,         // laengstens wird so lange auf ihn gewartet
    ABSENT_MS = 3 * 60000,       // so lange darf er tot oder abgemeldet sein
    PIER_MS = 2 * 60000,
    RETURN_MS = 20000,
    STEP_MS = 220,
    BEAT_MS = 500,
    MUSIC_MS = 20000,            // Musik laeuft am Client nur so lange weiter, wenn nichts mehr kommt
    MUSIC_EVERY_MS = 5000,
    SPREAD = 8,                  // wer weiter voraus ist, wartet auf die anderen
    INDOORS = 112,               // ab dieser Spalte liegen die Innenraeume
    CHEERS = ['Hurra!', 'Der König ist gefallen!', 'Juhu!', 'Ein Hoch auf unseren Helden!', 'Wir sind frei!', 'Tanzt mit!'];

const Steps = require('./steps.cts') as import('./steps.cts').Api;

var centre = function(world: World) { return Stretch.point(world.map && world.map.stretch, CENTRE); };
var voyage = function() { return require('./voyage.cts') as import('./voyage.cts').Api; };

function dancers(world: World) {
    var middle = centre(world);
    var cowboy = world.village && world.village.cowboy;
    return Object.keys(world.npcs || {}).map(function(id: string) { return world.npcs[id]!; }).filter(function(npc: Npc) {
        return !(npc as Npc & {sheepQuest?: boolean}).sheepQuest && npc !== cowboy && npc !== world.healer && !(npc as {companion?: boolean}).companion && !npc.isDead && npc.kind !== Types.Entities.GUARD &&
            !(npc === world.champion && (npc as Champion).owner !== null) &&
            Math.abs(npc.x - middle.x) <= AREA.x && Math.abs(npc.y - middle.y) <= AREA.y * 1.5;
    });
}

var free = function(world: World, x: number, y: number) { return world.isValidPosition(x, y) && !world.isPositionOccupied(x, y); };

// Plaetze im Schachbrett um die Mitte, damit jeder Platz zum Tanzen hat.
function places(world: World, count: number) {
    var list: Point[] = [], middle = centre(world);
    for(var radius = 0; radius <= 12 && list.length < count; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                var x = middle.x + dx, y = middle.y + dy;
                if(list.length < count && Math.max(Math.abs(dx), Math.abs(dy)) === radius && (dx + dy) % 2 === 0 &&
                   free(world, x, y)) { list.push({x: x, y: y}); }
            }
        }
    }
    return list;
}

// Zuschauerplaetze am Steg: auf seiner Westseite und am Strand davor. Die beiden oestlichen Spalten bleiben
// frei, damit der Kronentraeger zur Laufplanke durchkommt.
function pierPlaces(world: World, count: number) {
    var dock = world.map.dock!, list: Point[] = [];
    var add = function(x: number, y: number) { if(list.length < count && free(world, x, y)) { list.push({x: x, y: y}); } };
    for(var row = dock.y + dock.length - 2; row > dock.y; row -= 2) { add(dock.x, row); }
    for(var radius = 0; radius <= 10 && list.length < count; radius += 1) {
        for(var dy = 0; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                var x = dock.x + dx, y = dock.y - dy;
                if(Math.max(Math.abs(dx), dy) === radius && (dx + dy) % 2 === 0 && x !== dock.x + 1 && x !== dock.x + 2) { add(x, y); }
            }
        }
    }
    return list;
}

// Eine Breitensuche vom Ziel aus liefert allen Startfeldern ihren Weg (ohne Figuren, nie durch Tueren);
// die NPC-Wegsuche reicht nicht so weit. Weg = Startfeld bis Ziel, oder null.
function paths(world: World, goal: Point, starts: Point[]): (Point[] | null)[] {
    var key = function(p: Point) { return p.y * 65536 + p.x; },
        shut = new Set((world.map.doors || []).map(key)),
        towards = new Map<number, Point | null>([[key(goal), null]]),
        wanted = new Set(starts.map(key)), queue: Point[] = [goal];
    wanted.delete(key(goal));
    for(var i = 0; i < queue.length && wanted.size; i += 1) {
        var walkable = function(x: number, y: number) { return !shut.has(key({x: x, y: y})) && world.isValidPosition(x, y); };
        for(var j = 0; j < Steps.AROUND.length; j += 1) {
            var d = Steps.AROUND[j]!, next = {x: queue[i]!.x + d[0], y: queue[i]!.y + d[1]};
            if(towards.has(key(next)) || !walkable(next.x, next.y) || !Steps.open(queue[i]!, d, walkable)) { continue; }
            towards.set(key(next), queue[i]!);
            wanted.delete(key(next));
            queue.push(next);
        }
    }
    return starts.map(function(start) {
        if(!towards.has(key(start))) { return null; }
        var list: Point[] = [{x: start.x, y: start.y}];
        for(var tile = towards.get(key(start)); tile; tile = towards.get(key(tile))) { list.push(tile); }
        return list;
    });
}

function everyone(world: World, data: ServerMessage) {
    Object.keys(world.players).forEach(function(id: string) {
        world.pushToPlayer(world.players[id]!, {serialize: function() { return data; }});
    });
}

// Restliche Musik; solange offen ist, wann das Fest endet, wird sie nur immer wieder verlaengert.
function music(feast: Feast, now: number) {
    if(feast.phase !== 'gather' && feast.phase !== 'dance') { return 0; }
    return feast.phase === 'dance' && feast.arrived ? Math.max(0, Math.min(MUSIC_MS, feast.until - now)) : MUSIC_MS;
}

// Wer mitten im Fest (wieder) dazukommt, bekommt die Musik; sonst wird eine alte abgestellt.
function join(world: World, player: {send(message: ServerMessage): void}, now?: number) {
    player.send([Types.Messages.FEAST, world.feast ? music(world.feast, now || Date.now()) : 0]);
}

function start(world: World, now?: number) {
    if(world.feast) { return false; }
    now = now || Date.now();
    // wer gerade im Haus ist, kommt zum Feiern heraus
    (require('./life.cts') as {wake(world: World): void}).wake(world);
    var list = dancers(world), spots = places(world, list.length);
    world.feast = {phase: 'gather', until: now + GATHER_MS, at: 0, beats: 0, arrived: false, seen: now, musicAt: now,
        dancers: list.slice(0, spots.length).map(function(npc: Npc, i) {
            var dancer = {npc: npc, spot: spots[i]!, from: {x: npc.x, y: npc.y}, onDuty: npc.onDuty,
                brain: new Brain(npc, world), path: [], at: 0, blocked: 0};
            npc.onDuty = true;
            return dancer;
        })};
    everyone(world, [Types.Messages.FEAST, MUSIC_MS]);
    return true;
}

function warp(world: World, npc: Npc, x: number, y: number) {
    world.pushToAdjacentGroups(npc.group, new Messages.Destroy(npc));
    npc.setPosition(x, y);
    world.handleEntityGroupMembership(npc);
    world.pushToAdjacentGroups(npc.group, new Messages.Spawn(npc));
}

// true, wenn alle angekommen sind
function walk(dancers: Dancer[], key: 'spot' | 'from') {
    return dancers.filter(function(d) {
        if(d.npc.x === d[key].x && d.npc.y === d[key].y) { return false; }
        d.brain.stepToward(d[key].x, d[key].y);
        return true;
    }).length === 0;
}

function arrive(world: World, dancers: Dancer[], key: 'spot' | 'from') {
    dancers.forEach(function(d) {
        if(d.npc.x !== d[key].x || d.npc.y !== d[key].y) { warp(world, d.npc, d[key].x, d[key].y); }
    });
}

function dance(world: World, feast: Feast) {
    feast.beats += 1;
    feast.dancers.forEach(function(d, i) {
        var x = d.spot.x + ((feast.beats + i) % 2 ? 1 : 0);
        if(x !== d.npc.x && free(world, x, d.spot.y)) { world.moveBrainEntity(d.npc, x, d.spot.y); }
        if(feast.beats % 3 === 1) { world.pushToAdjacentGroups(d.npc.group, new Messages.Effect(d.npc, Types.Effects.DANCE, 3 * BEAT_MS)); }
    });
    if(feast.beats % 9 === 1 && feast.dancers.length) {
        var cheerer = feast.dancers[Utils.random(feast.dancers.length)]!.npc;
        world.pushToAdjacentGroups(cheerer.group, new Messages.Chat(cheerer, CHEERS[Utils.random(CHEERS.length)]!));
    }
}

function crowned(world: World): Player | undefined {
    return Object.keys(world.players).map(function(id: string) { return world.players[id]!; })
        .filter(function(player: Player) { return voyage().holds(player) && !player.isDead; })[0];
}

// In der Dorfmitte, oder auf dem Weg nach Sueden schon daran vorbei.
function down(world: World, player: Player) {
    var middle = centre(world), deck = world.map && world.map.dock && world.map.dock.deck;
    if(Math.abs(player.x - middle.x) <= ARRIVE && Math.abs(player.y - middle.y) <= ARRIVE) { return true; }
    return Boolean(deck && player.x < INDOORS && player.y > middle.y + ARRIVE && player.y < deck.y + deck.h);
}

function goHome(world: World, feast: Feast, now: number) {
    var longest = feast.dancers.reduce(function(max, d) { return Math.max(max, d.at); }, 0);
    feast.phase = 'return';
    feast.until = now + RETURN_MS + 2 * STEP_MS * longest;
    everyone(world, [Types.Messages.FEAST, 0]);
}

function tell(world: World, text: string) {
    var player = crowned(world);
    if(player) { world.pushToPlayer(player, {serialize: function() { return [Types.Messages.ANNOUNCEMENT, text]; }}); }
}

// Alle brechen gemeinsam zum Steg auf. Ohne Steg auf der Karte geht es gleich heim.
function setOut(world: World, feast: Feast, now: number) {
    var dock = world.map && world.map.dock;
    if(!dock) { return goHome(world, feast, now); }
    var head = {x: dock.x + 1, y: dock.y}, spots = pierPlaces(world, feast.dancers.length),
        ways = paths(world, head, feast.dancers.map(function(d) { return d.npc; })), longest = 0;
    feast.dancers.forEach(function(d, i) {
        var way = ways[i], last = spots[i] && paths(world, spots[i]!, [head])[0];
        d.path = way && last ? way.concat(last.slice(1)) : [];
        d.at = 0;
        longest = Math.max(longest, d.path.length);
    });
    feast.phase = 'march';
    feast.until = now + 2 * STEP_MS * longest + 10000;
    everyone(world, [Types.Messages.FEAST, 0]);
    tell(world, 'Das Dorf begleitet dich zum Steg!');
}

// Ein Schritt auf dem Weg (dir 1: zum Steg, -1: zurueck); true, wenn niemand mehr unterwegs ist.
function follow(world: World, dancers: Dancer[], dir: 1 | -1) {
    var left = function(d: Dancer) { return dir > 0 ? Math.max(0, d.path.length - 1 - d.at) : d.at; },
        most = dancers.reduce(function(max, d) { return Math.max(max, left(d)); }, 0);
    dancers.forEach(function(d) {
        if(!left(d) || left(d) < most - SPREAD) { return; }
        var next = d.path[d.at + dir]!;
        // kurz warten statt uebereinander zu laufen, danach trotzdem vorbei
        if(d.blocked < 2 && world.isPositionOccupied(next.x, next.y, d.npc.id)) { d.blocked += 1; return; }
        d.blocked = 0;
        if((world.moveBrainEntity(d.npc, next.x, next.y) as unknown) !== false) { d.at += dir; }
    });
    return !most;
}

function tick(world: World, now: number) {
    var feast = world.feast;
    if(!feast) { return; }
    if(now - feast.musicAt >= MUSIC_EVERY_MS && music(feast, now)) {
        feast.musicAt = now;
        everyone(world, [Types.Messages.FEAST, music(feast, now)]);
    }
    if(now < feast.at) { return; }
    // Wer den Krieger waehrend des Fests anheuert, nimmt ihn mit.
    feast.dancers = feast.dancers.filter(function(d) { return !(d.npc === world.champion && (d.npc as Champion).owner !== null); });
    if(feast.phase === 'gather') {
        feast.at = now + STEP_MS;
        if(walk(feast.dancers, 'spot') || now >= feast.until) {
            arrive(world, feast.dancers, 'spot');
            feast.phase = 'dance';
            feast.arrived = !voyage().state().holder;
            feast.until = now + (feast.arrived ? DANCE_MS : CAP_MS);
            feast.seen = now;
        }
    } else if(feast.phase === 'dance') {
        feast.at = now + BEAT_MS;
        dance(world, feast);
        var holder = crowned(world);
        if(holder) { feast.seen = now; }
        if(!feast.arrived && holder && down(world, holder)) {
            feast.arrived = true;
            feast.until = now + ENCORE_MS;
            feast.musicAt = now;
            everyone(world, [Types.Messages.FEAST, ENCORE_MS]);
        }
        if(feast.arrived) {
            if(now >= feast.until) { setOut(world, feast, now); }
        } else if(now >= feast.until || now - feast.seen >= ABSENT_MS) {
            goHome(world, feast, now);
        }
    } else if(feast.phase === 'march') {
        feast.at = now + STEP_MS;
        if(follow(world, feast.dancers, 1) || now >= feast.until) {
            feast.dancers.forEach(function(d) {
                var end = d.path[d.path.length - 1];
                if(end && d.at < d.path.length - 1) {
                    d.at = d.path.length - 1;
                    warp(world, d.npc, end.x, end.y);
                }
            });
            feast.phase = 'pier';
            feast.until = now + PIER_MS;
            tell(world, 'Das Dorf wartet am Steg. Geh an Bord, wenn du bereit bist!');
        }
    } else if(feast.phase === 'pier') {
        feast.at = now + BEAT_MS;
        // nach der Abfahrt winken sie, bis die Welt neu startet
        if(now >= feast.until && !voyage().state().reset) { goHome(world, feast, now); }
    } else {
        feast.at = now + STEP_MS;
        var back = feast.dancers.filter(function(d) { return d.at > 0; });
        if(back.length) { follow(world, back, -1); }
        if((walk(feast.dancers.filter(function(d) { return !d.at; }), 'from') && !back.length) || now >= feast.until) {
            arrive(world, feast.dancers, 'from');
            feast.dancers.forEach(function(d) { d.npc.onDuty = d.onDuty; });
            world.feast = null;
        }
    }
}

const api = {CENTRE: CENTRE, start: start, tick: tick, join: join};
module.exports = api;
export type Api = typeof api;
