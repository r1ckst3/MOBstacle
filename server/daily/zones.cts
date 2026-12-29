'use strict';
import type {World, Mob as MobEntity} from '../types/game.cts';
const crypto = require('crypto') as typeof import('crypto');
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');
const Properties = require('../js/properties.cts') as import('../js/properties.cts').Api;
const Mob = require('../js/mob.cts') as new (id: number, kind: number, x: number, y: number) => MobEntity;
type Zone = {mob: string; amount: number};

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
const NORTH = {x: 90, y: 148};
const MAX_RANK_SHIFT = 2;
const MAX_EXTRA_MOBS = 30;
const strength = (name: string) => Properties[name]!.hp + Properties[name]!.weapon * 30;
const ORDER = ['bat', 'snake', 'ogre', 'spectre', 'eye', 'wizard', 'deathknight'].sort((a, b) => strength(a) - strength(b));
const rank = (name: string) => ORDER.indexOf(name);

function pickZones(planned: (Zone | null | undefined)[] | null | undefined, day: string | number): Zone[] {
    const usable = (planned || []).filter((zone): zone is Zone => Boolean(zone) && rank(zone!.mob) >= 0);
    const zones = usable.length >= 3 ? usable : Array.from({length: 10}, (_, i) => {
        const bytes = crypto.createHash('sha256').update('zone' + day + ':' + i).digest();
        return {mob: ORDER[bytes[0]! % ORDER.length]!, amount: 1 + bytes[1]! / 512};
    });
    return zones.slice().sort((a, b) => rank(a.mob) - rank(b.mob));
}

function northernGroups(world: World) {
    const groups: {[id: string]: MobEntity[]} = {};
    (world.staticMobs || []).forEach(mob => {
        const authored = mob.authoredKind || Types.getKindAsString(mob.kind);
        if(rank(authored) < 0 || mob.editorData || mob.area ||
            mob.spawningX >= NORTH.x || mob.spawningY >= Stretch.y(world.map.stretch, mob.spawningX, NORTH.y) ||
            world.map.isColliding(mob.spawningX, mob.spawningY)) { return; }
        mob.authoredKind = authored;
        const id = world.map.getGroupIdFromPosition(mob.spawningX, mob.spawningY);
        (groups[id] || (groups[id] = [])).push(mob);
    });
    return Object.keys(groups).sort().map(id => {
        const mobs = groups[id]!;
        return {mobs, rank: mobs.reduce((sum, mob) => sum + rank(mob.authoredKind!), 0) / mobs.length};
    }).sort((a, b) => a.rank - b.rank);
}

function freeTileNear(world: World, origin: MobEntity, taken: Set<string>) {
    const queue: [number, number, number][] = [[origin.spawningX, origin.spawningY, 0]], seen = new Set([queue[0]![0] + ',' + queue[0]![1]]);
    for(let i = 0; i < queue.length; i += 1) {
        const [x, y, distance] = queue[i]!, key = x + ',' + y;
        if(distance >= 2 && !taken.has(key) && !world.isPositionOccupied(x, y)) { return {x, y, key}; }
        if(distance >= 5) { continue; }
        ([[0, -1], [1, 0], [0, 1], [-1, 0]] as [number, number][]).forEach(([dx, dy]) => {
            const nx = x + dx, ny = y + dy, next = nx + ',' + ny;
            if(!seen.has(next) && world.isValidPosition(nx, ny) && !world.map.isProtectedSpawnTile!(nx, ny)) {
                seen.add(next);
                queue.push([nx, ny, distance + 1]);
            }
        });
    }
    return null;
}

function removeExtras(world: World) {
    (world.zoneExtras || []).forEach(mob => {
        mob.onRespawn(() => {});
        if(world.mobs[mob.id]! === mob) { world.despawn(mob); }
        clearTimeout(mob.respawnTimeout as NodeJS.Timeout);
    });
    world.zoneExtras = [];
}

function apply(world: World, planned: Zone[] | null | undefined, day: string | number) {
    const groups = northernGroups(world), zones = pickZones(planned, day);
    let extraId = 750000000 + (world.zoneExtraCount || 0);
    removeExtras(world);
    groups.forEach((group, index) => {
        const zone = zones[Math.floor(index * zones.length / groups.length)]!,
            base = Math.round(group.rank),
            chosen = ORDER[Math.max(0, base - MAX_RANK_SHIFT, Math.min(ORDER.length - 1, base + MAX_RANK_SHIFT, rank(zone.mob)))]!,
            kind = Types.getKindFromString(chosen),
            extras = Math.round(group.mobs.length * Math.min(0.5, Math.max(0, zone.amount - 1))),
            taken = new Set(group.mobs.map(mob => mob.spawningX + ',' + mob.spawningY));

        group.mobs.forEach(mob => world.changeMobKind(mob, kind));
        for(let i = 0; i < extras && world.zoneExtras!.length < MAX_EXTRA_MOBS; i += 1) {
            const tile = freeTileNear(world, group.mobs[i % group.mobs.length]!, taken);
            if(!tile) { continue; }
            taken.add(tile.key);
            const mob = new Mob(extraId++, kind, tile.x, tile.y);
            world.registerStaticMob(mob);
            world.zoneExtras!.push(mob);
        }
    });
    world.zoneExtraCount = extraId - 750000000;
    return {groups: groups.length, extras: world.zoneExtras!.length};
}

const api = {apply, pickZones, ORDER};
module.exports = api;
export type Api = typeof api;
