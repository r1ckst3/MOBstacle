'use strict';
import type {World, Player, Mob} from '../types/game.cts';
import type {Pool} from '../types/db.cts';
import type {ServerMessage} from '../../shared/js/protocol';
type State = {world: number; holder: string | null; armed: boolean; reset: boolean; database: boolean;
    voyager?: string; lastSeen?: number; seen?: {[name: string]: number[]}};
// Krone fuer den Bezwinger des Skelettkoenigs; vom Segelschiff aus geht es in eine neue Welt.
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

// An Deck des Segelschiffs; die genaue Flaeche steht in der Karte (tools/map/dock.js).
var DECK = {x: 57, y: 303, w: 9, h: 3},
    BOARD = {x: 61, y: 304},
    COUNTDOWN_MS = 10000,
    AWAY_MS = 15 * 60000;

var dataDir = function() { return path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')); };
var file = function() { return path.join(dataDir(), 'voyage.json'); };
var PROGRESS = ['state.json', 'jewels.json', 'spells.json', 'village.json', 'progress.json', 'sheep.json', 'gold.json'];

// Schachsiege gehoeren zum Fortschritt der Welt.
PROGRESS.push('chess.json');
// Gewinne am Black-Jack-Tisch ebenso
PROGRESS.push('blackjack.json');
// offene Wetten der Kellerarena (gehoeren zum Gold)
PROGRESS.push('arena.json');

function read() {
    var state: State = {world: 1, holder: null, armed: false, reset: false, database: false};
    try { Object.assign(state, JSON.parse(fs.readFileSync(file(), 'utf8'))); } catch(e) {}
    return state;
}

function write(state: State) {
    fs.writeFileSync(file() + '.tmp', JSON.stringify(state));
    fs.renameSync(file() + '.tmp', file());
}

var state = read();

var message = function(data: ServerMessage) { return {serialize: function() { return data; }}; };
var holds = function(player: Player) { return Boolean(state.holder) && String(player.name).toLowerCase() === state.holder; };

function crownData(player: Player): ServerMessage<'CROWN'> {
    return [Types.Messages.CROWN, player.id, state.voyager && String(player.name).toLowerCase() === state.voyager ? 1 : 0];
}

// Nach der ersten Fahrt beginnt jeder ohne Waffe (0); in der ersten Welt mit dem einfachen Schwert.
var startWeapon = function() { return state.world > 1 ? 0 : Types.Entities.SWORD1; };

// Der Koenig ist gefallen: die Krone geht an den, der ihn besiegt hat.
function onKill(world: World, killer: Player, mob: Mob) {
    if(!killer || !killer.name || mob.kind !== Types.Entities.BOSS) { return false; }
    // Es gibt nur eine Krone: dem bisherigen Traeger wird sie abgenommen.
    Object.keys(world.players).forEach(function(id: string) {
        var old = world.players[id]!;
        if(old !== killer && holds(old)) {
            var off: ServerMessage<'CROWN'> = [Types.Messages.CROWN, old.id, 0, 1];
            old.send(off);
            world.pushToAdjacentGroups(old.group, message(off), old.id);
        }
    });
    state.holder = String(killer.name).toLowerCase();
    state.lastSeen = Date.now();
    state.armed = true;
    write(state);
    Object.keys(world.players).forEach(function(id: string) {
        var player = world.players[id]!;
        player.send([Types.Messages.ANNOUNCEMENT, holds(player) ?
            'Der Skelettkönig ist gefallen! Die Krone ist dein. Komm herunter ins Dorf, dort feiert man dir ein Fest – und dein Schiff liegt bereit!' :
            'Der Skelettkönig ist gefallen! ' + killer.name + ' hat ihn besiegt. Das Dorf feiert!']);
    });
    return true;
}

var onDeck = function(world: World, player: Player) {
    var deck = world.map && world.map.dock && world.map.dock.deck || DECK;
    return player.x >= deck.x && player.x < deck.x + deck.w && player.y >= deck.y && player.y < deck.y + deck.h;
};
var mayDepart = function(world: World, player: Player) { return !state.reset && state.armed && holds(player) && !player.isDead && !player.frog && onDeck(world, player) &&
    !(world.feast && world.feast.phase !== 'pier' && world.feast.phase !== 'return'); };

// Der Koenig bleibt tot, solange der Kronentraeger da ist oder erst kurz weg ist.
function kingBlocked(world: World, now?: number) {
    if(!state.armed || !state.holder) { return false; }
    if(Object.keys(world.players || {}).some(function(id: string) { return holds(world.players[id]!); })) { return true; }
    return (now || Date.now()) - (state.lastSeen || 0) < AWAY_MS;
}

// Jeder Spieler zaehlt die Welten, die er gesehen hat (bleibt ueber den Weltwechsel erhalten).
function visit(player: Player) {
    var name = String(player.name).toLowerCase(), seen = state.seen || (state.seen = {}), list = seen[name];
    if(!list) {
        // wer die Fahrt ausgeloest oder die Krone von vorher hat, kennt auch die frueheren Welten
        list = seen[name] = name === state.holder && !state.armed ? Array.from({length: state.world - 1}, function(_, i) { return i + 1; }) : [];
    }
    if(list.indexOf(state.world) < 0) {
        list.push(state.world);
        write(state);
        player.worldsShown = null;
    }
    if(player.worldsShown !== list.length) {
        player.worldsShown = list.length;
        // gezaehlt wird im Hintergrund; sichtbar ist nur die Errungenschaft
        if(list.length >= 3) { (require('./progress.cts') as import('./progress.cts').Api).unlock(player, 28); }
    }
}

// Einmal je Sekunde: Krone zeigen und am Schiff den Knopf anbieten.
function tick(world: World, now: number) {
    if(now - (world.voyageTickAt || 0) < 1000) { return; }
    world.voyageTickAt = now;
    Object.keys(world.players || {}).forEach(function(id: string) {
        var player = world.players[id]!, offer = mayDepart(world, player);
        if(player.name) { visit(player); }
        if(holds(player)) {
            if(now - (state.lastSeen || 0) > 30000) {
                state.lastSeen = now;
                write(state);
            }
            player.send(crownData(player));
            // nicht mehr in der alten Welt, die gleich endet
            if(!state.reset && crownData(player)[2]) { (require('./progress.cts') as import('./progress.cts').Api).unlock(player, 26); }
            world.pushToAdjacentGroups(player.group, message(crownData(player)), player.id);
        }
        if(offer || player.sailOffered) {
            player.sailOffered = offer;
            player.send([Types.Messages.SAIL, offer ? 1 : 0]);
        }
    });
}

function depart(world: World, player: Player, stop?: () => void) {
    if(!mayDepart(world, player)) { return false; }
    state.world += 1;
    state.voyager = String(player.name).toLowerCase();
    state.armed = false;
    state.reset = state.database = true;
    write(state);
    Object.keys(world.players).forEach(function(id: string) {
        world.players[id]!.send([Types.Messages.ANNOUNCEMENT, player.name + ' bricht zur nächsten Insel auf! Neue Welt! Die Seite lädt gleich von selbst neu.']);
        world.players[id]!.send([Types.Messages.SAIL, 2]);
    });
    // Docker startet den Dienst neu; dabei entsteht die neue Karte.
    setTimeout(stop || function() { process.kill(process.pid, 'SIGTERM'); }, COUNTDOWN_MS);
    return true;
}

// Vor dem Start (tools/map/apply.js): alten Spielstand ins Archiv verschieben.
function archive() {
    var current = read();
    if(!current.reset) { return current; }
    var target = path.join(dataDir(), 'archive', 'welt-' + (current.world - 1) + '-' + Date.now());
    fs.mkdirSync(target, {recursive: true});
    // sonst legte ein spaeteres gebuendeltes Schreiben die archivierte Datei neu an
    (require('./flush.cts') as import('./flush.cts').Api).all();
    PROGRESS.forEach(function(name) {
        var source = path.join(dataDir(), name);
        if(fs.existsSync(source)) { fs.renameSync(source, path.join(target, name)); }
    });
    // Gast-Ausruestung: je Name ein leerer Eintrag, damit alte Namen sie nicht aus dem Browser zurueckholen.
    var gear = path.join(dataDir(), 'gear.json');
    if(fs.existsSync(gear)) {
        var worn = JSON.parse(fs.readFileSync(gear, 'utf8'));
        fs.copyFileSync(gear, path.join(target, 'gear.json'));
        fs.writeFileSync(gear + '.tmp', JSON.stringify(Object.fromEntries(Object.keys(worn).map(function(name) { return [name, {}]; }))));
        fs.renameSync(gear + '.tmp', gear);
    }
    current.reset = false;
    write(current);
    state = current;
    return current;
}

// Konten bleiben; Ausruestung und Fortschritt werden gesichert und geleert.
async function resetDatabase(postgres: Pool | null | undefined) {
    var current = read();
    if(!current.database || !postgres) { return false; }
    var backup = {
        characters: (await postgres.query('SELECT * FROM characters')).rows,
        progress: (await postgres.query('SELECT * FROM character_progress')).rows
    };
    var target = path.join(dataDir(), 'archive');
    fs.mkdirSync(target, {recursive: true});
    fs.writeFileSync(path.join(target, 'datenbank-welt-' + (current.world - 1) + '-' + Date.now() + '.json'), JSON.stringify(backup), {mode: 0o600});
    await postgres.query('DELETE FROM character_progress');
    await postgres.query('UPDATE characters SET weapon_kind = NULL, armor_kind = NULL, image = NULL, updated_at = NOW()');
    current.database = false;
    write(current);
    state = current;
    return true;
}

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { if(state.seen) { delete state.seen[name]; } }
    if(state.holder && gone.has(state.holder)) { state.holder = null; state.armed = false; }
    if(state.voyager && gone.has(state.voyager)) { delete state.voyager; }
    write(state);
}, function() { return Object.keys(state.seen || {}); });

const api = {kingBlocked: kingBlocked, BOARD: BOARD, onKill: onKill, tick: tick, depart: depart, archive: archive, resetDatabase: resetDatabase,
    holds: holds, startWeapon: startWeapon, state: function() { return state; }};
module.exports = api;
export type Api = typeof api;
