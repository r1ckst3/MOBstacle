'use strict';

import type {Entity, Dict, Npc, Player, Point, World} from '../types/game.cts';
type Home = import('../../shared/js/mapdata').MapHome;
type Resident = Npc & {name?: string; owner?: number | null};
type Member = {npc: Resident; post: Point | 'own' | null | undefined; state: string; until: number; path: Point[]; next: number; blocked: number; replans: number; action: string | null; home: Point | null; room: Home | null; lodged: Point | null; chatAt: number; house?: boolean; door?: Point; leash?: Point | null; target?: Point; spot?: Point};
type Talk = {pair: Member[]; lines: string[]; line: number; at: number};
type Life = {members: Member[]; doorTiles: Set<string>; arrivals: Point[]; talk: Talk | null; talkAt: number; doors: Point[]; spots: Point[]; spotKeys: Set<string>; wells: Point[]; covered: Set<string>};
type Town = World & {life?: Life; entities: Dict<unknown>; removeFromGroups(entity: Resident): void; addEntity(entity: Resident): void; isPositionOccupied(x: number, y: number, ignoreId?: number): boolean};
type ClientMap = Pick<import('../../shared/js/mapdata').ClientMapData, 'width' | 'height' | 'data' | 'high'> | null;
type Step = {x: number; y: number; steps: number; from: Step | null};
type Reach = {set: Set<string>; list: Point[]};
// Dorfleben: Bewohner gehen zum Brunnen, in Haeuser, unterhalten sich und gehen nachts heim.
// Aufgabengeber und Helfer machen nur kurze Schritte um ihren Posten und verschwinden nie.
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    DayCycle = require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle'),
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Talking = require('./talking.cts') as import('./talking.cts').Api;

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var AREA = {left: 1, right: 84, top: 190, bottom: 262},
    SQUARE = {x: 38, y: 210},
    // oberes linkes Dachstueck des Brunnens und die Tuerboegen der Haeuser im Kachelblatt
    WELL = [281, 282],
    ARCHES = [168, 1682],
    EXTRAS = [['VILLAGER', 30, 211], ['VILLAGEGIRL', 45, 216], ['SCIENTIST', 26, 224], ['CODER', 55, 218]],
    STEP_MS = 450,
    MAX_STEPS = 110,
    LINE_MS = 3200,
    CHAT_PAUSE_MS = 25000,
    OWN_PAUSE_MS = 70000,
    HEAR = 12,
    TALKS = [
        ['Schönes Wetter heute, oder?', 'Ja, perfekt zum Wäschetrocknen.', 'Sag das nicht zu laut.'],
        ['Hast du schon Wasser geholt?', 'Zweimal! Mein Rücken dankt es mir.'],
        ['Die Ratten waren wieder am Korn.', 'Der Bauer sucht jemanden dafür.'],
        ['Was gibt es heute bei dir?', 'Eintopf.', 'Schon wieder?', 'Immer noch.'],
        ['Hast du den Krieger gesehen?', 'Der wartet auf einen echten Helden.'],
        ['Im Norden rumort es.', 'Zum Glück stehen dort Wachen.'],
        ['Meine Hühner legen nicht.', 'Hast du sie mal nett gefragt?'],
        ['Kommst du später vorbei?', 'Gern, ich bringe Brot mit.', 'Abgemacht!'],
        ['Der Zauberer hat wieder geknallt.', 'Solange das Dach draufbleibt.'],
        ['Wie geht es der Familie?', 'Gut, die Kleinen sind nur laut.']
    ],
    STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

var key = function(x: number, y: number) { return x + ',' + y; };
var gap = function(a: Point, b: Point) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
var between = function(low: number, high: number) { return low + Utils.random(high - low); };
var pick = function<T>(list: T[]): T { return list[Utils.random(list.length)]!; };

