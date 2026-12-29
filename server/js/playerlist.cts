'use strict';
// Liste aller Spieler der Welt, die Staerksten oben; bei Gleichstand zaehlen die Erfolge.
import type {Player, World} from '../types/game.cts';
import type {PlayerListEntry, ServerMessage} from '../../shared/js/protocol';
var Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Progress = require('./progress.cts') as import('./progress.cts').Api,
    Voyage = require('./voyage.cts') as import('./voyage.cts').Api;

function message(world: World, viewer: Player): ServerMessage<'PLAYERS'> {
    var list: PlayerListEntry[] = Object.values(world.players).filter(function(player) { return Boolean(player && player.name); }).map(function(player) {
        return [player!.name, (player!.weaponLevel || 0) + (player!.armorLevel || 0), Voyage.holds(player!) ? 1 : 0,
            player === viewer ? 1 : 0, Progress.record(player!.name).unlocked];
    });
    list.sort(function(a, b) { return b[1] - a[1] || b[4].length - a[4].length || a[0].localeCompare(b[0]); });
    return [Types.Messages.PLAYERS, list];
}

const api = {message: message};
module.exports = api;
export type Api = typeof api;
