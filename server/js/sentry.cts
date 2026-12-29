'use strict';
import type {World, Mob, Npc, Point} from '../types/game.cts';
// Waechter am Nord- und Suedrand: fangen Monster ab, die von aussen auf das Dorf zukommen, und kehren danach zurueck.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var NORTH_MAX_Y = 200,
    SIDE = 7,
    OUTWARD = 9,
    INWARD = 2,
    STEP_MS = 220,
    STRIKE_MS = 900,
    MIN_DAMAGE = 25;

// facing: -1 Posten blickt nach Norden, 1 nach Sueden
function threat(world: World, home: Point, facing: number): Mob | null {
    var best: Mob | null = null, nearest = Infinity;
    Object.keys(world.mobs).forEach(function(id: string) {
        var mob = world.mobs[id]!, dx = mob.x - home.x, dy = mob.y - home.y;
        if(mob.poultry || mob.isDead || mob.hitPoints <= 0 || Math.abs(dx) > SIDE || dy * facing > OUTWARD || dy * facing < -INWARD) { return; }
        var distance = Math.abs(dx) + Math.abs(dy);
        if(distance < nearest) {
            nearest = distance;
            best = mob;
        }
    });
    return best;
}

function strike(world: World, guard: Npc, mob: Mob) {
    var damage = Math.max(MIN_DAMAGE, Math.ceil(mob.maxHitPoints * 0.34));
    if(mob.giant) { damage = MIN_DAMAGE; }
    mob.receiveDamage(damage);
    mob.frozenUntil = Math.max(mob.frozenUntil || 0, Date.now() + STRIKE_MS);
    world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.SLASH, 220));
    world.pushToAdjacentGroups(mob.group, new Messages.Damage(mob, damage));
    if(mob.hitPoints <= 0) {
        // Kein Spieler beteiligt: keine Beute, keine Wertung.
        world.pushToAdjacentGroups(mob.group, mob.despawn());
        world.removeEntity(mob);
    }
}

function tick(world: World, now: number) {
    Object.keys(world.npcs || {}).forEach(function(id: string) {
        var guard = world.npcs[id]!, brain = world.brains[id]!;
        if(guard.kind !== Types.Entities.GUARD || !brain) { return; }
        var row = Stretch.original(world.map && world.map.stretch, brain.home.x, brain.home.y),
            mob = threat(world, brain.home, row > NORTH_MAX_Y ? 1 : -1),
            away = Math.abs(guard.x - brain.home.x) + Math.abs(guard.y - brain.home.y);

        if(mob) { guard.onDuty = true; }
        if(!guard.onDuty) { return; }
        if(mob && Math.abs(guard.x - mob.x) + Math.abs(guard.y - mob.y) <= 1) {
            if(now >= (guard.nextStrikeAt || 0)) {
                guard.nextStrikeAt = now + STRIKE_MS;
                strike(world, guard, mob);
            }
            return;
        }
        if(!mob && away === 0) {
            guard.onDuty = false;
            return;
        }
        if(now >= (guard.nextStepAt || 0)) {
            guard.nextStepAt = now + STEP_MS;
            if(mob) { brain.stepToward(mob.x, mob.y); }
            else if(!brain.stepToward(brain.home.x, brain.home.y) && away <= 2) { guard.onDuty = false; }
        }
    });
}

const api = {tick: tick};
module.exports = api;
export type Api = typeof api;
