'use strict';
import type {World, Player, Mob, Champion, Point} from '../types/game.cts';
// Der Krieger im Dorf: wer einen Riesen (oder den Skelettkoenig) erlegt, den begleitet er bis zu seinem Tod.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Formulas = require('./formulas.cts') as import('./formulas.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const Homeward = require('./homeward.cts') as import('./homeward.cts').Api;
const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var HOME = {x: 37, y: 210},
    STEP_MS = 160,
    STRIKE_MS = 800,
    HURT_MS = 1400,
    HELP_RADIUS = 4,
    LOST = 10,
    RESPAWN_MS = 8000;

var distance = function(a: Point, b: Point) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };

function freeNear(world: World, x: number, y: number) {
    for(var radius = 0; radius <= 5; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                if(world.isValidPosition(x + dx, y + dy) && !world.isPositionOccupied(x + dx, y + dy)) { return {x: x + dx, y: y + dy}; }
            }
        }
    }
    return {x: x, y: y};
}

function say(world: World, champion: Champion, player: Player, text: string) {
    world.pushToPlayer(player, new Messages.Chat(champion, text));
}

function spawn(world: World) {
    var home = Stretch.point(world.map && world.map.stretch, HOME),
        spot = freeNear(world, home.x, home.y),
        npc = world.addNpc(Types.Entities.CHAMPION, spot.x, spot.y) as Champion;
    npc.onDuty = true; // wird hier gefuehrt, nicht vom Zufallsverhalten
    npc.home = spot;
    npc.owner = null;
    npc.worthy = new Set();
    npc.seeking = new Set();
    npc.hitPoints = npc.maxHitPoints = 160;
    world.champion = npc;
    return npc;
}

// Spruenge (Tueren, Heimkehr) gehen nicht Schritt fuer Schritt.
function warp(world: World, champion: Champion, x: number, y: number) {
    champion.homeward = null;
    var spot = freeNear(world, x, y);
    world.pushToAdjacentGroups(champion.group, new Messages.Destroy(champion));
    champion.setPosition(spot.x, spot.y);
    world.handleEntityGroupMembership(champion);
    world.pushToAdjacentGroups(champion.group, new Messages.Spawn(champion));
    world.pushToAdjacentGroups(champion.group, new Messages.Effect(champion, Types.Effects.CHAMPION, health(champion)));
}

var health = function(champion: Champion) { return Math.max(1, Math.round(100 * champion.hitPoints / champion.maxHitPoints)); };

function talk(world: World, player: Player) {
    const champion = world.champion;
    if(!champion) { return; }
    if(champion.owner === player.id) {
        return say(world, champion, player, 'Ich decke deinen Rücken. Geh voran!');
    }
    if(champion.owner !== null) {
        return say(world, champion, player, 'Ich diene gerade einem anderen Helden.');
    }
    if(!champion.worthy.has(player.name)) {
        champion.seeking.add(player.name);
        return say(world, champion, player, 'Beweise dich: Erlege einen Riesen, dann folge ich dir!');
    }
    champion.homeward = null;
    champion.owner = player.id;
    champion.ownerName = player.name;
    champion.maxHitPoints = champion.hitPoints = 2 * player.maxHitPoints;
    world.pushToAdjacentGroups(champion.group, new Messages.Effect(champion, Types.Effects.CHAMPION, 100));
    say(world, champion, player, 'Du bist würdig. Mein Schwert gehört dir!');
}

// Jeder getoetete Riese zaehlt fuer alle Beteiligten, die die Aufgabe angenommen haben.
function onKill(world: World, killer: Player, mob: Mob) {
    const champion = world.champion;
    if(!champion || (!mob.giant && mob.kind !== Types.Entities.BOSS)) { return; }
    // Errungenschaft fuer alle, die am Boss beteiligt waren.
    new Set([killer && killer.id].concat((mob.hatelist || []).map(function(entry) { return entry.id; }))).forEach(function(id: number) {
        if(world.players[id]!) {
            world.pushToPlayer(world.players[id], {serialize: function() { return [Types.Messages.FEAT]; }});
            (require('./progress.cts') as import('./progress.cts').Api).unlock(world.players[id], 25);
        }
    });
    [killer && killer.id].concat((mob.hatelist || []).map(function(entry) { return entry.id; })).forEach(function(id: number) {
        var player = world.players[id]!;
        if(player && champion.seeking.delete(player.name)) {
            champion.worthy.add(player.name);
            world.pushToPlayer(player, {serialize: function() { return [Types.Messages.ANNOUNCEMENT, 'Du hast dich bewiesen. Sprich mit dem Krieger im Dorf!']; }});
        }
    });
}

function fall(world: World, champion: Champion, owner: Player) {
    if(owner) { world.pushToPlayer(owner, {serialize: function() { return [Types.Messages.ANNOUNCEMENT, 'Dein Leibwächter ist gefallen.']; }}); }
    champion.worthy.clear();
    champion.seeking.clear();
    champion.owner = null;
    champion.fallenUntil = Date.now() + RESPAWN_MS;
    world.pushToAdjacentGroups(champion.group, champion.despawn());
    champion.isDead = true;
}

