'use strict';
import type {World, Player, Mob} from '../types/game.cts';
// Unsichtbarkeitstrank: 10 s lang uebersehen die Monster den Spieler. Nur der Server entscheidet.
var Messages = require('./message.cts') as import('./message.cts').Api,
    Properties = require('./properties.cts') as import('./properties.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var DURATION_MS = 10000,
    // So oft erfahren auch neu Hinzugekommene, wer gerade unsichtbar ist.
    SHOW_MS = 500;

function hidden(player: Player | null | undefined, now?: number) {
    return Boolean(player && player.invisibleUntil! > (now || Date.now()));
}

// Chance in Promille: staerkere Monster lassen den Trank etwas oefter fallen (Feuertrank: 50).
function dropPerMille(mob: Mob) {
    if(mob.giant) { return 80; }
    var hp = Properties.getHitPoints(mob.kind);
    return hp > 200 ? 40 : hp > 100 ? 30 : 20;
}

function show(world: World, player: Player, ms: number) {
    world.pushToAdjacentGroups(player.group, new Messages.Effect(player, Types.Effects.INVISIBLE, ms));
}

// Alle Monster vergessen den Spieler: Ziel, Angreifer- und Hassliste.
function shed(world: World, player: Player) {
    Object.keys(world.mobs).forEach(function(id: string) {
        var mob = world.mobs[id]!, targeted = mob.target === player.id,
            hates = (mob.hatelist || []).some(function(entry) { return entry.id === player.id; });
        if(!targeted && !hates && !(player.attackers && player.attackers[mob.id] === mob)) { return; }
        player.removeAttacker(mob);
        player.removeHater(mob);
        if(targeted) {
            mob.clearTarget();
            world.pushToAdjacentGroups(mob.group, new Messages.Attack(mob.id, 0));
        }
        mob.forgetPlayer(player.id, 1000);
        if(targeted && mob.hatelist.length) { world.chooseMobTarget(mob); }
    });
}

// Aufheben startet den Trank; ein weiterer verlaengert wieder auf die volle Dauer.
function start(world: World, player: Player, now?: number) {
    now = now || Date.now();
    player.invisibleUntil = now + DURATION_MS;
    player.invisibleShownAt = now + SHOW_MS;
    shed(world, player);
    show(world, player, DURATION_MS);
}

// Vorzeitiges Ende: wer angreift, wird sichtbar.
function reveal(world: World, player: Player) {
    if(!player.invisibleUntil) { return; }
    player.invisibleUntil = 0;
    show(world, player, 0);
}

function tick(world: World, now: number) {
    Object.keys(world.players).forEach(function(id: string) {
        var player = world.players[id]!;
        if(!player.invisibleUntil) { return; }
        if(player.isDead || now >= player.invisibleUntil) { return reveal(world, player); }
        if(now >= player.invisibleShownAt!) {
            player.invisibleShownAt = now + SHOW_MS;
            show(world, player, player.invisibleUntil - now);
        }
    });
}

const api = {DURATION_MS: DURATION_MS, hidden: hidden, dropPerMille: dropPerMille, start: start, reveal: reveal, shed: shed, tick: tick};
module.exports = api;
export type Api = typeof api;
