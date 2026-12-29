'use strict';
import type {World, Player, Mob, Point} from '../types/game.cts';
// Die roten Zauberer: Feuerbaelle, die beim Einschlag zerplatzen und anzuenden, und Skelette als
// Hologramm neben dem Spieler. Je weiter im Norden, desto groesser der Ball und desto mehr Skelette.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Formulas = require('./formulas.cts') as import('./formulas.cts').Api,
    King = require('./king.cts') as import('./king.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch'),
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const RANGE = 9,
    CHARGE_MS = 500,      // der Ball waechst in der Hand
    TILE_MS = 130,        // langsam genug zum Ausweichen
    COOLDOWN_MS = [4500, 4000, 3500],
    FIRST_MS = 2500,      // erste Beschwoerung nach Kampfbeginn
    SUMMON_PAUSE_MS = 8000,
    RISE_MS = 1700,
    LIFE_MIN_MS = 10000,
    LIFE_MAX_MS = 15000,
    NEAR = 3,             // Felder um den Spieler
    MAX_AROUND = 5;       // auch bei mehreren Zauberern

var nextId = 770000000;

const reach = function(a: Point, x: number, y: number): number { return Math.max(Math.abs(a.x - x), Math.abs(a.y - y)); };

// 1 = suedlich, 3 = hoher Norden (und Hoehlen). Zauberer stehen nur in der Nordhaelfte.
function level(world: World, mob: Mob): number {
    const top = world.map.cave && world.map.cave.top;
    if(top && mob.spawningY >= top) { return 3; }
    if(mob.spawningX >= 115) { return 2; }
    const row = Stretch.original(world.map.stretch, mob.spawningX, mob.spawningY);
    return row >= 90 ? 1 : row >= 45 ? 2 : 3;
}

// Freie Sicht: jedes Feld auf der Geraden ist begehbar.
function sees(world: World, from: Point, to: Point): boolean {
    const steps = reach(from, to.x, to.y) * 2;
    for(let n = 1; n < steps; n += 1) {
        if(!world.isValidPosition(Math.round(from.x + (to.x - from.x) * n / steps), Math.round(from.y + (to.y - from.y) * n / steps))) { return false; }
    }
    return true;
}

// Freie Felder in Laufweite um den Spieler (nicht hinter Waenden).
function around(world: World, at: Point): Point[] {
    const queue: [number, number, number][] = [[at.x, at.y, 0]], seen = new Set([at.x + ',' + at.y]), open: Point[] = [];
    for(let i = 0; i < queue.length; i += 1) {
        const [x, y, distance] = queue[i]!;
        if(distance > 0 && !world.isPositionOccupied(x, y)) { open.push({x: x, y: y}); }
        ([[0, -1], [1, 0], [0, 1], [-1, 0]] as [number, number][]).forEach(function(step) {
            const nx = x + step[0], ny = y + step[1], key = nx + ',' + ny;
            if(seen.has(key) || reach(at, nx, ny) > NEAR || distance >= NEAR + 1 || !world.isValidPosition(nx, ny) ||
                (world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(nx, ny))) { return; }
            seen.add(key);
            queue.push([nx, ny, distance + 1]);
        });
    }
    return open;
}

const summoned = function(world: World): Mob[] {
    return Object.keys(world.mobs).map(function(id: string) { return world.mobs[id]!; }).filter(function(mob) { return Boolean(mob.summoned); });
};

function summon(world: World, wizard: Mob, target: Player, strength: number, now: number): boolean {
    const near = summoned(world).filter(function(mob) { return reach(mob, target.x, target.y) <= NEAR + 2; }).length,
        open = around(world, target),
        count = Math.min(strength, MAX_AROUND - near);
    let made = 0, last = now;
    for(let i = 0; i < count && open.length; i += 1) {
        const tile = open.splice(Utils.random(open.length), 1)[0]!,
            Mob = require('./mob.cts') as import('./mob.cts').Api,
            mob = new Mob(nextId++, strength >= 3 ? Types.Entities.SKELETON2 : Types.Entities.SKELETON, tile.x, tile.y),
            until = now + RISE_MS + LIFE_MIN_MS + Utils.random(LIFE_MAX_MS - LIFE_MIN_MS + 1);
        mob.summoned = {owner: wizard.id, target: target.id, risesAt: now + RISE_MS, until: until, woken: false};
        mob.frozenUntil = now + RISE_MS; // solange er sich aufbaut, laeuft und schlaegt er nicht
        mob.onMove(world.onMobMoveCallback.bind(world));
        mob.handleRespawn = function() {};
        world.addMob(mob);
        made += 1;
        last = Math.max(last, until);
    }
    if(made) { wizard.nextSummonAt = last + SUMMON_PAUSE_MS; }
    return made > 0;
}

