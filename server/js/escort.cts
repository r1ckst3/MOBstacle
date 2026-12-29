'use strict';
import type {World, Mob, Point} from '../types/game.cts';
// Gefolge: solange ein Boss (Riesen, Hoehlen-Endgegner, Skelettkoenig) bekaempft wird, kommen die Kleinen
// in seiner Naehe nach, auch unter Tage. Ausserdem holt ein Auftrag einen erlegten Riesen frueher zurueck.
var Utils = require('./utils.cts') as import('./utils.cts').Api,
    Types = require('../../shared/js/gametypes') as typeof import('../../shared/js/gametypes');

const RADIUS = 8,
    EVERY_MS = 20000,
    PER_WAVE = 2,
    MIN = 3,
    MAX = 8,
    AWAY = 4,
    FIGHT_REACH = 14,
    RECALL_MS = 60000,
    HOSTILE = ['rat', 'skeleton', 'skeleton2', 'goblin', 'ogre', 'spectre', 'crab', 'bat', 'eye', 'snake', 'wizard', 'deathknight'];

var nextId = 780000000;

const reach = function(a: Point, x: number, y: number): number { return Math.max(Math.abs(a.x - x), Math.abs(a.y - y)); };

// Begehbare Felder, die vom Platz des Bosses ohne Waende erreichbar sind (derselbe Raum).
function room(world: World, from: Point): Point[] {
    const tiles: Point[] = [{x: from.x, y: from.y}], seen = new Set([from.x + ',' + from.y]);
    for(let n = 0; n < tiles.length; n += 1) {
        const at = tiles[n]!;
        ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).forEach(function(step) {
            const x = at.x + step[0], y = at.y + step[1], key = x + ',' + y;
            if(seen.has(key) || reach(from, x, y) > RADIUS || !world.isValidPosition(x, y)) { return; }
            seen.add(key);
            tiles.push({x: x, y: y});
        });
    }
    return tiles;
}

const isBoss = function(mob: Mob): boolean { return Boolean(mob.giant) || mob.kind === Types.Entities.BOSS; };

function small(world: World, tiles: Point[]): Mob[] {
    const inside = new Set(tiles.map(function(t) { return t.x + ',' + t.y; }));
    return Object.keys(world.mobs).map(function(id: string) { return world.mobs[id]!; }).filter(function(mob) {
        return !mob.isDead && !mob.summoned && !isBoss(mob) && inside.has(mob.x + ',' + mob.y) &&
            HOSTILE.indexOf(Types.getKindAsString(mob.kind)!) >= 0;
    });
}

// Merkt sich je Boss, wer anfangs um ihn war: Arten und Anzahl (mindestens drei).
function prepare(world: World, boss: Mob) {
    const tiles = room(world, {x: boss.spawningX, y: boss.spawningY}), around = small(world, tiles);
    let kinds: number[] = around.map(function(mob) { return mob.kind; });
    // Zum Rattenboss gehoeren Ratten; ein Boss ohne Nachbarn bekommt Kleine seiner Art.
    if(boss.kind === Types.Entities.RAT) { kinds = [Types.Entities.RAT]; }
    else if(!kinds.length) {
        kinds = [boss.kind === Types.Entities.BOSS ? Types.Entities.SKELETON2 :
            boss.kind === Types.Entities.DEATHKNIGHT ? Types.Entities.SKELETON : boss.kind];
    }
    return boss.escort = {tiles: tiles, kinds: kinds, cap: Math.max(MIN, Math.min(MAX, around.length)),
        guards: [] as Mob[], next: 0};
}

function bosses(world: World): Mob[] {
    return (world.giants || []).concat(Object.keys(world.mobs || {}).map(function(id: string) { return world.mobs[id]!; })
        .filter(function(mob) { return mob.kind === Types.Entities.BOSS; }));
}

// Nach dem Aufstellen der Welt, solange noch alle leben.
function register(world: World): void { bosses(world).forEach(function(boss) { prepare(world, boss); }); }

