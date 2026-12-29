'use strict';
import type {Player, Npc, Item} from '../types/game.cts';
type Counter = 'ratCount' | 'skeletonCount' | 'totalKills' | 'totalDmg' | 'totalRevives';
type Entry = {[key in Counter]: number} & {unlocked: number[]; imported?: boolean};

// Wer Erfolge sammelt: ein Spieler, oder beim Nachladen nur Name, Figur und Verbindung.
type Owner = Pick<Player, 'name' | 'characterId' | 'connection'> & {send?: Player['send']};
// Fortschritt und Erfolge: nur der Server zaehlt und schaltet frei, je Spielername gespeichert.
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Account = require('../persistence/account-progress.cts') as import('../persistence/account-progress.cts').Api;

var dir = path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json'));
var file = function(name: string) { return path.join(dir, name); };
var readJson = function(name: string) {
    try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch(e) { return null; }
};
var writeJson = function(name: string, value: unknown) {
    try {
        fs.writeFileSync(file(name) + '.tmp', JSON.stringify(value), {mode: 0o600});
        fs.renameSync(file(name) + '.tmp', file(name));
        return true;
    } catch(e) { console.error('progress save', (e as Error).message); return false; }
};
var keyOf = function(name: string) { return String(name).toLowerCase(); };

var records = new Map<string, Partial<Entry>>(Object.entries(readJson('progress.json') || {}));
// Schaden aendert den Stand bei jedem Treffer: hoechstens alle SAVE_MS schreiben, beim Beenden sofort.
var SAVE_MS = 3000, dirty = false, timer: NodeJS.Timeout | null = null;
function flush() {
    if(timer) { clearTimeout(timer); timer = null; }
    if(dirty) { dirty = !writeJson('progress.json', Object.fromEntries(records)); }
}
function save() {
    dirty = true;
    if(!timer) { timer = setTimeout(flush, SAVE_MS).unref(); }
}
(require('./flush.cts') as import('./flush.cts').Api).register(flush);

// Wer beim Umstieg schon da war, darf seinen Browser-Stand einmal hochladen. Die Liste wird genau einmal
// angelegt (beim ersten Laden, also bevor neue Namen dazukommen) und gilt nur fuer die damalige Welt.
var world = function() { return (require('./voyage.cts') as import('./voyage.cts').Api).state().world; };
var legacy = readJson('progress-legacy.json');
if(!legacy) {
    var names = new Set<string>(readJson('legacy-names.json') || []);
    ['names.json', 'gear.json', 'jewels.json', 'spells.json', 'village.json'].forEach(function(source) {
        Object.keys(readJson(source) || {}).forEach(function(name) { names.add(name); });
    });
    var voyage = readJson('voyage.json');
    if(voyage && voyage.holder) { names.add(voyage.holder); }
    legacy = {world: world(), names: Array.from(names)};
    writeJson('progress-legacy.json', legacy);
}
var legacyNames = new Set<string>(legacy.names);

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { records.delete(name); legacyNames.delete(name); }
    legacy.names = Array.from(legacyNames);
    writeJson('progress-legacy.json', legacy);
    dirty = true;
    flush();
}, function() { return records.keys(); });

function record(name: string): Entry {
    var saved = records.get(keyOf(name)), result = Account.normalizeAchievements(saved) as Entry;
    result.imported = Boolean(saved && saved.imported);
    return result;
}

var THRESHOLDS: [number, Counter, number][] = [
    [3, 'ratCount', 10], [21, 'ratCount', 50],
    [10, 'skeletonCount', 10], [22, 'skeletonCount', 50],
    [13, 'totalKills', 50], [23, 'totalKills', 200],
    [14, 'totalRevives', 5], [24, 'totalRevives', 15],
    [15, 'totalDmg', 5000]
];

var importOpen = function(name: string, entry: Entry) {
    return !entry.imported && legacyNames.has(keyOf(name)) && world() === legacy.world;
};

function send(player: Owner, entry: Entry, fresh: number[]) {
    if(typeof player.send !== 'function') { return; }
    player.send([Types.Messages.PROGRESS,
        [entry.ratCount, entry.skeletonCount, entry.totalKills, entry.totalDmg, entry.totalRevives],
        entry.unlocked, fresh, importOpen(player.name, entry) ? 1 : 0]);
}

// Konten: Spiegel in der Datenbank, damit die Sitzungs-API denselben Stand zeigt.
function accountStore(player: Owner) {
    var auth = player.connection && player.connection.playerAuthService,
        postgres = auth && auth.services && auth.services.postgres;
    return player.characterId && postgres ? new Account.AccountProgress({postgres: postgres}) : null;
}
var mirrors = new Map<number, NodeJS.Timeout>();
function mirror(player: Owner) {
    var store = accountStore(player), id = player.characterId!, name = player.name;
    if(!store || mirrors.has(id)) { return; }
    mirrors.set(id, setTimeout(function() {
        mirrors.delete(id);
        store!.mergeAchievements(id, record(name)).catch(function(error: Error) { console.error('progress mirror', error.message); });
    }, 2000).unref());
}

