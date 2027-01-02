'use strict';
import type {World, Player, Mob, Point} from '../types/game.cts';
type Fowl = Mob & {poultry: 'chick' | 'hen' | 'rooster'; at: number; lastStrikeAt: number;
    setTarget(target: Player): void; handleRespawn(): void};
type Target = Player & {addAttacker(mob: Mob): void};
export type Yard = {home: Point; hen: Fowl | null; chicks: (Fowl | null)[]; rooster: Fowl;
    offender: number | null; until: number; backAt: number[]; at: number};
type YardWorld = World & {yard?: Yard | null; addEntity(entity: Mob): void; clearMobAggroLink(mob: Mob): void;
    broadcastAttacker(mob: Mob): void; onMobMoveCallback(mob: Mob): void};
// Huehnerhof im Dorf: drei Kueken, eine Henne und der Hahn, der sie verteidigt. Sie laufen ohne Gehirn,
// greifen von sich aus niemanden an und bringen weder Beute noch Wertung.
var Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var SPOT = {x: 38, y: 214},      // Zeile der Originalkarte
    CHICKS = 3,
    ROAM = 6,                    // Henne um den Hof
    NEAR = 2,                    // Kueken und Hahn um die Henne
    RESPAWN_MS = 60000,
    GIVE_UP_MS = 45000,
    LEASH = 60,                  // weiter vom Hof weg laeuft der Hahn nicht
    RUN_MS = 150,                // Grundtempo des Hahns
    CHASE_MS = RUN_MS / 2,       // attackiert er einen Spieler, rennt er doppelt so schnell
    PECK_MS = 1200,
    PECK_SHARE = 0.55;           // zwei Treffer sind toedlich, mit jeder Ruestung
const Steps = require('./steps.cts') as import('./steps.cts').Api;

var nextId = 860000000;
var gap = function(a: Point, b: Point) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); };
var between = function(low: number, high: number) { return low + Utils.random(high - low); };

function walkable(world: World, x: number, y: number) {
    return world.isValidPosition(x, y) && !(world.map.doors || []).some(function(d) { return d.x === x && d.y === y; });
}

function free(world: YardWorld, x: number, y: number) {
    return walkable(world, x, y) && !Object.values(world.mobs).some(function(m) { return m.x === x && m.y === y; }) &&
        !Object.values(world.players).some(function(p) { return p.x === x && p.y === y; });
}

function freeNear(world: YardWorld, from: Point) {
    for(var radius = 0; radius <= 6; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                if(free(world, from.x + dx, from.y + dy)) { return {x: from.x + dx, y: from.y + dy}; }
            }
        }
    }
    return null;
}

// Offener Platz nahe SPOT, moeglichst ausserhalb der geschuetzten Startfelder (dort trifft der Hahn nicht).
function homeSpot(world: World) {
    var mid = {x: SPOT.x, y: Stretch.y(world.map.stretch, SPOT.x, SPOT.y)}, fallback: Point | null = null;
    for(var radius = 0; radius <= 24; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                if(Math.max(Math.abs(dx), Math.abs(dy)) !== radius) { continue; }
                var x = mid.x + dx, y = mid.y + dy, open = true, safe = true;
                for(var j = -3; j <= 3; j += 1) {
                    for(var i = -3; i <= 3; i += 1) {
                        if(Math.abs(i) < 2 && Math.abs(j) < 2 && !walkable(world, x + i, y + j)) { open = false; }
                        if(world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(x + i, y + j)) { safe = false; }
                    }
                }
                if(open && safe) { return {x: x, y: y}; }
                if(open && !fallback) { fallback = {x: x, y: y}; }
            }
        }
    }
    return fallback;
}

// Der Spieler hat ein Kueken, die Henne oder den Hahn getroffen.
function provoke(world: YardWorld, playerId: number) {
    var yard = world.yard, player = world.players[playerId];
    if(!yard || !player) { return; }
    if(yard.offender !== playerId) { calm(world); }
    yard.offender = playerId;
    yard.until = Date.now() + GIVE_UP_MS;
}

