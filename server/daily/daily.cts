'use strict';
import type {World, Player, Mob, Entity, Character} from '../types/game.cts';
import type {Record_} from './quests.cts';
type Slot = 'w' | 'a';
const StateFile = require('../js/state-file.cts') as import('../js/state-file.cts').Api;
const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'), crypto = require('crypto') as typeof import('crypto');
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');
const Properties = require('../js/properties.cts') as import('../js/properties.cts').Api;
const Messages = (require('../js/message.cts') as import('../js/message.cts').Api);

const FILE = process.env.BQ_DAILY_FILE || path.join(__dirname, 'state.json');
const MOBS = ['rat','crab','bat','goblin','skeleton','snake','ogre','spectre','eye','wizard','deathknight'].filter(m => Properties[m]);
const BASE: {[mob: string]: {hp: number; weapon: number}} = {};
MOBS.concat('boss').forEach(m => { if(Properties[m]) BASE[m] = Object.assign({}, Properties[m]); });
const WEAPON = {fire:'🔥', ice:'❄️', poison:'☠️', lifesteal:'🩸'}, ARMOR = {spikes:'🌵', frost:'❄️', thorns_fire:'🔥'};

type State = {level: number; players: {[key: string]: Record_}};
let state: State = {level:1, players:{}};
state = Object.assign(state, StateFile.load(FILE, {}));
const save = () => { StateFile.save(FILE, state); };
// Alte Staende hingen an der Geraete-ID: einmalig auf den zuletzt gesehenen Namen dieses Geraets umziehen,
// damit niemand seinen Fortschritt verliert. Ein spaeter angelegter Held erbt nichts mehr.
function migrateKeys(): boolean {
    const beside = <T,>(name: string) => StateFile.load<T>(path.join(path.dirname(FILE), name), {} as T);
    const names = Object.entries(beside<{[name: string]: string[]}>('names.json')),
        seen = beside<{[name: string]: number}>('seen.json');
    let changed = false;
    for(const key of Object.keys(state.players)) {
        let next = '';
        if(key.startsWith('name:')) {
            next = key.toLowerCase();
        } else {
            const last = names.filter(([, devices]) => devices.includes(key)).map(([name]) => name)
                .sort((a, b) => (seen[b] || 0) - (seen[a] || 0))[0];
            if(last) { next = 'name:' + last; }
        }
        if(!next || next === key) { continue; }
        state.players[next] = state.players[next] || state.players[key]!;
        delete state.players[key];
        changed = true;
    }
    return changed;
}
if(migrateKeys()) { save(); }
(require('../js/inactive.cts') as import('../js/inactive.cts').Api).register(function(gone, devices) {
    for(const key of Object.keys(state.players)) {
        if(devices.has(key) || (key.startsWith('name:') && gone.has(key.slice(5).toLowerCase()))) { delete state.players[key]; }
    }
    save();
});
const say = (world: World, player: Player, entity: Entity, text: string) => world.pushToPlayer(player, new Messages.Chat(entity, text));
// Wirkung direkt an der Figur zeigen.
const show = (world: World, entity: Entity, effect: keyof typeof Types.Effects, ms: number) => world.pushToAdjacentGroups(entity.group, new Messages.Effect(entity, Types.Effects[effect], ms));

