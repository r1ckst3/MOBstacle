'use strict';
import type {World, Player, Mob} from '../types/game.cts';

var Messages = require('./message.cts') as import('./message.cts').Api,
    Formulas = require('./formulas.cts') as import('./formulas.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');


var PANIC_MS = 3000;

var DIRECTIONS: {[orientation: string]: [number, number]} = {};
DIRECTIONS[Types.Orientations.UP] = [0, -1];
DIRECTIONS[Types.Orientations.DOWN] = [0, 1];
DIRECTIONS[Types.Orientations.LEFT] = [-1, 0];
DIRECTIONS[Types.Orientations.RIGHT] = [1, 0];

function mobAt(world: World, x: number, y: number) {
    for(var id in world.mobs) {
        var mob = world.mobs[id]!;
        if(mob.x === x && mob.y === y && !mob.isDead && mob.hitPoints > 0) { return mob; }
    }
    return null;
}

// Kachel nach "tiles" Feldern in Richtung (ux, uy).
function along(x: number, y: number, ux: number, uy: number, tiles: number): [number, number] {
    return [Math.round(x + ux * tiles), Math.round(y + uy * tiles)];
}

// Flugweite in Feldern (endet vor der ersten Wand), in halben Schritten geprueft.
function flightLength(world: World, x: number, y: number, ux: number, uy: number, range: number) {
    var length = 0;
    while(length < range) {
        var tile = along(x, y, ux, uy, length + 0.5);
        if(!world.isValidPosition(tile[0], tile[1])) { break; }
        length += 0.5;
    }
    return length;
}

function strike(world: World, player: Player, mob: Mob, level: number) {
    if((require('./king.cts') as import('./king.cts').Api).deflects(world, mob, player)) { return; }
    var dmg = Formulas.dmg(player.weaponLevel + 1, mob.armorLevel),
        killed, helpers;

    mob.receiveDamage(dmg, player.id);
    world.handleMobHate(mob.id, player.id, dmg);
    killed = mob.hitPoints <= 0;
    helpers = (mob.hatelist || []).map(function(entry) { return entry.id; });
    world.handleHurtEntity(mob, player, dmg);
    // Erst hier laden: daily braucht die Server-Globals.
    var daily = (require('../daily/daily.cts') as import('../daily/daily.cts').Api);
    daily.onHit(world, player, mob, dmg, killed, helpers);
    if(player.spell === 'ice') {
        if(!killed) { daily.freeze(world, mob); }
        return;
    }
    if(player.spell === 'bolt') {
        if(!killed) {
            mob.frozenUntil = Math.max(mob.frozenUntil || 0, Date.now() + 1200);
            world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.ZAP, 1200));
        }
        return;
    }

    if(!killed && level >= Types.Magic.BURN_LEVEL) {
        world.burnMob!(mob, PANIC_MS);
        mob.panicUntil = Date.now() + PANIC_MS;
        world.disengageMob(mob);
    }
}

function mobsAround(world: World, x: number, y: number) {
    return Object.keys(world.mobs).map(function(id: string) { return world.mobs[id]!; }).filter(function(mob: Mob) {
        return !mob.isDead && mob.hitPoints > 0 && Math.abs(mob.x - x) <= 1 && Math.abs(mob.y - y) <= 1;
    });
}

var present = function(world: World, player: Player) { return world.players[player.id]! === player && !player.isDead; };

function scorch(world: World, player: Player, mob: Mob) {
    if((require('./king.cts') as import('./king.cts').Api).deflects(world, mob, player)) { return; }
    var dmg = Math.max(1, Math.round(Formulas.dmg(player.weaponLevel, mob.armorLevel) / 2)), killed, helpers;
    mob.receiveDamage(dmg, player.id);
    world.handleMobHate(mob.id, player.id, dmg);
    killed = mob.hitPoints <= 0;
    helpers = (mob.hatelist || []).map(function(entry) { return entry.id; });
    world.handleHurtEntity(mob, player, dmg);
    (require('../daily/daily.cts') as import('../daily/daily.cts').Api).onHit(world, player, mob, dmg, killed, helpers);
}

// Ab hoher Stufe: Explosion auf neun Feldern, danach bleiben Feuer bzw. Eiskristalle liegen.
function blast(world: World, player: Player, x: number, y: number, level: number, struck?: Mob) {
    var spell = player.spell!, ticks = Types.Magic.FIELD_MS / 500, n = 0;
    world.pushToAdjacentGroups(player.group, {serialize: function() {
        return [Types.Messages.BLAST, x, y, spell, Types.Magic.FIELD_MS];
    }});
    mobsAround(world, x, y).forEach(function(mob: Mob) { if(mob !== struck) { strike(world, player, mob, level); } });
    (function burnOn() {
        setTimeout(function() {
            if(!present(world, player)) { return; }
            n += 1;
            mobsAround(world, x, y).forEach(function(mob: Mob) {
                if(spell === 'ice') {
                    if(!(mob.icedUntil > Date.now())) { (require('../daily/daily.cts') as import('../daily/daily.cts').Api).freeze(world, mob); }
                } else if(n % 2 === 0) {
                    scorch(world, player, mob);
                }
            });
            if(n < ticks) { burnOn(); }
        }, 500);
    }());
}