function calm(world: YardWorld) {
    var yard = world.yard!, rooster = yard.rooster, player = yard.offender === null ? null : world.players[yard.offender];
    yard.offender = null;
    if(player) {
        player.removeAttacker(rooster);
        player.removeHater(rooster);
    }
    if(rooster.hasTarget()) { world.disengageMob(rooster); }
}

function add(world: YardWorld, type: Fowl['poultry'], spot: Point) {
    var MobClass = require('./mob.cts') as new (id: number, kind: number, x: number, y: number, data: unknown) => Fowl;
    var kind = type === 'chick' ? Types.Entities.CHICK : type === 'hen' ? Types.Entities.HEN : Types.Entities.ROOSTER;
    var mob = new MobClass(nextId++, kind, spot.x, spot.y,
        {name: type === 'chick' ? 'Küken' : type === 'hen' ? 'Henne' : 'Hahn'});
    mob.poultry = type;
    // fest, auch wenn die Tagesstufe die Werte anhebt
    mob.resetHitPoints(type === 'hen' ? 3 : 1);
    mob.at = 0;
    // Jeder Treffer zaehlt eins (Kueken 1, Henne 3); der Hahn ist unverwundbar.
    mob.receiveDamage = function(points, playerId) {
        // der Hahn nimmt keinen Schaden, merkt sich aber den Schlag
        if(type === 'rooster') { if(playerId !== undefined) { provoke(world, playerId); } return; }
        if(!(points > 0)) { return; }
        mob.hitPoints = Math.max(0, mob.hitPoints - 1);
        if(playerId !== undefined) { provoke(world, playerId); }
    };
    // Nachschub regelt der Hof selbst.
    mob.handleRespawn = function() {};
    // ohne diese Meldung erfaehrt der Browser die Schritte nie und man schlaegt ins Leere (wie addMob, ohne Gehirn)
    mob.onMove(world.onMobMoveCallback.bind(world));
    world.addEntity(mob);
    world.mobs[mob.id] = mob;
    return mob;
}

function spawn(world: World) {
    var w = world as YardWorld, home = w.map && homeSpot(w);
    if(!home || w.yard) { return; }
    var at = function(type: Fowl['poultry']) { return add(w, type, freeNear(w, home!) || home!); };
    w.yard = {home: home, hen: at('hen'), chicks: [], rooster: at('rooster'), offender: null, until: 0, backAt: [], at: 0};
    for(var i = 0; i < CHICKS; i += 1) { w.yard.chicks.push(at('chick')); }
}

// Breitensuche: erster Schritt neben das Ziel; null = kein Weg.
function path(world: YardWorld, from: Point, to: Point): Point | null {
    var queue: {x: number; y: number; first: Point | null}[] = [{x: from.x, y: from.y, first: null}],
        seen = new Set([from.x + ',' + from.y]);
    for(var i = 0; i < queue.length && i < 8000; i += 1) {
        for(var j = 0; j < Steps.AROUND.length; j += 1) {
            var d = Steps.AROUND[j]!, x = queue[i]!.x + d[0], y = queue[i]!.y + d[1];
            if(seen.has(x + ',' + y) || !walkable(world, x, y) ||
               !Steps.open(queue[i]!, d, function(i, k) { return walkable(world, i, k); })) { continue; }
            seen.add(x + ',' + y);
            if(x === to.x && y === to.y) { continue; }
            var first = queue[i]!.first || {x: x, y: y};
            if(gap({x: x, y: y}, to) === 1) { return first; }
            queue.push({x: x, y: y, first: first});
        }
    }
    return null;
}

