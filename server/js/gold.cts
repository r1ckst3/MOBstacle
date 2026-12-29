'use strict';
import type {World, Player, Mob, Item} from '../types/game.cts';
// Goldmuenzen: Stand je Spielername (gold.json), Muenzen von Monstern, Einsammeln. Nur der Server aendert den Stand.
var fs = require('fs') as typeof import('fs'),
    path = require('path') as typeof import('path'),
    Messages = require('./message.cts') as import('./message.cts').Api,
    Utils = require('./utils.cts') as import('./utils.cts').Api,
    Properties = require('./properties.cts') as import('./properties.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

type Coin = Item & {gold?: number};
var MAX = 999999999;
var file = path.join(path.dirname(process.env.BQ_DAILY_FILE || path.join((require('os') as typeof import('os')).tmpdir(), 'bq-state.json')), 'gold.json');
var purses = new Map<string, number>();
// Chips am Pokertisch: Pfand je Name, in derselben Datei (Schluessel mit Steuerzeichen, kein Spielername).
// So wechselt Geld in einem einzigen Schreiben zwischen Beutel und Tisch: nichts geht verloren, nichts doppelt.
var HELD = '\u0001';
var valid = function(amount: unknown): amount is number { return Number.isSafeInteger(amount) && (amount as number) > 0; };
try {
    Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).forEach(function(entry) {
        if(valid(entry[1])) { purses.set(entry[0], Math.min(MAX, entry[1])); }
    });
} catch(e) {}

var key = function(name: string) { return String(name).toLowerCase(); };
function balance(name: string) { return purses.get(key(name)) || 0; }

function save() {
    try {
        fs.writeFileSync(file + '.tmp', JSON.stringify(Object.fromEntries(purses)), {mode: 0o600});
        fs.renameSync(file + '.tmp', file);
    } catch(e) { console.error('gold save', (e as Error).message); }
}

// Wer gerade nicht da ist (z. B. Schafhelfer), hat nur einen Namen und bekommt keine Nachricht.
type Owner = {name?: string; send?: Player['send']};
function tell(player: Owner, gained: number) {
    if(typeof player.send === 'function') { player.send([Types.Messages.GOLD, balance(player.name!), gained]); }
}

function add(player: Owner, amount: number) {
    if(!player || !player.name || !valid(amount)) { return false; }
    purses.set(key(player.name), Math.min(MAX, balance(player.name) + amount));
    save();
    tell(player, amount);
    return true;
}

// Ausgeben (Einsatz am Kartentisch): nur, was da ist; der Stand wird nie negativ.
function spend(player: Owner, amount: number) {
    if(!player || !player.name || !valid(amount) || balance(player.name) < amount) { return false; }
    purses.set(key(player.name), balance(player.name) - amount);
    save();
    tell(player, -amount);
    return true;
}

const held = (name: string) => purses.get(HELD + key(name)) || 0;
function setHeld(name: string, amount: number) {
    if(amount > 0) { purses.set(HELD + key(name), amount); } else { purses.delete(HELD + key(name)); }
}

// Beutel -> Tisch
function stake(player: Owner, amount: number) {
    if(!player || !player.name || !valid(amount) || balance(player.name) < amount) { return false; }
    purses.set(key(player.name), balance(player.name) - amount);
    setHeld(player.name, held(player.name) + amount);
    save();
    tell(player, -amount);
    return true;
}

// Tisch -> Beutel
function cashOut(player: Owner, amount: number) {
    if(!player || !player.name || !valid(amount)) { return false; }
    const back = Math.min(amount, held(player.name));
    if(!back) { return false; }
    setHeld(player.name, held(player.name) - back);
    purses.set(key(player.name), Math.min(MAX, balance(player.name) + back));
    save();
    tell(player, back);
    return true;
}

// Ende einer Hand: Gewinn und Verlust zwischen den Pfaendern (Summe null)
function shift(changes: [name: string, delta: number][]) {
    for(const [name, delta] of changes) { setHeld(name, held(name) + delta); }
    save();
}