// AREA und SQUARE sind Zeilen der Originalkarte; bei gestreckter Karte waechst das Dorf mit.
var row = function(world: Town, x: number, y: number) { return Stretch.y(world.map.stretch, x, y); };
var bounds = function(world: Town) { return {left: AREA.left, right: AREA.right, top: row(world, SQUARE.x, AREA.top), bottom: row(world, SQUARE.x, AREA.bottom)}; };
function inArea(world: Town, npc: Resident) {
    var area = bounds(world);
    return npc.x >= area.left && npc.x <= area.right && npc.y >= area.top && npc.y <= area.bottom;
}

function walkable(world: Town, life: Life, x: number, y: number) { return world.isValidPosition(x, y) && !life.doorTiles.has(key(x, y)); }

// Daecher und Kronen liegen ueber den Figuren: wer dort (Koerper oder Kopf) steht, ist nicht zu sehen.
function hidden(life: Life, x: number, y: number) { return life.covered.has(key(x, y)) || life.covered.has(key(x, y - 1)); }

// Platz zum Stehenbleiben: sichtbar, rundum frei (kein Engpass) und nicht vor einer Tuer.
function open(world: Town, life: Life, x: number, y: number) {
    if(hidden(life, x, y)) { return false; }
    for(var dy = -1; dy <= 1; dy += 1) {
        for(var dx = -1; dx <= 1; dx += 1) {
            if(!walkable(world, life, x + dx, y + dy)) { return false; }
        }
    }
    return true;
}

// Breitensuche auf der Karte (ohne Figuren); liefert die Felder bis zum Ziel oder null.
function route(world: Town, life: Life, from: Point, to: Point, avoid?: string | null, limit?: number) {
    var start: Step = {x: from.x, y: from.y, steps: 0, from: null}, queue = [start], seen = new Set([key(from.x, from.y)]), i, j, tile: Step, x, y, k, list: Point[];
    if(from.x === to.x && from.y === to.y) { return []; }
    for(i = 0; i < queue.length; i += 1) {
        tile = queue[i]!;
        if(tile.steps >= (limit || MAX_STEPS)) { continue; }
        var around = STEPS.concat([[1, 1], [-1, 1], [1, -1], [-1, -1]]);
        for(j = 0; j < around.length; j += 1) {
            x = tile.x + around[j]![0]!;
            y = tile.y + around[j]![1]!;
            k = key(x, y);
            if(seen.has(k)) { continue; }
            if(x !== tile.x && y !== tile.y && (!walkable(world, life, x, tile.y) || !walkable(world, life, tile.x, y))) { continue; }
            seen.add(k);
            if(k === avoid || !walkable(world, life, x, y)) { continue; }
            var next: Step = {x: x, y: y, steps: tile.steps + 1, from: tile};
            if(x === to.x && y === to.y) {
                for(list = []; next.from; next = next.from) { list.unshift({x: next.x, y: next.y}); }
                return list;
            }
            queue.push(next);
        }
    }
    return null;
}

// Alle zu Fuss vom Dorfplatz erreichbaren Felder.
function reachable(world: Town, life: Life) {
    var seen = new Set<string>(), queue: Point[] = [], radius, dx, dy, i, j, x, y, area = bounds(world), middle = row(world, SQUARE.x, SQUARE.y);
    for(radius = 0; radius <= 8 && !queue.length; radius += 1) {
        for(dy = -radius; dy <= radius && !queue.length; dy += 1) {
            for(dx = -radius; dx <= radius && !queue.length; dx += 1) {
                if(walkable(world, life, SQUARE.x + dx, middle + dy)) { queue.push({x: SQUARE.x + dx, y: middle + dy}); }
            }
        }
    }
    queue.forEach(function(t) { seen.add(key(t.x, t.y)); });
    for(i = 0; i < queue.length; i += 1) {
        for(j = 0; j < 4; j += 1) {
            x = queue[i]!.x + STEPS[j]![0]!;
            y = queue[i]!.y + STEPS[j]![1]!;
            if(x < area.left || x > area.right || y < area.top || y > area.bottom || seen.has(key(x, y)) || !walkable(world, life, x, y)) { continue; }
            seen.add(key(x, y));
            queue.push({x: x, y: y});
        }
    }
    return {set: seen, list: queue};
}