// Die Aufgabe des Helden haengt an seinem Namen, nicht an einem Geraet/Cookie: neue Helden starten leer,
// statt die Aufgaben desselben Browses zu erben. Der Name ist der einzige Schluessel.
function playerKey(player: Player): string {
    return 'name:' + String(player.name || '').toLowerCase();
}
// Faktor fuer Feuer, Eis, Stacheln usw.: Spielerstaerke (2..14) je +3 %, Fundort (0..4) je +8 %.
function power(player: Player, slot: Slot) {
    const p = state.players[playerKey(player)] || {}, kind = slot === 'w' ? player.weapon : player.armor;
    const strength = (player.weaponLevel || 0) + (player.armorLevel || 0), tier = p[slot === 'w' ? 'blessW' : 'blessA'] ? 0 : Number(p['t' + slot + kind]) || 0;
    return 1 + 0.03 * Math.max(0, strength - 2) + 0.08 * tier;
}
// Fundstueck aufgehoben: der beste Fundort je Art zaehlt.
function found(player: Player, item: {kind: number; magicTier?: number}) {
    const slot: Slot | null = Types.isWeapon(item.kind) ? 'w' : Types.isArmor(item.kind) ? 'a' : null;
    if(!slot || !item.magicTier) return;
    const key = playerKey(player), p = state.players[key] || (state.players[key] = {}), id = 't' + slot + item.kind;
    if(item.magicTier > (Number(p[id]) || 0)) { p[id] = item.magicTier; save(); }
}
function magic(player: Player, slot: Slot): string | null | undefined {
    const key = playerKey(player), p = state.players[key] || (state.players[key] = {}),
        bless = p[slot === 'w' ? 'blessW' : 'blessA'];
    if(bless) return bless;
    const kind = slot === 'w' ? player.weapon : player.armor;
    if(!kind || kind === Types.Entities.SWORD1 || kind === Types.Entities.CLOTHARMOR) return null;
    const id = slot + kind;
    if(!(id in p)) {
        const list = Object.keys(slot === 'w' ? WEAPON : ARMOR);
        p[id] = Math.random() < 0.6 ? list[crypto.randomInt(list.length)]! : null;
        save();
        if(p[id]) say(player.server, player, player, 'Magic ' + (slot === 'w' ? 'weapon: ' : 'armor: ') + p[id]);
    }
    return p[id] as string | null;
}
const gameDay = require('./gameday.cts') as import('./gameday.cts').Api;
const zones = require('./zones.cts') as import('./zones.cts').Api;
const quests = (require('./quests.cts') as import('./quests.cts').Api)(state, save, playerKey);
function creditKill(world: World, player: Player, mob: Mob, helpers: number[]) {
    new Set([player.id].concat(helpers)).forEach(id => {
        const helper = world.players[id];
        if(helper && !helper.isDead) quests.kill(helper, mob);
    });
}
function hurt(world: World, player: Player, mob: Mob, amount: number) {
    if(mob.isDead || mob.hitPoints <= 0) return;
    mob.receiveDamage(amount, player.id);
    const killed = mob.hitPoints <= 0;
    if(killed) creditKill(world, player, mob, mob.hatelist.map(entry => entry.id));
    world.handleHurtEntity(mob, player, amount);
    bossCheck(mob, killed);
}
// Laehmt 3 bis 5 Sekunden: kein Schritt, kein Schlag.
function freeze(world: World, mob: Mob, strength = 1) {
    const duration = Math.round((3000 + crypto.randomInt(2001)) * strength);
    mob.icedUntil = Date.now() + duration;
    mob.frozenUntil = Math.max(mob.frozenUntil || 0, mob.icedUntil);
    mob.panicUntil = 0;
    world.pushToAdjacentGroups(mob.group, new Messages.Effect(mob, Types.Effects.ICE, duration));
}
// Anteil des Schadens, den eine Lebensraub-Waffe heilt
const LIFESTEAL = 0.1;
function onHit(world: World, player: Player, mob: Mob, dmg: number, killed: boolean, helpers: number[] = []) {
    if(mob.poultry) return;
    if(mob.kind === Types.Entities.BOSS && !mob.fightStart) mob.fightStart = Date.now();
    if(killed) { creditKill(world, player, mob, helpers); bossCheck(mob, true); return; }
    const fx = magic(player, 'w');
    if(fx) {
        const strong = power(player, 'w');
        if(fx === 'lifesteal') show(world, mob, 'DRAIN', 800);
        if(fx === 'poison') show(world, mob, 'POISON', 4000);
        if(fx === 'fire' && !mob.burning) {
            mob.burning = true;
            let burn = 5;
            world.burnMob!(mob, burn * 1000 + 500);
            const b = setInterval(() => {
                if(burn <= 0 || mob.isDead || mob.hitPoints <= 0 || world.getEntityById(mob.id) !== mob) { mob.burning = false; return clearInterval(b); }
                hurt(world, player, mob, Math.round(burn-- * strong));
            }, 1000);
        }
        if(fx === 'ice') freeze(world, mob, strong);
        if(fx === 'lifesteal' && !player.isDead) {
            player.hitPoints = Math.min(player.maxHitPoints, player.hitPoints + Math.ceil(dmg * LIFESTEAL * strong));
            world.pushToPlayer(player, player.health());
        }
        if(fx === 'poison' && !mob.poisoned) {
            mob.poisoned = true;
            let ticks = 4;
            const t = setInterval(() => {
                if(--ticks < 0 || mob.isDead || world.getEntityById(mob.id) !== mob) { mob.poisoned = false; return clearInterval(t); }
                hurt(world, player, mob, Math.ceil(dmg * 0.2 * strong));
            }, 1000);
        }
    }
}
function bossCheck(mob: Mob, killed: boolean) {
    if(mob.kind === Types.Entities.BOSS && killed && mob.fightStart) {
        const secs = (Date.now() - mob.fightStart) / 1000;
        if(secs < 90) state.level = Math.min(10, state.level + 1);
        else if(secs > 300) state.level = Math.max(1, state.level - 1);
        mob.fightStart = 0; save();
    }
}
// 1 = Frost, 2 = Feuer; Waffe + 3 * Ruestung. Wuerfelt nichts neu.
function enchant(player: Player) {
    const p: Record_ = state.players[playerKey(player)] || {};
    const look = (slot: Slot, kind: number) => {
        const fx = p[slot === 'w' ? 'blessW' : 'blessA'] || p[slot + kind];
        return fx === 'ice' || fx === 'frost' ? 1 : fx === 'fire' || fx === 'thorns_fire' ? 2 : 0;
    };
    const armor = player.armor === Types.Entities.GOLDENARMOR ? 2 : look('a', player.armor);
    return look('w', player.weapon) + 3 * armor;
}
function onHurt(world: World, player: Player, mob: Mob) {
    const fx = magic(player, 'a');
    if(!fx) return;
    if(fx === 'thorns_fire') world.burnMob!(mob, Math.max(1500, (mob.burningUntil || 0) - Date.now()));
    else if(fx === 'spikes') show(world, mob, 'SPIKES', 600);
    const strong = power(player, 'a');
    if(fx === 'frost') freeze(world, mob, strong);
    else hurt(world, player, mob, Math.round((fx === 'spikes' ? 6 : 10) * strong));
}
function apply(world: World) {
    const scale = 1 + (state.level - 1) * 0.2;
    Object.keys(BASE).forEach(m => {
        Properties[m]!.hp = Math.round(BASE[m]!.hp * scale);
        Properties[m]!.weapon = BASE[m]!.weapon + Math.floor((state.level - 1) / 3);
    });
    world.forEachMob(mob => {
        if(!mob.hasTarget() && mob.hasFullHealth()) mob.refreshStats();
    });
    zones.apply(world, today());
}
const today = () => new Date().toLocaleDateString('sv-SE');
function onEnter(world: World) {
    const day = today();
    if(world.dailyApplied !== day) { world.dailyApplied = day; apply(world); }
}
const api = {spiked: (player: Player) => magic(player, 'a') === 'spikes', freeze, enchant, power, found, onEnter, onHit, onHurt, onTalk: quests.talk, tick: quests.tick, quests: quests, _state: state};
module.exports = api;
export type Api = typeof api;

if(process.env.BQ_NIGHTLY === '1') {
    const born = gameDay();
    setInterval(() => { if(gameDay() !== born) process.kill(process.pid, 'SIGTERM'); }, 60000).unref();
}
