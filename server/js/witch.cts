'use strict';
import type {World, Player, Point} from '../types/game.cts';
import type {ServerMessage} from '../../shared/js/protocol';
// Die Hexe wirft gruene Traenke; wer getroffen wird, huepft als Frosch (1 HP) zum Heiler.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var THROW_MS = 4000,
    FLIGHT_MS = 900,
    SIGHT = 7,
    HOP_MS = 550,
    DRINK_MS = 1200,
    DRINK_COOLDOWN_MS = 10000;

var reach = function(a: Point, x: number, y: number) { return Math.max(Math.abs(a.x - x), Math.abs(a.y - y)); };
var message = function(data: ServerMessage) { return {serialize: function() { return data; }}; };
var tell = function(player: Player, text: string) { player.send([Types.Messages.ANNOUNCEMENT, text]); };

function show(world: World, player: Player) {
    var data: ServerMessage<'FROG'> = [Types.Messages.FROG, player.id, player.frog ? 1 : 0, player.stepMs || 120];
    player.send(data);
    world.pushToAdjacentGroups(player.group, message(data), player.id);
}

// Schutz und 1 HP halten, solange man Frosch ist.
function hold(world: World, player: Player, now: number) {
    player.spawnProtectedUntil = player.invulnerableUntil = now + 3000;
    player.stepMs = HOP_MS;
    if(player.hitPoints !== 1) {
        player.hitPoints = 1;
        world.pushToPlayer(player, new Messages.Health(1, false));
    }
}

function frog(world: World, player: Player, now: number) {
    player.frog = true;
    (world.frogs = world.frogs || new Set()).add(player.name);
    player.clearTarget();
    (require('./progress.cts') as import('./progress.cts').Api).unlock(player, 27);
    hold(world, player, now);
    if(world.handlePlayerVanish) { world.handlePlayerVanish(player); }
    show(world, player);
    tell(player, 'Quak! Du bist ein Frosch. Hüpf zum Heiler ins Dorf!');
}

function cure(world: World, player: Player) {
    player.frog = false;
    world.frogs!.delete(player.name);
    player.spawnProtectedUntil = player.invulnerableUntil = 0;
    if(player.jewels) { (require('./jewels.cts') as import('./jewels.cts').Api).load(player); }
    else { player.stepMs = 0; }
    player.hitPoints = player.maxHitPoints;
    world.pushToPlayer(player, new Messages.Health(player.hitPoints, false));
    show(world, player);
    if(world.healer) { world.pushToPlayer(player, new Messages.Chat(world.healer, 'Ein Frosch? Die Hexe wieder! Halt still ... so, schon besser.')); }
}

// Aus dem Kessel trinken: nur direkt daneben, erst ein paar Schlucke, dann Frosch. Geht auch ohne Hexe.
function drink(world: World, player: Player, now = Date.now()) {
    var pot = world.map.witch && world.map.witch.cauldron;
    if(!pot || player.frog || player.isDead || now < (player.drinkBlockedUntil || 0) || reach(player, pot.x, pot.y) > 1) { return false; }
    player.drinkBlockedUntil = now + DRINK_COOLDOWN_MS;
    player.drinkAt = now + DRINK_MS;
    player.send([Types.Messages.CAULDRON]);
    return true;
}

// Neu verbunden: der Fluch bleibt.
function restore(world: World, player: Player) {
    if(world.frogs && world.frogs.has(player.name)) {
        // Wer inzwischen wieder weg ist, darf nicht als Geist in die Zonen zurueckkommen.
        setTimeout(function() { if(world.players[player.id] === player) { frog(world, player, Date.now()); } }, 500);
    }
}

function tick(world: World, now: number) {
    var players = Object.keys(world.players || {}).map(function(id: string) { return world.players[id]!; });
    players.forEach(function(player: Player) {
        if(player.drinkAt && now >= player.drinkAt) {
            player.drinkAt = 0;
            if(!player.frog && !player.isDead) { frog(world, player, now); }
        }
        if(!player.frog) { return; }
        hold(world, player, now);
        if(world.healer && reach(player, world.healer.x, world.healer.y) <= 3) { return cure(world, player); }
        if(now >= (player.frogShownAt || 0)) {
            player.frogShownAt = now + 1000;
            show(world, player);
        }
    });
    Object.keys(world.mobs || {}).forEach(function(id: string) {
        var witch = world.mobs[id]!;
        if(witch.kind !== Types.Entities.WITCH || witch.isDead || witch.hitPoints <= 0) { return; }
        if(witch.potion && now >= witch.potion.at) {
            var spot = witch.potion;
            witch.potion = null;
            players.forEach(function(player: Player) {
                if(!player.frog && !player.isDead && player.x === spot.x && player.y === spot.y &&
                   now >= (player.spawnProtectedUntil || 0) && now >= (player.invulnerableUntil || 0) && now >= (player.invisibleUntil || 0)) {
                    frog(world, player, now);
                }
            });
        }
        if(witch.potion || now < (witch.nextThrowAt || 0) || witch.frozenUntil > now) { return; }
        // Im Nebel sieht auch die Hexe weniger weit, solange sie nicht schon kaempft.
        var sight = witch.hatelist && witch.hatelist.length ? SIGHT :
            (require('../../shared/js/daycycle') as typeof import('../../shared/js/daycycle')).sight(SIGHT, now, world.map && world.map.dayNight);
        var targets = players.filter(function(player: Player) { return !player.frog && !player.isDead && !(player.invisibleUntil! > now) && reach(player, witch.x, witch.y) <= sight; });
        if(!targets.length) {
            witch.nextThrowAt = now + 1500;
            return;
        }
        var target = targets[Utils.random(targets.length)]!;
        witch.nextThrowAt = now + THROW_MS;
        witch.potion = {x: target.x, y: target.y, at: now + FLIGHT_MS};
        world.pushToAdjacentGroups(witch.group, message([Types.Messages.WITCHPOTION, witch.x, witch.y, target.x, target.y, FLIGHT_MS]));
    });
}

// Beute: zufaelliger magischer Ring oder ein Amulett.
function loot(player: Player | undefined) {
    var owned = player && player.jewels, choices: number[] = [];
    for(var kind = Types.Entities.RING_HEALTH; kind <= Types.Entities.AMULET_SPEED; kind += 1) {
        var jewel = Types.getJewel(kind)!;
        if(!owned || (jewel.amulet ? owned.amulet !== jewel.effect : owned.rings.indexOf(jewel.effect) < 0)) { choices.push(kind); }
    }
    return choices.length ? choices[Utils.random(choices.length)]! : Types.Entities.AMULET_HEALTH || Types.Entities.RING_HEALTH;
}

const api = {tick: tick, frog: frog, cure: cure, restore: restore, loot: loot, drink: drink, FLIGHT_MS: FLIGHT_MS, HOP_MS: HOP_MS, DRINK_MS: DRINK_MS, DRINK_COOLDOWN_MS: DRINK_COOLDOWN_MS};
module.exports = api;
export type Api = typeof api;
