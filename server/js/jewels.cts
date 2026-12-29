'use strict';
import type {World, Player, Mob, Jewels} from '../types/game.cts';
// Magischer Schmuck: bis zu vier Ringe (je Kraft einer) und ein Amulett (doppelt so stark).
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'jewels.json'),
    owned: {[name: string]: Partial<Jewels>} = {};
try { owned = JSON.parse(fs.readFileSync(file, 'utf8')); } catch(e) {}

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { delete owned[name]; }
    try { fs.writeFileSync(file, JSON.stringify(owned)); } catch(e) {}
}, function() { return Object.keys(owned); });

function of(player: Player): Jewels {
    var saved = owned[String(player.name).toLowerCase()] || {} as Partial<Jewels>;
    return {rings: (saved.rings || []).slice(0, 4), amulet: saved.amulet || null};
}

// Staerke einer Kraft: Ring 1, Amulett 2, beides zusammen 3.
function power(player: Player, effect: string) {
    var jewels = player.jewels;
    if(!jewels) { return 0; }
    return (jewels.rings.indexOf(effect) >= 0 ? 1 : 0) + (jewels.amulet === effect ? 2 : 0);
}

function send(player: Player) {
    player.stepMs = Types.getStepMs(power(player, 'speed'));
    player.send([Types.Messages.JEWELS, player.jewels!.rings, player.jewels!.amulet, player.stepMs]);
}

function load(player: Player) {
    player.jewels = of(player);
    send(player);
}

function pick(player: Player, kind: number) {
    var jewel = Types.getJewel(kind), jewels = player.jewels || (player.jewels = of(player));
    if(!jewel) { return false; }
    if(jewel.amulet) { jewels.amulet = jewel.effect; }
    else if(jewels.rings.indexOf(jewel.effect) < 0) { jewels.rings.push(jewel.effect); }
    owned[String(player.name).toLowerCase()] = jewels;
    try { fs.writeFileSync(file, JSON.stringify(owned)); } catch(e) {}
    send(player);
    return true;
}

// Je Staerke ein Punkt Magie je Sekunde, aber nur alle drei Sekunden ein Strich Leben (1/180 der Leiste).
const HEAL_EVERY = 3;
function tick(world: World, now: number) {
    if(now - (world.jewelTickAt || 0) < 1000) { return; }
    world.jewelTickAt = now;
    world.jewelTicks = (world.jewelTicks || 0) + 1;
    const healing = world.jewelTicks % HEAL_EVERY === 0;
    Object.keys(world.players).forEach(function(id: string) {
        var player = world.players[id]!, heal = power(player, 'health'), mana = power(player, 'mana');
        if(player.isDead) { return; }
        if(healing && heal && player.hitPoints < player.maxHitPoints) {
            player.hitPoints = Math.min(player.maxHitPoints, player.hitPoints + heal * Math.max(1, Math.round(player.maxHitPoints / 180)));
            world.pushToPlayer(player, new Messages.Health(player.hitPoints, true));
        }
        if(mana && player.mana < Types.Magic.MAX) {
            player.mana = Math.min(Types.Magic.MAX, player.mana + mana);
            world.pushToPlayer(player, new Messages.Mana(player.mana));
        }
    });
}

// Rueckstoss-Schmuck: getroffenes Monster weicht zurueck (Riesen bleiben stehen).
function push(world: World, player: Player, mob: Mob) {
    var tiles = power(player, 'knockback'), moved = 0;
    if(!tiles || mob.giant || mob.isDead || mob.hitPoints <= 0 || Date.now() < (player.nextPushAt || 0)) { return 0; }
    var dx = Math.sign(mob.x - player.x), dy = Math.sign(mob.y - player.y);
    while(moved < Math.min(2, tiles) && world.isValidPosition(mob.x + dx, mob.y + dy) &&
          !world.isPositionOccupied(mob.x + dx, mob.y + dy) && world.moveBrainEntity(mob, mob.x + dx, mob.y + dy)) {
        moved += 1;
    }
    if(moved) { player.nextPushAt = Date.now() + 1200; }
    return moved;
}

const api = {load: load, pick: pick, power: power, tick: tick, push: push};
module.exports = api;
export type Api = typeof api;
