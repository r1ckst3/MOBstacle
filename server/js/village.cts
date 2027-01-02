'use strict';
import type {World, Player, Mob, Npc, Point, Dict} from '../types/game.cts';
// cowboy/rat/mother: Aufgabe laeuft; ready: erledigt, Belohnung wartet; fin: schon einmal belohnt.
type Saved = {cowboy?: boolean; rat?: boolean; mother?: boolean; done?: number; fin?: {[quest: string]: boolean};
    ready?: {[quest: string]: boolean}};
import type {JournalEntry} from '../../shared/js/protocol';
// Dorfaufgaben (Cowboyhut, Rattenboss, Heiltraenke) und der Witzeerzaehler.
const StateFile = require('./state-file.cts') as import('./state-file.cts').Api;
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'village.json'),
    state: {[name: string]: Saved} = {};
state = StateFile.load(file, state);

// Markierungen ueber den Figuren (Client): 0 = keine, 1 = Aufgabe, 2 = Witze.
var MARKS = {none: 0, quest: 1, joker: 2};
// Obergrenze fuer offene Auftraege (server/js/quest-limit.cts): ab MAX keine neuen mehr.
var questFull = function(world: World, player: Player) { return (require('./quest-limit.cts') as import('./quest-limit.cts').Api).full(world, player); };
var NPCS: {[name: string]: {kind: string; x: number; y: number; mark: number}} = {
    finder: {kind: 'VILLAGEGIRL', x: 33, y: 207, mark: MARKS.quest},
    farmer: {kind: 'VILLAGER', x: 42, y: 207, mark: MARKS.quest},
    child: {kind: 'AGENT', x: 33, y: 214, mark: MARKS.quest},
    joker: {kind: 'FORESTNPC', x: 43, y: 213, mark: MARKS.joker}
};
// Der Mann mit dem Cowboyhut ist die Wuestenfigur des Originals (stand bei 47,57). Er taucht an einer
// zufaelligen Stelle im Oedland auf (Zeilen der Originalkarte), mit etwas Abstand zu Monstern.
var WASTELAND = {left: 6, right: 108, top: 55, bottom: 138}, FROM_MOBS = 5;
var JOKES = [
    'Was ist gelb und kann nicht schwimmen? Ein Bagger. Und warum nicht? Weil er nur einen Arm hat!',
    'Was macht ein Pirat am Computer? Er drückt die Enter-Taste.',
    'Treffen sich zwei Berge. Sagt der eine: „Ich glaube, ich bin über den Berg.“',
    'Warum können Geister so schlecht lügen? Weil man durch sie hindurchsieht.',
    'Was ist grün und klopft an die Tür? Ein Klopfsalat.',
    'Was sagt die Null zur Acht? „Schicker Gürtel!“',
    'Wie nennt man ein Kaninchen im Fitnessstudio? Pumpernickel.',
    'Warum gehen Ameisen nicht in die Kirche? Sie sind in Sekten.',
    'Was ist weiß und stört beim Essen? Eine Lawine.',
    'Kommt ein Skelett zum Arzt. Sagt der Arzt: „Sie kommen aber spät!“',
    'Was liegt am Strand und spricht undeutlich? Eine Nuschel.',
    'Was ist braun, klebrig und läuft durch die Wüste? Ein Karamel.'
];
var COWBOY_STEP_MS = 180;
const Homeward = require('./homeward.cts') as import('./homeward.cts').Api;

var distance = function(a: Point, b: Point) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
var key = function(player: Player) { return String(player.name).toLowerCase(); };
var record = function(player: Player) { return state[key(player)] || (state[key(player)] = {}); };
var save = function() { StateFile.save(file, state); };
(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { delete state[name]; }
    save();
}, function() { return Object.keys(state); });

function freeNear(world: World, x: number, y: number) {
    for(var radius = 0; radius <= 8; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                if(world.isValidPosition(x + dx, y + dy) && !world.isPositionOccupied(x + dx, y + dy)) { return {x: x + dx, y: y + dy}; }
            }
        }
    }
    return {x: x, y: y};
}

function say(world: World, npc: Npc, player: Player, text: string) { world.pushToPlayer(player, new Messages.Chat(npc, text)); }
function announce(world: World, player: Player, text: string) {
    world.pushToPlayer(player, {serialize: function() { return [Types.Messages.ANNOUNCEMENT, text]; }});
}

function add(world: World, name: string, kind: string, x: number, y: number, mark: number) {
    var spot = freeNear(world, x, y), npc = world.addNpc(Types.Entities[kind as keyof typeof Types.Entities], spot.x, spot.y);
    npc.onDuty = true;
    npc.village = name;
    npc.mark = mark;
    npc.home = spot;
    // Aufgabengeber stehen still; nur der Cowboy braucht Wegfindung.
    if(name !== 'cowboy' && world.brains) { delete world.brains[npc.id]; }
    return npc;
}

