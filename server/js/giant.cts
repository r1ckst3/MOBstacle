'use strict';
import type {World, Player, Mob, Point} from '../types/game.cts';
// Riesen: je Monsterart genau einer, doppelt so gross, zaeh, mit Rueckstoss und Rundumschlag.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Formulas = require('./formulas.cts') as import('./formulas.cts').Api,
    Properties = require('./properties.cts') as import('./properties.cts').Api,
    RegenPolicy = require('./regen-policy.cts') as import('./regen-policy.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
var HP_FACTOR = 8,
    RESPAWN_MS = 10 * 60 * 1000,
    SPIN_WINDUP_MS = 800,
    SPIN_PAUSE_MS = 7000,
    SPIN_RADIUS = 2,
    START = {x: 16, y: 230};

function freeTileNear(world: World, x: number, y: number) {
    for(var radius = 1; radius <= 6; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                if(Math.max(Math.abs(dx), Math.abs(dy)) === radius &&
                   world.isValidPosition(x + dx, y + dy) && !world.isPositionOccupied(x + dx, y + dy) &&
                   !(world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(x + dx, y + dy))) {
                    return {x: x + dx, y: y + dy};
                }
            }
        }
    }
    return null;
}

function create(world: World, kind: number, x: number, y: number, id: number, size?: number, hpFactor?: number) {
    var Mob = require('./mob.cts') as import('./mob.cts').Api,
        mob = new Mob(id, kind, x, y);

    mob.giant = true;
    mob.size = size || 2;
    mob.spinRadius = mob.size > 2 ? 3 : SPIN_RADIUS;
    mob.weaponLevel += 1;
    mob.respawnDelay = RESPAWN_MS;
    mob.nextSpinAt = 0;
    mob.spinAt = 0;
    mob.updateHitPoints = function() {
        this.resetHitPoints(Properties.getHitPoints(this.kind) * (hpFactor || HP_FACTOR));
    };
    mob.updateHitPoints();
    mob.onMove(world.onMobMoveCallback.bind(world));
    mob.onRespawn(function() {
        mob.isDead = false;
        mob.spinAt = 0;
        world.addMob(mob);
        world.pushToAdjacentGroups(mob.group, new Messages.Spawn(mob));
        world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.GIANT, mob.size!));
    });
    world.addMob(mob);
    world.giants!.push(mob);
    return mob;
}

// Pro Art den Vertreter nehmen, der am weitesten vom Startdorf entfernt ist.
function spawnAll(world: World) {
    var byKind: {[kind: string]: {mob: Mob; far: number}} = {};
    world.giants = [];
    var start = Stretch.point(world.map.stretch, START);
    Object.keys(world.mobs).forEach(function(id: string) {
        var mob = world.mobs[id]!;
        // Hoehlenmonster zaehlen nicht: dort gibt es den eigenen Endgegner.
        if(mob.kind === Types.Entities.BOSS || (world.map.cave && mob.y >= world.map.cave.top)) { return; }
        var far = Math.abs(mob.x - start.x) + Math.abs(mob.y - start.y);
        if(!byKind[mob.kind] || far > byKind[mob.kind]!.far) { byKind[mob.kind] = {mob: mob, far: far}; }
    });
    Object.keys(byKind).forEach(function(kind: string) {
        var origin = byKind[kind]!.mob,
            tile = freeTileNear(world, origin.x, origin.y);
        if(tile) { create(world, Number(kind), tile.x, tile.y, 760000000 + Number(kind)); }
    });
    return world.giants.length;
}

// Schleudert den Spieler zwei bis drei Felder vom Riesen weg (Waende stoppen).
// flung: der Rundumschlag des Koenigs, weiter und als Flug sichtbar.
function knockback(world: World, mob: Mob, player: Player, flung?: number) {
    // Stacheln drehen den Spiess um: der Angreifer fliegt zurueck, der Spieler bleibt stehen.
    if(player.armor === Types.Entities.SPIKEDARMOR || (player.hasSpikes && player.hasSpikes())) { return recoil(world, mob, player); }
    var dx = player.x - mob.x,
        dy = player.y - mob.y,
        step: [number, number] = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1],
        distance = (flung ? 4 : 2) + Utils.random(2),
        x = player.x, y = player.y, moved = 0;

    while(moved < distance && world.isValidPosition(x + step[0], y + step[1])) {
        x += step[0];
        y += step[1];
        moved += 1;
    }
    // vor dem neuen Ort, damit der Browser noch weiss, von wo er fliegt
    if(flung) {
        player.heldUntil = Date.now() + flung;
        world.pushToAdjacentGroups(player.group, new Messages.Effect(player, Types.Effects.FLUNG, flung));
    }
    if(!moved) { return 0; }
    player.setPosition(x, y);
    player.clearTarget();
    world.pushToPlayer(player, new Messages.Move(player));
    player.broadcast(new Messages.Move(player));
    if(player.move_callback) { player.move_callback(x, y); }
    return moved;
}

function recoil(world: World, mob: Mob, player: Player) {
    var dx = mob.x - player.x,
        dy = mob.y - player.y,
        step: [number, number] = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1],
        distance = 2 + Utils.random(2),
        moved = 0;

    while(moved < distance && !mob.isDead && world.isValidPosition(mob.x + step[0], mob.y + step[1]) &&
          !world.isPositionOccupied(mob.x + step[0], mob.y + step[1]) &&
          world.moveBrainEntity(mob, mob.x + step[0], mob.y + step[1])) {
        moved += 1;
    }
    return moved;
}