function openNear(world: Town, life: Life, reach: Set<string>, x: number, y: number, max: number) {
    for(var radius = 0; radius <= max; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                if(Math.max(Math.abs(dx), Math.abs(dy)) === radius && reach.has(key(x + dx, y + dy)) &&
                   open(world, life, x + dx, y + dy)) { return {x: x + dx, y: y + dy}; }
            }
        }
    }
    return null;
}

// Ausserhalb des Dorfs (Cowboy im Oedland): naechstes sichtbares Feld, das zu Fuss in wenigen Schritten erreichbar ist.
function visibleNear(world: Town, life: Life, from: Point) {
    for(var radius = 1; radius <= 6; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                var t = {x: from.x + dx, y: from.y + dy};
                if(!hidden(life, t.x, t.y) && !world.isPositionOccupied(t.x, t.y) && route(world, life, from, t, null, 12)) { return t; }
            }
        }
    }
    return null;
}

// Brunnen und Haustueren aus den Kacheln der (taeglich neu gebauten) Karte lesen.
function survey(world: Town, life: Life, client: ClientMap) {
    var wells: Point[] = [], arches: Point[] = [], w: number, i, x, y, layers: number[], area = bounds(world);
    if(client && client.data) {
        w = client.width;
        var high = new Set(client.high || []);
        client.data.forEach(function(tile, at) {
            if(([] as number[]).concat(tile).some(function(id) { return high.has(id); })) { life.covered.add(key(at % w, Math.floor(at / w))); }
        });
        for(y = area.top; y <= area.bottom && y < client.height; y += 1) {
            for(x = area.left; x <= area.right && x < w; x += 1) {
                i = y * w + x;
                layers = ([] as number[]).concat(client.data[i]!);
                if(layers.indexOf(WELL[0]!) >= 0 && ([] as number[]).concat(client.data[i + 1]!).indexOf(WELL[1]!) >= 0) { wells.push({x: x, y: y}); }
                if(ARCHES.some(function(id) { return layers.indexOf(id) >= 0; })) { arches.push({x: x, y: y}); }
            }
        }
    }
    (world.map.doors || []).forEach(function(door) {
        life.doorTiles.add(key(door.x, door.y));
        // Ankunftsfeld frei halten
        life.arrivals.push({x: door.tx, y: door.ty});
    });
    var reach = reachable(world, life);
    life.doors = arches.map(function(a) { return {x: a.x, y: a.y + 1}; }).filter(function(d) { return reach.set.has(key(d.x, d.y)); });
    var busy = life.doors.concat(life.arrivals, (world.map.doors || []).map(function(d: Point) { return {x: d.x, y: d.y}; }));
    var quiet = function(t: Point) { return busy.every(function(d: Point) { return Math.max(Math.abs(d.x - t.x), Math.abs(d.y - t.y)) > 1; }); };
    life.spots = reach.list.filter(function(t) { return open(world, life, t.x, t.y) && quiet(t); });
    life.spotKeys = new Set(life.spots.map(function(t: Point) { return key(t.x, t.y); }));
    life.wells = [];
    wells.forEach(function(well) {
        var spot = openNear(world, life, life.spotKeys, well.x + 1, well.y + 4, 3);
        if(spot) { life.wells.push(spot); }
    });
}

function readClient(): ClientMap {
    try {
        return JSON.parse(fs.readFileSync((require('./client-map.cts') as import('./client-map.cts').Api).file(), 'utf8'));
    } catch(e) {
        return null;
    }
}