// Nach einem Neustart sitzt niemand mehr: jedes Pfand geht zurueck.
function refund() {
    let found = false;
    for(const [name, amount] of [...purses]) {
        if(!name.startsWith(HELD)) { continue; }
        const owner = name.slice(HELD.length);
        purses.set(owner, Math.min(MAX, (purses.get(owner) || 0) + amount));
        purses.delete(name);
        found = true;
    }
    if(found) { save(); }
}

(require('./inactive.cts') as import('./inactive.cts').Api).register(function(gone) {
    for(const name of gone) { purses.delete(name); purses.delete(HELD + name); }
    save();
}, function() { return [...purses.keys()].filter(function(name) { return !name.startsWith(HELD); }); });

function join(player: Owner) { tell(player, 0); }

// Chance in Prozent, Anzahl Muenzen und Wert je Muenze. Staerke nach den Lebenspunkten der Art.
function loot(mob: {kind: number; giant?: boolean}) {
    if(mob.kind === Types.Entities.BOSS) { return {chance: 100, coins: 5, value: 20}; }
    if(mob.kind === Types.Entities.WITCH) { return {chance: 100, coins: 1, value: 10}; }
    var hp = Properties.getHitPoints(mob.kind),
        tier = hp <= 60 ? {chance: 25, value: 1} : hp <= 120 ? {chance: 30, value: 2} :
            hp <= 200 ? {chance: 35, value: 4} : {chance: 40, value: 6};
    return mob.giant ? {chance: 100, coins: 3, value: tier.value * 4} : {chance: tier.chance, coins: 1, value: tier.value};
}

// Erstes freies Feld beim Monster: nicht auf andere Beute, damit man die Muenze sieht.
function spot(world: World, x: number, y: number) {
    var taken = Object.values(world.items || {});
    for(var radius = 0; radius <= 2; radius += 1) {
        for(var dy = -radius; dy <= radius; dy += 1) {
            for(var dx = -radius; dx <= radius; dx += 1) {
                var px = x + dx, py = y + dy;
                if(Math.max(Math.abs(dx), Math.abs(dy)) === radius && world.isValidPosition(px, py) &&
                   !taken.some(function(item) { return item.x === px && item.y === py; })) {
                    return {x: px, y: py};
                }
            }
        }
    }
    return {x: x, y: y};
}

// Muenzen eines gefallenen Monsters; kommen zur ueblichen Beute dazu.
function drop(world: World, mob: Mob, roll?: number) {
    var table = loot(mob), coins: Coin[] = [];
    if((roll === undefined ? Utils.random(100) : roll) >= table.chance) { return coins; }
    for(var i = 0; i < table.coins; i += 1) {
        var at = spot(world, mob.x, mob.y), coin = world.createItem(Types.Entities.GOLD, at.x, at.y) as Coin;
        coin.gold = table.value;
        world.addItem(coin);
        world.pushToAdjacentGroups(mob.group, new Messages.Drop(mob, coin));
        world.handleItemDespawn(coin);
        coins.push(coin);
    }
    return coins;
}

function take(world: World, player: Player, item: Coin) {
    if(!item || item.kind !== Types.Entities.GOLD || player.isDead || !valid(item.gold) || world.items[item.id] !== item) { return false; }
    var amount = item.gold;
    delete item.gold;
    world.pushToAdjacentGroups(item.group, item.despawn());
    world.removeEntity(item);
    add(player, amount);
    return true;
}

// Nach jedem angenommenen Schritt: Muenzen unter den Fuessen.
function collect(world: World, player: Player) {
    if(!world.items) { return; }
    Object.values(world.items).forEach(function(item) {
        if(item.x === player.x && item.y === player.y) { take(world, player, item as Coin); }
    });
}

const api = {MAX: MAX, held: held, stake: stake, cashOut: cashOut, shift: shift, refund: refund, balance: balance, add: add, spend: spend, join: join, loot: loot, drop: drop, take: take, collect: collect};
module.exports = api;
export type Api = typeof api;
