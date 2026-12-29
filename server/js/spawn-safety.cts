'use strict';

const DEFAULT_RADIUS = 2;
const MAX_RADIUS = 20;
function normalizeRadius(value: unknown): number {
    if(value === undefined || value === null) return DEFAULT_RADIUS;
    if(!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_RADIUS) return DEFAULT_RADIUS;
    return value as number;
}
type Checkpoint = {s?: number; x: number; y: number; w: number; h: number};
function isSafeStartingTile(checkpoints: (Checkpoint | null)[] | null | undefined, x: number, y: number, radius?: number): boolean {
    const distance = normalizeRadius(radius);
    if(distance === 0 || !Number.isInteger(x) || !Number.isInteger(y)) return false;
    return (checkpoints || []).some(cp =>
        cp && cp.s === 1 &&
        Number.isInteger(cp.x) && Number.isInteger(cp.y) &&
        Number.isInteger(cp.w) && Number.isInteger(cp.h) &&
        x >= cp.x-distance && x < cp.x+cp.w+distance &&
        y >= cp.y-distance && y < cp.y+cp.h+distance);
}
const api = {DEFAULT_RADIUS, MAX_RADIUS, normalizeRadius, isSafeStartingTile};
module.exports = api;
export type Api = typeof api;
