'use strict';
import type {World, Player, Mob, Point, Fire, AttackName} from '../types/game.cts';
// Der Skelettkoenig: groesser, mit Komet, Rundumschlag und Trampellauf. Nie zweimal derselbe nacheinander.
// Wer direkt vor ihm stehen bleibt, wird gegriffen, hochgehoben und gefressen.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Formulas = require('./formulas.cts') as import('./formulas.cts').Api,
    RegenPolicy = require('./regen-policy.cts') as import('./regen-policy.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var SIZE = 2.6,
    PAUSE_MS = 5000,
    ATTACKS: AttackName[] = ['comet', 'spin', 'trample'],
    GRAB_MS = 1100,      // Buecken: so lange kann man weglaufen
    HOLD_MS = 2000,      // hochheben bis zum Fressen
    GRAB_PAUSE_MS = 9000,
    TRAMPLE_MS = 900,
    STEP_MS = 100,       // im Bewegungstakt (60 ms) also 120 ms je Feld
    FLAT_MS = 1100,
    FLUNG_MS = 900,
    SPIN_REACH = 4,
    BLOCK_MS = 3500,      // Schild oben: von vorn prallt alles ab, seitlich und von hinten nicht
    BLOCK_PAUSE_MS = 9000,
    COMET_MS = 1800,
    FIRE_MS = 4000,
    BURN_MS = 3000,
    SIGHT = 12,
    FAR = 5;

var reach = function(a: Point, x: number, y: number) { return Math.max(Math.abs(a.x - x), Math.abs(a.y - y)); };

function setup(mob: Mob) {
    mob.giant = true;
    mob.size = SIZE;
}

// untouchable: auch wer gerade unverwundbar ist (Fuchskostuem); Ankunftsschutz und Unsichtbarkeit gelten weiter.
function victims(world: World, x: number, y: number, radius: number, now: number, untouchable?: boolean) {
    return Object.keys(world.players).map(function(id: string) { return world.players[id]!; }).filter(function(player: Player) {
        return player && !player.isDead && reach(player, x, y) <= radius && now >= (player.spawnProtectedUntil || 0) && (untouchable || now >= (player.invulnerableUntil || 0)) && now >= (player.invisibleUntil || 0);
    });
}

function hurt(world: World, player: Player, damage: number, now: number) {
    RegenPolicy.noteDamage(player, now);
    var lost = Math.min(player.hitPoints, damage);
    player.hitPoints = Math.max(0, player.hitPoints - damage);
    if(player.hitPoints <= 0 && !(player.usePotion && player.usePotion())) {
        player.isDead = true;
        if(player.firepotionTimeout) { clearTimeout(player.firepotionTimeout); }
    }
    world.handleHurtEntity(player, null, lost);
}

function next(last: AttackName | undefined): AttackName {
    var choices = ATTACKS.filter(function(name) { return name !== last; });
    return choices[Utils.random(choices.length)]!;
}

// Aus der Naehe: Komet (vor allem gegen mehrere oder wer stehen bleibt) oder Rundumschlag; nie zweimal derselbe.
// Getrampelt wird nur auf Abstand (start).
function choose(last: AttackName | undefined, favored: boolean): AttackName {
    if(last === 'comet') { return 'spin'; }
    return last === 'spin' || favored || !Utils.random(6) ? 'comet' : 'spin';
}

// Merkt sich je Spieler, seit wann er nahezu am selben Fleck steht.
function still(player: Player, now: number) {
    var spot = player.bossSpot;
    if(!spot || reach(player, spot.x, spot.y) > 1 || now - spot.seen > 1000) {
        spot = player.bossSpot = {x: player.x, y: player.y, since: now} as NonNullable<Player['bossSpot']>;
    }
    spot.seen = now;
    return now - spot.since >= 1500;
}

// Weit weg: durchrennen (nie zweimal nacheinander).
function farthest(king: Mob, players: Player[]) {
    return players.filter(function(player: Player) { return reach(player, king.x, king.y) >= FAR; })
        .sort(function(a: Player, b: Player) { return reach(b, king.x, king.y) - reach(a, king.x, king.y); })[0];
}

function start(world: World, king: Mob, target: Player, now: number) {
    var near = victims(world, king.x, king.y, SIGHT, now);
    if(near.indexOf(target) < 0) { near.push(target); }
    var standing = near.filter(function(player: Player) { return still(player, now); }).length > 0,
        distant = farthest(king, near), name: AttackName;
    // Sind alle weit weg, immer; steht noch jemand nah, nur manchmal.
    if(distant && king.lastAttack !== 'trample' && (near.every(function(p) { return reach(p, king.x, king.y) >= FAR; }) || Utils.random(2))) {
        name = king.lastAttack = 'trample';
        target = distant;
    } else {
        name = king.lastAttack = choose(king.lastAttack, near.length > 1 || standing);
    }
    if(name === 'comet') {
        var spots = near.slice(0, 5).map(function(player: Player) { return {x: player.x, y: player.y}; });
        king.pending = {name: name, at: now + COMET_MS, spots: spots};
        world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.RAISE, COMET_MS));
        spots.forEach(function(spot) {
            world.pushToAdjacentGroups(king.group, new Messages.Mark(spot.x, spot.y, COMET_MS, FIRE_MS));
        });
    } else if(name === 'spin') {
        king.pending = {name: name, at: now + 900};
        world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.SPIN, 1300));
    } else {
        var dx = target.x - king.x, dy = target.y - king.y;
        const steps = Math.max(8, reach(target, king.x, king.y) + 4);
        king.pending = {name: name, at: now + TRAMPLE_MS, steps: steps, hit: {}, target: target.id,
            step: Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1]};
        world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.TRAMPLE, TRAMPLE_MS + steps * 120));
    }
    king.frozenUntil = Math.max(king.frozenUntil || 0, king.pending.at + 500);
}

