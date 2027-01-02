'use strict';
// Obergrenze fuer offene Auftraege: pro Spieler sind gleichzeitig hoechstens MAX Aufgaben
// aktiv (Zauberer-Kette, Dorfaufgaben, Schafquest). Ist die Grenze erreicht, wird bis zur
// Erledigung einer Aufgabe keine neue mehr angeboten oder sichtbar.
import type {World, Player} from '../types/game.cts';

const MAX = 6;

// Eine Quelle darf den Zaehler nie sprengen: isolierte Testsuiten laden das Modul mit
// fehlenden Globals (z. B. Character aus dem Server-Bundle), dann zaehlt sie als 0.
function safely(count: () => number): number {
    try { return count(); } catch(ignore) { return 0; }
}

// Alle offenen Auftragsquellen zaehlen mit: der Zauberer fuehrt seine Kette im Journal,
// Dorf- und Schafquest liefern ihre Journal-Eintraege direkt.
function count(world: World, player: Player): number {
    return safely(() => (require('../daily/daily.cts') as import('../daily/daily.cts').Api).quests.journal(player).length) +
        safely(() => (require('./village.cts') as import('./village.cts').Api).journal(player).length) +
        safely(() => (require('./sheep.cts') as import('./sheep.cts').Api).journal(world, player).length) +
        safely(() => (require('./woodcutter.cts') as import('./woodcutter.cts').Api).journal(player).length) +
        safely(() => (require('./leo.cts') as import('./leo.cts').Api).journal(player).length);
}

function full(world: World, player: Player): boolean { return count(world, player) >= MAX; }

const api = {MAX: MAX, count: count, full: full};
module.exports = api;
export type Api = typeof api;