function dropBrain(world: Town, npc: Resident) {
    if(world.brains && world.brains[npc.id]) {
        world.brains[npc.id]!.destroy();
        delete world.brains[npc.id];
    }
}

function member(npc: Resident, post: Member['post']) {
    return {npc: npc, post: post, state: 'idle', until: 0, path: [], next: 0, blocked: 0, replans: 0,
        action: null, home: null, room: null, lodged: null, chatAt: 0};
}

function freeSpot(world: Town, life: Life, origin: Point) {
    var taken = function(t: Point) { return world.isPositionOccupied(t.x, t.y); };
    if(walkable(world, life, origin.x, origin.y) && !taken(origin)) { return {x: origin.x, y: origin.y}; }
    for(var radius = 1; radius <= 5; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                var t = {x: origin.x + dx, y: origin.y + dy};
                if(walkable(world, life, t.x, t.y) && !taken(t)) { return t; }
            }
        }
    }
    return null;
}

function spawn(world: Town, client?: ClientMap) {
    var life = world.life = {members: [], doorTiles: new Set<string>(), arrivals: [], talk: null, talkAt: 0, covered: new Set<string>()} as unknown as Life;
    survey(world, life, client || readClient());

    var village = (world.village || {npcs: {}}) as NonNullable<World['village']>,
        givers = Object.keys(village.npcs).map(function(name) { return village.npcs[name]!; }),
        special = givers.concat(village.cowboy, world.champion!, world.healer!).filter(Boolean) as Resident[];

    Object.keys(world.npcs).forEach(function(id) {
        var npc: Resident = world.npcs[id]!;
        if(special.indexOf(npc) >= 0 || !inArea(world, npc) || (npc.editorData && (npc.editorData as {brain?: unknown}).brain)) { return; }
        // Der Zauberer vergibt die Aufgaben: er bleibt an seinem Platz (am Handy sonst schwer zu treffen).
        if(npc.kind === Types.Entities.SORCERER) {
            dropBrain(world, npc);
            npc.onDuty = true;
            return;
        }
        if(npc.kind === Types.Entities.GUARD) {
            // Wachen bleiben dicht am Posten (sentry.js fuehrt sie bei Gefahr).
            var brain = world.brains[npc.id];
            if(brain) { brain.config.wanderRadius = 2; brain.config.moveChance = 0.3; }
            return;
        }
        var ambient = !npc.editorData && [Types.Entities.VILLAGER, Types.Entities.VILLAGEGIRL, Types.Entities.AGENT,
            Types.Entities.PRIEST].indexOf(npc.kind) >= 0;
        dropBrain(world, npc);
        npc.onDuty = true;
        life.members.push(member(npc, ambient ? null : {x: npc.x, y: npc.y}));
    });
    // Posten mit eigener Fuehrung: ihr Zuhause steht an der Figur selbst.
    special.forEach(function(npc) { life.members.push(member(npc, 'own')); });

    EXTRAS.forEach(function(extra) {
        var spot = openNear(world, life, life.spotKeys, extra[1] as number, row(world, extra[1] as number, extra[2] as number), 10);
        if(!spot || world.isPositionOccupied(spot.x, spot.y)) { return; }
        var npc = world.addNpc(Types.Entities[extra[0] as 'VILLAGER'], spot.x, spot.y);
        dropBrain(world, npc);
        npc.onDuty = true;
        life.members.push(member(npc, null));
    });

    // Niemand steht in oder direkt vor einer Tuer oder verdeckt hinter einem Haus (Tagesvarianten verschieben Haeuser).
    var doorways = new Set(life.doors.concat(life.arrivals, world.map.doors || []).map(function(d) { return key(d.x, d.y); }));
    life.members.forEach(function(m) {
        var npc = m.npc;
        if(!doorways.has(key(npc.x, npc.y)) && !hidden(life, npc.x, npc.y)) { return; }
        var spot = inArea(world, npc) ? openNear(world, life, life.spotKeys, npc.x, npc.y, 6) : visibleNear(world, life, npc);
        if(!spot || world.isPositionOccupied(spot.x, spot.y)) { return; }
        npc.setPosition(spot.x, spot.y);
        world.handleEntityGroupMembership(npc);
        if(m.post === 'own') { npc.home = spot; }
        else if(m.post) { m.post = spot; }
    });

    // Jeder Bewohner bekommt das naechste noch freie Haus, am liebsten eines mit Stube.
    // Im Saloon wohnt niemand (kein Bett)
    var taken = new Set<string>(), rooms = (world.map.homes || []).filter(function(h: Home) { return !h.bar; });
    life.members.forEach(function(m) {
        if(m.post) { return; }
        var room = rooms.filter(function(h: Home) { return route(world, life, m.npc, h.front, null, 400); })
            .sort(function(a, b) { return gap(a.front, m.npc) - gap(b.front, m.npc); })[0];
        if(room) {
            rooms.splice(rooms.indexOf(room), 1);
            taken.add(key(room.front.x, room.front.y));
            m.room = room;
            m.home = room.front;
            m.house = true;
            return;
        }
        var best = life.doors.filter(function(d) { return !taken.has(key(d.x, d.y)) && route(world, life, m.npc, d); })
            .sort(function(a, b) { return gap(a, m.npc) - gap(b, m.npc); })[0];
        if(best) { taken.add(key(best.x, best.y)); }
        m.home = best || {x: m.npc.x, y: m.npc.y};
        m.house = Boolean(best);
    });
    return life;
}