function spawn(world: World, kind: number, tile: Point): Mob {
    const Mob = require('./mob.cts') as import('./mob.cts').Api, mob = new Mob(nextId++, kind, tile.x, tile.y);
    mob.onMove(world.onMobMoveCallback.bind(world));
    mob.handleRespawn = function() {}; // ein erlegter Begleiter bleibt weg, der naechste ist ein neuer
    world.addMob(mob);
    return mob;
}

// Freie Felder im Raum, nicht direkt bei einem Spieler (in engen Raeumen etwas naeher).
function free(world: World, tiles: Point[]): Point[] {
    const players = Object.keys(world.players).map(function(id: string) { return world.players[id]!; })
        .filter(function(player) { return player && !player.isDead; });
    for(let away = AWAY; away >= 2; away -= 1) {
        const open = tiles.filter(function(t) {
            return players.every(function(player) { return reach(player, t.x, t.y) >= away; }) &&
                !world.isPositionOccupied(t.x, t.y) &&
                !(world.map.isProtectedSpawnTile && world.map.isProtectedSpawnTile(t.x, t.y));
        });
        if(open.length) { return open; }
    }
    return [];
}

function tick(world: World, now: number): void {
    bosses(world).forEach(function(boss) {
        const fighting = !boss.isDead && world.mobs[boss.id] === boss &&
            (boss.hatelist.length > 0 || boss.isFighting(now)) &&
            Object.keys(world.players).some(function(id: string) {
                const player = world.players[id]!;
                return player && !player.isDead && reach(player, boss.x, boss.y) <= FIGHT_REACH;
            });
        if(!fighting) {
            if(boss.escort) { boss.escort.next = 0; }
            return;
        }
        const escort = boss.escort || prepare(world, boss);
        if(!escort.next) { escort.next = now + EVERY_MS; }
        if(now < escort.next) { return; }
        escort.next = now + EVERY_MS;
        escort.guards = escort.guards.filter(function(mob) { return !mob.isDead && world.mobs[mob.id] === mob; });
        // Auch weggelaufene Begleiter zaehlen mit, sonst werden es durch Weglocken immer mehr.
        const alive = new Set(small(world, escort.tiles).concat(escort.guards)).size;
        for(let i = 0; i < Math.min(PER_WAVE, escort.cap - alive); i += 1) {
            const open = free(world, escort.tiles);
            if(!open.length) { return; }
            escort.guards.push(spawn(world, escort.kinds[Utils.random(escort.kinds.length)]!, open[Utils.random(open.length)]!));
        }
    });
}

// Ein Auftrag braucht diesen Boss: ist er erlegt, kommt er innerhalb einer Minute wieder.
// 'da' = er lebt, 'bald' = in etwa einer Minute, 'spaeter' = gesperrt (Koenig), '' = gibt es nicht.
function recall(world: World, kind: number, now = Date.now()): '' | 'da' | 'bald' | 'spaeter' {
    const all = (world.giants || []).concat(kind === Types.Entities.BOSS ? (world.staticMobs || []) : [])
        .filter(function(mob) { return mob.kind === kind; });
    if(kind === Types.Entities.BOSS && bosses(world).some(function(mob) { return mob.kind === kind && !mob.isDead; })) { return 'da'; }
    if(!all.length) { return ''; }
    if(all.some(function(mob) { return !mob.isDead; })) { return 'da'; }
    const boss = all[0]!;
    if(boss.blocked && boss.blocked()) { return 'spaeter'; }
    if(!(boss.respawnAt! - now <= RECALL_MS)) {
        clearTimeout(boss.respawnTimeout!);
        boss.handleRespawn(RECALL_MS);
    }
    return 'bald';
}

const api = {RADIUS, EVERY_MS, RECALL_MS, register, tick, recall};
module.exports = api;
export type Api = typeof api;
