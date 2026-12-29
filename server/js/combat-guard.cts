'use strict';

const MAX_HIT_DISTANCE = 1;
const MIN_HIT_INTERVAL_MS = 800;

type Entity = { id: number; type: string; x: number; y: number; hitPoints: number; isDead?: boolean };
type Mob = Entity & { target?: number | null };
type Player = Entity & {
    attackers?: Record<number, Mob>;
    group?: string | null;
    spawnProtectedUntil?: number;
    invisibleUntil?: number;
    lastMobHurtTimes?: Record<number, number>;
};
type World = {
    mobs?: Record<number, Mob>;
    entities?: Record<number, unknown>;
    groups?: Record<string, { entities?: Record<number, unknown> }>;
    map?: {
        isColliding?(x: number, y: number): unknown;
        isProtectedSpawnTile?(x: number, y: number): unknown;
    };
};

function canMobDamagePlayer(world: World | null | undefined, mob: Mob | null | undefined,
    player: Player | null | undefined, now?: number): boolean {
    if(!world || !world.mobs || !world.entities || !mob || !player ||
       mob.type !== 'mob' || mob.isDead || !Number.isFinite(mob.hitPoints) ||
       mob.hitPoints <= 0 || player.type !== 'player' || player.isDead ||
       !Number.isFinite(player.hitPoints) || player.hitPoints <= 0) {
        return false;
    }
    if(world.mobs[mob.id] !== mob || world.entities[mob.id] !== mob) {
        return false;
    }
    if(mob.target !== player.id || !player.attackers || player.attackers[mob.id] !== mob) {
        return false;
    }
    if(world.groups && player.group && world.groups[player.group] &&
       world.groups[player.group]!.entities &&
       world.groups[player.group]!.entities![mob.id] !== mob) {
        return false;
    }
    if(world.map && typeof world.map.isColliding === 'function' &&
       (world.map.isColliding(mob.x, mob.y) ||
        world.map.isColliding(player.x, player.y))) {
        return false;
    }
    if(![mob.x,mob.y,player.x,player.y].every(Number.isFinite) ||
       Math.abs(mob.x - player.x) + Math.abs(mob.y - player.y) !== MAX_HIT_DISTANCE) {
        return false;
    }
    if(world.map && world.map.isProtectedSpawnTile &&
       world.map.isProtectedSpawnTile(player.x, player.y)) {
        return false;
    }
    const timestamp = Number.isFinite(now) ? now! : Date.now();
    if(timestamp < (player.spawnProtectedUntil || 0) || timestamp < (player.invisibleUntil || 0)) {
        return false;
    }
    const times = player.lastMobHurtTimes;
    if(times && Number.isFinite(times[mob.id]) && timestamp - times[mob.id]! < MIN_HIT_INTERVAL_MS) {
        return false;
    }
    return true;
}

const api = {canMobDamagePlayer, MAX_HIT_DISTANCE, MIN_HIT_INTERVAL_MS};
module.exports = api;
export type Api = typeof api;
