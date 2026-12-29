'use strict';
const STEP_MS = 120;
const MAX_CREDIT_MS = STEP_MS * 12;

type World = {
    isValidPosition(x: number, y: number): unknown;
    isPlayerTileBlocked?(x: number, y: number, playerId: number): unknown;
};
type Player = {
    id: number; x: number; y: number;
    stepMs?: number; lastStepAt?: number; stepCreditMs?: number;
};

function acceptStep(world: World, player: Player, x: number, y: number, now: number = Date.now()): boolean {
    if(!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !world.isValidPosition(x,y)) return false;
    const distance = Math.abs(x-player.x)+Math.abs(y-player.y);
    if(distance === 0) return true;
    if(distance !== 1) return false;
    if(typeof world.isPlayerTileBlocked === 'function' &&
       world.isPlayerTileBlocked(x, y, player.id)) return false;
    const elapsed = Math.max(0, now - (player.lastStepAt ?? now));
    const step = player.stepMs || STEP_MS;
    const credit = Math.min(MAX_CREDIT_MS, (player.stepCreditMs ?? step) + elapsed);
    if(credit < step) return false;
    player.lastStepAt = now;
    player.stepCreditMs = credit - step;
    return true;
}
const api = {acceptStep,STEP_MS,MAX_CREDIT_MS};
module.exports = api;
export type Api = typeof api;
