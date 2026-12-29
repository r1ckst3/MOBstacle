'use strict';
import type {World, Player} from '../types/game.cts';
// Heilerstube im Dorfhaus: wer gestorben ist, wacht dort neben dem Heiler auf.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var BED = {x: 152, y: 139},
    SPOT = {x: 153, y: 139};

function spawn(world: World) {
    var npc = world.addNpc(Types.Entities.PRIEST, SPOT.x, SPOT.y);
    npc.onDuty = true; // bleibt am Bett
    if(world.brains) { delete world.brains[npc.id]; }
    world.healer = npc;
    return npc;
}

// Aufwachplatz, falls der Spieler zuvor gestorben ist; sonst null.
function wake(world: World, player: Player) {
    var fallen = world.fallen && world.fallen.delete(player.name);
    if(!(player.isDead || fallen) || !world.healer || !world.isValidPosition(BED.x, BED.y)) { return null; }
    setTimeout(function() {
        world.pushToPlayer(player, new Messages.Chat(world.healer!, 'Ruhig, ruhig. Ich habe dich wieder zusammengeflickt.'));
    }, 1500);
    return BED;
}

// Wer tot die Verbindung trennt, wacht beim naechsten Beitritt ebenfalls hier auf.
function remember(world: World, player: Player) {
    if(player.isDead && player.name) { (world.fallen = world.fallen || new Set()).add(player.name); }
}

const api = {spawn: spawn, wake: wake, remember: remember, BED: BED, SPOT: SPOT};
module.exports = api;
export type Api = typeof api;
