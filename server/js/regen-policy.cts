'use strict';
type Regenerating = {
    isDead?: boolean; hitPoints: number; maxHitPoints: number; attackers?: object;
    lastDamagedAt?: number; lastRegenAt?: number; hasTarget?(): boolean; regenHealthBy(value: number): void;
};

const DAMAGE_RECOVERY_DELAY_MS = 10000;
const REGEN_INTERVAL_MS = 6000;
const REGEN_PERCENT = 0.01;
const MAX_REGEN_PER_TICK = 3;

function noteDamage(character: {lastDamagedAt?: number; lastRegenAt?: number} | null | undefined, at?: number) {
    if(!character) { return; }
    const time = Number.isFinite(at) ? at! : Date.now();
    character.lastDamagedAt = time;
    character.lastRegenAt = time;
}

function getRegenAmount(character: Regenerating | null | undefined, now?: number): number {
    const time = Number.isFinite(now) ? now! : Date.now();
    if(!character || character.isDead ||
        !Number.isFinite(character.hitPoints) ||
        !Number.isFinite(character.maxHitPoints) ||
        character.maxHitPoints <= 0 ||
        character.hitPoints <= 0 ||
        character.hitPoints >= character.maxHitPoints) {
        return 0;
    }
    if(character.hasTarget && character.hasTarget()) { return 0; }
    if(character.attackers && Object.keys(character.attackers).length) { return 0; }
    if(time - (character.lastDamagedAt || 0) < DAMAGE_RECOVERY_DELAY_MS ||
       time - (character.lastRegenAt || 0) < REGEN_INTERVAL_MS) {
        return 0;
    }
    const amount = Math.max(1, Math.min(MAX_REGEN_PER_TICK,
        Math.floor(character.maxHitPoints * REGEN_PERCENT)));
    return Math.min(amount, character.maxHitPoints - character.hitPoints);
}

function recover(character: Regenerating, now?: number): number {
    const amount = getRegenAmount(character, now);
    if(!amount) { return 0; }
    character.regenHealthBy(amount);
    character.lastRegenAt = Number.isFinite(now) ? now! : Date.now();
    return amount;
}

const api = {
    noteDamage, getRegenAmount, recover,
    DAMAGE_RECOVERY_DELAY_MS, REGEN_INTERVAL_MS,
    MAX_REGEN_PER_TICK
};
module.exports = api;
export type Api = typeof api;