function near(mob: Mob, player: Player) {
    return !player.isDead && player.hitPoints > 0 && !(player.invisibleUntil! > Date.now()) &&
        Math.max(Math.abs(mob.x - player.x), Math.abs(mob.y - player.y)) <= (mob.spinRadius || SPIN_RADIUS);
}

function spinStrike(world: World, mob: Mob, now: number) {
    Object.keys(world.players).forEach(function(id: string) {
        var player = world.players[id]!;
        if(!player || !near(mob, player) || now < (player.spawnProtectedUntil || 0) || now < (player.invulnerableUntil || 0)) { return; }
        RegenPolicy.noteDamage(player, now);
        var damage = Formulas.boss(Formulas.dmg(mob.weaponLevel + 1, player.armorLevel), player),
            lost = Math.min(player.hitPoints, damage);
        player.hitPoints = Math.max(0, player.hitPoints - damage);
        if(player.hitPoints <= 0 && !(player.usePotion && player.usePotion())) {
            player.isDead = true;
            if(player.firepotionTimeout) { clearTimeout(player.firepotionTimeout); }
        }
        world.handleHurtEntity(player, mob, lost);
        if(!player.isDead) { knockback(world, mob, player); }
    });
}

function tick(world: World, now: number) {
    (world.giants || []).forEach(function(mob: Mob) {
        if(mob.isDead || world.mobs[mob.id]! !== mob || mob.panicUntil > now || mob.icedUntil > now) {
            mob.spinAt = 0;
            return;
        }
        if(mob.spinAt) {
            if(now >= mob.spinAt) {
                mob.spinAt = 0;
                spinStrike(world, mob, now);
            }
        } else if(mob.hasTarget() && now >= mob.nextSpinAt &&
                  Object.keys(world.players).some(function(id: string) { return near(mob, world.players[id]!); })) {
            mob.spinAt = now + SPIN_WINDUP_MS;
            mob.nextSpinAt = now + SPIN_PAUSE_MS;
            mob.frozenUntil = mob.spinAt + 400;
            world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.SPIN, SPIN_WINDUP_MS + 400));
        }
    });
}

// Endgegner und Schatztruhe der Zufallshoehle.
function spawnCave(world: World) {
    var cave = world.map.cave;
    if(!cave) { return; }
    create(world, Types.getKindFromString(cave.boss.kind), cave.boss.x, cave.boss.y, 770000000, 3, 30);
    var chest = world.createChest(cave.chest.x, cave.chest.y, [Types.Entities.BURGER]);
    chest.treasure = true;
    chest.scheduleRespawn = function() {
        var self = this;
        setTimeout(function() { if(self.respawn_callback) { self.respawn_callback(); } }, RESPAWN_MS);
    };
    world.addStaticItem(chest);
}

// Schatz: eine Waffe oder Ruestung, dazu ein blauer Trank und etwas Heilung.
function openTreasure(world: World, chest: Point) {
    var gear = [Types.Entities.AXE, Types.Entities.MORNINGSTAR, Types.Entities.BLUESWORD, Types.Entities.REDSWORD,
            Types.Entities.GOLDENSWORD, Types.Entities.MAILARMOR, Types.Entities.PLATEARMOR, Types.Entities.REDARMOR],
        loot = [gear[Utils.random(gear.length)], Types.Entities.MANAPOTION,
            Types.Entities.RING_HEALTH + Utils.random(8)];
    ([[0, 1], [-1, 1], [1, 1]] as [number, number][]).forEach(function(offset, i) {
        var item = world.addItemFromChest(loot[i]!, chest.x + offset[0], chest.y + offset[1]);
        world.handleItemDespawn(item);
    });
}

// Hoehle vor dem Koenig: je neuem Spieler zwei Heiltraenke, kein Nachwachsen.
var POTION_ROOM = {left: 146, right: 164, top: 84, bottom: 98,
    spots: [[152, 90], [156, 90], [152, 92], [156, 92], [152, 88], [156, 88]] as [number, number][]};

function supply(world: World, player: Player, now?: number) {
    var room = POTION_ROOM;
    if(player.x < room.left || player.x > room.right || player.y < room.top || player.y > room.bottom) { return 0; }
    now = now || Date.now();
    world.caveVisitors = world.caveVisitors || {};
    // Erneutes Betreten zaehlt erst nach zehn Minuten wieder.
    if(now - (world.caveVisitors[player.name] || -RESPAWN_MS) < RESPAWN_MS) { return 0; }
    world.caveVisitors[player.name] = now;
    var placed = 0;
    room.spots.forEach(function(spot) {
        var x = spot[0], y = spot[1];
        if(placed >= 2 || !world.isValidPosition(x, y) || Object.keys(world.items).some(function(id: string) {
            return world.items[id]!.x === x && world.items[id]!.y === y;
        })) { return; }
        var item = world.addItemFromChest(Types.Entities.FLASK, x, y);
        world.pushToAdjacentGroups(item.group, new Messages.Spawn(item));
        placed += 1;
    });
    return placed;
}

const api = {supply: supply, spawnCave: spawnCave, openTreasure: openTreasure, spawnAll: spawnAll, create: create, tick: tick, knockback: knockback};
module.exports = api;
export type Api = typeof api;
