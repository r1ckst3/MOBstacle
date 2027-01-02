'use strict';
import type {Point} from '../types/game.cts';
// Die acht Laufschritte; gerade zuerst, damit gleich lange Wege nicht unnoetig im Zickzack laufen.
const AROUND: readonly (readonly [number, number])[] =
    [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

// Schraeg geht nur, wenn beide Felder an der Ecke begehbar sind. Das Zielfeld prueft der Aufrufer selbst.
function open(from: Point, step: readonly [number, number], walkable: (x: number, y: number) => unknown): boolean {
    return !step[0] || !step[1] || Boolean(walkable(from.x + step[0], from.y) && walkable(from.x, from.y + step[1]));
}

const api = {AROUND: AROUND, open: open};
module.exports = api;
export type Api = typeof api;