function revive(world: World, champion: Champion) {
    champion.isDead = false;
    champion.fallenUntil = 0;
    champion.hitPoints = champion.maxHitPoints;
    warp(world, champion, champion.home.x, champion.home.y);
}

// Feind: wer den Herrn angreift, sonst das naechste Monster in der Naehe.
function enemy(world: World, champion: Champion, owner: Player): Mob | null {
    var best: Mob | null = null, score = Infinity;
    Object.keys(world.mobs).forEach(function(id: string) {
        var mob = world.mobs[id]!;
        if(mob.poultry || mob.isDead || mob.hitPoints <= 0) { return; }
        var near = distance(mob, champion);
        if(mob.target !== owner.id && mob.target !== champion.id && distance(mob, owner) > HELP_RADIUS && near > 1) { return; }
        if(near < score && distance(mob, owner) <= LOST) {
            score = near;
            best = mob;
        }
    });
    return best;
}

function tick(world: World, now: number) {
    const champion = world.champion;
    if(!champion) { return; }
    if(champion.fallenUntil) {
        if(now >= champion.fallenUntil) { revive(world, champion); }
        return;
    }
    var brain = world.brains[champion.id]!,
        owner = champion.owner === null ? null : world.players[champion.owner]!;

    if(champion.owner !== null && (!owner || owner.isDead)) {
        // Herr tot: er muss sich neu beweisen. Nur abgemeldet: die Wuerde bleibt.
        const died = owner ? owner.isDead : Boolean(world.fallen && world.fallen.has(champion.ownerName!));
        if(died) {
            champion.worthy.delete(champion.ownerName!);
            if(owner) { world.pushToPlayer(owner, {serialize: function() { return [Types.Messages.ANNOUNCEMENT, 'Du bist gefallen. Der Krieger folgt dir erst nach einem neuen Bosskill.']; }}); }
        }
        champion.owner = null;
        champion.hitPoints = champion.maxHitPoints;
        // nach einem Tod laeuft er heim; ohne Weg (z. B. aus einer Hoehle) oder nach Abmeldung springt er
        if(!died || !Homeward.send(world, champion, champion.home)) { warp(world, champion, champion.home.x, champion.home.y); }
        return;
    }
    if(!owner) { Homeward.step(world, champion, now); return; }
    if(distance(champion, owner) > LOST) { return warp(world, champion, owner.x, owner.y); }

    var mob = enemy(world, champion, owner),
        beside = mob && distance(champion, mob) === 1;

    // Monster neben dem Krieger schlagen zurueck.
    Object.keys(world.mobs).forEach(function(id: string) {
        var other = world.mobs[id]!;
        if(champion.fallenUntil || other.poultry || other.isDead || distance(champion, other) !== 1 ||
           now < (other.nextChampionHit || 0) || other.frozenUntil > now || other.panicUntil > now) { return; }
        other.nextChampionHit = now + HURT_MS;
        champion.hitPoints -= Math.max(1, Formulas.dmg(other.weaponLevel, owner!.armorLevel));
        if(champion.hitPoints <= 0) { return fall(world, champion, owner!); }
        world.pushToAdjacentGroups(champion.group, new Messages.Effect(champion, Types.Effects.SLASH, 220));
        world.pushToAdjacentGroups(champion.group, new Messages.Effect(champion, Types.Effects.CHAMPION, health(champion)));
    });
    if(champion.fallenUntil) { return; }

    if(beside && mob) {
        if(now >= (champion.nextStrikeAt || 0)) {
            champion.nextStrikeAt = now + STRIKE_MS;
            var damage = Math.max(8, Formulas.dmg(owner.weaponLevel + 1, mob.armorLevel)),
                toward = mob.x > champion.x ? Types.Orientations.RIGHT : mob.x < champion.x ? Types.Orientations.LEFT :
                    mob.y > champion.y ? Types.Orientations.DOWN : Types.Orientations.UP;
            world.pushToAdjacentGroups(champion.group, new Messages.Effect(champion, Types.Effects.STRIKE, toward));
            world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.SLASH, 220));
            if((require('./king.cts') as import('./king.cts').Api).deflects(world, mob, champion)) { return; }
            mob.receiveDamage(damage, owner.id);
            world.handleMobHate(mob.id, owner.id, 1);
            onKillCheck(world, owner, mob);
            world.handleHurtEntity(mob, owner, damage);
        }
        return;
    }
    if(now >= (champion.nextStepAt || 0) && brain) {
        champion.nextStepAt = now + STEP_MS;
        if(mob) { brain.stepToward(mob.x, mob.y); }
        else if(distance(champion, owner) > 2) { brain.stepToward(owner.x, owner.y); }
    }
}

function onKillCheck(world: World, owner: Player, mob: Mob) {
    if(mob.hitPoints <= 0) { onKill(world, owner, mob); }
}

const api = {HOME: HOME, spawn: spawn, talk: talk, tick: tick, onKill: onKill, Utils: Utils};
module.exports = api;
export type Api = typeof api;