// Jemand direkt vor ihm: er beugt sich langsam hinunter.
function grab(world: World, king: Mob, now: number) {
    if(now < (king.nextGrabAt || 0)) { return false; }
    var prey = victims(world, king.x, king.y, 1, now).sort(function(a: Player, b: Player) {
        return Number(b.id === king.target) - Number(a.id === king.target);
    })[0];
    if(!prey) { return false; }
    king.nextGrabAt = now + GRAB_PAUSE_MS;
    king.pending = {name: 'grab', at: now + GRAB_MS, target: prey.id};
    king.frozenUntil = Math.max(king.frozenUntil || 0, now + GRAB_MS + 500);
    world.pushToAdjacentGroups(prey.group, new Messages.Effect(prey, Types.Effects.PREY, GRAB_MS));
    world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.GRAB, GRAB_MS));
    return true;
}

// Angeschlagen und bedraengt hebt er ab und zu den Schild gegen den, auf den er gerade geht.
function block(world: World, king: Mob, now: number) {
    if(!(king.hitPoints < king.maxHitPoints)) { return false; }
    var target = king.hasTarget() && world.players[king.target!]!;
    if(!target || target.isDead || reach(target, king.x, king.y) > 3) { return false; }
    // erst nach den ersten Schlaegen, nicht sofort
    if(king.nextBlockAt === undefined) { king.nextBlockAt = now + 3000; }
    if(now < king.nextBlockAt) { return false; }
    const dx = target.x - king.x, dy = target.y - king.y,
        dir: [number, number] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy) || 1],
        code = dir[1] > 0 ? 0 : dir[0] < 0 ? 1 : dir[0] > 0 ? 2 : 3;
    king.nextBlockAt = now + BLOCK_MS + BLOCK_PAUSE_MS;
    king.pending = {name: 'block', at: now + BLOCK_MS, dir: dir};
    king.frozenUntil = Math.max(king.frozenUntil || 0, now + BLOCK_MS + 200);
    world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.BLOCK, BLOCK_MS * 10 + code));
    return true;
}

// Prallt ein Angriff von dieser Stelle am Schild ab? Dann klirrt es.
function deflects(world: World, mob: Mob, from: Point) {
    const guard = mob.pending;
    if(!guard || guard.name !== 'block' || (from.x - mob.x) * guard.dir[0] + (from.y - mob.y) * guard.dir[1] <= 0) { return false; }
    world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.DEFLECT, 300));
    return true;
}

// Eis, Schreck oder Tod des Koenigs: Angriff abbrechen und die Beute loslassen.
function cancel(world: World, king: Mob) {
    var attack = king.pending;
    king.pending = null;
    if(attack && attack.name === 'block') { world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.BLOCK, 0)); }
    if(!attack || (attack.name !== 'grab' && attack.name !== 'eat')) { return; }
    var prey = world.players[attack.target];
    world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.GRAB, 0));
    if(!prey) { return; }
    prey.heldUntil = 0;
    world.pushToAdjacentGroups(prey.group, new Messages.Effect(prey, attack.name === 'eat' ? Types.Effects.HELD : Types.Effects.PREY, 0));
}