function hide(world: Town, m: Member) {
    var npc = m.npc;
    world.pushToAdjacentGroups(npc.group, new Messages.Destroy(npc));
    world.removeFromGroups(npc);
    delete world.entities[npc.id];
    delete world.npcs[npc.id];
    m.state = 'inside';
    m.path = [];
}

function show(world: Town, npc: Resident, spot: Point) {
    npc.setPosition(spot.x, spot.y);
    world.npcs[npc.id] = npc;
    world.addEntity(npc);
}

// Zuhause sichtbar: abends am Tisch, nachts im Bett. Beide Plaetze sind fuer Spieler gesperrt.
function lodge(world: Town, m: Member, late: boolean) {
    var spot = late || m.room!.items.some(function(item) { return item[0] === 'chessboard' || item[0] === 'memoryboard'; }) ? m.room!.beds[0]! : m.room!.seat;
    if(m.lodged === spot) { return; }
    if(m.state !== 'inside' || m.lodged) { hide(world, m); }
    show(world, m.npc, spot);
    m.lodged = spot;
    m.door = m.room!.front;
    m.until = 0;
}

function reveal(world: Town, life: Life, m: Member, now: number) {
    var npc = m.npc, spot = freeSpot(world, life, m.door || npc);
    if(!spot) { m.until = now + 2000; return false; }
    if(m.lodged) {
        hide(world, m);
        m.lodged = null;
    }
    show(world, npc, spot);
    rest(m, now, 500);
    return true;
}

function rest(m: Member, now: number, ms: number) {
    m.state = 'idle';
    m.until = now + ms;
    m.path = [];
    m.action = null;
}

// Bei kurzen Gaengen darf auch ein Umweg nicht vom Posten wegfuehren.
function inside(list: Point[], post: Point | null | undefined) {
    return !post || list.every(function(t: Point) { return Math.abs(t.x - post.x) <= 2 && Math.abs(t.y - post.y) <= 2; });
}

function go(world: Town, life: Life, m: Member, target: Point, action: string, now: number, limit?: number, post?: Point | null) {
    var list = route(world, life, m.npc, target, null, limit);
    if(!list || !inside(list, post)) { return false; }
    m.leash = post || null;
    m.state = 'walk';
    m.path = list;
    m.target = {x: target.x, y: target.y};
    m.action = action;
    m.blocked = 0;
    m.replans = 0;
    m.next = now;
    return true;
}