// Blitz: durch alle Gegner der Linie; mit hoher Stufe faechert er auf.
function lightning(world: World, player: Player, ux: number, uy: number, range: number, level: number) {
    var x = player.x, y = player.y, struck: Mob[] = [],
        angles = level >= 6 ? [0, -0.22, 0.22, -0.44, 0.44] : level >= Types.Magic.BLAST_LEVEL ? [0, -0.3, 0.3] : [0];
    angles.forEach(function(angle) {
        var rx = ux * Math.cos(angle) - uy * Math.sin(angle), ry = ux * Math.sin(angle) + uy * Math.cos(angle),
            length = flightLength(world, x, y, rx, ry, range);
        world.pushToAdjacentGroups(player.group, new Messages.Fireball(x, y, Math.round(rx * 1000), Math.round(ry * 1000), length, 'bolt'));
        for(var step = 0.5; step <= length; step += 0.5) {
            var cell = along(x, y, rx, ry, step), hit = (cell[0] !== x || cell[1] !== y) && mobAt(world, cell[0], cell[1]);
            if(hit && struck.indexOf(hit) < 0) {
                struck.push(hit);
                strike(world, player, hit, level);
            }
        }
    });
}

function cast(world: World, player: Player, dx: number, dy: number, now?: number) {
    var size = Math.sqrt(dx * dx + dy * dy),
        level: number, length: number, ux: number, uy: number, aim: [number, number], travelled = 0;

    now = now || Date.now();
    if(!(size > 0) || player.isDead || player.hitPoints <= 0 ||
       player.mana < (Types.Magic.COST[player.spell || 'fire'] || 0) || now < (player.nextCastAt || 0)) { return false; }

    if(!player.spell) {
        if(player.send && now >= (player.nextHintAt || 0)) {
            player.nextHintAt = now + 4000;
            player.send([Types.Messages.ANNOUNCEMENT, 'Du brauchst zuerst eine Spruchrolle.']);
        }
        return false;
    }
    ux = dx / size;
    uy = dy / size;
    aim = [Math.round(ux * 1000), Math.round(uy * 1000)];
    level = Types.getMagicLevel(player.weapon, player.armor);
    player.nextCastAt = now + Types.Magic.COOLDOWN_MS;
    player.mana -= Types.Magic.COST[player.spell] || 0;
    (require('./invisibility.cts') as import('./invisibility.cts').Api).reveal(world, player);
    world.pushToPlayer(player, new Messages.Mana(player.mana));

    var x = player.x, y = player.y;
    length = flightLength(world, x, y, ux, uy, Types.getFireballRange(level));
    var spell = player.spell;
    if(spell === 'bolt') {
        lightning(world, player, ux, uy, Types.getFireballRange(level), level);
        return true;
    }
    world.pushToAdjacentGroups(player.group, new Messages.Fireball(x, y, aim[0], aim[1], length, spell));

    (function advance() {
        if(travelled >= length) {
            if(level >= Types.Magic.BLAST_LEVEL && present(world, player)) {
                var end = along(x, y, ux, uy, length);
                blast(world, player, end[0], end[1], level);
            }
            return;
        }
        setTimeout(function() {
            travelled += 0.5;
            var tile = along(x, y, ux, uy, travelled),
                mob = (tile[0] !== x || tile[1] !== y) && mobAt(world, tile[0], tile[1]);
            if(!mob) { return advance(); }
            // Treffer: Flug bei allen beenden.
            world.pushToAdjacentGroups(player.group, new Messages.Fireball(x, y, aim[0], aim[1], travelled, spell));
            if(world.players[player.id]! === player && !player.isDead) {
                strike(world, player, mob, level);
                if(level >= Types.Magic.BLAST_LEVEL) { blast(world, player, tile[0], tile[1], level, mob); }
            }
        }, Types.Magic.MS_PER_TILE / 2);
    }());
    return true;
}

// Brennende Gegner rennen ziellos herum.
function panicStep(world: World, mob: Mob, now: number) {
    var options = Object.keys(DIRECTIONS).map(function(key) {
        return [mob.x + DIRECTIONS[key]![0], mob.y + DIRECTIONS[key]![1]] as [number, number];
    }).filter(function(tile) {
        return world.isValidPosition(tile[0], tile[1]) && !world.isPositionOccupied(tile[0], tile[1], mob.id);
    });
    if(!options.length) { return false; }
    var tile = options[Utils.random(options.length)]!;
    return world.moveBrainEntity(mob, tile[0], tile[1]);
}

const api = {cast: cast, panicStep: panicStep, PANIC_MS: PANIC_MS};
module.exports = api;
export type Api = typeof api;
