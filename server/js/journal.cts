'use strict';
// Aufgabenjournal: sammelt die laufenden Aufgaben eines Spielers und schickt sie, sobald sich etwas aendert.
import type {World, Player} from '../types/game.cts';
import type {JournalEntry, ServerMessage} from '../../shared/js/protocol';
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

function entries(world: World, player: Player): JournalEntry[] {
    const Daily = require('../daily/daily.cts') as import('../daily/daily.cts').Api,
        Village = require('./village.cts') as import('./village.cts').Api,
        Sheep = require('./sheep.cts') as import('./sheep.cts').Api;
    return Daily.quests.journal(player).concat(Village.journal(player), Sheep.journal(world, player),
        (require('./woodcutter.cts') as import('./woodcutter.cts').Api).journal(player),
        (require('./leo.cts') as import('./leo.cts').Api).journal(player));
}

// Harte Obergrenze im Anzeigeweg: auch Alt-Bestaende (z. B. aus einer Zeit vor dem Limit oder
// geerbte Geraete-States) zeigen niemals mehr als MAX offene Aufgaben; Abholbares bleibt zuerst.
function capped(world: World, player: Player): JournalEntry[] {
    const list = entries(world, player);
    const Limit = require('./quest-limit.cts') as import('./quest-limit.cts').Api;
    return list.length > Limit.MAX ? list.sort((a, b) => b[5] - a[5]).slice(0, Limit.MAX) : list;
}

function tick(world: World, now: number) {
    const w = world as World & {journalAt?: number};
    if(now - (w.journalAt || 0) < 500) { return; }
    w.journalAt = now;
    Object.values(world.players).forEach(function(player) {
        if(!player.name) { return; }
        const list = capped(world, player), text = JSON.stringify(list), told = player as Player & {journalShown?: string};
        if(told.journalShown === text) { return; }
        told.journalShown = text;
        player.send([Types.Messages.QUESTBOARD, list] as ServerMessage<'QUESTBOARD'>);
    });
}

const api = {tick: tick, entries: entries};
module.exports = api;
export type Api = typeof api;