function throwBall(world: World, wizard: Mob, target: Player, strength: number, now: number): void {
    const flight = Math.max(1, reach(wizard, target.x, target.y)) * TILE_MS;
    wizard.nextCastAt = now + COOLDOWN_MS[strength - 1]!;
    (world.hexes || (world.hexes = [])).push({x: target.x, y: target.y, at: now + CHARGE_MS + flight, level: strength, weapon: wizard.weaponLevel});
    world.pushToAdjacentGroups(wizard.group, new Messages.HexBall(wizard.x, wizard.y, target.x, target.y, CHARGE_MS, flight, strength));
}

// Einschlag: alle im Umkreis (0, 1 oder 2 Felder) nehmen Schaden und brennen.
function explode(world: World, hex: NonNullable<World['hexes']>[number], now: number): void {
    King.victims(world, hex.x, hex.y, hex.level - 1, now).forEach(function(player: Player) {
        King.hurt(world, player, Formulas.dmg(hex.weapon + hex.level - 3, player.armorLevel), now);
        if(!player.isDead) { King.setAblaze(world, player, hex.level + 1, now); }
    });
}

// Wie ein Zauberer die Hand hebt: er dreht sich zum Ziel und bleibt kurz stehen.
function gesture(world: World, wizard: Mob, target: Player, now: number): void {
    const dx = target.x - wizard.x, dy = target.y - wizard.y,
        facing = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? Types.Orientations.LEFT : Types.Orientations.RIGHT) :
            (dy < 0 ? Types.Orientations.UP : Types.Orientations.DOWN);
    wizard.frozenUntil = Math.max(wizard.frozenUntil || 0, now + CHARGE_MS + 300);
    world.pushToAdjacentGroups(wizard.group, new Messages.Effect(wizard, Types.Effects.STRIKE, facing));
}

function cast(world: World, wizard: Mob, now: number): void {
    const target = wizard.hasTarget() && world.players[wizard.target!];
    if(!target || wizard.isDead || wizard.icedUntil > now || wizard.panicUntil > now || wizard.frozenUntil > now || wizard.returning) { return; }
    if(reach(wizard, target.x, target.y) > RANGE || !King.victims(world, target.x, target.y, 0, now).includes(target) ||
        !sees(world, wizard, target)) { return; }
    const strength = level(world, wizard);
    if(!wizard.nextSummonAt) { wizard.nextSummonAt = now + FIRST_MS; }
    if(now >= wizard.nextSummonAt && !summoned(world).some(function(mob) { return mob.summoned!.owner === wizard.id; }) &&
        summon(world, wizard, target, strength, now)) {
        gesture(world, wizard, target, now);
    } else if(now >= (wizard.nextCastAt || 0)) {
        throwBall(world, wizard, target, strength, now);
        gesture(world, wizard, target, now);
    }
}

function tick(world: World, now: number): void {
    world.hexes = (world.hexes || []).filter(function(hex) {
        if(now < hex.at) { return true; }
        explode(world, hex, now);
        return false;
    });
    Object.keys(world.mobs).forEach(function(id: string) {
        const mob = world.mobs[id];
        if(!mob) { return; }
        const spell = mob.summoned;
        if(spell) {
            if(now >= spell.until) {
                world.despawn(mob); // zerfaellt beim Spieler wie ein Besiegter
            } else if(!spell.woken && now >= spell.risesAt) {
                spell.woken = true;
                world.handleMobHate(mob.id, spell.target, 5);
            }
        } else if(mob.kind === Types.Entities.WIZARD) {
            cast(world, mob, now);
        }
    });
}

const api = {RISE_MS, LIFE_MIN_MS, LIFE_MAX_MS, CHARGE_MS, level, tick};
module.exports = api;
export type Api = typeof api;
