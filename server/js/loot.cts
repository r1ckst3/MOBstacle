'use strict';
// Je weiter im Norden (kleines y), desto bessere Waffen und Ruestungen.
var Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes'),
    E = Types.Entities;

var TIERS = [
    {armor: E.LEATHERARMOR, weapon: E.SWORD2, extra: []},
    {armor: E.CHAINARMOR, weapon: E.AXE, extra: [E.MAILARMOR, E.CHAINARMOR, E.AXE]},
    {armor: E.STEELARMOR, weapon: E.MORNINGSTAR, extra: [E.PLATEARMOR, E.STEELARMOR, E.MORNINGSTAR]},
    {armor: E.SPIKEDARMOR, weapon: E.REDSWORD, extra: [E.REDARMOR, E.SPIKEDARMOR, E.BLUESWORD, E.REDSWORD]},
    {armor: E.GOLDENARMOR, weapon: E.GOLDENSWORD, extra: [E.GOLDENARMOR, E.SPIKEDARMOR, E.GOLDENSWORD]}
];

// 0 = Startdorf ... 4 = Hoehle.
function tier(x: number, y: number, caveTop?: number | null) {
    if(caveTop && y >= caveTop) { return 4; }
    if(x >= 115) { return 2; }
    return y >= 200 ? 0 : y >= 160 ? 1 : y >= 110 ? 2 : 3;
}

function allowed(kind: number, level: number) {
    if(Types.isArmor(kind)) { return Types.getArmorRank(kind) <= Types.getArmorRank(TIERS[level]!.armor); }
    if(Types.isWeapon(kind)) { return Types.getWeaponRank(kind) <= Types.getWeaponRank(TIERS[level]!.weapon); }
    return true;
}

const api = {TIERS: TIERS, tier: tier, allowed: allowed};
module.exports = api;
export type Api = typeof api;