function resolve(world: World, king: Mob, now: number) {
    const attack = king.pending!;
    if(attack.name === 'grab') {
        var caught = victims(world, king.x, king.y, 1, now).filter(function(p) { return p.id === attack.target; })[0];
        if(caught) {
            caught.heldUntil = now + HOLD_MS + 500;
            caught.clearTarget();
            king.pending = {name: 'eat', at: now + HOLD_MS, target: caught.id};
            king.frozenUntil = now + HOLD_MS + 900;
            world.pushToAdjacentGroups(caught.group, new Messages.Effect(caught, Types.Effects.HELD, HOLD_MS));
            world.pushToAdjacentGroups(king.group, new Messages.Effect(king, Types.Effects.LIFT, HOLD_MS));
            return;
        }
    } else if(attack.name === 'eat') {
        var meal = world.players[attack.target];
        // Gefressen: kein Trank und keine Ruestung hilft.
        if(meal && !meal.isDead && meal.heldUntil! > now) {
            RegenPolicy.noteDamage(meal, now);
            var all = meal.hitPoints;
            meal.hitPoints = 0;
            meal.isDead = true;
            if(meal.firepotionTimeout) { clearTimeout(meal.firepotionTimeout); }
            world.handleHurtEntity(meal, null, all);
        }
    } else if(attack.name === 'comet') {
        attack.spots.forEach(function(spot) {
            victims(world, spot.x, spot.y, 1, now).forEach(function(player: Player) {
                hurt(world, player, Formulas.boss(Formulas.dmg(king.weaponLevel + 7, player.armorLevel), player), now);
            });
            world.fires.push({x: spot.x, y: spot.y, until: now + FIRE_MS, next: now + 1000, level: king.weaponLevel});
        });
    } else if(attack.name === 'spin') {
        // Der Wirbel reisst auch Unverwundbare mit, nur ohne Schaden.
        victims(world, king.x, king.y, SPIN_REACH, now, true).forEach(function(player: Player) {
            if(now >= (player.invulnerableUntil || 0)) {
                hurt(world, player, Formulas.boss(Formulas.dmg(king.weaponLevel + 1, player.armorLevel), player), now);
            }
            if(!player.isDead) { (require('./giant.cts') as import('./giant.cts').Api).knockback(world, king, player, FLUNG_MS); }
        });
    } else if(attack.name === 'trample') {
        // Dem Ziel nachlaufen: erst die laengere Achse, bei einem Hindernis die andere.
        var prey = world.players[attack.target]!;
        // Bis zum Ziel nachsteuern, danach geradeaus weiter durch alles hindurch.
        if(prey && !prey.isDead && !attack.hit[prey.id] && reach(prey, king.x, king.y) > 1) {
            var dx = prey.x - king.x, dy = prey.y - king.y,
                ways: [number, number][] = [[Math.sign(dx), 0], [0, Math.sign(dy)]];
            if(Math.abs(dy) > Math.abs(dx)) { ways.reverse(); }
            // schraeg hinterher, wenn die Ecke frei ist
            if(dx && dy && world.isValidPosition(king.x + Math.sign(dx), king.y) && world.isValidPosition(king.x, king.y + Math.sign(dy))) {
                ways.unshift([Math.sign(dx), Math.sign(dy)]);
            }
            attack.step = ways.filter(function(w) { return (w[0] || w[1]) && world.isValidPosition(king.x + w[0], king.y + w[1]); })[0] || attack.step;
        }
        var x = king.x + attack.step[0], y = king.y + attack.step[1],
            clear = attack.steps > 0 && world.isValidPosition(x, y);
        // Wer im Weg oder daneben steht, wird einmal zertrampelt und liegt kurz platt. Die eigenen Monster
        // halten ihn nicht auf: moveBrainEntity prueft nur die Karte.
        victims(world, clear ? x : king.x, clear ? y : king.y, 1, now).forEach(function(player: Player) {
            if(attack.hit[player.id]) { return; }
            attack.hit[player.id] = true;
            hurt(world, player, Formulas.boss(Formulas.dmg(king.weaponLevel + 5, player.armorLevel), player), now);
            if(!player.isDead) {
                player.heldUntil = now + FLAT_MS;
                player.clearTarget();
                world.pushToAdjacentGroups(player.group, new Messages.Effect(player, Types.Effects.FLAT, FLAT_MS));
            }
        });
        if(clear && world.moveBrainEntity(king, x, y)) {
            attack.steps -= 1;
            attack.at = now + STEP_MS;
            king.frozenUntil = attack.at + 400;
            return;
        }
    }
    king.pending = null;
}