function arrive(world: Town, life: Life, m: Member, now: number, night: boolean) {
    if(m.action === 'enter') {
        m.door = {x: m.npc.x, y: m.npc.y};
        hide(world, m);
        m.until = night ? 0 : now + between(15000, 45000);
        // nachts wartet der naechste Takt und legt ihn in die eigene Stube
    } else if(m.action === 'meet') {
        rest(m, now, between(15000, 22000));
    } else if(m.action === 'well') {
        rest(m, now, between(6000, 14000));
    } else {
        // Auf Engpaessen und vor Tueren wird nicht gewartet.
        rest(m, now, m.post || life.spotKeys.has(key(m.npc.x, m.npc.y)) ? between(3000, 9000) : 0);
    }
}

// Erstes freies Wegfeld hinter den Figuren, die den Weg versperren.
function squeeze(world: Town, m: Member) {
    var players = Object.keys(world.players).map(function(id) { return world.players[id]!; });
    for(var i = 0; i < m.path.length && i <= 3; i += 1) {
        var t = m.path[i]!;
        if(players.some(function(p) { return p.x === t.x && p.y === t.y; })) { return -1; }
        if(!world.isPositionOccupied(t.x, t.y, m.npc.id)) { return i; }
    }
    return -1;
}

function step(world: Town, life: Life, m: Member, now: number, night: boolean) {
    var next = m.path[0], npc = m.npc;
    if(!next) { return arrive(world, life, m, now, night); }
    if(now < m.next) { return; }
    m.next = now + STEP_MS;
    if(world.isPositionOccupied(next.x, next.y, npc.id) || Math.max(Math.abs(npc.x - next.x), Math.abs(npc.y - next.y)) !== 1) {
        if(++m.blocked < 4 && Math.max(Math.abs(npc.x - next.x), Math.abs(npc.y - next.y)) === 1) { return; }
        var around = m.replans < 3 && route(world, life, npc, m.target!, key(next.x, next.y));
        if(around && inside(around, m.leash)) {
            m.replans += 1;
            m.blocked = 0;
            m.path = around;
            return;
        }
        // Kein Umweg (Engpass): an anderen Figuren vorbeischluepfen, nie an Spielern.
        var past = Math.max(Math.abs(npc.x - next.x), Math.abs(npc.y - next.y)) === 1 ? squeeze(world, m) : -1;
        if(past < 0) { return rest(m, now, 1500); }
        m.path.splice(0, past);
        next = m.path[0]!;
    }
    m.blocked = 0;
    m.path.shift();
    world.moveBrainEntity(npc, next.x, next.y);
    if(!m.path.length) { arrive(world, life, m, now, night); }
}

function meet(world: Town, life: Life, m: Member, now: number) {
    var others = life.members.filter(function(o: Member) {
        return o !== m && !o.post && o.state === 'idle' && gap(o.npc, m.npc) <= 30;
    });
    if(!others.length) { return false; }
    var other = pick(others),
        middle = {x: (m.npc.x + other.npc.x) >> 1, y: (m.npc.y + other.npc.y) >> 1},
        first = openNear(world, life, life.spotKeys, middle.x, middle.y, 8),
        second = first && STEPS.concat([[2, 0], [-2, 0]]).map(function(s) { return {x: first!.x + s[0]!, y: first!.y + s[1]!}; })
            .filter(function(t) { return life.spotKeys.has(key(t.x, t.y)); })[0];
    if(!second || !go(world, life, other, second, 'meet', now)) { return false; }
    return go(world, life, m, first!, 'meet', now);
}