// Vom Dorfplatz aus zu Fuss erreichbare Felder der Oberwelt (durch Tagesvarianten kann ein
// Versteck in einem geschlossenen Krater landen).
var reachCache = new WeakMap<object, Set<string>>();
function reachable(world: World) {
    var map = world.map;
    if(!map || !map.width) { return null; }
    var seen = reachCache.get(map);
    if(seen) { return seen; }
    var square = Stretch.point(map.stretch, {x: 38, y: 210}), from = freeNear(world, square.x, square.y), queue: Point[] = [from];
    seen = new Set([from.x + ',' + from.y]);
    for(var i = 0; i < queue.length; i += 1) {
        var tile = queue[i]!, next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(function(s) { return {x: tile.x + s[0]!, y: tile.y + s[1]!}; });
        (map.doors || []).forEach(function(d) { if(d.x === tile.x && d.y === tile.y) { next.push({x: d.tx, y: d.ty}); } });
        next.forEach(function(p) {
            var id = p.x + ',' + p.y;
            if(p.x > 0 && p.y > 0 && p.x < map.width && p.y < map.height && !seen!.has(id) && world.isValidPosition(p.x, p.y)) {
                seen!.add(id);
                queue.push(p);
            }
        });
    }
    reachCache.set(map, seen);
    return seen;
}

function hide(world: World) {
    var seen = reachable(world), map = world.map, stretch = map && map.stretch, doors = (map && map.doors) || [],
        mobs = Object.values(world.mobs || {}).filter(function(mob) { return !mob.isDead; }), open: Point[] = [], calm: Point[];
    for(var x = WASTELAND.left; x <= WASTELAND.right; x += 1) {
        for(var y = Stretch.y(stretch, x, WASTELAND.top); y <= Stretch.y(stretch, x, WASTELAND.bottom); y += 1) {
            if(seen && !seen.has(x + ',' + y) || !world.isValidPosition(x, y) || world.isPositionOccupied(x, y)) { continue; }
            open.push({x: x, y: y});
        }
    }
    // nicht vor Tueren (Hoehlen) und nicht mitten unter Monstern
    calm = open.filter(function(s) {
        return doors.every(function(d) { return Math.abs(d.x - s.x) + Math.abs(d.y - s.y) > 2; }) && mobs.every(function(mob) { return distance(mob, s) > FROM_MOBS; });
    });
    if(!calm.length) { calm = open; }
    return calm[Utils.random(calm.length)] || freeNear(world, 47, Stretch.y(stretch, 47, 57));
}

function spawn(world: World) {
    const village = world.village = {npcs: {} as Dict<Npc>} as NonNullable<World['village']>;
    Object.keys(NPCS).forEach(function(name) {
        var n = NPCS[name]!;
        village.npcs[name] = add(world, name, n.kind, n.x, Stretch.y(world.map && world.map.stretch, n.x, n.y), n.mark);
    });
    var spot = hide(world);
    village.cowboy = add(world, 'cowboy', 'DESERTNPC', spot.x, spot.y, MARKS.none);
    village.cowboy.home = spot;
}

function warp(world: World, npc: Npc, x: number, y: number) {
    var spot = freeNear(world, x, y);
    world.pushToAdjacentGroups(npc.group, new Messages.Destroy(npc));
    npc.setPosition(spot.x, spot.y);
    world.handleEntityGroupMembership(npc);
    world.pushToAdjacentGroups(npc.group, new Messages.Spawn(npc));
}

// Gold je Dorfaufgabe: der Rattenboss ist am schwersten.
var GOLD: {[quest: string]: number} = {finder: 40, farmer: 60, child: 30};

function reward(world: World, player: Player, quest: string, text: string) {
    var record_ = record(player);
    if(record_.ready) { delete record_.ready[quest]; }
    (record_.fin || (record_.fin = {}))[quest] = true;
    record_.done = (record_.done || 0) + 1;
    player.potions = Math.min(Types.Potions.MAX, (player.potions || 0) + 2);
    player.send([Types.Messages.POTIONS, player.potions]);
    // jede erledigte Aufgabe bringt einen Ring
    if(player.jewels) {
        var missing = ['health', 'mana', 'knockback', 'speed'].filter(function(e: string) { return player.jewels!.rings.indexOf(e) < 0; });
        if(missing.length) {
            (require('./jewels.cts') as import('./jewels.cts').Api).pick(player, Types.Entities.RING_HEALTH + ['health', 'mana', 'knockback', 'speed'].indexOf(missing[Utils.random(missing.length)]!));
        }
    }
    save();
    (require('./gold.cts') as import('./gold.cts').Api).add(player, GOLD[quest]!);
    announce(world, player, 'Aufgabe erledigt: ' + text + ' Du erhältst ' + GOLD[quest] + ' Gold.');
}