function share(mob: Mob) {
    return Math.max(0, Math.min(100, Math.ceil(100 * mob.hitPoints / mob.maxHitPoints)));
}

function bars(world: World) {
    Object.keys(world.mobs).forEach(function(id: string) {
        var mob = world.mobs[id]!;
        if(!mob.giant || mob.isDead || !(mob.maxHitPoints > 0) || mob.shownShare === share(mob)) { return; }
        mob.shownShare = share(mob);
        world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.HEALTH, mob.shownShare));
    });
}

// Wer durch Bodenfeuer laeuft, brennt ein paar Sekunden weiter.
function setAblaze(world: World, player: Player, level: number, now: number) {
    if(!(player.burnUntil! > now)) {
        player.burnNext = now + 700;
        player.burnLevel = level;
    }
    if(!(player.burnUntil! > now + BURN_MS - 500)) {
        player.burnUntil = now + BURN_MS;
        world.pushToAdjacentGroups(player.group, new Messages.Effect(player, Types.Effects.FIRE, BURN_MS));
    }
}

function ignite(world: World, fire: Fire, now: number) {
    victims(world, fire.x, fire.y, 1, now).forEach(function(player: Player) { setAblaze(world, player, fire.level, now); });
    Object.keys(world.mobs).forEach(function(id: string) {
        var mob = world.mobs[id]!;
        if(world.burnMob && mob.kind !== Types.Entities.BOSS && !mob.isDead && reach(mob, fire.x, fire.y) <= 1 && !(mob.burnUntil! > now)) {
            mob.burnUntil = now + BURN_MS;
            world.burnMob(mob, BURN_MS);
        }
    });
}

function burn(world: World, now: number) {
    Object.keys(world.players).forEach(function(id: string) {
        var player = world.players[id]!;
        if(!player || player.isDead || !(player.burnUntil! > now) || now < player.burnNext || now < (player.invulnerableUntil || 0)) { return; }
        player.burnNext = now + 700;
        hurt(world, player, Math.max(2, Math.round(player.burnLevel * 1.5)), now);
        if(player.isDead) { player.burnUntil = 0; }
    });
}

function tick(world: World, now: number) {
    bars(world);
    burn(world, now);
    world.fires = (world.fires || []).filter(function(fire) {
        if(now < fire.until) { ignite(world, fire, now); }
        return now < fire.until;
    });
    Object.keys(world.mobs).forEach(function(id: string) {
        var king = world.mobs[id]!;
        if(king.kind !== Types.Entities.BOSS) { return; }
        if(!king.size) { setup(king); }
        if(king.isDead || king.icedUntil > now || king.panicUntil > now) {
            cancel(world, king);
            return;
        }
        if(king.pending) {
            if(now >= king.pending.at) { resolve(world, king, now); }
            return;
        }
        victims(world, king.x, king.y, SIGHT, now).forEach(function(player: Player) { still(player, now); });
        if(grab(world, king, now) || block(world, king, now)) { return; }
        var target = king.hasTarget() && world.players[king.target!]!;
        if(target && !target.isDead && now >= (king.nextAttackAt || 0) && reach(target, king.x, king.y) <= SIGHT) {
            king.nextAttackAt = now + PAUSE_MS;
            start(world, king, target, now);
        }
    });
}

// Trampelschritte brauchen den schnellen Bewegungstakt; tick laeuft nur etwa viermal je Sekunde.
function run(world: World, now: number) {
    Object.keys(world.mobs).forEach(function(id: string) {
        var king = world.mobs[id]!, attack = king.pending;
        if(king.kind === Types.Entities.BOSS && attack && attack.name === 'trample' && now >= attack.at &&
           !king.isDead && !(king.icedUntil > now) && !(king.panicUntil > now)) { resolve(world, king, now); }
    });
}

const api = {choose: choose, share: share, tick: tick, run: run, next: next, ATTACKS: ATTACKS, victims: victims, hurt: hurt, setAblaze: setAblaze, deflects: deflects};
module.exports = api;
export type Api = typeof api;
