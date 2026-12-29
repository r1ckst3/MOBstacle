'use strict';
import type {World, Player, Mob, Entity, Character} from '../types/game.cts';
import type {Record_} from './quests.cts';
type Slot = 'w' | 'a';
const fs = require('fs') as typeof import('fs'), path = require('path') as typeof import('path'), crypto = require('crypto') as typeof import('crypto');
const Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');
const Properties = require('../js/properties.cts') as import('../js/properties.cts').Api;
const Messages = (require('../js/message.cts') as import('../js/message.cts').Api);

const FILE = process.env.BQ_DAILY_FILE || path.join(__dirname, 'state.json');
const MOBS = ['rat','crab','bat','goblin','skeleton','snake','ogre','spectre','eye','wizard','deathknight'].filter(m => Properties[m]);
const BASE: {[mob: string]: {hp: number; weapon: number}} = {};
MOBS.concat('boss').forEach(m => { if(Properties[m]) BASE[m] = Object.assign({}, Properties[m]); });
const WEAPON = {fire:'🔥', ice:'❄️', poison:'☠️', lifesteal:'🩸'}, ARMOR = {spikes:'🌵', frost:'❄️', thorns_fire:'🔥'};

type State = {day: string; level: number; story: string; zones: {mob: string; amount: number}[]; players: {[key: string]: Record_}};
let state: State = {day:'', level:1, story:'', zones:[], players:{}};
try { state = Object.assign(state, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch(e) {}
const save = () => {
    try {
        fs.writeFileSync(FILE + '.tmp', JSON.stringify(state));
        fs.renameSync(FILE + '.tmp', FILE);
    } catch(e) { console.error('daily save', (e as Error).message); }
};
(require('../js/inactive.cts') as import('../js/inactive.cts').Api).register(function(gone, devices) {
    for(const key of Object.keys(state.players)) {
        if(devices.has(key) || (key.startsWith('name:') && gone.has(key.slice(5).toLowerCase()))) { delete state.players[key]; }
    }
    save();
});
const say = (world: World, player: Player, entity: Entity, text: string) => world.pushToPlayer(player, new Messages.Chat(entity, text));
// Wirkung direkt an der Figur zeigen.
const show = (world: World, entity: Entity, effect: keyof typeof Types.Effects, ms: number) => world.pushToAdjacentGroups(entity.group, new Messages.Effect(entity, Types.Effects[effect], ms));
const clamp = (v: unknown, a: number, b: number, d: number) => Number.isFinite(+(v as number)) ? Math.min(b, Math.max(a, +(v as number))) : d;

// Die Geraete-Signatur je Cookie nur einmal pruefen: die Ticks fragen mehrmals je Sekunde.
const deviceIds = new WeakMap<Player, {cookie: string | undefined; id: string | null}>();
function playerKey(player: Player): string {
    const c = player.connection && player.connection._request && player.connection._request.headers.cookie;
    let known = deviceIds.get(player);
    if(!known || known.cookie !== c) {
        known = {cookie: c, id: (require('../js/identity.cts') as import('../js/identity.cts').Api).deviceId(c)};
        deviceIds.set(player, known);
    }
    return known.id || 'name:' + player.name;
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
function freeze(world: World, mob: Mob) {
    const duration = 3000 + crypto.randomInt(2001);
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
        if(fx === 'lifesteal') show(world, mob, 'DRAIN', 800);
        if(fx === 'poison') show(world, mob, 'POISON', 4000);
        if(fx === 'fire' && !mob.burning) {
            mob.burning = true;
            let burn = 5;
            world.burnMob!(mob, burn * 1000 + 500);
            const b = setInterval(() => {
                if(burn <= 0 || mob.isDead || mob.hitPoints <= 0 || world.getEntityById(mob.id) !== mob) { mob.burning = false; return clearInterval(b); }
                hurt(world, player, mob, burn--);
            }, 1000);
        }
        if(fx === 'ice') freeze(world, mob);
        if(fx === 'lifesteal' && !player.isDead) {
            player.hitPoints = Math.min(player.maxHitPoints, player.hitPoints + Math.ceil(dmg * LIFESTEAL));
            world.pushToPlayer(player, player.health());
        }
        if(fx === 'poison' && !mob.poisoned) {
            mob.poisoned = true;
            let ticks = 4;
            const t = setInterval(() => {
                if(--ticks < 0 || mob.isDead || world.getEntityById(mob.id) !== mob) { mob.poisoned = false; return clearInterval(t); }
                hurt(world, player, mob, Math.ceil(dmg * 0.2));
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
    if(fx === 'frost') freeze(world, mob);
    else hurt(world, player, mob, fx === 'spikes' ? 6 : 10);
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
    zones.apply(world, state.zones, today());
}
async function generate() {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: AbortSignal.timeout(30000),
        headers: {'content-type':'application/json', 'x-api-key':process.env.ANTHROPIC_API_KEY!, 'anthropic-version':'2023-06-01'},
        body: JSON.stringify({model: process.env.BQ_MODEL || 'claude-haiku-5-5', max_tokens: 800, messages: [{role:'user', content:
            'Write the story in German. Daily adventure for a small fantasy co-op game, difficulty ' + state.level + '/10. Previous story: "' + state.story +
            '". Reply with JSON only: {"story": "max 200 characters", "zones": [8 to 14 of {"mob": one of ' + zones.ORDER.join('|') +
            ', "amount": number 1 to 1.5}]}. Easier mobs come first in the list.'}]})
    });
    if(!res.ok) throw new Error('API ' + res.status);
    const text: string = ((await res.json()) as {content: {text?: string}[]}).content.map((c: {text?: string}) => c.text || '').join('');
    const out: {story?: unknown; zones?: {mob: string; amount: unknown}[]} = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const planned = (out.zones || []).filter(z => zones.ORDER.includes(z.mob)).map(z => ({mob:z.mob, amount:clamp(z.amount, 1, 1.5, 1)}));
    if(!planned.length || typeof out.story !== 'string') throw new Error('bad reply');
    return {story: out.story.slice(0, 200), zones: planned};
}
const today = () => new Date().toLocaleDateString('sv-SE');
let pending: Promise<unknown> | null = null;
async function onEnter(world: World, player: Player) {
    const day = today();
    if(process.env.ANTHROPIC_API_KEY && state.day !== day && !pending) {
        pending = generate().then(n => { Object.assign(state, n, {day}); save(); })
            .catch(e => console.error('daily generation failed, keeping last world:', e.message))
            .finally(() => { pending = null; });
    }
    if(pending) await pending;
    if(world.dailyApplied !== day) { world.dailyApplied = day; apply(world); }
    if(state.story) say(world, player, player, state.story);
}
const api = {spiked: (player: Player) => magic(player, 'a') === 'spikes', freeze, enchant, onEnter, onHit, onHurt, onTalk: quests.talk, tick: quests.tick, quests: quests, _state: state};
module.exports = api;
export type Api = typeof api;

if(process.env.BQ_NIGHTLY === '1') {
    const born = gameDay();
    setInterval(() => { if(gameDay() !== born) process.kill(process.pid, 'SIGTERM'); }, 60000).unref();
}
