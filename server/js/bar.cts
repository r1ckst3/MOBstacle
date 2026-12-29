'use strict';
// Theke der Taverne: der Wirt verkauft rote (Heil-) und blaue (Magie-) Traenke gegen gesammeltes Spielgold.
import type {World, Player} from '../types/game.cts';
import type {BarView} from '../../shared/js/protocol';

var Messages = require('./message.cts') as import('./message.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    Gold = require('./gold.cts') as import('./gold.cts').Api,
    netGuard = require('./net-guard.cts') as import('./net-guard.cts').Api;

const PRICE = 10, HEAL = 40;
const buckets = new WeakMap<Player, (cost: number) => boolean>();

// in der Bar und hoechstens drei Felder neben dem Wirt
function inReach(world: World, player: Player) {
    return Boolean(world.map?.homes?.some(home => home.items.some(([name, x, y]) => {
        const room = home.room;
        return name === 'barkeeper' && player.x >= room.x && player.x < room.x + room.w && player.y >= room.y &&
            player.y < room.y + room.h && Math.abs(player.x - x) <= 3 && Math.abs(player.y - y) <= 3;
    })));
}

// Wie beim Aufsammeln: verletzt wird sofort getrunken, sonst kommt der Trank in den Vorrat.
function red(player: Player): BarView['result'] {
    const hurt = player.hitPoints < player.maxHitPoints;
    const stock = player.potions || 0;
    if(!hurt && stock >= Types.Potions.MAX) { return 'fullred'; }
    if(!Gold.spend(player, PRICE)) { return 'poor'; }
    if(hurt) {
        player.regenHealthBy(HEAL);
        player.send(player.health().serialize());
        return 'healed';
    }
    player.potions = stock + 1;
    player.send([Types.Messages.POTIONS, player.potions]);
    return 'red';
}

function blue(player: Player): BarView['result'] {
    if(player.mana >= Types.Magic.MAX) { return 'fullblue'; }
    if(!Gold.spend(player, PRICE)) { return 'poor'; }
    player.mana = Math.min(Types.Magic.MAX, player.mana + Types.Magic.PER_POTION);
    player.send(new Messages.Mana(player.mana).serialize());
    return 'blue';
}

function handle(world: World, player: Player, action: string, value: string) {
    let allowed = buckets.get(player);
    if(!allowed) { buckets.set(player, allowed = netGuard.bucket(6, 20)); }
    if(!allowed(1) || player.isDead || player.frog || !inReach(world, player)) { return; }
    let result: BarView['result'];
    if(action === 'look') { result = 'open'; }
    else if(action === 'buy' && value === 'red') { result = red(player); }
    else if(action === 'buy' && value === 'blue') { result = blue(player); }
    else { return; }
    player.send([Types.Messages.BAR, {gold: Gold.balance(player.name), price: PRICE, result}]);
}

const api = {handle, PRICE};
module.exports = api;
export type Api = typeof api;