// Naechstes Ziel eines Bewohners.
function errand(world: Town, life: Life, m: Member, now: number) {
    var roll = Utils.random(100), near;
    if(roll < 30 && life.wells.length) {
        near = life.wells.slice().sort(function(a: Point, b: Point) { return gap(a, m.npc) - gap(b, m.npc); })[0]!;
        var beside = openNear(world, life, life.spotKeys, near.x + between(-2, 3), near.y + between(-1, 2), 2);
        if(beside && go(world, life, m, beside, 'well', now)) { return; }
    } else if(roll < 55 && life.doors.length) {
        near = life.doors.filter(function(d: Point) { return gap(d, m.npc) <= 40; });
        if(near.length && go(world, life, m, pick(near), 'enter', now)) { return; }
    } else if(roll < 80) {
        if(meet(world, life, m, now)) { return; }
    }
    near = life.spots.filter(function(t: Point) { var d = gap(t, m.npc); return d >= 4 && d <= 22; });
    if(!near.length || !go(world, life, m, pick(near), 'stroll', now)) { rest(m, now, 3000); }
}

// Kurzer Gang um den Posten.
function shuffle(world: Town, life: Life, m: Member, post: Point, now: number) {
    var away = gap(m.npc, post), list: Point[] = [], dx, dy, t: Point;
    // weit weg (z.B. unterwegs stehen gelassen): nicht eingreifen
    if(away > 6) { return rest(m, now, 5000); }
    if(away && (Utils.random(100) < 70 || !open(world, life, m.npc.x, m.npc.y))) {
        if(go(world, life, m, post, 'back', now, 8, away <= 2 ? post : null)) { return; }
    }
    for(dy = -2; dy <= 2; dy += 1) {
        for(dx = -2; dx <= 2; dx += 1) {
            t = {x: post.x + dx, y: post.y + dy};
            // der Aufwachplatz der Heilerstube bleibt frei
            if((dx || dy) && !(m.npc === world.healer && dx === -1 && dy === 0) && open(world, life, t.x, t.y)) { list.push(t); }
        }
    }
    if(!list.length || Utils.random(100) < 40 || !go(world, life, m, pick(list), 'post', now, 5, post)) {
        rest(m, now, between(4000, 12000));
    }
}

function listeners(world: Town, npc: Resident) {
    return Object.keys(world.players).map(function(id) { return world.players[id]!; }).filter(function(p) {
        return !p.isDead && gap(p, npc) <= HEAR;
    });
}

function chatter(world: Town, life: Life, now: number) {
    var talk = life.talk!;
    if(talk) {
        if(now < talk.at) { return; }
        if(talk.line >= talk.lines.length || talk.pair.some(function(m: Member) { return m.state !== 'chat'; })) {
            talk.pair.forEach(function(m: Member) { if(m.state === 'chat') { rest(m, now, 1500); } });
            life.talk = null;
            life.talkAt = now + CHAT_PAUSE_MS;
            return;
        }
        var speaker = talk.pair[talk.line % 2]!.npc, message = new Messages.Chat(speaker, talk.lines[talk.line]!);
        listeners(world, speaker).forEach(function(p) { world.pushToPlayer(p, message); });
        talk.line += 1;
        talk.at = now + LINE_MS;
        return;
    }
    if(now < life.talkAt) { return; }
    var idle = life.members.filter(function(m: Member) { return !m.post && m.state === 'idle' && now >= m.chatAt && !Talking.held(m.npc, now); });
    for(var i = 0; i < idle.length; i += 1) {
        for(var j = i + 1; j < idle.length; j += 1) {
            if(gap(idle[i]!.npc, idle[j]!.npc) <= 3 && listeners(world, idle[i]!.npc).length) {
                life.talk = {pair: [idle[i]!, idle[j]!], lines: pick(TALKS), line: 0, at: now};
                life.talk.pair.forEach(function(m: Member) { m.state = 'chat'; m.chatAt = now + OWN_PAUSE_MS; });
                return;
            }
        }
    }
}