// Aendern, Schwellen pruefen, speichern und dem Spieler nur bei echter Aenderung melden.
function change(player: Owner, apply: (entry: Entry) => void, silent?: boolean) {
    if(!player || !player.name) { return false; }
    var before = record(player.name), entry = record(player.name);
    apply(entry);
    THRESHOLDS.forEach(function(rule) {
        if(entry[rule[1]] >= rule[2]) { entry.unlocked.push(rule[0]); }
    });
    var imported = entry.imported;
    entry = Account.normalizeAchievements(entry);
    entry.imported = imported;
    if(JSON.stringify(entry) === JSON.stringify(before)) { return false; }
    records.set(keyOf(player.name), entry);
    save();
    mirror(player);
    send(player, entry, silent ? [] : entry.unlocked.filter(function(id: number) { return before.unlocked.indexOf(id) < 0; }));
    return true;
}

var unlock = function(player: Owner, id: number) { return change(player, function(entry) { entry.unlocked.push(id); }); };
var merge = function(entry: Entry, other: unknown) { Object.assign(entry, Account.mergeAchievements(entry, other)); };

// Beim Beitritt: bisherigen Kontostand aus der Datenbank uebernehmen (auch Story-Belohnungen).
async function loadAccount(player: Player, name: string) {
    var store = accountStore(player);
    if(!store) { return; }
    try {
        var saved = await store.getAchievements(player.characterId!);
        if(saved) { change({name: name, characterId: player.characterId, connection: player.connection}, function(entry) { merge(entry, saved); }, true); }
    } catch(error) { console.error('progress load', (error as Error).message); }
}

function join(player: Player) {
    send(player, record(player.name), []);
}

// Einmalige Uebernahme: [ratten, skelette, siege, schaden, rueckkehr, ...erfolge]
function importLocal(player: Player, values: number[]) {
    if(!player.name || !importOpen(player.name, record(player.name))) { return false; }
    change(player, function(entry) {
        merge(entry, {ratCount: values[0], skeletonCount: values[1], totalKills: values[2], totalDmg: values[3],
            totalRevives: values[4], unlocked: values.slice(5)});
        entry.imported = true;
    }, true);
    return true;
}

function kill(player: Player, kind: number) {
    change(player, function(entry) {
        entry.totalKills += 1;
        if(kind === Types.Entities.RAT) { entry.ratCount += 1; }
        if(kind === Types.Entities.SKELETON || kind === Types.Entities.SKELETON2) { entry.skeletonCount += 1; }
        if(kind === Types.Entities.BOSS) { entry.unlocked.push(17); }
    });
}

function hurt(player: Player, damage: number) {
    if(!(damage > 0)) { return; }
    change(player, function(entry) { entry.totalDmg += Math.floor(damage); });
}

function revive(player: Player) {
    change(player, function(entry) { entry.totalRevives += 1; });
}

// Vor dem Anlegen aufrufen: eine gleiche oder schlechtere Ausruestung zaehlt nicht (wie im Client).
function loot(player: Player, item: Item) {
    var kind = item.kind, rank = null, worn = null;
    if(Types.isArmor(kind)) { rank = Types.getArmorRank(kind); worn = Types.getArmorRank(player.armor); }
    else if(Types.isWeapon(kind)) { rank = Types.getWeaponRank(kind); worn = Types.getWeaponRank(player.weapon); }
    if(rank && worn && rank <= worn) { return; }
    change(player, function(entry) {
        if(Types.isArmor(kind)) { entry.unlocked.push(5); }
        if(Types.isWeapon(kind)) { entry.unlocked.push(1); }
        if(kind === Types.Entities.CAKE) { entry.unlocked.push(19); }
        if(kind === Types.Entities.FIREPOTION) { entry.unlocked.push(18); }
        // Beute eines Monsters, an dem man nicht beteiligt war
        if(item.involved && item.involved.indexOf(player.id) < 0) { entry.unlocked.push(11); }
    });
}

var musicAreas: {id: string; x: number; y: number; w: number; h: number}[] | null = null;
function inCave(x: number, y: number) {
    if(!musicAreas) {
        try {
            musicAreas = JSON.parse(fs.readFileSync((require('./client-map.cts') as import('./client-map.cts').Api).file(), 'utf8')).musicAreas || [];
        } catch(e) { musicAreas = []; }
    }
    var area = musicAreas!.find(function(a: {x: number; y: number; w: number; h: number}) { return x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h; });
    return Boolean(area) && area!.id === 'cave';
}

// Durch eine Tuer gegangen.
function teleport(player: Player, chased?: unknown) {
    if(chased) { unlock(player, 8); }
    if(inCave(player.x, player.y)) { unlock(player, 6); }
}

const Stretch = require('../../shared/js/stretch') as typeof import('../../shared/js/stretch');
// Ein angenommener Schritt: Gebietsgrenzen wie bisher im Client.
function step(player: Player) {
    var x = player.x, y = Stretch.original(player.server && player.server.map && player.server.map.stretch, x, player.y);
    if(x <= 85 && (y === 179 || y === 266)) { unlock(player, 2); }
    if(x <= 85 && y === 293) { unlock(player, 7); }
    if(x <= 85 && y === 100) { unlock(player, 12); }
    if(x <= 85 && y === 51) { unlock(player, 16); }
    if(x <= 27 && y >= 113 && y <= 123) { unlock(player, 9); }
}

function talk(player: Player, npc: Npc) {
    unlock(player, 4);
    if(npc.kind === Types.Entities.RICK) { unlock(player, 20); }
}

const api = {record: record, join: join, loadAccount: loadAccount, importLocal: importLocal, unlock: unlock,
    flush: flush, kill: kill, hurt: hurt, revive: revive, loot: loot, teleport: teleport, step: step, talk: talk};
module.exports = api;
export type Api = typeof api;
