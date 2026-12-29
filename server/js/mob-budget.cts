'use strict';
import type {World} from '../types/game.cts';

const DEFAULT_NEARBY_MAX = 10;
const MAX_NEARBY_MAX = 24;
const RADIUS = 14;
const PLAYER_DISTANCE = 6;
function normalizeLimit(value: unknown): number {
    return Number.isInteger(value) && (value as number)>=1 && (value as number)<=MAX_NEARBY_MAX ? value as number : DEFAULT_NEARBY_MAX;
}
function canSpawn(world: World, x: number, y: number, kind?: string) {
    if(!world || !world.isValidPosition(x,y)) return false;
    // In der Kellerarena erscheint nie etwas.
    if(world.map && world.map.arena && y>=world.map.arena.top) return false;
    // Die Hexe wohnt fest in ihrer Stube: Hoehlenabstand, Budget und Besucher halten sie nicht fern.
    if(kind==='witch') {
        return ![...Object.values(world.mobs||{}),...Object.values(world.players||{})].some(c=>c&&!c.isDead&&c.x===x&&c.y===y);
    }
    if(world.map && world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(x,y)) return false;
    const limit=normalizeLimit(world.map && world.map.maxNearbyMobs);
    let nearby=0, occupied=false, nearPlayer=false;
    const mobs=world.mobs||{}, players=world.players||{};
    Object.keys(mobs).forEach(id=>{
        const mob=mobs[id];
        if(!mob||mob.isDead)return;
        const dx=Math.abs(mob.x-x),dy=Math.abs(mob.y-y);
        if(!dx&&!dy) occupied=true;
        if(Math.max(dx,dy)<=RADIUS) nearby++;
    });
    Object.keys(players).forEach(id=>{
        const player=players[id];
        if(player&&!player.isDead&&Math.max(Math.abs(player.x-x),Math.abs(player.y-y))<PLAYER_DISTANCE){
            nearPlayer=true;
        }
    });
    // In Hoehlen doppelter Abstand zu Spielern und Eingaengen.
    return !occupied && !nearPlayer && nearby<limit && !(require('./underground.cts') as import('./underground.cts').Api).blocked(world,x,y);
}
const api={DEFAULT_NEARBY_MAX,MAX_NEARBY_MAX,RADIUS,PLAYER_DISTANCE,normalizeLimit,canSpawn};
module.exports=api;
export type Api = typeof api;