// Siegesfest: alle kommen aus den Haeusern, laufende Plaene verfallen.
function wake(world: Town) {
    var life = world.life!;
    if(!life) { return; }
    var now = Date.now();
    life.talk = null;
    life.members.forEach(function(m: Member) {
        if(m.state === 'inside') { reveal(world, life, m, now); }
        else { rest(m, now, 0); }
    });
}

function tick(world: Town, now: number) {
    var life = world.life!;
    if(!life || world.feast) { return; }
    var phase = DayCycle.phase(now, world.map.dayNight),
        night = phase === 'night' || phase === 'dusk',
        players = Object.keys(world.players).map(function(id) { return world.players[id]!; });

    life.members.forEach(function(m: Member) {
        var npc = m.npc, post = m.post === 'own' ? (npc === world.healer ? m.spot || (m.spot = {x: npc.x, y: npc.y}) : npc.home) : m.post;
        if(m.state === 'inside') {
            if(night && m.room) { return lodge(world, m, phase === 'night'); }
            if(!night && !m.until) { m.until = now + between(1000, 20000); }
            if(!night && now >= m.until) { reveal(world, life, m, now); }
            if(night) { m.until = 0; }
            return;
        }
        // wird gerade von anderer Stelle gefuehrt (Begleiter, Cowboy) oder ist tot
        if(npc.isDead || (npc === world.champion && npc.owner !== null) || npc.leader || npc.homeward) {
            if(m.state !== 'idle' || m.path.length) { rest(m, now, 0); }
            return;
        }
        if(m.state === 'chat' || Talking.held(npc, now)) { return; }
        var seen = world.hasPlayersNear(npc);
        if(night && !post && m.house) {
            // unbeobachtet direkt ins Haus
            if(!seen && !world.hasPlayersNear({group: world.map.getGroupIdFromPosition(m.home!.x, m.home!.y)})) {
                m.door = m.home!;
                hide(world, m);
                // die Stube wird gleich im naechsten Takt bezogen
                m.until = 0;
                return;
            }
            if(m.action !== 'enter' || m.state !== 'walk' || m.target!.x !== m.home!.x || m.target!.y !== m.home!.y) {
                if(m.state === 'walk' || now >= m.until) {
                    if(!go(world, life, m, m.home!, 'enter', now, 200)) { rest(m, now, 3000); }
                } else {
                    m.until = Math.min(m.until, now + 3000);
                }
                return;
            }
        }
        if(!seen) { return; }
        // Wer angesprochen werden soll, bleibt stehen - aber nie in einem Engpass.
        if(players.some(function(p) { return gap(p, npc) <= 1; }) && life.spotKeys.has(key(npc.x, npc.y))) { return; }
        if(m.state === 'walk') { return step(world, life, m, now, night); }
        if(now < m.until) { return; }
        if(post) {
            if(night) {
                if(gap(npc, post) && gap(npc, post) <= 6 && go(world, life, m, post, 'back', now, 8, gap(npc, post) <= 2 ? post : null)) { return; }
                return rest(m, now, 10000);
            }
            return shuffle(world, life, m, post, now);
        }
        if(night) {
            if(!go(world, life, m, m.home!, 'stroll', now, 200)) { rest(m, now, 5000); }
            else if(!m.path.length) { rest(m, now, 10000); }
            return;
        }
        errand(world, life, m, now);
    });
    chatter(world, life, now);
}

// Wer im Bett liegt, schlaeft: kein Ausrufezeichen, nicht ansprechbar.
function inBed(world: Town, npc: {x: number; y: number}) {
    return Boolean(world.map && world.map.homes && world.map.homes.some(function(home) {
        return home.beds.some(function(bed) { return bed.x === npc.x && bed.y === npc.y; });
    }));
}

const api = {inBed: inBed, spawn: spawn, tick: tick, wake: wake, route: route, TALKS: TALKS, AREA: AREA};
module.exports = api;
export type Api = typeof api;