function talk(world: World, player: Player, npc: Npc) {
    var village = world.village, p = record(player);
    if(!village || !npc.village) { return false; }
    if(npc.village === 'joker') {
        var pick = Utils.random(JOKES.length);
        if(pick === village.lastJoke) { pick = (pick + 1) % JOKES.length; }
        village.lastJoke = pick;
        say(world, npc, player, JOKES[pick]!);
    } else if(npc.village === 'finder') {
        if(p.ready && p.ready.finder) {
            say(world, npc, player, 'Da ist er ja! Danke, dass du ihn heimgebracht hast.');
            reward(world, player, 'finder', 'Der Mann mit dem Cowboyhut ist zurück.');
        } else if(village.cowboy.leader === player.name) { say(world, npc, player, 'Bring ihn zu mir ins Dorf, du hast es fast geschafft!'); }
        else if(!p.cowboy && questFull(world, player)) { say(world, npc, player, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!'); }
        else { p.cowboy = true; save(); say(world, npc, player, 'Finde den Mann mit dem Cowboyhut und bring ihn zurück ins Dorf! Zuletzt wurde er im Ödland gesehen.'); }
    } else if(npc.village === 'cowboy') {
        if(!p.cowboy) { say(world, npc, player, 'Howdy! Ich genieße nur die Aussicht.'); }
        else if(npc.leader && npc.leader !== player.name) { say(world, npc, player, 'Ich laufe schon mit jemand anderem.'); }
        else { npc.leader = player.name; npc.homeward = null; say(world, npc, player, 'Howdy! Verlaufen? Ich? ... Na gut, geh voran.'); }
    } else if(npc.village === 'farmer') {
        if(p.ready && p.ready.farmer) {
            say(world, npc, player, 'Die Riesenratte ist erledigt! Hier ist deine Belohnung.');
            reward(world, player, 'farmer', 'Der Rattenboss ist besiegt.');
            return true;
        }
        if(!p.rat && questFull(world, player)) { say(world, npc, player, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!'); return true; }
        p.rat = true; save();
        say(world, npc, player, 'Töte den Rattenboss! Eine riesige Ratte frisst unsere Vorräte.');
        // Beim ersten Mal holt der Auftrag eine schon erlegte Riesenratte rasch zurueck; Wiederholungen warten.
        var Escort = require('./escort.cts') as import('./escort.cts').Api;
        if(!(p.fin && p.fin.farmer) && Escort.recall(world, Types.Entities.RAT) === 'bald') {
            say(world, npc, player, 'Sie hat sich gerade verkrochen. In etwa einer Minute kommt sie wieder!');
        } else if((world.giants || []).some(function(mob) { return mob.kind === Types.Entities.RAT && mob.isDead; })) {
            say(world, npc, player, 'Gerade hat sie sich verkrochen. Sie kommt in ein paar Minuten wieder.');
        }
        if(player.spell !== 'fire') {
            say(world, npc, player, 'Feuer mag sie gar nicht. Der Zauberer gibt guten Rattenfängern eine Feuerrolle!');
        }
    } else if(npc.village === 'child') {
        if(p.mother && player.potions! >= 3) {
            player.potions! -= 3;
            p.mother = false;
            say(world, npc, player, 'Drei Heiltränke! Mama wird wieder gesund. Danke!');
            reward(world, player, 'child', 'Die kranke Mutter ist versorgt.');
        } else if(!p.mother && questFull(world, player)) {
            say(world, npc, player, 'Du hast schon genug offene Aufgaben. Erledige zuerst eine davon!');
        } else {
            p.mother = true; save();
            say(world, npc, player, 'Meine Mutter ist krank. Bring mir drei Heiltränke! (' + (player.potions || 0) + '/3)');
        }
    }
    return true;
}

function onKill(world: World, killer: Player, mob: Mob) {
    if(!mob.giant || mob.kind !== Types.Entities.RAT) { return; }
    new Set([killer && killer.id].concat((mob.hatelist || []).map(function(e) { return e.id; }))).forEach(function(id: number) {
        var player = world.players[id]!;
        if(player && record(player).rat) {
            var p = record(player);
            p.rat = false;
            (p.ready || (p.ready = {})).farmer = true;
            save();
            announce(world, player, 'Der Rattenboss ist besiegt. Die Belohnung wartet beim Bauern.');
        }
    });
}

function markFor(player: Player, name: string, world?: World) {
    var npc = NPCS[name], saved = state[key(player)] || {};
    if(!npc) { return MARKS.none; }
    if(npc.mark !== MARKS.quest) { return npc.mark; }
    if(isReady(player, saved, name)) { return MARKS.quest; }
    if(saved[FLAG[name]!] || saved.fin && saved.fin[name]) { return MARKS.none; }
    // Limit erreicht: fuer eine neue Aufgabe gibt es kein Ausrufezeichen mehr.
    return world && questFull(world, player) ? MARKS.none : MARKS.quest;
}

var FLAG: {[name: string]: 'cowboy' | 'rat' | 'mother'} = {finder: 'cowboy', farmer: 'rat', child: 'mother'};
function isReady(player: Player, saved: Saved, name: string) {
    return name === 'child' ? Boolean(saved.mother) && (player.potions || 0) >= 3 : Boolean(saved.ready && saved.ready[name]);
}

// Titel, Text, Belohnung und Auftraggeber fuer das Aufgabenjournal.
var TASKS: {[name: string]: [title: string, ask: string, from: string]} = {
    finder: ['Der Mann mit dem Cowboyhut', 'Finde den Mann mit dem Cowboyhut und bring ihn zurück ins Dorf! Zuletzt wurde er im Ödland gesehen.', 'Mädchen am Dorfplatz'],
    farmer: ['Der Rattenboss', 'Töte den Rattenboss! Eine riesige Ratte frisst unsere Vorräte.', 'Bauer im Dorf'],
    child: ['Die kranke Mutter', 'Meine Mutter ist krank. Bring mir drei Heiltränke!', 'Kind im Dorf']
};
function journal(player: Player): JournalEntry[] {
    var saved = state[key(player)];
    if(!saved) { return []; }
    return Object.keys(TASKS).filter(function(name) { return saved![FLAG[name]!] || isReady(player, saved!, name); }).map(function(name): JournalEntry {
        var task = TASKS[name]!, done = isReady(player, saved!, name);
        var progress = name === 'child' ? Math.min(3, player.potions || 0) + '/3' : done ? '1/1' : '0/1';
        return [task[0], task[1], 'Fortschritt: ' + progress, 'Belohnung: 2 Heiltränke und ein Ring, ' + GOLD[name] + ' Gold', task[2], done ? 1 : 0];
    });
}

function tick(world: World, now: number) {
    const village = world.village;
    if(!village) { return; }
    var cowboy = village.cowboy;
    if(cowboy.leader) {
        var leader = Object.keys(world.players).map(function(id: string) { return world.players[id]!; })
            .filter(function(player: Player) { return player.name === cowboy.leader; })[0];
        if(!leader || leader.isDead) {
            cowboy.leader = null;
            // gestorben: zurueck dorthin, wo er gewartet hat (nur abgemeldet: er bleibt stehen)
            if(leader && cowboy.home && !Homeward.send(world, cowboy, cowboy.home)) { warp(world, cowboy, cowboy.home.x, cowboy.home.y); }
        } else if(distance(cowboy, village.npcs.finder!) <= 4) {
            var found = record(leader);
            found.cowboy = false;
            (found.ready || (found.ready = {})).finder = true;
            save();
            say(world, village.npcs.finder!, leader, 'Da ist er ja! Sprich mich an, ich habe etwas für dich.');
            cowboy.leader = null;
            var spot = hide(world);
            warp(world, cowboy, spot.x, spot.y);
            cowboy.home = {x: cowboy.x, y: cowboy.y};
        } else if(distance(cowboy, leader) > 10) {
            warp(world, cowboy, leader.x, leader.y);
        } else if(now >= (cowboy.nextStepAt || 0) && distance(cowboy, leader) > 1 && world.brains[cowboy.id]!) {
            cowboy.nextStepAt = now + COWBOY_STEP_MS;
            world.brains[cowboy.id]!.stepToward(leader.x, leader.y);
        }
    }
    if(!cowboy.leader) { Homeward.step(world, cowboy, now); }
    if(now - (village.markedAt || 0) >= 1500) {
        village.markedAt = now;
        Object.keys(village.npcs).concat('cowboy').forEach(function(name) {
            var npc = name === 'cowboy' ? cowboy : village.npcs[name]!;
            // Ausrufezeichen je Spieler: wer die Aufgabe erledigt hat, sieht keines mehr.
            Object.keys(world.players).forEach(function(id: string) {
                var player = world.players[id]!;
                if(Math.abs(npc.x - player.x) < 60 && Math.abs(npc.y - player.y) < 40) {
                    world.pushToPlayer(player, new Messages.Effect(npc, Types.Effects.SIGN, markFor(player, name, world)));
                }
            });
        });
    }
}

const api = {journal: journal, markFor: markFor, spawn: spawn, talk: talk, tick: tick, onKill: onKill, JOKES: JOKES};
module.exports = api;
export type Api = typeof api;
