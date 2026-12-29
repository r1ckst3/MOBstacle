'use strict';
import type {Player} from '../types/game.cts';
// Spruchrollen: ohne Rolle kein Zauber; eine neue Rolle ersetzt den alten Zauber.
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

var file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'spells.json'),
    known: {[name: string]: string} = {};
try { known = JSON.parse(fs.readFileSync(file, 'utf8')); } catch(e) {}

var NAMES: {[spell: string]: string} = {fire: 'Feuerball', ice: 'Eiskugel', bolt: 'Blitz'};
var key = function(player: Player) { return String(player.name).toLowerCase(); };

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { delete known[name]; }
    try { fs.writeFileSync(file, JSON.stringify(known)); } catch(e) {}
}, function() { return Object.keys(known); });

function send(player: Player) {
    player.send([Types.Messages.SPELL, player.spell ? Types.SPELLS.indexOf(player.spell) + 1 : 0]);
}

function load(player: Player) {
    player.spell = known[key(player)] || null;
    send(player);
}

function pick(player: Player, kind: number) {
    var spell = Types.getScroll(kind);
    if(!spell) { return false; }
    player.spell = known[key(player)] = spell;
    try { fs.writeFileSync(file, JSON.stringify(known)); } catch(e) {}
    send(player);
    player.send([Types.Messages.ANNOUNCEMENT, 'Neuer Zauber: ' + NAMES[spell]]);
    return true;
}

// Beute nach Gegend (0 = Dorf ... 4 = Hoehle): Rolle 5 % je Stufe, mit Zauber nur 1 %, dafuer mehr Manatraenke.
function drop(level: number, player: Player | undefined, roll?: number) {
    roll = roll === undefined ? Utils.random(100) : roll;
    var has = player && player.spell, chance = level * (has ? 1 : 5);
    if(roll < chance) {
        var choices = Types.SPELLS.filter(function(spell) { return spell !== has; });
        return Types.getScrollKind(choices[Utils.random(choices.length)]!);
    }
    return has && level > 0 && roll >= 90 ? Types.Entities.MANAPOTION : null;
}

const api = {load: load, pick: pick, drop: drop};
module.exports = api;
export type Api = typeof api;