// Ein Schritt: meist zufaellig; wer den Anschluss verloren hat, laeuft zurueck.
function wander(world: YardWorld, mob: Fowl, centre: Point, reach: number, now: number) {
    if(now < mob.at || now < mob.frozenUntil) { return; }
    var far = gap(mob, centre) > reach;
    mob.at = now + (far ? 350 : between(900, 3000));
    var options = Steps.AROUND.filter(function(s) { return Steps.open(mob, s, function(x, y) { return walkable(world, x, y); }); })
        .map(function(s) { return {x: mob.x + s[0], y: mob.y + s[1]}; }).filter(function(p) {
        return free(world, p.x, p.y) && (far ? gap(p, centre) < gap(mob, centre) : gap(p, centre) <= reach);
    });
    var to: Point | null = (far ? path(world, mob, centre) : null) || options[Utils.random(options.length)] || null;
    if(to) { world.moveBrainEntity(mob, to.x, to.y); }
}

function chase(world: YardWorld, yard: Yard, player: Target, now: number) {
    var rooster = yard.rooster;
    // der Hahn laesst sich weder einfrieren noch verjagen
    rooster.frozenUntil = rooster.panicUntil = 0;
    if(Date.now() < (player.invisibleUntil || 0)) {
        if(rooster.hasTarget()) { world.disengageMob(rooster); }
        return;
    }
    if(rooster.target !== player.id || !player.attackers || player.attackers[rooster.id] !== rooster) {
        world.clearMobAggroLink(rooster);
        player.addAttacker(rooster);
        rooster.setTarget(player);
        world.broadcastAttacker(rooster);
    }
    if(now < rooster.at || gap(rooster, player) === 1) { return; }
    rooster.at = now + CHASE_MS;
    var next = path(world, rooster, player);
    if(next) {
        // der schraege Schritt ist laenger, sonst wird der Hahn dabei schneller
        if(next.x !== rooster.x && next.y !== rooster.y) { rooster.at = now + Math.round(CHASE_MS * Math.SQRT2); }
        world.moveBrainEntity(rooster, next.x, next.y);
    }
}

// Nur der Taeter, unabhaengig von der Ruestung; wird von Player.applyMobHit nach den Kampfregeln gefragt.
function damage(world: World, mob: Mob, player: Player, now: number) {
    var yard = (world as YardWorld).yard;
    if((mob as Fowl).poultry !== 'rooster' || !yard || yard.offender !== player.id || now - (mob as Fowl).lastStrikeAt < PECK_MS) { return 0; }
    return Math.ceil(player.maxHitPoints * PECK_SHARE);
}

function tick(world: World, now: number) {
    var w = world as YardWorld, yard = w.yard;
    if(!yard || now - yard.at < 50) { return; }
    yard.at = now;
    // Tote austragen, spaeter nachliefern
    var gone = function(mob: Fowl | null) { return Boolean(mob && w.mobs[mob.id] !== mob); };
    if(gone(yard.hen)) { yard.hen = null; yard.backAt.push(now + RESPAWN_MS); }
    yard.chicks.forEach(function(chick, i) {
        if(gone(chick)) { yard!.chicks[i] = null; yard!.backAt.push(now + RESPAWN_MS); }
    });
    if(yard.backAt.length && now >= yard.backAt[0]!) {
        var spot = freeNear(w, yard.hen || yard.home);
        if(spot) {
            yard.backAt.shift();
            if(!yard.hen) { yard.hen = add(w, 'hen', spot); }
            else { yard.chicks[yard.chicks.indexOf(null)] = add(w, 'chick', spot); }
        }
    }

    var offender = yard.offender === null ? null : w.players[yard.offender];
    if(yard.offender !== null && (!offender || offender.isDead || Date.now() >= yard.until ||
        gap(offender, yard.home) > LEASH)) { calm(w); offender = null; }
    if(offender) { chase(w, yard, offender as Target, now); }

    if(!offender && !w.hasPlayersNear(yard.rooster) && gap(yard.rooster, yard.home) <= ROAM + NEAR + 1) { return; }
    var hen = yard.hen;
    if(hen) { wander(w, hen, yard.home, ROAM, now); }
    var centre = hen || yard.home;
    yard.chicks.forEach(function(chick) { if(chick) { wander(w, chick, centre, NEAR, now); } });
    if(!offender) { wander(w, yard.rooster, centre, NEAR + 1, now); }
}

const api = {spawn: spawn, tick: tick, damage: damage};
module.exports = api;
export type Api = typeof api;
