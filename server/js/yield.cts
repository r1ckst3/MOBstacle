'use strict';
// Begleiter geben bei Beruehrung den Weg frei (1-2 Felder), damit sie niemanden einsperren.
const HOLD_MS = 2500, STEP_MS = 180;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

const companion = (world: any, npc: any) => Boolean(npc.leader) || Boolean(npc.companion) || npc.village === 'cowboy' || (npc === world.champion && npc.owner !== null);

function aside(world: any, npc: any, from: {x: number; y: number}): boolean {
    const gap = (x: number, y: number) => Math.abs(x - from.x) + Math.abs(y - from.y);
    const free = (x: number, y: number) => world.isValidPosition(x, y) && !world.isPositionOccupied(x, y, npc.id) &&
        !((world.map && world.map.doors) || []).some((d: any) => d.x === x && d.y === y);
    const to = STEPS.map(d => ({x: npc.x + d[0], y: npc.y + d[1]}))
        .filter(p => free(p.x, p.y) && (p.x === npc.x || p.y === npc.y || (world.isValidPosition(p.x, npc.y) && world.isValidPosition(npc.x, p.y))))
        .sort((a, b) => gap(b.x, b.y) - gap(a.x, a.y))[0];
    if(!to) { return false; }
    npc.yieldUntil = 0;
    if(world.moveBrainEntity(npc, to.x, to.y) === false) { return false; }
    npc.yieldUntil = Date.now() + HOLD_MS;
    return true;
}

// true = war eine Beruehrung eines Begleiters und ist erledigt
function touch(world: any, npc: any, player: {x: number; y: number}): boolean {
    if(!companion(world, npc) || Date.now() < (npc.yieldUntil || 0) - HOLD_MS + 600) { return companion(world, npc); }
    const from = {x: player.x, y: player.y};
    if(aside(world, npc, from)) {
        setTimeout(function() { if(!npc.isDead) { aside(world, npc, from); } }, STEP_MS).unref();
    }
    return true;
}

const api = {touch: touch};
module.exports = api;
export type Api = typeof api;
